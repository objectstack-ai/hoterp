import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openInspecting, type Inspectingroom } from './acts';

/** docs/stages/06-quality/examples.md, the examples of rules 201 to 209 that need no hold to be decided and no batch to be blocked. */
describe('Inspecting what comes in', () => {
  let room: Inspectingroom;
  beforeAll(async () => {
    room = await openInspecting();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.waitsAddUp();
    await room.ordersAddUp();
  });

  const issue = (quantity: number, others: Record<string, unknown> = {}, by: 'clerk' | 'manager' = 'clerk') =>
    room.move({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'PANEL', quantity }], ...others }, by);
  const stock = async (item = 'PANEL', batch?: string) => {
    const { on_hand, waiting, held, usable } = await room.at(item, 'MAIN', batch);
    return [on_hand, waiting, held, usable];
  };
  /** The one inspection that is there. */
  const only = async () => {
    const [inspection, ...others] = await room.inspections();
    expect(others).toEqual([]);
    return inspection;
  };

  it('EX-06-101 the whole way', async () => {
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', supplier: room.idOf('BOARDMILL'), lines: [{ item: 'PANEL', quantity: 100 }] });
    expect(await room.post(receipt.id)).toMatchObject({ ok: true, data: { outcome: 'to_inspect', to_inspect: 1 } });
    expect(await stock()).toEqual([100, 100, 0, 0]);
    const { id, ...inspection } = await only();
    expect(inspection).toMatchObject({
      status: 'open', kind: 'received', quantity: 100, supplier: 'BOARDMILL', plan: room.idOf('PLAN_PANEL'), look_at_quantity: null, source_object: 'erp_stock_movement',
      source_record: receipt.id, source_line: receipt.lines[0], source_line_number: 1, source_document_number: receipt.number,
    });
    expect(await room.start(id)).toMatchObject({ ok: true });
    expect(await room.one(id)).toMatchObject({ status: 'in_progress', look_at_quantity: 10, inspector: (await room.rows('sys_user', { email: 'inspector@example.com' }))[0].id });
    const rows = await room.checksOf('erp_inspection', id);
    expect(rows.map(({ position, what, piece, lowest, highest, unit }) => [position, what, piece ?? null, lowest ?? null, highest ?? null, unit ?? null])).toEqual([
      [0, 'Surface', null, null, null, null], [1, 'Thickness', 1, 17.8, 18.2, 'mm'], [2, 'Thickness', 2, 17.8, 18.2, 'mm'], [3, 'Thickness', 3, 17.8, 18.2, 'mm'],
    ]);
    const { hold } = await room.finished(id, 8);
    expect(await stock()).toEqual([100, 0, 8, 92]);
    expect(await room.one(id)).toMatchObject({ status: 'done', accepted_quantity: 92, rejected_quantity: 8, not_ok_quantity: 8, finished_at: expect.anything() });
    expect(await room.holdOf(id)).toMatchObject({
      hold_number: hold, kind: 'goods', status: 'open', quantity: 8, left_quantity: 8, not_ok_quantity: 8, reason: 'material', supplier: room.idOf('BOARDMILL'), source_record: receipt.id,
      source_document_number: receipt.number, responsible: room.people.Ana,
    });
    expect(await issue(93)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(await issue(92)).toMatchObject({ ok: true });
    expect(await stock()).toEqual([8, 0, 8, 0]);
    expect(await room.quantities()).toEqual([100, -92]);
  });

  it('EX-06-102 what is inspected', async () => {
    await room.receipt('LEG', 5);
    await room.receipt('PANEL', 5);
    await room.receipt('PANEL', 5, { supplier: room.idOf('QUICKBOARDS') });
    await room.receipt('PANEL', 5, { supplier: null });
    await room.holds('PANEL', 5);
    await room.receipt('PANEL', 5, { reason: 'brought_back', supplier: null });
    expect((await room.inspections()).map(({ item, supplier, quantity }) => [item, supplier, quantity])).toEqual([['PANEL', 'BOARDMILL', 5], ['PANEL', null, 5]]);
    expect(await stock()).toEqual([25, 10, 0, 15]);
    expect(await stock('LEG')).toEqual([5, 0, 0, 5]);
  });

  it('EX-06-103 a receipt with three lines', async () => {
    const answer = await room.move({
      type: 'receipt', to: 'MAIN', supplier: room.idOf('BOARDMILL'), lines: [{ item: 'PANEL', quantity: 40 }, { item: 'LEG', quantity: 60 }, { item: 'PANEL', quantity: 10 }],
    });
    expect(answer).toMatchObject({ ok: true, data: { outcome: 'to_inspect', to_inspect: 2 } });
    expect((await room.inspections()).map(({ quantity, source_line_number }) => [quantity, source_line_number])).toEqual([[40, 1], [10, 3]]);
    expect(await stock()).toEqual([50, 50, 0, 0]);
    expect(await stock('LEG')).toEqual([60, 0, 0, 60]);
  });

  it('EX-06-104 a plan given later', async () => {
    await room.holds('LEG', 30);
    const plan = async (id: string | null) =>
      expect(await room.call('qualityManager', 'PATCH', `/data/erp_item/${room.idOf('LEG')}`, { inspect_when_received: id })).toMatchObject({ ok: true });
    await plan(room.idOf('LOOK'));
    await room.receipt('LEG', 20);
    await plan(null);
    expect(await stock('LEG')).toEqual([50, 20, 0, 30]);
  });

  it('EX-06-105 nobody gets what waits', async () => {
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 1 }] });
    await room.receipt('PANEL', 100);
    const { inspection_number } = await only();
    const refused = { ok: false, code: 'NOT_ENOUGH_STOCK', message: expect.stringContaining(inspection_number) };
    expect(await issue(1)).toMatchObject(refused);
    expect(await issue(1, { reason: 'scrap' }, 'manager')).toMatchObject(refused);
    expect(await room.move({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'PANEL', quantity: 1 }] })).toMatchObject(refused);
    expect(await room.deliver(order.lines[0], 1)).toMatchObject(refused);
    expect(await stock()).toEqual([100, 100, 0, 0]);
  });

  it('EX-06-106 old stock beside new', async () => {
    await room.holds('PANEL', 30);
    await room.receipt('PANEL', 100);
    expect(await issue(31)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(await issue(30)).toMatchObject({ ok: true });
    expect(await stock()).toEqual([100, 100, 0, 0]);
  });

  it('EX-06-107 filling in batches', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.batch('GLUE', 'L2', day(10));
    await room.holds('GLUE', 10, 'L1');
    await room.receipt('GLUE', 8, { batch: 'L2' });
    const draft = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 12 }] });
    expect(await room.press('erp_stock_movement', 'erp_fill_in_batches', draft.id, 'clerk')).toMatchObject({ ok: true });
    const lines = (await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).map(({ batch, quantity }) => [room.codeOf(batch), Number(quantity)]);
    expect(lines).toEqual(expect.arrayContaining([['L1', 10], [null, 2]]));
    expect(lines).toHaveLength(2);
  });

  it('EX-06-107, and what is held is not filled in either', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.batch('GLUE', 'L2', day(10));
    await room.holds('GLUE', 10, 'L1');
    await room.receipt('GLUE', 8, { batch: 'L2' });
    await room.finished((await room.inspections())[0].id, 3);
    const draft = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 17 }] });
    expect(await room.press('erp_stock_movement', 'erp_fill_in_batches', draft.id, 'clerk')).toMatchObject({ ok: true });
    const lines = (await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).map(({ batch, quantity }) => [room.codeOf(batch), Number(quantity)]);
    expect(lines).toEqual(expect.arrayContaining([['L2', 5], ['L1', 10], [null, 2]]));
    expect(lines).toHaveLength(3);
  });

  it.each([['PANEL', 100, 10], ['PANEL', 61, 7], ['PANEL', 30, 5], ['PANEL', 3, 3], ['OIL', 12.345, 5]])('EX-06-110 how much to look at of %s %d', async (item, quantity, looked) => {
    await room.receipt(item, quantity);
    const { id } = await only();
    if (item === 'OIL') expect(await room.choose(id, 'PLAN_PANEL')).toMatchObject({ ok: true });
    expect(await room.start(id)).toMatchObject({ ok: true });
    expect(await room.one(id)).toMatchObject({ look_at_quantity: looked });
  });

  it('EX-06-111 on the limit', async () => {
    await room.receipt('PANEL', 100);
    const { id } = await only();
    await room.start(id);
    const [, row] = await room.checksOf('erp_inspection', id);
    for (const [value, result] of [[17.8, 'ok'], [18.2, 'ok'], [18.201, 'not_ok'], [17.79, 'not_ok'], [null, null]] as const) {
      expect(await room.fill(row.id, { value })).toMatchObject({ ok: true });
      expect((await room.checksOf('erp_inspection', id))[1].result ?? null, String(value)).toBe(result);
    }
  });

  it('EX-06-112 two panels', async () => {
    await room.receipt('PANEL', 2);
    const { id } = await only();
    await room.start(id);
    expect((await room.checksOf('erp_inspection', id)).map(({ what, piece }) => [what, piece ?? null])).toEqual([['Surface', null], ['Thickness', 1], ['Thickness', 2]]);
    expect(await room.one(id)).toMatchObject({ look_at_quantity: 2 });
  });

  it('EX-06-113 a row without an answer', async () => {
    await room.receipt('PANEL', 100);
    const { id, inspection_number } = await only();
    await room.start(id);
    const [surface, first, second] = await room.checksOf('erp_inspection', id);
    await room.fill(surface.id, { result: 'ok' });
    for (const { id: row } of [first, second]) await room.fill(row, { value: 18 });
    expect(await room.finish(id)).toMatchObject({ ok: false, code: 'INSPECTION_INCOMPLETE', message: 'Enter a result for Thickness 3.' });
    expect(await room.one(id)).toMatchObject({ status: 'in_progress', inspection_number });
    // Unless everything is rejected.
    expect(await room.finish(id, { rejected: 100, reason: 'material' })).toMatchObject({ ok: true });
    expect(await stock()).toEqual([100, 0, 100, 0]);
  });

  it('EX-06-114 not OK, and still wanted (up to the decision)', async () => {
    await room.receipt('PANEL', 100);
    const { id } = await only();
    await room.start(id);
    await room.fillAll(id);
    const [surface] = await room.checksOf('erp_inspection', id);
    await room.fill(surface.id, { result: 'not_ok', note: 'light scratches' });
    expect(await room.finish(id)).toMatchObject({ ok: false, code: 'INSPECTION_INCOMPLETE', message: expect.stringContaining('Enter how much is rejected, because Surface is not OK.') });
    expect(await room.finish(id, { rejected: 100, reason: 'material' })).toMatchObject({ ok: true });
    expect(await stock()).toEqual([100, 0, 100, 0]);
  });

  it('EX-06-115 all OK, and two broken', async () => {
    await room.receipt('PANEL', 100);
    const { id } = await only();
    await room.start(id);
    await room.fillAll(id);
    expect(await room.finish(id, { rejected: 2 })).toMatchObject({ ok: false, code: 'INSPECTION_INCOMPLETE', message: 'Choose the reason why goods are rejected.' });
    expect(await room.finish(id, { rejected: 2, reason: 'damaged_on_the_way' })).toMatchObject({ ok: true });
    expect(await stock()).toEqual([100, 0, 2, 98]);
  });

  it('EX-06-117 twenty for today', async () => {
    await room.receipt('PANEL', 100);
    const { id, inspection_number } = await only();
    const split = await room.split(id, 20);
    expect(split).toMatchObject({ ok: true });
    const [first, second] = await room.inspections();
    expect(second).toMatchObject({ id: split.data.id, inspection_number: split.data.inspection });
    const { source_line, source_record, source_document_number, plan, kind, supplier, warehouse, unit } = first;
    expect([first.quantity, second]).toEqual([80, expect.objectContaining({ quantity: 20, status: 'open', source_line, source_record, source_document_number, plan, kind, supplier, warehouse, unit })]);
    await room.finished(second.id);
    expect(await room.split(id, 80)).toMatchObject({ ok: false, code: 'QUANTITY_NOT_POSSIBLE', message: `Enter less than 80 PANEL-18: that is all of ${inspection_number}, and a part is to stay on it.` });
    expect(await room.start(id)).toMatchObject({ ok: true });
    expect(await room.split(id, 10)).toMatchObject({ ok: false, code: 'INSPECTION_STARTED', message: `${inspection_number} is already in progress, so it is not split any more.` });
    expect(await stock()).toEqual([100, 80, 0, 20]);
  });

  it('EX-06-118 a plan that changes', async () => {
    await room.receipt('PANEL', 100);
    const { id } = await only();
    const [, thickness] = await room.checksOf('erp_inspection_plan', room.idOf('PLAN_PANEL'));
    const highest = async (value: number) => expect(await room.call('qualityManager', 'PATCH', `/data/erp_inspection_plan_check/${thickness.id}`, { highest: value })).toMatchObject({ ok: true });
    await highest(18.3);
    await room.start(id);
    await highest(18.2);
    const [, row] = await room.checksOf('erp_inspection', id);
    expect(await room.fill(row.id, { value: 18.25 })).toMatchObject({ ok: true });
    expect((await room.checksOf('erp_inspection', id))[1]).toMatchObject({ result: 'ok' });
  });

  it('EX-06-120 accept several', async () => {
    await room.batch('GLUE', 'L1');
    await room.receipt('GLUE', 5, { batch: 'L1' });
    await room.receipt('OIL', 5);
    await room.receipt('PANEL', 5);
    const inspections = await room.inspections();
    const answer = await room.accept(inspections.map(({ id }) => id));
    expect(answer).toMatchObject({ ok: true, data: { outcome: 'left_alone', accepted: 2, left: 0, left_alone: inspections[2].inspection_number } });
    expect((await room.inspections()).map(({ status }) => status)).toEqual(['done', 'done', 'open']);
    expect([await stock('GLUE', 'L1'), await stock('OIL'), await stock()]).toEqual([[5, 0, 0, 5], [5, 0, 0, 5], [5, 5, 0, 0]]);
  });

  it('EX-06-121 a look before delivery', async () => {
    await room.holds('DESK', 10);
    const { id: balance } = await room.at('DESK');
    expect(await room.inspect(balance, 4)).toMatchObject({ ok: true });
    expect(await room.inspect(balance, 7)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK', message: expect.stringContaining(': 7 asked, ') });
    const { id, ...inspection } = await only();
    expect(inspection).toMatchObject({ kind: 'in_stock', quantity: 4, supplier: null, source_record: null });
    expect(await room.finish(id, { rejected: 1, reason: 'work', what_is_wrong: 'A dent' })).toMatchObject({ ok: true });
    expect(await room.holdOf(id)).toMatchObject({ what_is_wrong: 'A dent', reason: 'work' });
    expect(await stock('DESK')).toEqual([10, 0, 1, 9]);
  });

  it('EX-06-131 bought for an order (up to the decision)', async () => {
    const sale = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10 }] });
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10, sales_order_line: sale.lines[0] }] });
    await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 10 }] });
    expect(await room.line('purchase', order.lines[0])).toMatchObject({ delivered: 10, open: 0 });
    expect(await room.line('sales', sale.lines[0])).toMatchObject({ reserved: 0 });
    const { id, ...inspection } = await only();
    expect(inspection).toMatchObject({ source_object: 'erp_purchase_receipt', supplier: 'BOARDMILL' });
    await room.finished(id, 2);
    expect(await room.line('sales', sale.lines[0])).toMatchObject({ reserved: 8 });
  });

  it('EX-06-132 a customer brings a desk back', async () => {
    await room.desks(3);
    const order = await room.sold(3);
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 3 }] });
    const back = await room.draftReturn('sales', delivery);
    expect(await room.postGoods('sales', back)).toMatchObject({ ok: true, data: { outcome: 'to_inspect', to_inspect: 1 } });
    expect(await stock('DESK')).toEqual([3, 3, 0, 0]);
    const { id, ...inspection } = await only();
    expect(inspection).toMatchObject({ kind: 'returned_by_customer', customer: room.idOf('NORTH'), supplier: null });
    await room.finished(id, 1);
    expect(await stock('DESK')).toEqual([3, 0, 1, 2]);
  });
});
