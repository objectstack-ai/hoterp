import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startApp, User } from '../../kit/app';
import { workshop } from '../../making/workshop';
import { runProbes, type Probes } from './room';

const settled = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

// The questions under *To try in the skeleton PR* of docs/stages/06-quality/design.md that need no screen. What came out is in docs/stages/06-quality/trials.md.
describe('quality on the running app', () => {
  let room: Probes;
  beforeAll(async () => {
    room = await runProbes();
  });
  afterAll(() => room?.close());

  const upload = async (by: User, name: string) => {
    const { token } = by as unknown as { token: string };
    const { origin } = room.app;
    const { data } = await by.call('POST', '/storage/upload/presigned', { filename: name, mimeType: 'image/png', size: 4 });
    const put = await fetch(new URL(data.uploadUrl, origin), { method: data.method, headers: { origin, authorization: `Bearer ${token}`, ...data.headers }, body: 'file' });
    expect(put.ok, await put.text()).toBe(true);
    expect(await by.call('POST', '/storage/upload/complete', { fileId: data.fileId })).toMatchObject({ ok: true });
    return data.fileId as string;
  };
  const listed = async (query: string) => {
    const answer = await room.call('clerk', 'GET', `/data/erp_stock_balance?${query}`);
    expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    return (answer.data.records as Record<string, any>[]).map(({ item, usable_here }) => [room.codeOf(typeof item === 'object' ? item.id : item), usable_here == null ? null : Number(usable_here)]);
  };
  const usable = async (filter: unknown, sort = 'usable_here') =>
    listed(new URLSearchParams({ filter: JSON.stringify(filter), sort, select: 'id,item,usable_here,unit' }).toString());

  it('usable here is filtered and sorted by the database, with a row from before the upgrade', async () => {
    const items = await Promise.all([1, 2, 3, 4].map(() => room.item({ plan: null })));
    await room.receive('MAIN', items.map((item, i) => ({ item, quantity: [100, 30, 7, 50][i] })));
    const ids = Object.fromEntries((await room.rows('erp_stock_balance')).map(({ id, item }) => [room.codeOf(item), id]));
    expect(await room.press('erp_stock_balance', 'erp_hold_goods', ids[items[0]], 'clerk', { quantity: 95, reason: 'other', what_is_wrong: 'Wet' })).toMatchObject({ ok: true });
    const ours = { item: { $in: items.map(room.idOf) } };
    expect(await usable(ours)).toEqual([[items[0], 5], [items[2], 7], [items[1], 30], [items[3], 50]]);
    expect(await usable({ ...ours, usable_here: { $lt: 30 } }, '-usable_here')).toEqual([[items[2], 7], [items[0], 5]]);
    // A row that no write has computed: the two numbers have their default, and this one has nothing.
    await room.app.database.query(`update erp_stock_balance set usable_here = null where id = '${ids[items[3]]}'`);
    console.log('sorted, with one that is empty:', JSON.stringify(await usable(ours)), '; above 0:', JSON.stringify(await usable({ ...ours, usable_here: { $gt: 0 } })));
    expect(await usable({ ...ours, usable_here: { $gt: 0 } })).not.toContainEqual([items[3], 50]);
    await room.issue('MAIN', [{ item: items[3], quantity: 1 }]);
    expect(await usable({ ...ours, usable_here: { $gt: 30 } })).toEqual([[items[3], 49]]);
  });

  it('an import does not write what only the system writes', async () => {
    const item = await room.item({ plan: null, batches: ['A'] });
    await room.receive('MAIN', [{ item, batch: `${item}-A`, quantity: 5 }]);
    const { inspections: [inspection] } = await room.received([{ item: await room.item(), quantity: 20 }]);
    const { data: { hold } } = await room.finish(inspection.id, room.users.inspector, 8);
    const [balance] = await room.rows('erp_stock_balance', { item: room.idOf(item) });
    const movement = await room.create('clerk', 'erp_stock_movement', { movement_type: 'issue', reason: 'scrap', from_warehouse: room.idOf('MAIN') });
    const stamp = '2020-01-01T00:00:00Z';
    const rows: [object: string, by: User[], id: string | undefined, values: Record<string, unknown>, watched: string[]][] = [
      ['erp_batch', [room.users.masterData, room.app.owner], room.idOf(`${item}-A`), { blocked_since: stamp, blocked_because: 'Mine', blocked_by: room.people.Ben }, ['blocked_since', 'blocked_because', 'blocked_by']],
      ['erp_inspection', [room.users.qualityManager, room.app.owner], inspection.id, { status: 'open', accepted_quantity: 20, rejected_quantity: 0, quantity: 1 }, ['status', 'accepted_quantity', 'rejected_quantity', 'quantity']],
      ['erp_hold', [room.users.qualityManager, room.app.owner], hold, { left_quantity: 0, status: 'decided', quantity: 1 }, ['left_quantity', 'status', 'quantity']],
      ['erp_stock_balance', [room.users.manager, room.app.owner], balance.id, { waiting: 5, held: 5, on_hand: 50 }, ['waiting', 'held', 'on_hand']],
    ];
    for (const [object, people, id, values, watched] of rows)
      for (const by of people) {
        const before = (await room.rows(object, { id }))[0];
        const answer = await by.call('POST', `/data/${object}/import`, { format: 'json', writeMode: 'upsert', matchFields: ['id'], rows: [{ id, ...values }] });
        const after = (await room.rows(object, { id }))[0];
        console.log(`import ${object} by ${by.email === room.app.owner.email ? 'the installer' : 'a role'}: ${answer.status} ${JSON.stringify(answer.data ?? answer.message).slice(0, 220)}`);
        for (const field of watched) expect(after[field], `${object}.${field}`).toEqual(before[field]);
      }
    const line = await room.users.clerk.call('POST', '/data/erp_stock_movement_line/import', {
      format: 'json', writeMode: 'insert', rows: [{ stock_movement: movement.id, item: room.idOf(item), batch: room.idOf(`${item}-A`), quantity: 1, hold }],
    });
    const lines = await room.rows('erp_stock_movement_line', { stock_movement: movement.id });
    console.log(`import a line that names a hold: ${line.status} ${JSON.stringify(line.data ?? line.message).slice(0, 220)}; saved with ${JSON.stringify(lines.map((row) => row.hold))}`);
    for (const row of lines) expect(row.hold ?? null).toBeNull();
  });

  it('a hold that is made by an action tells who is responsible once, one that is rolled back tells nobody, and nobody hears of their own', async () => {
    const item = await room.item({ plan: null });
    await room.receive('MAIN', [{ item, quantity: 100 }]);
    const [{ id: balance }] = await room.rows('erp_stock_balance', { item: room.idOf(item) });
    const inbox = async (person: 'Ana' | 'Ben') => (await room.rows('sys_inbox_message', { user_id: room.people[person] })).filter(({ title }) => String(title).includes(item));
    const hold = (by: 'clerk' | 'qualityManager', others = {}) => room.press('erp_stock_balance', 'probe_hold', balance, by, { quantity: 2, what: 'Wet', responsible: room.people.Ana, ...others });
    for (let i = 0; i < 5; i++) expect(await hold('clerk', { fail: true })).toMatchObject({ ok: false, code: 'DOCUMENT_BUSY' });
    await settled(4_000);
    expect(await inbox('Ana')).toEqual([]);
    expect(await room.rows('erp_hold', { item: room.idOf(item) })).toEqual([]);
    const made = await hold('clerk');
    expect(made, made.message).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect(await inbox('Ana')).toHaveLength(1), { timeout: 10_000 });
    const [notice] = await inbox('Ana');
    console.log(`the notice: ${notice.title} | ${JSON.stringify(notice)}`);
    expect((await room.rows('erp_hold', { id: made.data.id }))[0].created_by).toBe(room.people.Ben);
    // Ana holds some herself.
    expect(await hold('qualityManager')).toMatchObject({ ok: true });
    // Nobody is responsible any more: the administrators hear of it, and why.
    expect(await hold('clerk', { responsible: undefined, what: undefined })).toMatchObject({ ok: true });
    await settled(4_000);
    expect(await inbox('Ana')).toHaveLength(1);
    const others = (await room.rows('sys_inbox_message')).filter(({ title, user_id }) => String(title).includes(item) && user_id !== room.people.Ana);
    console.log(`without a responsible: ${others.length} notices, ${JSON.stringify(others[0])}`);
    expect(others.length).toBeGreaterThanOrEqual(1);
  });

  it('the picture of a plan is on every row it is copied to, for whoever fills it in', async () => {
    const picture = await upload(room.users.qualityManager, 'surface.png');
    const plan = await room.plan({ name: 'With a picture', checks: [{ what: 'Surface', kind: 'yes_or_no', how_to: 'Against the light', picture }] });
    room.know('PICTURED', plan.id);
    const { inspections } = await room.received([{ item: await room.item({ plan: 'PICTURED' }), quantity: 5 }, { item: await room.item({ plan: 'PICTURED' }), quantity: 5 }]);
    for (const { id } of inspections) {
      const started = await room.press('erp_inspection', 'erp_start_inspection', id, 'inspector');
      expect(started, `${started.code} ${started.message}`).toMatchObject({ ok: true });
      expect(await room.checksOf('erp_inspection', id)).toHaveLength(1);
    }
    const [row] = await room.checksOf('erp_inspection', inspections[0].id);
    const open = async (id: string, field: string, by: 'inspector' | 'clerk') => {
      const { data } = await room.call(by, 'GET', `/data/erp_inspection_check/${id}`);
      const value = (data.record ?? data)[field];
      const url = typeof value === 'object' ? value?.url : value;
      const { token } = room.users[by] as unknown as { token: string };
      const file = url && (await fetch(new URL(url, room.app.origin), { headers: { authorization: `Bearer ${token}` } }));
      return `${file ? file.status : 'no address'} ${JSON.stringify(value).slice(0, 160)}`;
    };
    console.log(`the plan's picture on a row: ${await open(row.id, 'how_to_picture', 'inspector')}`);
    const taken = await upload(room.users.inspector, 'scratch.png');
    expect(await room.call('inspector', 'PATCH', `/data/erp_inspection_check/${row.id}`, { picture: taken, note: 'A scratch', result: 'not_ok' })).toMatchObject({ ok: true });
    console.log(`a picture that was taken: ${await open(row.id, 'picture', 'inspector')}; for a clerk: ${await open(row.id, 'picture', 'clerk')}`);
    // The plan gets another picture, or loses its check. What an inspection was made with stays.
    const [check] = await room.checksOf('erp_inspection_plan', plan.id);
    expect(await room.call('qualityManager', 'PATCH', `/data/erp_inspection_plan_check/${check.id}`, { picture: null })).toMatchObject({ ok: true });
    console.log(`after the plan lost it: ${await open(row.id, 'how_to_picture', 'inspector')}`);
    expect(await open(row.id, 'how_to_picture', 'inspector')).toMatch(/^200/);
  });

  it('200 rows are made at Start', async () => {
    const checks = Array.from({ length: 10 }, (_, i) => ({ what: `Width ${i}`, kind: 'measured', lowest: 1, highest: 2, pieces: 20 }));
    room.know('LONG', (await room.plan({ name: 'Long', checks })).id);
    const { inspections: [inspection] } = await room.received([{ item: await room.item({ plan: 'LONG' }), quantity: 100 }]);
    const start = performance.now();
    expect(await room.press('erp_inspection', 'erp_start_inspection', inspection.id, 'inspector')).toMatchObject({ ok: true });
    expect(await room.checksOf('erp_inspection', inspection.id)).toHaveLength(200);
    console.log(`Start with 200 rows: ${Math.round(performance.now() - start)} ms`);
  });
});

