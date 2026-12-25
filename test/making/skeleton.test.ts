import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { BILL_OF_DESK, openWorkshop } from './workshop';

/** What stands before any rule of stage 4 is written: bills and work orders can be entered, numbers and codes are kept, and what is closed stays closed. */
describe('Bills of materials, work orders, issues and reports', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  beforeAll(async () => {
    room = await openWorkshop();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
  });
  const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0] as Record<string, any>;
  /** As an action of a later card leaves a record behind. */
  const write = (object: string, values: Record<string, unknown>) => room.stack.kernel.getService<any>('objectql').update(object, values, { context: { isSystem: true } });
  const row = async (object: string, id: string) => (await room.rows(object, { id }))[0];

  it('somebody who holds Production only enters a bill of materials and a work order', async () => {
    const bill = await room.draftBill(BILL_OF_DESK);
    const [desk] = await room.rows('erp_bill_of_materials', { id: bill.id });
    expect(desk).toMatchObject({ status: 'draft', item_code: 'DESK', base_unit: UNITS.piece });
    expect((await room.call('production', 'GET', `/data/erp_bill_of_materials/${bill.id}`)).data.record.name).toBe('DESK · 1');
    const lines = (await room.rows('erp_bill_of_materials_line', { bill: bill.id })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ line_number, item, quantity, unit, base_unit }) => [line_number, room.codeOf(item), Number(quantity), unit, base_unit])).toEqual([
      [1, 'TOP', 1, UNITS.piece, UNITS.piece],
      [2, 'LEG', 4, UNITS.piece, UNITS.piece],
      [3, 'SCREW', 16, UNITS.piece, UNITS.piece],
      [4, 'GLUE', 0.05, UNITS.kilogram, UNITS.kilogram],
    ]);
    // A material may name the operation that uses it.
    expect(await room.call('production', 'PATCH', `/data/erp_bill_of_materials_line/${bill.lines[3]}`, { operation: bill.operations[20] })).toMatchObject({ ok: true });
    await write('erp_bill_of_materials', { id: bill.id, status: 'active' });

    // Without the bill: its materials and operations are entered here by hand (test/making/work-orders has the copying).
    const order = await room.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
    expect(order.number).toMatch(/^WO-\d{6}$/);
    const [assemble] = await Promise.all([[10, 'Assemble'], [20, 'Check']].map(([operation_number, name]) =>
      room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number, name, reported: true })));
    const material = await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf('LEG'), base_quantity: 4, operation: assemble.id });
    expect(material).toMatchObject({ line_number: 1, base_unit: UNITS.piece, warehouse: room.idOf('MAIN') });
    expect(await row('erp_work_order_operation', assemble.id)).toMatchObject({ product: room.idOf('DESK'), base_unit: UNITS.piece });
    expect(await row('erp_work_order', order.id)).toMatchObject({ status: 'draft', base_unit: UNITS.piece });
  });

  // The hooks pass by what demo data brings with its state, and tell it by fields that a person cannot write.
  it('a person who sends what only demo data brings is checked all the same', async () => {
    const bill = await room.draftBill(BILL_OF_DESK);
    expect(await room.press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production')).toMatchObject({ ok: true });
    const order = await room.create('production', 'erp_work_order', { product: room.idOf('DESK'), quantity: 10, base_unit: UNITS.kilogram, last_line_number: 9 });
    expect(await row('erp_work_order', order.id)).toMatchObject({ base_unit: UNITS.piece, last_line_number: 4 });
    expect(await room.rows('erp_work_order_material', { work_order: order.id })).toHaveLength(4);
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order.id });
    const never = { ok: false, message: `${order.order_number} has not been released yet. Release it first.` };
    expect(await room.call('fetchesMaterials', 'POST', '/data/erp_material_issue', { work_order: order.id, warehouse: room.idOf('MAIN'), posted_at: new Date().toISOString() })).toMatchObject(never);
    expect(await room.call('shopFloor', 'POST', '/data/erp_production_report', { work_order: order.id, operation: operation.id, good_quantity: 1, product: room.idOf('DESK') })).toMatchObject(never);
  });

  it('whoever fetches materials enters an issue, and whoever makes something a report', async () => {
    const order = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    const operation = await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble', reported: true });
    const material = await room.create('production', 'erp_work_order_material', { work_order: order.id, item: room.idOf('SCREW'), base_quantity: 16 });
    await write('erp_work_order', { id: order.id, status: 'released' });

    const issue = await room.create('fetchesMaterials', 'erp_material_issue', { work_order: order.id, warehouse: room.idOf('MAIN') });
    expect(issue).toMatchObject({ kind: 'issue', status: 'draft', issue_number: expect.stringMatching(/^MI-\d{6}$/) });
    // The item comes from the material, and a line may name an item only.
    expect(await room.create('fetchesMaterials', 'erp_material_issue_line', { material_issue: issue.id, material: material.id, quantity: 1, unit: UNITS.box }))
      .toMatchObject({ line_number: 1, item: room.idOf('SCREW'), unit: UNITS.box, base_unit: UNITS.piece });
    expect(await room.create('fetchesMaterials', 'erp_material_issue_line', { material_issue: issue.id, item: room.idOf('OIL'), quantity: 0.5 }))
      .toMatchObject({ line_number: 2, unit: UNITS.litre, base_unit: UNITS.litre });

    const [{ id: person }] = await room.rows('sys_user', { email: 'shopfloor@example.com' });
    expect(await room.create('shopFloor', 'erp_production_report', { work_order: order.id, operation: operation.id, good_quantity: 2 })).toMatchObject({
      report_number: expect.stringMatching(/^RP-\d{6}$/), status: 'draft', person, product: room.idOf('DESK'), base_unit: UNITS.piece,
    });
  });

  it.each(['active', 'retired'])('a bill that is %s cannot be changed, nor its lines and operations', async (status) => {
    const { id, lines, operations } = await room.draftBill(BILL_OF_DESK);
    await write('erp_bill_of_materials', { id, status });
    const refused = [
      await room.call('production', 'PATCH', `/data/erp_bill_of_materials/${id}`, { note: 'Later' }),
      await room.call('production', 'DELETE', `/data/erp_bill_of_materials/${id}`),
      await room.call('production', 'PATCH', `/data/erp_bill_of_materials_line/${lines[0]}`, { quantity: 2 }),
      await room.call('production', 'POST', '/data/erp_bill_of_materials_line', { bill: id, item: room.idOf('OIL'), quantity: 1 }),
      await room.call('production', 'DELETE', `/data/erp_bill_of_materials_operation/${operations[10]}`),
    ];
    expect(refused.map(({ ok, status: answered }) => [ok, answered])).toEqual(refused.map(() => [false, 409]));
  });

  it.each(['released', 'finished', 'cancelled'])('a work order that is %s cannot be changed, nor its materials and operations', async (status) => {
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    const material = await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf('LEG'), base_quantity: 4 });
    const operation = await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Assemble' });
    await write('erp_work_order', { id, status });
    const refused = [
      await room.call('production', 'PATCH', `/data/erp_work_order/${id}`, { note: 'Later' }),
      await room.call('production', 'DELETE', `/data/erp_work_order/${id}`),
      await room.call('production', 'PATCH', `/data/erp_work_order_material/${material.id}`, { base_quantity: 5 }),
      await room.call('production', 'POST', '/data/erp_work_order_material', { work_order: id, item: room.idOf('OIL'), base_quantity: 1 }),
      await room.call('production', 'DELETE', `/data/erp_work_order_operation/${operation.id}`),
    ];
    expect(refused.map(({ ok, status: answered }) => [ok, answered])).toEqual(refused.map(() => [false, 409]));
  });

  it('a work order that was released once is not deleted, and one that never was is', async () => {
    const { id, number } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    await write('erp_work_order', { id, first_released_at: new Date().toISOString() });
    expect(await room.call('production', 'DELETE', `/data/erp_work_order/${id}`)).toMatchObject({
      ok: false, status: 409, message: `${number} has been released before, so it is not deleted. Cancel it, or finish it if something has been posted for it.`,
    });
    const other = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    expect(await room.call('production', 'DELETE', `/data/erp_work_order/${other.id}`)).toMatchObject({ ok: true });
  });

  it.each([
    { object: 'erp_bill_of_materials_line', field: 'quantity', by: 'production', called: 'bill of materials', column: 'Bill of Materials' },
    { object: 'erp_bill_of_materials_operation', field: 'operation_number', by: 'production', called: 'bill of materials', column: 'Bill of Materials' },
    { object: 'erp_work_order_material', field: 'base_quantity', by: 'production', called: 'work order', column: 'Work Order' },
    { object: 'erp_work_order_operation', field: 'operation_number', by: 'production', called: 'work order', column: 'Work Order' },
    { object: 'erp_material_issue_line', field: 'quantity', by: 'fetchesMaterials', called: 'issue or return', column: 'Issue or Return' },
  ] as const)('$object: a line without its document says so, before anything else that is missing, also in an import', async ({ object, field, by, called, column }) => {
    const message = `This line has no ${called}. If you import a file, its column ${column} is empty in this row, or the columns were not matched: assign them before you start the import.`;
    for (const line of [{ [field]: 1 }, {}]) expect(await room.call(by, 'POST', `/data/${object}`, line)).toMatchObject({ status: 400, message });
    const { data } = await room.call(by, 'POST', `/data/${object}/import`, { format: 'csv', csv: `${field}\n1\n2\n` });
    expect(data).toMatchObject({ created: 0, results: [{ row: 1, ok: false, error: message }, { row: 2, ok: false, error: message }] });
  });

  it('a material stays on its document', async () => {
    const [first, second] = [await room.draftBill({ item: 'DESK', lines: [{ item: 'LEG', quantity: 4 }] }), await room.draftBill({ item: 'TOP', lines: [] })];
    expect(await room.call('production', 'PATCH', `/data/erp_bill_of_materials_line/${first.lines[0]}`, { bill: second.id })).toMatchObject({
      ok: false, status: 409, message: 'This does not move to another bill of materials. Delete it here and add it there.',
    });
    expect((await row('erp_bill_of_materials_line', first.lines[0])).bill).toBe(first.id);
  });

  it("nobody writes what the program counts or keeps, neither on a new record nor later", async () => {
    const mine = new Date(0).toISOString();
    const order = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    const operation = await room.create('production', 'erp_work_order_operation', { work_order: order.id, operation_number: 10, name: 'Assemble', reported: true });
    // Reports are entered for an order that has been released (rule 110).
    await write('erp_work_order', { id: order.id, first_released_at: mine });
    const nine = (...names: string[]) => Object.fromEntries(names.map((name) => [name, 9]));
    const cases: [object: string, values: Record<string, unknown>, forbidden: Record<string, unknown>][] = [
      ['erp_bill_of_materials', { item: room.idOf('DESK') }, { status: 'active', active_key: 'mine', item_code: 'MINE', base_unit: 'KGM' }],
      ['erp_work_order', { product: room.idOf('DESK'), quantity: 5 }, { status: 'released', first_released_at: mine, reopened_at: mine, finished_on: '2020-01-01', ...nine('revision', 'to_make_quantity', 'made_quantity', 'open_quantity', 'bill_makes', 'reserve_days_ahead') }],
      [
        'erp_work_order_material', { work_order: order.id, item: room.idOf('LEG'), base_quantity: 4 },
        { released: true, line_number: 99, ...nine(...['planned', 'required', 'issued', 'returned', 'taken', 'used', 'owed', 'still_needed', 'more_than_planned'].map((name) => `${name}_quantity`)) },
      ],
      [
        'erp_work_order_operation', { work_order: order.id, operation_number: 20, name: 'Check' },
        { released: true, product: room.idOf('OIL'), ...nine('good_quantity', 'scrapped_quantity', 'minutes_reported', 'ready_quantity', 'left_to_do_quantity', 'planned_minutes') },
      ],
      ['erp_material_issue', { work_order: order.id, warehouse: room.idOf('MAIN') }, { status: 'posted', posted_at: mine }],
      ['erp_production_report', { work_order: order.id, operation: operation.id, good_quantity: 1 }, { status: 'posted', posted_at: mine, started_at: mine, started_key: 'mine', product: room.idOf('OIL') }],
    ];
    for (const [object, values, forbidden] of cases) {
      const { id } = await room.create('production', object, values);
      const kept = async (of: string) => {
        const record = await row(object, of);
        // Another line has another number: that it is not the one sent along is enough.
        return Object.fromEntries(Object.keys(forbidden).map((field) => [field, field === 'line_number' ? record[field] === forbidden[field] : record[field]]));
      };
      const before = await kept(id);
      await room.call('production', 'PATCH', `/data/${object}/${id}`, forbidden);
      expect(await kept(id), `${object}, edited`).toEqual(before);
      // Refused or taken without them: never kept.
      const made = await room.call('production', 'POST', `/data/${object}`, { ...values, ...(object === 'erp_work_order_operation' ? { operation_number: 30 } : {}), ...forbidden });
      if (made.ok) expect(await kept((made.data.record ?? made.data).id), `${object}, created`).toEqual(before);
    }
  });

  it('a draft report is changed by whoever entered it, and by Production', async () => {
    const { id: work_order } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    const operation = await room.create('production', 'erp_work_order_operation', { work_order, operation_number: 10, name: 'Assemble', reported: true });
    await write('erp_work_order', { id: work_order, first_released_at: new Date(0).toISOString() });
    const enter = async (by: 'production' | 'shopFloor') => (await room.create(by, 'erp_production_report', { work_order, operation: operation.id, good_quantity: 1 })).id;
    const change = async (by: 'production' | 'shopFloor', id: string) => (await room.call(by, 'PATCH', `/data/erp_production_report/${id}`, { good_quantity: 2 })).ok;
    const [mine, theirs] = [await enter('shopFloor'), await enter('production')];
    expect([await change('shopFloor', mine), await change('shopFloor', theirs), await change('production', mine)]).toEqual([true, false, true]);
    expect((await room.call('shopFloor', 'DELETE', `/data/erp_production_report/${theirs}`)).ok).toBe(false);
    expect((await room.call('production', 'DELETE', `/data/erp_production_report/${mine}`)).ok).toBe(true);
  });

  it("an item's new code reaches its bills of materials, the activated ones too", async () => {
    const versions = [await seed('erp_bill_of_materials', { item: room.idOf('DESK'), version: 1 }), await seed('erp_bill_of_materials', { item: room.idOf('DESK'), version: 2 })];
    const other = await seed('erp_bill_of_materials', { item: room.idOf('TOP'), version: 1 });
    await write('erp_bill_of_materials', { id: versions[0].id, status: 'active' });
    const codes = async () => Promise.all([...versions, other].map(async ({ id }) => (await row('erp_bill_of_materials', id)).name));
    expect(await codes()).toEqual(['DESK · 1', 'DESK · 2', 'TOP · 1']);
    const rename = (code: string) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { code });
    expect(await rename('WRITING DESK')).toMatchObject({ ok: true });
    expect(await codes()).toEqual(['WRITING DESK · 1', 'WRITING DESK · 2', 'TOP · 1']);
    expect((await row('erp_bill_of_materials', versions[0].id)).status).toBe('active');
    expect(await rename('DESK')).toMatchObject({ ok: true });
  });

  it('an item and a warehouse that production names cannot be deleted', async () => {
    const item = await room.create('masterData', 'erp_item', { code: 'SHELF', name: 'Shelf', base_unit: UNITS.piece, decimals: 0 });
    const warehouse = await room.create('masterData', 'erp_warehouse', { code: 'YARD', name: 'Yard', keeper: (await room.rows('erp_warehouse'))[0].keeper });
    await room.create('production', 'erp_work_order', { product: item.id, quantity: 1, product_warehouse: warehouse.id });
    for (const path of [`erp_item/${item.id}`, `erp_warehouse/${warehouse.id}`]) expect(await room.call('masterData', 'DELETE', `/data/${path}`), path).toMatchObject({ ok: false });
    await room.empty();
    for (const path of [`erp_item/${item.id}`, `erp_warehouse/${warehouse.id}`]) expect(await room.call('masterData', 'DELETE', `/data/${path}`), path).toMatchObject({ ok: true });
  });

  it('two versions of one item have two numbers, and only one of them is active', async () => {
    const DESK = room.idOf('DESK');
    await seed('erp_bill_of_materials', { item: DESK, version: 1, status: 'active', active_key: DESK });
    await expect(room.stack.kernel.getService<any>('objectql').insert('erp_bill_of_materials', { item: DESK, version: 1 }, { context: { isSystem: true } })).rejects.toThrow();
    const second = await seed('erp_bill_of_materials', { item: DESK, version: 2 });
    await expect(write('erp_bill_of_materials', { id: second.id, active_key: DESK })).rejects.toThrow();
    // Without a value the key stops nobody.
    await seed('erp_bill_of_materials', { item: DESK, version: 3 });
    expect(await room.rows('erp_bill_of_materials', { item: DESK })).toHaveLength(3);
  });
});
