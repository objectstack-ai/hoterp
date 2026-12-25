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
    const document = { object: 'erp_stock_movement' as const, id: receipt.id, number: receipt.number, line: receipt.lines[0] };
    return { receipt, ...(await room.finished(document, 'PANEL', quantity, rejected, { supplier: room.idOf('BOARDMILL') })) };
  };
  /** The same for an order, which may be for a sales order. */
  const ordered = async (quantity: number, rejected: number, sales_order_line?: string) => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity, ...(sales_order_line ? { sales_order_line } : {}) }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity }] });
    const document = { object: 'erp_purchase_receipt' as const, id: receipt.id, number: receipt.number, line: receipt.lines[0] };
    return { order, line: order.lines[0], receipt, ...(await room.finished(document, 'PANEL', quantity, rejected, { supplier: room.idOf('BOARDMILL') })) };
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
    expect(second).toMatchObject({ status: 'open', kind: 'received', plan: room.idOf('LOOK'), supplier: room.idOf('BOARDMILL'), source_object: 'erp_stock_movement' });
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

  it('they would not take them (EX-06-126)', async () => {
    const { hold, line } = await ordered(100, 8);
    const back = await room.decide(hold, 'back', undefined, { replacement: true });
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    await room.reversed('purchase', back.data);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 8, usable: 92 });
    expect((await room.line('purchase', line)).open).toBe(0);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 });
    expect(await room.decisionsOn(hold)).toMatchObject([{ quantity: 8, taken_back: true }]);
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
    // Post has reserved all ten, because it knows no inspection yet. As Finish leaves it: eight.
    await room.asSystem('erp_sales_order_line', { id: sales.lines[0], reserved_quantity: 8 });
    expect(await room.decide(hold, 'good', 2)).toMatchObject({ ok: true });
    expect(await reserved(sales.lines[0])).toBe(10);
  });

  it('used as is needs to say why, and is reserved too', async () => {
    const sales = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10 }] });
    const { hold, inspection } = await ordered(10, 2, sales.lines[0]);
    await room.asSystem('erp_sales_order_line', { id: sales.lines[0], reserved_quantity: 8 });
    expect(await room.decide(hold, 'use', 1, { note: '  ' })).toMatchObject({ ok: false, status: 400 });
    expect(await room.decide(hold, 'use', 1, { note: 'It is behind the desk' })).toMatchObject({ ok: true });
    expect(await reserved(sales.lines[0])).toBe(9);
    expect(await room.heldAs(hold)).toMatchObject({ left: 1, not_ok: 2 });
    expect(Number((await room.rows('erp_inspection', { id: inspection }))[0].not_ok_quantity)).toBe(2);
  });

  it('the wrong receipt, inspected already (EX-06-137)', async () => {
    const { receipt, hold, inspection } = await inspected(100, 8);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'cancelled', left: 0, not_ok: 8 });
    expect((await room.rows('erp_inspection', { id: inspection }))[0]).toMatchObject({ status: 'done', source_reversed: true });
    expect(await room.decide(hold, 'scrap')).toMatchObject(refused('HOLD_CLOSED', 'is cancelled'));

    const other = await inspected(100, 8);
    await room.issue('MAIN', [{ item: 'PANEL', quantity: 1 }]);
    expect((await room.press('erp_stock_movement', 'erp_reverse_movement', other.receipt.id, 'manager')).code).toBe('NOT_ENOUGH_STOCK');
    expect(await room.heldAs(other.hold)).toMatchObject({ status: 'open', left: 8 });
  });

  it('reversed after some were scrapped (EX-06-138)', async () => {
    const { receipt, hold } = await inspected(100, 8);
    const scrap = await room.decide(hold, 'scrap', 3);
    const reverse = (id: string) => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(await reverse(receipt.id)).toMatchObject(refused('HELD_GOODS_TAKEN', scrap.data.movement_number, 'has taken goods from', 'Reverse it first'));
    expect(await reverse(scrap.data.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 8 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 });
    expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, held: 0 });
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

  it('a return for an order that is taken back reserves nothing (EX-06-157)', async () => {
    const sales = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 6 }] });
    const { hold } = await ordered(6, 2, sales.lines[0]);
    await room.asSystem('erp_sales_order_line', { id: sales.lines[0], reserved_quantity: 4 });
    const now = async () => ({ ...(await room.at('PANEL')), reserved: await reserved(sales.lines[0]) });
    expect(await now()).toMatchObject({ on_hand: 6, held: 2, usable: 4, reserved: 4 });
    const back = await room.decide(hold, 'back');
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ on_hand: 4, held: 0, usable: 4, reserved: 4 });
    await room.reversed('purchase', back.data);
    expect(await now()).toMatchObject({ on_hand: 6, held: 2, usable: 4, reserved: 4 });
    expect(await room.decide(hold, 'good')).toMatchObject({ ok: true });
    expect(await now()).toMatchObject({ on_hand: 6, held: 0, usable: 6, reserved: 6 });
  });

  it('scrapped, and found to be good (EX-06-159)', async () => {
    const { hold } = await inspected(100, 8);
    const scrap = await room.decide(hold, 'scrap', 3);
    expect(await room.decide(hold, 'good', 5)).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
    expect(await room.decide(hold, 'good', 1)).toMatchObject(refused('HOLD_CLOSED', 'Nothing is left on'));
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', scrap.data.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 3, not_ok: 3 });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, held: 3, usable: 97 });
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

  it('inspected three times, then reversed (EX-06-158)', async () => {
    const { receipt, hold } = await inspected(100, 20);
    expect(await room.decide(hold, 'good', 5)).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'use', 4, { note: 'Good enough' })).toMatchObject({ ok: true });
    const scrap = await room.decide(hold, 'scrap', 3);
    expect(await room.decide(hold, 'again', 6)).toMatchObject({ ok: true });
    // The second inspection as Finish leaves it: one of the six is rejected again.
    const [second] = await room.rows('erp_inspection', { hold });
    await room.asSystem('erp_inspection', { id: second.id, status: 'done', accepted_quantity: 5, rejected_quantity: 1, not_ok_quantity: 1 });
    const { source_object, source_record, source_line, supplier } = second;
    const other = await room.holdRow({ item: 'PANEL', quantity: 1, not_ok_quantity: 1, inspection: second.id, source_object, source_record, source_line, supplier });
    const row = await room.at('PANEL');
    await room.asSystem('erp_stock_balance', { id: row.id, waiting: 0, held: 3 });

    expect(await room.decide(other.id, 'again', 1)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 97, waiting: 1, held: 2, usable: 94 });
    const reverse = (id: string) => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(await reverse(receipt.id)).toMatchObject(refused('HELD_GOODS_TAKEN', scrap.data.movement_number));
    expect(await reverse(scrap.data.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 100, waiting: 1, held: 5, usable: 94 });
    expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 0, waiting: 0, held: 0, usable: 0 });
    for (const id of [hold, other.id]) expect((await room.heldAs(id)).status).toBe('cancelled');
    expect((await room.rows('erp_inspection')).map(({ status, source_reversed }) => [status, Boolean(source_reversed)]).sort()).toEqual([['cancelled', true], ['done', true], ['done', true]]);
  });

  it('reversing a receipt ends what came of each of its lines, and a draft for one of its holds is not posted', async () => {
    await room.batch('GLUE', 'L1', day(-1));
    await room.batch('GLUE', 'L2');
    const receipt = await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 7 }, { item: 'LEG', quantity: 3 }], { supplier: room.idOf('MILL'), date: day(-2) });
    const holds: string[] = [];
    for (const [i, batch] of ['L1', 'L2'].entries()) {
      const source = { source_object: 'erp_stock_movement', source_record: receipt.id, source_line: receipt.lines[i], supplier: room.idOf('MILL') };
      await room.inspectionRow({ item: 'GLUE', batch, quantity: 1.5, ...source });
      const done = await room.inspectionRow({ item: 'GLUE', batch, quantity: 3, status: 'done', ...source });
      holds.push((await room.holdRow({ item: 'GLUE', batch, quantity: 2 + i, inspection: done.id, ...source })).id);
      await room.asSystem('erp_stock_balance', { id: (await room.at('GLUE', 'MAIN', batch)).id, waiting: 1.5, held: 2 + i });
    }
    // An expired batch is scrapped and returned all the same (rule 16).
    const scrap = await room.decide(holds[0], 'scrap', 0.5);
    expect(scrap).toMatchObject({ ok: true });
    const draft = await room.decide(holds[0], 'back');
    const reverse = (id: string) => room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(await reverse(scrap.data.id)).toMatchObject({ ok: true });
    expect(await reverse(receipt.id)).toMatchObject({ ok: true });
    for (const batch of ['L1', 'L2']) expect(await room.at('GLUE', 'MAIN', batch)).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    expect(await room.post(draft.data.id)).toMatchObject(refused('HELD_GOODS_GONE', 'is cancelled', 'Delete the line'));
  });

  it("reversing a customer's return ends what came of it", async () => {
    await room.desks(3);
    const { line } = await room.sold(3);
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 3 }] });
    const back = await room.cameBack('sales', delivery);
    const { hold, inspection } = await room.finished({ object: 'erp_delivery', id: back.id, number: back.number, line: back.lines[0] }, 'DESK', 3, 1);
    await room.asSystem('erp_inspection', { id: inspection, kind: 'returned_by_customer', customer: room.idOf('NORTH') });
    // *Inspect Again* has the kind and the customer of the first, and the hold does not know them.
    expect(await room.decide(hold, 'again')).toMatchObject({ ok: true });
    expect(await room.rows('erp_inspection', { hold })).toMatchObject([{ kind: 'returned_by_customer', customer: room.idOf('NORTH') }]);
    await room.reversed('sales', back);
    expect(await room.at('DESK')).toMatchObject({ on_hand: 0, waiting: 0, held: 0 });
    expect((await room.heldAs(hold)).status).toBe('cancelled');
  });

  it('a plan that is inactive is refused', async () => {
    const { hold } = await inspected(10, 2);
    const { id } = await room.plan({ name: 'Old', checks: [] });
    expect(await room.call('qualityManager', 'PATCH', `/data/erp_inspection_plan/${id}`, { active: false })).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'again', 1, { plan: id })).toMatchObject(refused('INSPECTION_PLAN_INACTIVE', 'Old'));
  });
});