describe('an app that is upgraded', () => {
  it('has the two numbers on its old rows, and usable here after one command', async () => {
    const app = await startApp('test/trials/quality/objectstack.config.ts');
    try {
      const { id: item } = await app.owner.create('erp_item', { code: 'OLD', name: 'Old', base_unit: 'H87', decimals: 0 });
      const [{ id: keeper }] = await app.database.query<{ id: string }>(`select id from sys_user where email = '${app.owner.email}'`);
      const { id: warehouse } = await app.owner.create('erp_warehouse', { code: 'MAIN', name: 'Main', keeper });
      // The database as the version before left it: a row, and no column for what this half adds.
      await app.database.query(`alter table erp_stock_balance drop column waiting, drop column held, drop column usable_here`);
      await app.database.query(`insert into erp_stock_balance (id, organization_id, item, warehouse, batch_key, on_hand, unit) select 'old', organization_id, id, '${warehouse}', '-', 12, 'H87' from erp_item where id = '${item}'`);
      await app.startAnother();
      const read = async () => (await app.database.query<Record<string, any>>(`select on_hand, waiting, held, usable_here from erp_stock_balance where id = 'old'`))[0];
      console.log('after the upgrade:', JSON.stringify(await read()));
      // The command reads the built app, as on a server. Without one it knows no object of the app and ends with an error.
      await promisify(execFile)('npx', ['objectstack', 'build'], { maxBuffer: 1e8 });
      const command = ['objectstack', 'migrate', 'stored-expressions', '--object', 'erp_stock_balance', '--apply', '--yes', '--json', `--database-url=${app.database.url}`];
      const { stdout } = await promisify(execFile)('npx', command, { maxBuffer: 1e8 });
      console.log('the command:', stdout.slice(-600));
      const row = await read();
      console.log('after the command:', JSON.stringify(row));
      expect([row.waiting, row.held, row.usable_here].map(Number)).toEqual([0, 0, 12]);
    } finally {
      await app.stop();
    }
  });
  // Rows of operations from before part 6Q-2, of an order that is half made.
  it('goes on with the work orders that are there', async () => {
    const room = await runProbes();
    try {
      const making = workshop(room);
      const product = await room.item({ plan: null });
      const { id: work_order } = await making.draftWorkOrder({ product, quantity: 10 });
      for (const [i, name] of ['Assemble', 'Pack'].entries()) await room.create('production', 'erp_work_order_operation', { work_order, operation_number: (i + 1) * 10, name, reported: true });
      const steps = (await room.rows('erp_work_order_operation', { work_order })).sort((a, b) => a.operation_number - b.operation_number).map(({ id }) => id as string);
      expect(await room.press('erp_work_order', 'erp_release_work_order', work_order, 'production')).toMatchObject({ ok: true });
      const report = (by: User, step: number, good_quantity: number) => by.action('erp_work_order_operation', 'erp_report_operation', { good_quantity, minutes: 1 }, steps[step]);
      expect(await report(room.users.shopFloor, 0, 6)).toMatchObject({ ok: true });
      for (const [object, fields] of [['erp_work_order_operation', ['plan', 'to_inspect_quantity', 'held_quantity']], ['erp_bill_of_materials_operation', ['plan']], ['erp_item', ['inspect_when_made']]] as const)
        await room.app.database.query(`alter table ${object} ${fields.map((field) => `drop column ${field}`).join(', ')}`);

      const origin = await room.app.startAnother('test/trials/quality/objectstack.config.ts');
      const read = async () => (await room.rows('erp_work_order_operation', { id: steps[0] }))[0];
      const { plan, to_inspect_quantity, held_quantity } = await read();
      console.log('an operation after the upgrade:', JSON.stringify({ plan, to_inspect_quantity, held_quantity }));
      const { email, password } = room.users.shopFloor;
      const { data } = await new User(origin, email, password).call('POST', '/auth/sign-in/email', { email, password });
      const by = new User(origin, email, password, data.token);
      expect(await report(by, 1, 7)).toMatchObject({ ok: false, code: 'MORE_THAN_GIVEN' });
      expect(await report(by, 1, 6)).toMatchObject({ ok: true });
      expect((await room.rows('erp_work_order', { id: work_order })).map(({ made_quantity, open_quantity }) => [made_quantity, open_quantity].map(Number))).toEqual([[6, 4]]);
      await making.workAddsUp();
      // A row in which the two are empty all the same is counted on as if they were 0.
      await room.app.database.query(`update erp_work_order_operation set to_inspect_quantity = null, held_quantity = null where work_order = '${work_order}'`);
      expect(await report(by, 0, 4)).toMatchObject({ ok: true });
      expect(await report(by, 1, 4)).toMatchObject({ ok: true });
      console.log('with nothing in the two numbers:', JSON.stringify((await room.rows('erp_work_order', { id: work_order })).map(({ made_quantity, open_quantity }) => ({ made_quantity, open_quantity }))));
    } finally {
      await room.close();
    }
  });
});
