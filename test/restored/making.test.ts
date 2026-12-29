import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BILL_OF_DESK, openWorkshop } from '../making/workshop';
import { UNITS } from '../fixtures/stock-company';
import { ownerOf } from './bin';

const back = { ok: true };
const refused = (message: string) => ({ ok: false, status: expect.toBeOneOf([400, 409]), message: expect.stringContaining(message) });
const [BILL, MATERIAL, OPERATION] = ['erp_bill_of_materials', 'erp_work_order_material', 'erp_work_order_operation'];

/** Rule 25a of docs/stages/01/design.md, for what is made. */
describe('Bills of materials, work orders and requests come back from the recycle bin', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  let owner: Awaited<ReturnType<typeof ownerOf>>;
  beforeAll(async () => {
    room = await openWorkshop();
    owner = await ownerOf(room);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  const write = (object: string, values: Record<string, unknown>) => room.stack.kernel.getService<any>('objectql').update(object, values, { context: { isSystem: true } });
  const planOf = async (active = true) => (await room.stack.seed('erp_inspection_plan', [{ name: 'Look', active, responsible: (await room.rows('sys_user', { email: 'manager@example.com' }))[0].id }]))[0].id as string;

  it('a draft bill has the code that its item has by now', async () => {
    const { id, lines } = await room.draftBill(BILL_OF_DESK);
    await owner.remove(BILL, id);
    await owner.change('erp_item', room.idOf('DESK'), { code: 'TABLE' });
    expect(await owner.restore(BILL, id)).toMatchObject(back);
    expect(await owner.one(BILL, id)).toMatchObject({ item_code: 'TABLE', version: 1 });
    expect(await room.rows(`${BILL}_line`, { bill: id })).toHaveLength(lines.length);
    await owner.change('erp_item', room.idOf('DESK'), { code: 'DESK' });
    expect(await room.press(BILL, 'erp_activate_bill', id, 'production')).toMatchObject(back);
  });

  it('a line of a bill whose material is the product by now stays away, and so does an operation with an inactive plan', async () => {
    const { id, lines, operations } = await room.draftBill(BILL_OF_DESK);
    await owner.remove(`${BILL}_line`, lines[0]);
    await owner.change(BILL, id, { item: room.idOf('TOP') });
    expect(await owner.restore(`${BILL}_line`, lines[0])).toMatchObject(refused('TOP'));
    await owner.change(BILL, id, { item: room.idOf('DESK') });
    expect(await owner.restore(`${BILL}_line`, lines[0])).toMatchObject(back);

    await write(`${BILL}_operation`, { id: operations[20], plan: await planOf(false) });
    await owner.remove(`${BILL}_operation`, operations[20]);
    expect(await owner.restore(`${BILL}_operation`, operations[20])).toMatchObject(refused('Look'));
  });

  it('a material and an operation are planned for the quantity that the order has by now', async () => {
    const bill = await room.draftBill(BILL_OF_DESK);
    expect(await room.press(BILL, 'erp_activate_bill', bill.id, 'production')).toMatchObject(back);
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    const [legs] = await room.rows(MATERIAL, { work_order: id, item: room.idOf('LEG') });
    const [assemble] = await room.rows(OPERATION, { work_order: id, operation_number: 10 });
    expect([Number(legs.planned_quantity), Number(assemble.planned_minutes)]).toEqual([40, 125]);
    await owner.remove(MATERIAL, legs.id);
    await owner.remove(OPERATION, assemble.id);
    await owner.change('erp_work_order', id, { quantity: 20, due_on: '2031-05-06' });
    expect(await owner.restore(OPERATION, assemble.id)).toMatchObject(back);
    expect(await owner.restore(MATERIAL, legs.id)).toMatchObject(back);
    const [material, operation] = [await owner.one(MATERIAL, legs.id), await owner.one(OPERATION, assemble.id)];
    expect([Number(material.planned_quantity), Number(operation.planned_minutes), String(operation.due_on).slice(0, 10)]).toEqual([80, 245, '2031-05-06']);
    expect(material.line_number).toBe(legs.line_number);
    await room.workAddsUp();

    // The whole order, as it was.
    await owner.remove('erp_work_order', id);
    expect(await owner.restore('erp_work_order', id)).toMatchObject(back);
    expect([(await room.rows(MATERIAL, { work_order: id })).length, (await room.rows(OPERATION, { work_order: id })).length]).toEqual([4, 2]);
    expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject(back);
    await room.workAddsUp();
  });

  it('an order that was released and is a draft again needs what comes back as if it were entered now', async () => {
    const bill = await room.draftBill(BILL_OF_DESK);
    await room.press(BILL, 'erp_activate_bill', bill.id, 'production');
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 10 });
    expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject(back);
    expect(await room.press('erp_work_order', 'erp_reopen_work_order', id, 'production')).toMatchObject(back);
    const [legs] = await room.rows(MATERIAL, { work_order: id, item: room.idOf('LEG') });
    const [assemble] = await room.rows(OPERATION, { work_order: id, operation_number: 10 });
    await owner.remove(MATERIAL, legs.id);
    await owner.remove(OPERATION, assemble.id);
    await owner.change('erp_work_order', id, { quantity: 20 });
    expect(await owner.restore(MATERIAL, legs.id)).toMatchObject(back);
    expect(await owner.restore(OPERATION, assemble.id)).toMatchObject(back);
    expect((await owner.one('erp_work_order', id)).changed_since_release).toBe(true);
    expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject(back);
    expect(Number((await owner.one(MATERIAL, legs.id)).still_needed_quantity)).toBe(80);
    await room.workAddsUp();
  });

  it('a line of a movement and of a request in a unit that the item has lost stays away', async () => {
    const request = await owner.enter('erp_purchase_request', {});
    const asked = await owner.enter('erp_purchase_request_line', { purchase_request: request, item: room.idOf('SCREW'), quantity: 1, unit: UNITS.box });
    const movement = await owner.enter('erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') });
    const moved = await owner.enter('erp_stock_movement_line', { stock_movement: movement, item: room.idOf('SCREW'), quantity: 1, unit: UNITS.box });
    await owner.remove('erp_purchase_request_line', asked);
    await owner.remove('erp_stock_movement_line', moved);
    const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
    await owner.remove('erp_item_unit', box.id);
    expect(await owner.restore('erp_purchase_request_line', asked)).toMatchObject(refused('SCREW'));
    expect(await owner.restore('erp_stock_movement_line', moved)).toMatchObject(refused('SCREW'));
    expect(await owner.restore('erp_item_unit', box.id)).toMatchObject(back);
    expect(await owner.restore('erp_purchase_request_line', asked)).toMatchObject(back);
    expect(await owner.restore('erp_stock_movement_line', moved)).toMatchObject(back);
  });

  it('a line of a movement whose item is a service by now stays away', async () => {
    const item = await owner.enter('erp_item', { code: 'HELP', name: 'Help', base_unit: UNITS.piece, decimals: 0 });
    const movement = await owner.enter('erp_stock_movement', { movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN') });
    const line = await owner.enter('erp_stock_movement_line', { stock_movement: movement, item, quantity: 1 });
    await owner.remove('erp_stock_movement_line', line);
    await owner.change('erp_item', item, { kind: 'service' });
    expect(await owner.restore('erp_stock_movement_line', line)).toMatchObject(refused('HELP'));
    await owner.change('erp_item', item, { kind: 'stock' });
    expect(await owner.restore('erp_stock_movement_line', line)).toMatchObject(back);
  });
});
