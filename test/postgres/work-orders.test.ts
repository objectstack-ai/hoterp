import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { runWorkshop } from '../making/workshop';

/** Work orders with several people at once: rules 8, 104, 106 and 107, and *Order of writes* of docs/stages/04/design.md. */
describe('work orders on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let people: User[];
  beforeAll(async () => {
    room = await runWorkshop();
    people = await room.app.users(12, 'erp_production');
  });
  afterAll(async () => {
    // The database broke no deadlock, also none that was tried again.
    if (room) expect(room.app.serverLog()).not.toMatch(/deadlock/i);
    await room?.close();
  });

  const press = (by: User, id: string, button: string, params = {}) => room.press('erp_work_order', `erp_${button}`, id, by, params);
  const order = async (id: string) => (await room.rows('erp_work_order', { id }))[0];
  const required = async (id: string) => (await room.rows('erp_work_order_material', { work_order: id })).map((line) => [Number(line.planned_quantity), Number(line.required_quantity), line.released]);
  /** An order for desks with `count` materials and two operations, entered in one go. */
  const entered = async (count: number, quantity = 10) => {
    const { id, number } = await room.draftWorkOrder({ product: 'DESK', quantity, bill: null }, people[0]);
    const line = (object: string, data: object) => ({ object, action: 'create', data: { work_order: id, ...data } });
    const operations = [
      line('erp_work_order_operation', { operation_number: 10, name: 'Assemble', minutes: 3, reported: true }), line('erp_work_order_operation', { operation_number: 20, name: 'Check', minutes: 3, reported: true }),
      ...Array.from({ length: count }, (_, i) => line('erp_work_order_material', { item: room.idOf(['TOP', 'LEG', 'SCREW', 'OIL'][i % 4]), base_quantity: 1 + (i % 7), waste_percent: 5 })),
    ];
    for (let i = 0; i < operations.length; i += 50) {
      const answer = await people[0].call('POST', '/batch', { operations: operations.slice(i, i + 50), atomic: true });
      if (!answer.ok) throw new Error(answer.message);
    }
    return { id, number };
  };

  /** Keeps everybody else from a table until the client commits. */
  const hold = async (client: Client, table: string) => {
    await client.query('begin');
    await client.query(`lock table ${table} in access exclusive mode`);
  };
  const somebodyWaits = async (watcher: Client, table: string) => {
    for (let tries = 0; !(await watcher.query('select 1 from pg_locks where relation = $1::regclass and not granted', [table])).rowCount; tries++) {
      if (tries === 200) throw new Error(`Nobody reads ${table} there any more`);
      await new Promise((done) => setTimeout(done, 25));
    }
  };

  it('Release, Reopen and Finish of one order at the same moment end in one state', async () => {
    const buttons = ['release_work_order', 'reopen_work_order', 'finish_work_order'];
    const said: Record<string, number> = {};
    for (let round = 0; round < 12; round++) {
      const { id } = await entered(4);
      if (round % 2) await press(people[0], id, 'release_work_order');
      const before = Number((await order(id)).revision);
      const answers = await allAtOnce(people, (by, i) => press(by, id, buttons[i % 3]));
      const done = outcomes(answers);
      for (const [outcome, count] of Object.entries(done)) said[outcome] = (said[outcome] ?? 0) + count;
      expect(Object.keys(done).filter((outcome) => !['ok', 'WORK_ORDER_IS_DRAFT', 'WORK_ORDER_ALREADY_RELEASED', 'WORK_ORDER_IS_FINISHED'].includes(outcome)), `round ${round}`).toEqual([]);
      const { status, revision, open_quantity, first_released_at } = await order(id);
      expect(Number(revision), `round ${round}`).toBe(before + answers.filter(({ ok }, i) => ok && i % 3 === 0).length);
      expect(Number(open_quantity), `round ${round}`).toBe(status === 'finished' || !first_released_at ? 0 : 10);
      await room.workAddsUp();
    }
    expect(said.ok).toBeGreaterThan(12);
  });

  it('one draft is released once, however many press', async () => {
    const { id } = await entered(4);
    expect(outcomes(await allAtOnce(people, (by) => press(by, id, 'release_work_order')))).toEqual({ ok: 1, WORK_ORDER_ALREADY_RELEASED: people.length - 1 });
    expect(Number((await order(id)).revision)).toBe(1);
  });

  it('two people who save a draft at the same moment leave the lines as the last of them has it', async () => {
    const ends: Record<string, number> = {};
    for (let round = 0; round < 14; round++) {
      const { id } = await entered(4);
      expect(await people[0].call('PATCH', `/data/erp_work_order/${id}`, { due_on: '2027-01-10' })).toMatchObject({ ok: true });
      const saved = await allAtOnce(people.slice(0, 2), (by, i) => by.call('PATCH', `/data/erp_work_order/${id}`, i ? { quantity: 10, due_on: '2027-01-10' } : { quantity: 12, due_on: '2027-01-20' }));
      expect(outcomes(saved), `round ${round}`).toEqual({ ok: 2 });
      const { quantity, due_on } = await order(id);
      ends[Number(quantity)] = (ends[Number(quantity)] ?? 0) + 1;
      const [top] = await room.rows('erp_work_order_material', { work_order: id, item: room.idOf('TOP') });
      const operations = await room.rows('erp_work_order_operation', { work_order: id });
      const dayOf = (date: unknown) => new Date(String(date)).toISOString().slice(0, 10);
      const day = dayOf(due_on);
      expect([day, Number(top.planned_quantity), ...operations.map((operation) => [Number(operation.planned_minutes), dayOf(operation.due_on)])], `round ${round}`)
        .toEqual(Number(quantity) === 12 ? ['2027-01-20', 13, [36, day], [36, day]] : ['2027-01-10', 11, [30, day], [30, day]]);
    }
    expect(Object.values(ends).reduce((sum, count) => sum + count)).toBe(14);
  });

  it('what is saved while somebody releases is part of that or refused', async () => {
    for (let round = 0; round < 12; round++) {
      const { id } = await entered(4);
      const [line] = await room.rows('erp_work_order_material', { work_order: id });
      const [operation] = await room.rows('erp_work_order_operation', { work_order: id });
      const changes: ((by: User) => ReturnType<User['call']>)[] = [
        (by) => press(by, id, 'release_work_order'),
        (by) => by.call('PATCH', `/data/erp_work_order/${id}`, { quantity: 13 }),
        (by) => by.call('PATCH', `/data/erp_work_order_material/${line.id}`, { base_quantity: 9 }),
        (by) => by.call('POST', '/data/erp_work_order_material', { work_order: id, item: room.idOf('OIL'), base_quantity: 0.5 }),
        (by) => by.call('PATCH', `/data/erp_work_order_operation/${operation.id}`, { minutes: 4 }),
        (by) => by.call('DELETE', `/data/erp_work_order_material/${line.id}`),
      ];
      const [released, ...saved] = await allAtOnce(people.slice(0, changes.length), (by, i) => changes[i](by));
      expect(released, `round ${round}`).toMatchObject({ ok: true });
      for (const answer of saved.filter(({ ok }) => !ok)) expect([404, 409], `${round}: ${answer.message}`).toContain(answer.status);
      // Whatever came first: everything that is planned is required, for the quantity that was released.
      const { quantity, to_make_quantity } = await order(id);
      expect(Number(to_make_quantity)).toBe(Number(quantity));
      expect((await required(id)).filter(([planned, wanted, marked]) => planned !== wanted || !marked), `round ${round}`).toEqual([]);
      await room.workAddsUp();
    }
  });

  it('two people who press Copy, and two who change the dates and reopen, do not block each other', async () => {
    const { id } = await entered(4);
    await press(people[0], id, 'release_work_order');
    const copies = await allAtOnce(people, (by) => press(by, id, 'copy_work_order'));
    expect(outcomes(copies)).toEqual({ ok: 12 });
    expect(new Set(copies.map(({ data }) => data.order_number)).size).toBe(12);
    const answers = await allAtOnce(people, (by, i) => (i ? press(by, id, 'change_work_order_dates', { due_on: `2027-01-${10 + i}` }) : press(by, id, 'reopen_work_order')));
    expect(Object.keys(outcomes(answers)).filter((outcome) => !['ok', 'WORK_ORDER_IS_DRAFT'].includes(outcome))).toEqual([]);
    const { due_on } = await order(id);
    const operations = await room.rows('erp_work_order_operation', { work_order: id });
    expect(operations.map((operation) => String(operation.due_on))).toEqual(operations.map(() => String(due_on)));
  });

  // EX-04-49 needs the button Report, which another card builds. Here its transaction is written as *Order of writes* has it, and Reopen comes in the middle of it.
  it('Reopen waits for a report that is being posted, and keeps what it has reported', async () => {
    const { id } = await entered(4, 3);
    await press(people[0], id, 'release_work_order');
    const poster = new Client({ connectionString: room.app.database.url });
    await poster.connect();
    try {
      await poster.query('begin');
      expect((await poster.query(`update erp_work_order set status = 'released' where id = $1 and status = 'released'`, [id])).rowCount).toBe(1);
      const reopened = press(people[1], id, 'reopen_work_order');
      await new Promise((done) => setTimeout(done, 700));
      await poster.query(`update erp_work_order_operation set good_quantity = 3 where work_order = $1`, [id]);
      await poster.query(`update erp_work_order set made_quantity = 3, open_quantity = 0 where id = $1`, [id]);
      await poster.query('commit');
      expect(await reopened).toMatchObject({ ok: true });
      expect(await order(id)).toMatchObject({ status: 'draft', made_quantity: expect.anything() });
      expect([Number((await order(id)).made_quantity), Number((await order(id)).open_quantity)]).toEqual([3, 0]);
      expect((await room.rows('erp_work_order_material', { work_order: id })).every((line) => Number(line.owed_quantity) === Number(line.required_quantity))).toBe(true);
      // The other way round nothing is left for the report to take.
      expect((await poster.query(`update erp_work_order set status = 'released' where id = $1 and status = 'released'`, [id])).rowCount).toBe(0);
    } finally {
      await poster.end();
    }
  });

  // PLATFORM-GAP objectstack-ai/objectstack#45973: an operation asks of its order only that one may read it. The platform answers for an order that is gone as for one that is hidden, also where the operation is gone with it.
  const HIDDEN_OR_GONE = /requires read access to its master record \(master 'erp_work_order' not readable by this user/;

  it('a draft that is deleted while others change it goes with all its lines, also those that came in between', async () => {
    let deleted = 0;
    for (let round = 0; round < 12; round++) {
      const { id } = await entered(20);
      const lines = await room.rows('erp_work_order_material', { work_order: id });
      const [operation] = await room.rows('erp_work_order_operation', { work_order: id });
      const changes: ((by: User) => ReturnType<User['call']>)[] = [
        (by) => by.call('DELETE', `/data/erp_work_order/${id}`),
        (by) => by.call('PATCH', `/data/erp_work_order_material/${lines[0].id}`, { base_quantity: 9 }),
        (by) => by.call('DELETE', `/data/erp_work_order_material/${lines[19].id}`),
        (by) => by.call('POST', '/data/erp_work_order_material', { work_order: id, item: room.idOf('OIL'), base_quantity: 0.5 }),
        (by) => by.call('PATCH', `/data/erp_work_order_operation/${operation.id}`, { minutes: 4 }),
        (by) => by.call('PATCH', `/data/erp_work_order/${id}`, { quantity: 13 }),
        (by) => by.call('DELETE', `/data/erp_work_order/${id}`),
      ];
      const OF_THE_OPERATION = 4;
      const answers = await allAtOnce(people.slice(0, changes.length), (by, i) => changes[i](by));
      const gone = !(await order(id));
      for (const [i, answer] of answers.entries()) {
        if (answer.ok) continue;
        // Only the change of the operation may be answered so, and only when the order is gone. Everybody here has the right to all of this.
        if (gone && i === OF_THE_OPERATION && answer.status === 403 && HIDDEN_OR_GONE.test(answer.message ?? '')) continue;
        expect([400, 404, 409], `${round}: ${answer.status} ${answer.code} ${answer.message}`).toContain(answer.status);
      }
      expect(gone, `round ${round}`).toBe(answers[0].ok || answers.at(-1)!.ok);
      if (gone) deleted++;
      if (gone) for (const object of ['erp_work_order_material', 'erp_work_order_operation']) expect(await room.rows(object, { work_order: id }), `round ${round}`).toEqual([]);
    }
    expect(deleted).toBeGreaterThan(0);
  });

  // The platform reads the line, once for the person and once for itself, and then its order. Here the order goes with all its lines after the line was read.
  // When the operations fail here with a 404, the platform is put right: they then say what the materials say, and HIDDEN_OR_GONE goes.
  it.each([
    ['PATCH', 'material', { status: 404, code: 'RECORD_NOT_FOUND' }],
    ['DELETE', 'material', { status: 404, code: 'RECORD_NOT_FOUND' }],
    ['PATCH', 'operation', { status: 403, code: 'PERMISSION_DENIED', message: expect.stringMatching(HIDDEN_OR_GONE) }],
    ['DELETE', 'operation', { status: 403, code: 'PERMISSION_DENIED', message: expect.stringMatching(HIDDEN_OR_GONE) }],
  ])('a draft that is deleted between the reads of its line and of itself: %s of the %s is refused', async (method, kind, refused) => {
    const { id } = await entered(4);
    const table = `erp_work_order_${kind}`;
    const [line] = await room.rows(table, { work_order: id });
    const clients = Array.from({ length: 3 }, () => new Client({ connectionString: room.app.database.url }));
    const [deleter, other, watcher] = clients;
    for (const client of clients) await client.connect();
    const somebodyWaitsFor = (held: string) => somebodyWaits(watcher, held);
    try {
      await hold(deleter, 'erp_work_order');
      const changed = people[0].call(method, `/data/${table}/${line.id}`, method === 'PATCH' ? { [kind === 'operation' ? 'minutes' : 'base_quantity']: 9 } : undefined);
      await somebodyWaitsFor('erp_work_order'); // The person's own read of the line asks which orders they may see.
      const queued = hold(other, table);
      await somebodyWaitsFor(table);
      await deleter.query('commit');
      await queued;
      await somebodyWaitsFor(table); // the second read of the line
      await hold(deleter, 'erp_work_order');
      await other.query('commit');
      await somebodyWaitsFor('erp_work_order'); // The line was found, and now its order is looked for.
      // As a person's delete leaves it. That one would wait for the table.
      for (const [of, field] of [['erp_work_order_material', 'work_order'], ['erp_work_order_operation', 'work_order'], ['erp_work_order', 'id']]) await deleter.query(`delete from ${of} where ${field} = $1`, [id]);
      await deleter.query('commit');
      expect(await changed).toMatchObject({ ok: false, ...refused });
      // Asked again, the platform knows that it is gone.
      expect(await people[0].call(method, `/data/${table}/${line.id}`, method === 'PATCH' ? {} : undefined)).toMatchObject({ ok: false, status: 404 });
    } finally {
      for (const client of clients) await client.end();
    }
  });

  it('whoever presses Release or Load Bill on a draft that somebody is deleting is told that it is gone', async () => {
    for (let round = 0; round < 12; round++) {
      const { id } = await entered(4);
      const [deleted, ...answers] = await allAtOnce(people, (by, i) => (i ? press(by, id, i % 2 ? 'release_work_order' : 'load_bill') : by.call('DELETE', `/data/erp_work_order/${id}`)));
      const said = outcomes(answers);
      // The order has no bill, so Load Bill is refused while it is still there.
      const allowed = ['DOCUMENT_NOT_FOUND', 'RECORD_NOT_FOUND', 'BILL_NOT_LOADED', ...(deleted.ok ? [] : ['ok', 'WORK_ORDER_ALREADY_RELEASED'])];
      expect(Object.keys(said).filter((outcome) => !allowed.includes(outcome)), `round ${round}`).toEqual([]);
    }
  });

  // Release looks at the draft before it holds it. Each of these tables is read at another moment of that look. The platform reads the order for the press first, and when it is
  // gone by then, answers for itself: RECORD_NOT_FOUND, "This record does not exist, or you do not have access to it." It also reads the settings before that, whenever those it
  // keeps are 30 seconds old. So the press is stopped at the order first, and at the table only from there on.
  it.each([
    ['before the order is read', 'sys_platform_setting'],
    ['between its materials and its operations', 'erp_work_order_operation'],
  ])('Release of a draft that is deleted while it is looked at says that it is gone: %s', async (_when, table) => {
    const { id } = await entered(4);
    const [material] = await room.rows('erp_work_order_material', { work_order: id });
    const [operation] = await room.rows('erp_work_order_operation', { work_order: id });
    expect(await people[0].call('PATCH', `/data/erp_work_order_material/${material.id}`, { operation: operation.id })).toMatchObject({ ok: true });
    const [before, holder] = Array.from({ length: 2 }, () => new Client({ connectionString: room.app.database.url }));
    for (const client of [before, holder]) await client.connect();
    try {
      await hold(before, 'erp_work_order');
      const released = press(people[0], id, 'release_work_order');
      await somebodyWaits(before, 'erp_work_order');
      await hold(holder, table);
      await before.query('commit');
      await somebodyWaits(holder, table);
      // As a person's delete leaves it. That one would wait for the table.
      for (const [of, field] of [['erp_work_order_material', 'work_order'], ['erp_work_order_operation', 'work_order'], ['erp_work_order', 'id']]) await holder.query(`delete from ${of} where ${field} = $1`, [id]);
      await holder.query('commit');
      expect(await released).toMatchObject({ ok: false, status: 404, code: 'DOCUMENT_NOT_FOUND' });
    } finally {
      for (const client of [before, holder]) await client.end();
    }
  });

  it('an order of 200 materials is released within 6 seconds', async () => {
    const { id } = await entered(200);
    const times: Record<string, number> = {};
    for (const button of ['release_work_order', 'reopen_work_order', 'release_work_order', 'finish_work_order', 'copy_work_order']) {
      const start = performance.now();
      expect(await press(people[0], id, button)).toMatchObject({ ok: true });
      times[`${button}${times[button] ? ' again' : ''}`] = Math.round(performance.now() - start);
    }
    for (const [button, took] of Object.entries(times)) expect(took, button).toBeLessThan(onThisMachine(6_000));
  });

  it('at the limits, 200 materials and 50 operations, a bill is loaded and a draft is deleted within 10 seconds', async () => {
    const { id: bill } = await room.draftBill({ item: 'DESK', makes: 1, lines: [] }, people[0]);
    const line = (object: string, data: object) => ({ object, action: 'create', data: { bill, ...data } });
    const lines = [
      ...Array.from({ length: 50 }, (_, i) => line('erp_bill_of_materials_operation', { operation_number: (i + 1) * 10, name: `Step ${i + 1}`, minutes: 1, reported: true })),
      ...Array.from({ length: 200 }, (_, i) => line('erp_bill_of_materials_line', { item: room.idOf(['TOP', 'LEG', 'SCREW', 'OIL'][i % 4]), quantity: 1 + (i % 7), waste_percent: 5 })),
    ];
    for (let i = 0; i < lines.length; i += 50) expect(await people[0].call('POST', '/batch', { operations: lines.slice(i, i + 50), atomic: true })).toMatchObject({ ok: true });
    expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', bill, people[0])).toMatchObject({ ok: true });
    const times: Record<string, number> = {};
    const timed = async <T extends { ok: boolean }>(what: string, call: () => Promise<T>) => {
      const start = performance.now();
      const answer = await call();
      expect(answer, what).toMatchObject({ ok: true });
      times[what] = Math.round(performance.now() - start);
      return answer;
    };
    const { data } = await timed('create', () => people[0].call('POST', '/data/erp_work_order', { product: room.idOf('DESK'), quantity: 10, material_warehouse: room.idOf('MAIN'), product_warehouse: room.idOf('MAIN') }));
    const id = data.id ?? data.record?.id;
    await timed('change', () => people[0].call('PATCH', `/data/erp_work_order/${id}`, { quantity: 11, due_on: '2027-01-10' }));
    await timed('load', () => press(people[0], id, 'load_bill'));
    expect(await room.rows('erp_work_order_material', { work_order: id })).toHaveLength(200);
    expect(await room.rows('erp_work_order_operation', { work_order: id })).toHaveLength(50);
    await timed('delete', () => people[0].call('DELETE', `/data/erp_work_order/${id}`));
    expect(await room.rows('erp_work_order_material', { work_order: id })).toHaveLength(0);
    for (const [what, took] of Object.entries(times)) expect(took, what).toBeLessThan(onThisMachine(10_000));
  });
});
