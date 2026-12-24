import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { runWorkshop } from '../../making/workshop';

// The other questions under *To try in the skeleton PR* of docs/stages/04/design.md. What came out is in docs/stages/04/trials.md.
describe('production on the running app', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  beforeAll(async () => {
    room = await runWorkshop('test/trials/making/objectstack.config.ts');
  });
  afterAll(() => room?.close());

  const released = async (product: string, quantity: number, materials: Record<string, number>) => {
    const order = await room.draftWorkOrder({ product, quantity });
    const { id: step } = await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Make', reported: true });
    for (const [item, base_quantity] of Object.entries(materials)) await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf(item), base_quantity });
    expect(await room.press('erp_work_order', 'probe_release', order.id, 'production')).toMatchObject({ ok: true });
    return { ...order, step };
  };

  // One import fills one object, so a bill takes three files. The last two name the bill by its name.
  it('an import of bills with their operations and lines', async () => {
    const load = async (object: string, csv: string, how: Record<string, unknown> = { mappingName: `${object}_spreadsheet` }) => {
      const answer = await room.call('production', 'POST', `/data/${object}/import`, { format: 'csv', csv, ...how });
      const refused = (answer.data?.results ?? []).filter((row: any) => !row.ok).map((row: any) => row.error);
      console.log(`import ${object}: ${answer.ok ? `${answer.data.created} created` : answer.message}${refused.length ? `, refused: ${refused.join(' | ')}` : ''}`);
      return { created: answer.data?.created, refused: refused.length };
    };
    const inOne = { Product: 'item', 'Line Item': 'erp_bill_of_materials_line.item', 'Line Quantity': 'erp_bill_of_materials_line.quantity' };
    expect(await load('erp_bill_of_materials', 'Product,Line Item,Line Quantity\nDESK,LEG,4\n', { mapping: inOne })).toEqual({ created: 0, refused: 1 });

    expect(await load('erp_work_center', 'Code,Name\nSAW,Saw\n')).toEqual({ created: 1, refused: 0 });
    expect(await load('erp_bill_of_materials', 'Product,Makes,May Make More By\nPANEL,2,0\nTOP,1,5\n')).toEqual({ created: 2, refused: 0 });
    // Card 4 gives the version when a bill is saved, and the name follows.
    for (const { id } of await room.rows('erp_bill_of_materials')) expect(await room.press('erp_bill_of_materials', 'probe_number_bill', id, 'production')).toMatchObject({ ok: true });
    expect(await load('erp_bill_of_materials_operation', 'Bill of Materials,Number,Name,Work Center,Minutes,Reported\nPANEL · 1,10,Saw,Saw,5,no\nPANEL · 1,20,Sand,,3,yes\nTOP · 1,10,Saw,SAW,5.5,yes\n')).toEqual({ created: 3, refused: 0 });
    expect(await load('erp_bill_of_materials_line', 'Bill of Materials,Item,Quantity,Unit,Waste,How It Is Taken,Operation\nPANEL · 1,BOARD,1,piece,5,When Reported,Sand\nPANEL · 1,OIL,0.1,,,By Hand,\nTOP · 1,BOARD,2,,,,Saw\n')).toEqual({ created: 3, refused: 0 });
    const lines = await room.app.database.query(`select b.name as bill, i.code, l.quantity, l.unit, l.waste_percent, l.how_taken, o.operation_number from erp_bill_of_materials_line l
      join erp_bill_of_materials b on b.id = l.bill join erp_item i on i.id = l.item left join erp_bill_of_materials_operation o on o.id = l.operation order by b.name, l.line_number`);
    expect(lines.map((line: any) => [line.bill, line.code, Number(line.quantity), line.unit, Number(line.waste_percent), line.how_taken, line.operation_number && Number(line.operation_number)])).toEqual([
      ['PANEL · 1', 'BOARD', 1, UNITS.piece, 5, 'when_reported', 20],
      ['PANEL · 1', 'OIL', 0.1, UNITS.litre, 0, 'by_hand', null],
      ['TOP · 1', 'BOARD', 2, UNITS.piece, 0, null, 10], // the first *Saw* is of the other bill
    ]);
  });

  it('an issue adds a material to a released order', async () => {
    await room.receive('MAIN', [{ item: 'LEG', quantity: 100 }, { item: 'OIL', quantity: 5 }]);
    const order = await released('DESK', 2, { LEG: 4 });
    const issue = await room.create('fetchesMaterials', 'erp_material_issue', { work_order: order.id, warehouse: room.idOf('MAIN') });
    await room.create('fetchesMaterials', 'erp_material_issue_line', { material_issue: issue.id, item: room.idOf('OIL'), quantity: 0.5 });
    const posted = await room.press('erp_material_issue', 'probe_post_issue', issue.id, 'fetchesMaterials');
    expect(posted.ok, `${posted.code} ${posted.message}`).toBe(true);
    const added = (await room.rows('erp_work_order_material', { work_order: order.id })).find(({ item }) => item === room.idOf('OIL'))!;
    expect([Number(added.line_number), added.how_taken, Number(added.issued_quantity), Number(added.required_quantity)]).toEqual([2, 'by_hand', 0.5, 0]);
    // By a person it is still refused.
    expect(await room.call('production', 'POST', '/data/erp_work_order_material', { work_order: order.id, item: room.idOf('OIL'), base_quantity: 1 })).toMatchObject({ ok: false, status: 409 });
    await room.addsUp();
  });

  it('what a write that changes nothing leaves behind', async () => {
    const order = await released('DESK', 2, { LEG: 4 });
    const state = async () => {
      const [{ updated_at, updated_by }] = await room.rows('erp_work_order', { id: order.id });
      const count = async (table: string) => (await room.app.database.query<{ n: string }>(`select count(*) as n from ${table} where record_id = '${order.id}'`))[0].n;
      const history = await room.call('production', 'GET', `/data/erp_work_order/${order.id}/history`);
      return { updated_at: new Date(updated_at).toISOString(), updated_by, audit: await count('sys_audit_log'), activity: await count('sys_activity'), history: JSON.stringify(history.data ?? history.message).length };
    };
    const before = await state();
    expect(await room.press('erp_work_order', 'probe_take', order.id, 'production')).toMatchObject({ ok: true });
    await new Promise((done) => setTimeout(done, 1_500)); // the audit log is written behind
    const after = await state();
    console.table({ before, after });
    const entries = await room.app.database.query(`select * from sys_audit_log where record_id = '${order.id}' order by created_at desc limit 2`);
    console.log(JSON.stringify(entries).slice(0, 1_500));
  });

  it('a report writes the hourly rate for somebody who cannot read it', async () => {
    const order = await released('DESK', 2, { LEG: 4 });
    const answer = await room.press('erp_work_order_operation', 'probe_report', order.step, 'shopFloor', { good_quantity: 1 });
    expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    const [cost] = await room.rows('erp_production_report_cost', { report: answer.data.id });
    expect(Number(cost.hourly_rate)).toBe(36);
    const seen: Record<string, number> = {};
    for (const role of ['shopFloor', 'production', 'seesCosts', 'manager'] as const) seen[role] = (await room.call(role, 'GET', `/data/erp_production_report_cost/${cost.id}`)).status;
    expect(seen).toEqual({ shopFloor: 403, production: 403, seesCosts: 200, manager: 200 });
    expect(await room.call('manager', 'PATCH', `/data/erp_production_report_cost/${cost.id}`, { hourly_rate: 1 })).toMatchObject({ ok: false });
    expect(await room.call('shopFloor', 'POST', '/data/erp_production_report_cost', { report: answer.data.id, hourly_rate: 1 })).toMatchObject({ ok: false, status: 403 });
    // Nor does what the button answered, or the report, say it.
    expect(JSON.stringify([answer.data, (await room.call('shopFloor', 'GET', `/data/erp_production_report/${answer.data.id}`)).data])).not.toMatch(/hourly|36/);
    await room.workAddsUp();
  });

  it('a unique key without a value stops nobody, and one with a value everybody else', async () => {
    const DESK = room.idOf('DESK');
    const bill = (n: number, active_key: string | null) => room.app.database.query(
      `insert into erp_bill_of_materials (id, organization_id, item, version, status, active_key, makes) select 'key-${n}', organization_id, '${DESK}', ${100 + n}, 'draft', ${active_key ? `'${active_key}'` : 'null'}, 1 from erp_warehouse limit 1`,
    ).then(() => 'saved', (error) => error.code);
    expect(await Promise.all([1, 2, 3, 4, 5].map((n) => bill(n, null)))).toEqual(Array(5).fill('saved'));
    expect((await Promise.all([11, 12, 13, 14, 15].map((n) => bill(n, DESK)))).sort()).toEqual(['23505', '23505', '23505', '23505', 'saved']);
    const order = await released('DESK', 2, { LEG: 4 });
    for (let n = 0; n < 2; n++) await room.create('shopFloor', 'erp_production_report', { work_order: order.id, operation: order.step, good_quantity: 1, report_date: day() });
    expect(await room.rows('erp_production_report', { operation: order.step })).toHaveLength(2);
  });
});
