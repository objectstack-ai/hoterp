import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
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
      line('erp_work_order_operation', { operation_number: 10, name: 'Assemble', reported: true }), line('erp_work_order_operation', { operation_number: 20, name: 'Check', reported: true }),
      ...Array.from({ length: count }, (_, i) => line('erp_work_order_material', { item: room.idOf(['TOP', 'LEG', 'SCREW', 'OIL'][i % 4]), base_quantity: 1 + (i % 7), waste_percent: 5 })),
    ];
    for (let i = 0; i < operations.length; i += 50) {
      const answer = await people[0].call('POST', '/batch', { operations: operations.slice(i, i + 50), atomic: true });
      if (!answer.ok) throw new Error(answer.message);
    }
    return { id, number };
  };

  it('Release, Reopen and Finish of one order at the same moment end in one state', async () => {
    const buttons = ['release_work_order', 'reopen_work_order', 'finish_work_order'];
    const said: Record<string, number> = {};
    for (let round = 0; round < 12; round++) {
      const { id } = await entered(4);
      if (round % 2) await press(people[0], id, 'release_work_order');
      const before = (await order(id)).revision;
      const answers = await allAtOnce(people, (by, i) => press(by, id, buttons[i % 3]));
      const done = outcomes(answers);
      for (const [outcome, count] of Object.entries(done)) said[outcome] = (said[outcome] ?? 0) + count;
      expect(Object.keys(done).filter((outcome) => !['ok', 'WORK_ORDER_IS_DRAFT', 'WORK_ORDER_ALREADY_RELEASED', 'WORK_ORDER_IS_FINISHED'].includes(outcome)), `round ${round}`).toEqual([]);
      const { status, revision, open_quantity, first_released_at } = await order(id);
      expect(revision, `round ${round}`).toBe(before + answers.filter(({ ok }, i) => ok && i % 3 === 0).length);
      expect(Number(open_quantity), `round ${round}`).toBe(status === 'finished' || !first_released_at ? 0 : 10);
      await room.workAddsUp();
    }
    expect(said.ok).toBeGreaterThan(12);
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

  it('an order of 200 materials is released within 6 seconds', async () => {
    const { id } = await entered(200);
    const times: Record<string, number> = {};
    for (const button of ['release_work_order', 'reopen_work_order', 'release_work_order', 'finish_work_order', 'copy_work_order']) {
      const start = performance.now();
      expect(await press(people[0], id, button)).toMatchObject({ ok: true });
      times[`${button}${times[button] ? ' again' : ''}`] = Math.round(performance.now() - start);
    }
    console.log(JSON.stringify(times));
    for (const [button, took] of Object.entries(times)) expect(took, button).toBeLessThan(6_000);
  });
});
