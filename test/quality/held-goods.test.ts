import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openHeldRoom, type Decision, type HeldRoom } from './held-room';

// Rules 213, 214 and 216 of docs/stages/06-quality/design.md.
describe('Held goods', () => {
  let room: HeldRoom;
  beforeAll(async () => {
    room = await openHeldRoom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.heldAddsUp();
    await room.ordersAddUp();
  });

  const refused = (code: string, ...says: string[]) => ({ ok: false, code, message: expect.stringMatching(new RegExp(says.join('.*') || '.')) });
  /** A receipt of PANEL from Board Mill without an order, finished with some of it rejected. */
  const inspected = async (quantity: number, rejected: number) => {
    const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity }], { supplier: room.idOf('BOARDMILL') });
    return { receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };
  /** The same for an order, which may be for a sales order. */
  const ordered = async (quantity: number, rejected: number, sales_order_line?: string) => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity, ...(sales_order_line ? { sales_order_line } : {}) }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity }] });
    return { order, line: order.lines[0], receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };
  const reserved = async (line: string) => (await room.line('sales', line)).reserved;

  it('every kind of decision (EX-06-122)', async () => {
    const { hold, inspection } = await inspected(100, 20);
    const steps: [Decision, number, Record<string, unknown>, number[]][] = [
      ['good', 5, {}, [100, 0, 15, 85, 15]],
      ['use', 4, { note: 'For the back of a desk' }, [100, 0, 11, 89, 11]],
      ['scrap', 3, {}, [97, 0, 8, 89, 8]],
      ['again', 6, {}, [97, 6, 2, 89, 2]],
    ];
    for (const [decision, quantity, params, [on_hand, waiting, held, usable, left]] of steps) {
      const answer = await room.decide(hold, decision, quantity, params);
      expect(answer.ok, `${decision}: ${answer.message}`).toBe(true);
      expect(await room.at('PANEL'), decision).toMatchObject({ on_hand, waiting, held, usable });
      expect((await room.heldAs(hold)).left, decision).toBe(left);
    }
    const { hold_number } = await room.heldAs(hold);
    expect(await room.decide(hold, 'scrap', 3)).toMatchObject(refused('HOLD_HAS_LESS', 'Only 2 PANEL-18 are left on', hold_number));
    expect(await room.quantities()).toEqual([100, -3]);
    expect(await room.decisionsOn(hold)).toMatchObject([
      { decision: 'good_after_all', quantity: 5, decided_on: day(), decided_by: room.people.Ana, note: null, document_record: null },
      { decision: 'use_as_is', quantity: 4, note: 'For the back of a desk' },
      { decision: 'scrap', quantity: 3, document_object: 'erp_stock_movement', document_number: expect.stringMatching(/^SM-/) },
      { decision: 'inspect_again', quantity: 6, inspection: expect.any(String) },
    ]);
    // Rule 219: only what was good after all.
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', not_ok: 15 });
    expect(Number((await room.rows('erp_inspection', { id: inspection }))[0].not_ok_quantity)).toBe(15);
    const [second] = await room.rows('erp_inspection', { hold });
    expect(second).toMatchObject({ status: 'open', kind: 'received', plan: room.idOf('PLAN_PANEL'), supplier: room.idOf('BOARDMILL'), source_object: 'erp_stock_movement' });
  });

  it('back to the supplier with a replacement, and a second receipt (EX-06-124)', async () => {
    const { hold, line, receipt } = await ordered(100, 8);
    const draft = await room.decide(hold, 'back', undefined, { replacement: true, note: 'Scratched' });
    expect(draft).toMatchObject({ ok: true, data: { object: 'erp_purchase_receipt', document_number: expect.any(String) } });
    expect(draft.data.outcome).toBeUndefined();
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 8, usable: 92 });
    expect(await room.decisionsOn(hold)).toEqual([]);
    expect(await room.goodsHead('purchase', draft.data)).toMatchObject({ kind: 'return', status: 'draft', supplier: room.idOf('BOARDMILL'), warehouse: room.idOf('MAIN'), note: 'Scratched' });
    expect(await room.rows('erp_purchase_receipt_line', { purchase_receipt: draft.data.id })).toMatchObject([
      { line_number: 1, order_line: line, returned_line: receipt.lines[0], hold, item: room.idOf('PANEL') },
    ]);
    expect(await room.postGoods('purchase', draft.data)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 92, held: 0, usable: 92 });
    expect((await room.line('purchase', line)).open).toBe(8);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0, not_ok: 8 });
    // Whoever made the draft has decided, whoever posts it.
    expect(await room.decisionsOn(hold)).toMatchObject([
      { decision: 'return_to_supplier', quantity: 8, decided_by: room.people.Ana, note: 'Scratched', document_record: draft.data.id, document_number: draft.data.document_number, taken_back: false },
    ]);
    expect(await room.tried('purchase', { with: 'BOARDMILL', lines: [{ for: line, quantity: 8 }] })).toMatchObject({ ok: true });
    expect((await room.line('purchase', line)).open).toBe(0);
  });

  it('only five fit into the van, and what a draft has is not offered twice (EX-06-125)', async () => {
    const { hold } = await ordered(100, 8);
    const first = await room.decide(hold, 'back', undefined, { replacement: true });
    const [line] = await room.goodsLines('purchase', first.data);
    const [{ id }] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: first.data.id });
    expect(line.quantity).toBe(8);
    expect(await room.editGoods('purchase', id, { quantity: 5 })).toMatchObject({ ok: true });
    expect(await room.postGoods('purchase', first.data)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 95, held: 3 });
    const second = await room.decide(hold, 'back');
    expect(await room.goodsLines('purchase', second.data)).toMatchObject([{ quantity: 3 }]);
    const drafts = refused('HOLD_HAS_LESS', '3 PANEL-18 are left', '3 of them', second.data.document_number);
    expect(await room.decide(hold, 'back')).toMatchObject(drafts);
    expect(await room.decide(hold, 'back', 3)).toMatchObject(drafts);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 3 });
  });

  it('a draft that comes too late (EX-06-128)', async () => {
    const { hold } = await inspected(100, 8);
    const draft = await room.decide(hold, 'back');
    expect(draft).toMatchObject({ ok: true, data: { object: 'erp_stock_movement' } });
    expect((await room.rows('erp_stock_movement', { id: draft.data.id }))[0]).toMatchObject({ movement_type: 'issue', reason: 'returned_to_supplier', status: 'draft', supplier: room.idOf('BOARDMILL') });
    expect(await room.decide(hold, 'scrap', 3)).toMatchObject({ ok: true });
    const { hold_number } = await room.heldAs(hold);
    expect(await room.post(draft.data.id)).toMatchObject(refused('HELD_GOODS_GONE', 'Line 1: only 5 PANEL-18 are left on', hold_number));
    const [{ id }] = await room.rows('erp_stock_movement_line', { stock_movement: draft.data.id });
    expect(await room.editLine(id, { quantity: 5 })).toMatchObject({ ok: true });
    expect(await room.post(draft.data.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 92, held: 0 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
  });

  it('what is good after all is reserved for the order it was bought for (EX-06-131)', async () => {
    const sales = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10 }] });
    const { hold } = await ordered(10, 2, sales.lines[0]);
    expect(await room.decide(hold, 'good', 2)).toMatchObject({ ok: true });
    expect(await reserved(sales.lines[0])).toBe(10);
  });

  it('used as is needs to say why, and is reserved too', async () => {
    const sales = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10 }] });
    const { hold, inspection } = await ordered(10, 2, sales.lines[0]);
    expect(await room.decide(hold, 'use', 1, { note: '  ' })).toMatchObject({ ok: false, status: 400 });
    expect(await room.decide(hold, 'use', 1, { note: 'It is behind the desk' })).toMatchObject({ ok: true });
    expect(await reserved(sales.lines[0])).toBe(9);
    expect(await room.heldAs(hold)).toMatchObject({ left: 1, not_ok: 2 });
    expect(Number((await room.rows('erp_inspection', { id: inspection }))[0].not_ok_quantity)).toBe(2);
  });

  it('what is not OK in the end (EX-06-185, the numbers)', async () => {
    const panels = await inspected(100, 8);
    const receipt = await room.receipt('OIL', 5);
    const oil = await room.finishedOf(receipt.lines[0], 1);
    expect(await room.decide(oil.hold, 'good', 1)).toMatchObject({ ok: true });
    expect(await room.heldAs(panels.hold)).toMatchObject({ not_ok: 8 });
    expect(await room.heldAs(oil.hold)).toMatchObject({ not_ok: 0, status: 'decided' });
  });

  it('the second inspection does not count (EX-06-168, the numbers)', async () => {
    const { hold, inspection } = await inspected(100, 20);
    expect(await room.decide(hold, 'good', 5)).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'again', 6)).toMatchObject({ ok: true });
    const [second] = await room.inspections({ hold });
    const { hold_id: other } = await room.finished(second.id, 1);
    expect(await room.decide(other as string, 'good', 1)).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ not_ok: 15 });
    expect((await room.rows('erp_inspection', { id: inspection })).map((row) => Number(row.not_ok_quantity))).toEqual([15]);
  });

  it('a return is not a sale (EX-06-156)', async () => {
    // A refused change has the words of the hook, and the code of the platform.
    const stays = (...says: string[]) => ({ ok: false, status: 409, message: expect.stringMatching(new RegExp(says.join('.*'))) });
    const { hold } = await inspected(100, 8);
    await room.receive('SHOP', [{ item: 'PANEL', quantity: 20 }]);
    await room.receive('MAIN', [{ item: 'LEG', quantity: 20 }]);
    const { data: { id } } = await room.decide(hold, 'back');
    const [line] = await room.rows('erp_stock_movement_line', { stock_movement: id });
    const edit = (values: Record<string, unknown>) => room.call('clerk', 'PATCH', `/data/erp_stock_movement/${id}`, values);
    const { hold_number } = await room.heldAs(hold);
    expect(await edit({ reason: 'sale', supplier: null, customer: room.idOf('NORTH') })).toMatchObject(stays(hold_number, 'the type, the reason and the warehouse'));
    expect(await edit({ from_warehouse: room.idOf('SHOP') })).toMatchObject(stays('warehouse'));
    expect(await edit({ supplier: null })).toMatchObject(stays('Choose another one, but not none'));
    expect(await room.editLine(line.id, { item: room.idOf('LEG') })).toMatchObject(stays('its item, batch and document stay'));
    expect(await room.editLine(line.id, { quantity: 9 })).toMatchObject(stays('takes 8 PANEL-18 from', hold_number, 'can only be less'));
    const other = await room.draft({ type: 'issue', reason: 'returned_to_supplier', from: 'MAIN', lines: [] });
    expect(await room.editLine(line.id, { stock_movement: other.id })).toMatchObject(stays('its item, batch and document stay'));
    await room.addLine(other.id, { item: 'PANEL', quantity: 1, hold });
    expect(await room.rows('erp_stock_movement_line', { stock_movement: other.id })).toMatchObject([{ hold: null }]);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 8 });
    // What does not touch the decision can change: date, note, another supplier, a line of its own.
    expect(await edit({ supplier: room.idOf('QUICKBOARDS'), note: 'By van' })).toMatchObject({ ok: true });
    expect(await room.addLine(id, { item: 'LEG', quantity: 2 })).toMatchObject({ ok: true });
    expect(await room.editLine(line.id, { quantity: 7 })).toMatchObject({ ok: true });
    expect(await room.post(id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 93, held: 1, usable: 92 });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 18 });
  });

  it('a closed day (EX-06-163)', async () => {
    const { hold } = await inspected(100, 8);
    await room.closeThrough(day());
    expect(await room.decide(hold, 'good', 5)).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'scrap', 3)).toMatchObject(refused('PERIOD_CLOSED'));
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 3 });
  });

  it('what was put aside by hand is inspected by a plan and returned to a supplier that are chosen', async () => {
    await room.receive('MAIN', [{ item: 'LEG', quantity: 10 }]);
    const { data: { id: hold } } = await room.hold('LEG', 4);
    expect(await room.decide(hold, 'again')).toMatchObject(refused('INSPECTION_PLAN_MISSING'));
    expect(await room.decide(hold, 'again', 1, { plan: room.idOf('LOOK') })).toMatchObject({ ok: true });
    expect(await room.rows('erp_inspection', { hold })).toMatchObject([{ kind: 'in_stock', plan: room.idOf('LOOK'), source_record: null }]);
    expect(await room.decide(hold, 'back')).toMatchObject(refused('SUPPLIER_MISSING'));
    expect(await room.decide(hold, 'back', 1, { supplier: room.idOf('BOARDMILL'), replacement: true })).toMatchObject(refused('REPLACEMENT_NOT_POSSIBLE'));
    const back = await room.decide(hold, 'back', 1, { supplier: room.idOf('BOARDMILL') });
    expect((await room.rows('erp_stock_movement', { id: back.data.id }))[0].supplier).toBe(room.idOf('BOARDMILL'));
    expect(await room.post(back.data.id)).toMatchObject({ ok: true });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 9, waiting: 1, held: 2, usable: 6 });
  });

  it('no replacement from an order that is closed, and the answer says so', async () => {
    const { hold, order } = await ordered(10, 2);
    await room.did('purchase', 'close', order);
    const back = await room.decide(hold, 'back', undefined, { replacement: true });
    expect(back.data).toMatchObject({ outcome: 'without_replacement', order: order.number });
    expect(await room.rows('erp_purchase_receipt_line', { purchase_receipt: back.data.id })).toMatchObject([{ replacement_wanted: false }]);
  });

  it.each([[0], [-1], [1.5]])('a quantity of %s is refused, and so is more than is left', async (quantity) => {
    const { hold } = await inspected(10, 2);
    for (const decision of ['good', 'use', 'again', 'scrap', 'back'] as const) {
      expect((await room.decide(hold, decision, quantity, { note: 'Why' })).code, decision).toBe('QUANTITY_NOT_POSSIBLE');
      expect((await room.decide(hold, decision, 3, { note: 'Why' })).code, decision).toBe('HOLD_HAS_LESS');
    }
    expect((await room.hold('PANEL', quantity)).code).toBe('QUANTITY_NOT_POSSIBLE');
  });

  it('a plan that is inactive is refused', async () => {
    const { hold } = await inspected(10, 2);
    const { id } = await room.plan({ name: 'Old', checks: [] });
    expect(await room.call('qualityManager', 'PATCH', `/data/erp_inspection_plan/${id}`, { active: false })).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'again', 1, { plan: id })).toMatchObject(refused('INSPECTION_PLAN_INACTIVE', 'Old'));
  });
});
