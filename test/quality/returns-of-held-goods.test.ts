import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openHeldRoom, type HeldRoom } from './held-room';

// The last paragraph of rule 213 of docs/stages/06-quality/design.md.
describe('What waits or is held of a receipt goes back only from its hold', () => {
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
  /** A receipt of PANEL for an order, finished with some of it rejected. */
  const ordered = async (quantity: number, rejected: number) => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity }] });
    return { line: order.lines[0], receipt, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };
  const drafted = async (receipt: { id: string }) => {
    const answer = await room.pressReturn('purchase', receipt);
    expect(answer.ok, answer.message).toBe(true);
    return { ...(answer.data as { id: string; receipt_number: string }), quantities: (await room.goodsLines('purchase', answer.data)).map(({ quantity }) => quantity) };
  };
  const change = async (draft: { id: string }, quantity: number) => {
    const [{ id }] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: draft.id });
    expect(await room.editGoods('purchase', id, { quantity })).toMatchObject({ ok: true });
  };
  /** Others of the same item are in stock, so the stock itself would allow more. */
  const others = (quantity = 20) => room.receive('MAIN', [{ item: 'PANEL', quantity }], { reason: 'opening_stock' });

  it('the rest goes back on a return of its own (EX-06-215)', async () => {
    await others();
    const { hold, line, receipt } = await ordered(100, 8);
    const { hold_number } = await room.heldAs(hold);
    const rest = await drafted(receipt);
    expect(rest.quantities).toEqual([92]);
    await change(rest, 100);
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 120, usable: 112 });
    expect(await room.postGoods('purchase', rest)).toMatchObject(refused('GOES_BACK_FROM_HOLD', 'Line 1: 100 PANEL-18 are too many', '100 of PR-', '8 are held', hold_number, 'ask qualitymanager'));
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 120, held: 8 });
    await change(rest, 92);

    const { data: back } = await room.decide(hold, 'back', 8);
    const added = await room.create('clerk', 'erp_purchase_receipt_line', { purchase_receipt: back.id, order_line: line, quantity: 92 });
    expect(await room.postGoods('purchase', back)).toMatchObject({
      ...refused('RETURN_NAMES_NO_LINE'),
      message: `Line 2: a return only has lines of the document it returns. Delete the line. What else goes back of ${receipt.number} needs a return of its own: press Return on ${receipt.number}.`,
    });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 120, held: 8 });
    expect(await room.call('clerk', 'DELETE', `/data/erp_purchase_receipt_line/${added.id}`)).toMatchObject({ ok: true });
    expect(await room.postGoods('purchase', back)).toMatchObject({ ok: true });
    expect(await room.postGoods('purchase', rest)).toMatchObject({ ok: true });
    expect(await room.line('purchase', line)).toMatchObject({ delivered: 100, returned: 100 });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 20, waiting: 0, held: 0, usable: 20 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
  });

  it('goods that came without an order go back with others on one issue (EX-06-215)', async () => {
    await others();
    const receipt = await room.receive('MAIN', [{ item: 'PANEL', quantity: 100 }], { supplier: room.idOf('BOARDMILL') });
    const { hold } = await room.finishedOf(receipt.lines[0], 8);
    const { data: back } = await room.decide(hold, 'back', 8);
    expect(await room.rows('erp_stock_movement', { id: back.id })).toMatchObject([{ movement_type: 'issue', reason: 'returned_to_supplier', status: 'draft' }]);
    await room.create('clerk', 'erp_stock_movement_line', { stock_movement: back.id, item: room.idOf('PANEL'), quantity: 92 });
    expect(await room.post(back.id)).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 20, waiting: 0, held: 0, usable: 20 });
    expect(await room.heldAs(hold)).toMatchObject({ status: 'decided', left: 0 });
  });

  it('one more on a line beside the one that names the hold is refused', async () => {
    await others();
    const { hold } = await ordered(100, 8);
    const back = await room.decide(hold, 'back');
    const [{ purchase_receipt, order_line, purchase_order, document_status, item, unit, base_unit, returned_line }] = await room.rows('erp_purchase_receipt_line', { purchase_receipt: back.data.id });
    await room.asSystem('erp_purchase_receipt_line', { purchase_receipt, order_line, purchase_order, document_status, item, unit, base_unit, returned_line, line_number: 2, quantity: 93 });
    expect(await room.postGoods('purchase', back.data)).toMatchObject(refused('GOES_BACK_FROM_HOLD', 'Line 2: 93 PANEL-18', '8 are held'));
    expect(await room.heldAs(hold)).toMatchObject({ status: 'open', left: 8 });
  });

  it('what waits for inspection stays too, and is named', async () => {
    await others();
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 100 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 100 }] });
    const [first] = await room.inspections({ source_record: receipt.id });
    expect(await room.pressReturn('purchase', receipt)).toMatchObject(refused('NOTHING_TO_RETURN', 'waits for inspection', first.inspection_number));

    expect(await room.split(first.id, 30)).toMatchObject({ ok: true });
    await room.finished(first.id);
    const draft = await drafted(receipt);
    expect(draft.quantities).toEqual([70]);
    await change(draft, 71);
    const [second] = await room.inspections({ source_record: receipt.id, status: 'open' });
    expect(await room.postGoods('purchase', draft)).toMatchObject(refused('GOES_BACK_FROM_HOLD', '30 wait for inspection', second.inspection_number));

    expect(await room.split(second.id, 10)).toMatchObject({ ok: true });
    const { hold_id } = await room.finished(second.id, 4);
    const { hold_number } = await room.heldAs(hold_id as string);
    const [third] = await room.inspections({ source_record: receipt.id, status: 'open' });
    // 100, less 10 that wait and 4 that are held.
    await change(draft, 87);
    expect(await room.postGoods('purchase', draft)).toMatchObject(refused('GOES_BACK_FROM_HOLD', '10 wait for inspection', third.inspection_number, '4 are held', hold_number));
    await change(draft, 86);
    expect(await room.postGoods('purchase', draft)).toMatchObject({ ok: true });
    expect(await room.pressReturn('purchase', receipt)).toMatchObject(refused('NOTHING_TO_RETURN', third.inspection_number, hold_number));
    await room.finished(third.id);
    expect((await drafted(receipt)).quantities).toEqual([10]);
  });

  it('Return leaves out the line that is held, and offers the others in full', async () => {
    const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10 }, { item: 'LEG', quantity: 40 }, { item: 'PANEL', quantity: 5 }] });
    const receipt = await room.received({ with: 'BOARDMILL', lines: order.lines.map((line, i) => ({ for: line, quantity: [10, 40, 5][i] })) });
    const { hold } = await room.finishedOf(receipt.lines[0], 10);
    await room.finishedOf(receipt.lines[2], 0);
    expect((await drafted(receipt)).quantities).toEqual([40, 5]);
    await room.cameBack('purchase', receipt);
    expect(await room.pressReturn('purchase', receipt)).toMatchObject(refused('NOTHING_TO_RETURN', 'is held', (await room.heldAs(hold)).hold_number));
    expect(await room.decide(hold, 'use', undefined, { note: 'For the back' })).toMatchObject({ ok: true });
    expect((await drafted(receipt)).quantities).toEqual([10]);
  });

  /** 8 are held and scrapped, `quantity` go back on a line without a hold, and the scrapping is reversed: the hold has 8 again. */
  const moreHeldThanLeft = async (quantity: number) => {
    await others();
    const bought = await ordered(100, 8);
    const early = await room.decide(bought.hold, 'back');
    const scrap = await room.decide(bought.hold, 'scrap');
    const draft = await room.draftReturn('purchase', bought.receipt, { lines: [{ of: bought.receipt.lines[0], quantity }] });
    expect(await room.postGoods('purchase', draft)).toMatchObject({ ok: true });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', scrap.data.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.heldAs(bought.hold)).toMatchObject({ status: 'open', left: 8 });
    return { ...bought, early, draft, hold_number: (await room.heldAs(bought.hold)).hold_number as string };
  };

  it('a hold whose receipt line has nothing left is not returned, and the message says what else can be done', async () => {
    const { hold, hold_number, receipt, early, draft } = await moreHeldThanLeft(100);
    const says = [`line 1 of ${receipt.number} has nothing left`, '100 PANEL-18 of it went back with', draft.number, 'Use as Is', 'Scrap'];
    expect(await room.decide(hold, 'back')).toMatchObject(refused('RECEIPT_LINE_HAS_LESS', hold_number, ...says));
    expect(await room.decide(hold, 'back', 1)).toMatchObject(refused('RECEIPT_LINE_HAS_LESS'));
    expect(await room.postGoods('purchase', early.data)).toMatchObject(refused('RECEIPT_LINE_HAS_LESS', 'Line 1:', ...says));
    expect(await room.pressReturn('purchase', receipt)).toMatchObject(refused('NOTHING_TO_RETURN', 'has been returned already'));
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 20, held: 8 });
    // The first way on: the return was wrong, 92 went back.
    expect((await room.reversed('purchase', draft)).receipt_number).toBeTruthy();
    expect(await room.postGoods('purchase', early.data)).toMatchObject({ ok: true });
    expect((await drafted(receipt)).quantities).toEqual([92]);
  });

  it('a hold whose receipt line has less left offers that', async () => {
    const { hold, hold_number, receipt, early, draft } = await moreHeldThanLeft(95);
    expect(await room.postGoods('purchase', early.data)).toMatchObject(refused('RECEIPT_LINE_HAS_LESS', `Line 1: only 5 PANEL-18 of line 1 of ${receipt.number}`, draft.number));
    expect(await room.call('manager', 'DELETE', `/data/erp_purchase_receipt/${early.data.id}`)).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'back', 6)).toMatchObject(refused('RECEIPT_LINE_HAS_LESS', 'Only 5 PANEL-18 on', hold_number, draft.number));
    const back = await room.decide(hold, 'back');
    expect(await room.goodsLines('purchase', back.data)).toMatchObject([{ quantity: 5 }]);
    expect(await room.decide(hold, 'back')).toMatchObject(refused('RECEIPT_LINE_HAS_LESS', '5 are on these drafts already', back.data.document_number));
    expect(await room.postGoods('purchase', back.data)).toMatchObject({ ok: true });
    expect(await room.decide(hold, 'back')).toMatchObject(refused('RECEIPT_LINE_HAS_LESS', 'nothing left', draft.number, back.data.document_number));
    expect(await room.decide(hold, 'use', undefined, { note: 'They stay' })).toMatchObject({ ok: true });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 20, held: 0, usable: 20 });
  });
});
