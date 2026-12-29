import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../counts/countroom';
import { openCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import { ownerOf } from '../restored/bin';
import { correcting } from './acts';

const RECEIPT = 'erp_purchase_receipt', DELIVERY = 'erp_delivery', MOVEMENT = 'erp_stock_movement';
const dated = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** Rules 408 to 410 of docs/stages/07/design.md, for documents that move goods. */
describe('Correct, on documents of goods', () => {
  const open = async () => {
    const room = await openCosts();
    return { ...room, ...countroom(room), ...correcting(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
    await room.valuesAddUp();
  });

  const onHand = async () => (await room.onHand())['DESK MAIN'] ?? 0;
  const DESK = 'DESK MAIN';
  /** The receipt that several examples begin with: 10 DESK at 100.00, which should have been 12. */
  const tenInsteadOfTwelve = async (ago = 3) => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 20, price: 100 }] });
    const receipt = await room.received({ with: 'MILL', date: day(-ago), lines: [{ for: order.lines[0], quantity: 10 }], supplier_document_number: 'DN-7', note: 'Two boxes' });
    return { order, receipt };
  };
  const deliverDesks = async (quantity: number, ago: number) => {
    const { line } = await room.sold(quantity);
    return room.delivered({ with: 'NORTH', date: day(-ago), lines: [{ for: line, quantity }] });
  };

  it('EX-07-270: the wrong quantity', async () => {
    const { order, receipt } = await tenInsteadOfTwelve();
    expect(await room.proposed(RECEIPT, receipt)).toEqual({ date: day(-3), counted: null });
    const { original, reversal, draft, lines, said } = await room.corrected(RECEIPT, receipt);
    expect([dated(reversal.receipt_date), dated(draft.receipt_date)]).toEqual([day(-3), day(-3)]);
    expect(draft).toMatchObject({ supplier: room.idOf('MILL'), warehouse: room.idOf('MAIN'), supplier_document_number: 'DN-7', note: 'Two boxes', kind: 'receipt', corrects: receipt.id });
    expect(lines).toMatchObject([{ line_number: 1, order_line: order.lines[0], purchase_order: order.id, item: room.idOf('DESK') }]);
    // Nothing else is to be said, so the draft is opened.
    expect(said.redirectUrl).toContain(draft.id);
    expect([original.corrected_by, await onHand()]).toEqual([draft.id, 0]);
    expect(await room.editGoods('purchase', lines[0].id, { quantity: 12 })).toMatchObject({ ok: true });
    expect(await room.postGoods('purchase', draft as { id: string })).toMatchObject({ ok: true });
    expect([await onHand(), (await room.stockOn(day(-3)))[DESK]]).toEqual([12, 12]);
    expect([(await room.goodsHead('purchase', receipt)).corrected_by, (await room.goodsHead('purchase', { id: draft.id })).corrects]).toEqual([draft.id, receipt.id]);
    const worth = (await room.valueRows()).filter(([number]) => number === draft.receipt_number).reduce((sum, [, , amount]) => sum + (amount as number), 0);
    expect(worth).toBe(1200);
  });

  it('EX-07-271: the day is closed', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    await room.closeThrough(day(-2));
    expect(await room.proposed(RECEIPT, receipt)).toMatchObject({ date: day() });
    const { reversal, draft } = await room.corrected(RECEIPT, receipt);
    expect([dated(reversal.receipt_date), dated(draft.receipt_date)]).toEqual([day(), day()]);
  });

  it('EX-07-272: some are gone already', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    await deliverDesks(3, 1);
    const refused = await room.correct(RECEIPT, receipt);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'NOT_ENOUGH_STOCK' });
    expect(refused.message).toMatch(/\b7\b/);
    expect(refused.message).toMatch(/as a receipt or an issue of its own/);
    expect([(await room.goodsHead('purchase', receipt)).status, (await room.rows(RECEIPT)).length, await onHand()]).toEqual(['posted', 1, 7]);
  });

  it('EX-07-274: the draft is thrown away', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    const { draft } = await room.corrected(RECEIPT, receipt);
    expect(await room.call('manager', 'DELETE', `/data/${RECEIPT}/${draft.id}`)).toMatchObject({ ok: true });
    expect(await onHand()).toBe(0);
    expect(await room.goodsHead('purchase', receipt)).toMatchObject({ status: 'reversed', corrected_by: null });
    // From the recycle bin it comes back as what it was.
    const back = await (await ownerOf(room)).restore(RECEIPT, draft.id);
    expect(back, back.message).toMatchObject({ ok: true });
    expect((await room.goodsHead('purchase', receipt)).corrected_by).toBe(draft.id);
    expect((await room.goodsHead('purchase', { id: draft.id })).corrects).toBe(receipt.id);
  });

  it('EX-07-277: a later day would be short', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    await deliverDesks(3, 2);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-1) });
    expect(await room.proposed(RECEIPT, receipt)).toMatchObject({ date: day() });
    const { reversal, draft, lines } = await room.corrected(RECEIPT, receipt);
    expect([dated(reversal.receipt_date), dated(draft.receipt_date), await onHand()]).toEqual([day(), day(), 2]);
    await room.editGoods('purchase', lines[0].id, { quantity: 12 });
    expect(await room.postGoods('purchase', draft as { id: string })).toMatchObject({ ok: true });
    expect(await onHand()).toBe(14);
    expect(await Promise.all([-3, -2, -1].map(async (ago) => (await room.stockOn(day(ago)))[DESK]))).toEqual([10, 7, 12]);
  });

  it('EX-07-280: the goods stay with the order', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const a = await room.sold(10);
    const b = await room.sold(10, { with: 'SOUTH' });
    const reserved = async () => Promise.all([a, b].map(async ({ line }) => Number((await room.rows('erp_sales_order_line', { id: line }))[0].reserved_quantity ?? 0)));
    expect(await reserved()).toEqual([10, 0]);
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: a.line, quantity: 10 }] });
    const { draft, lines } = await room.corrected(DELIVERY, delivery);
    expect(await reserved()).toEqual([10, 0]);
    await room.editGoods('sales', lines[0].id, { quantity: 9 });
    expect(await room.postGoods('sales', draft as { id: string })).toMatchObject({ ok: true });
    const [line] = await room.rows('erp_sales_order_line', { id: a.line });
    expect([Number(line.delivered_quantity), ...(await reserved()), await onHand()]).toEqual([9, 1, 0, 1]);
  });

  it('a movement comes along with its lines, their batches and costs, and says the cost entries that named it', async () => {
    await room.batch('GLUE', 'L1', day(90));
    const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 25 }, { item: 'GLUE', batch: 'L1', quantity: 6 }], { reason: 'found', date: day(-2), note: 'Behind the shelf' });
    const { reversal, draft, lines, said } = await room.corrected(MOVEMENT, movement);
    expect([dated(reversal.movement_date), dated(draft.movement_date)]).toEqual([day(-2), day(-2)]);
    expect(draft).toMatchObject({ movement_type: 'receipt', reason: 'found', to_warehouse: room.idOf('MAIN'), note: 'Behind the shelf' });
    expect(lines.map(({ item, batch, quantity, unit_cost }) => [room.codeOf(item), room.codeOf(batch), Number(quantity), unit_cost == null ? null : Number(unit_cost)])).toEqual([['DESK', null, 4, 25], ['GLUE', 'L1', 6, null]]);
    expect(said.redirectUrl).toContain(draft.id);
    expect(await room.post(draft.id, 'manager')).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ [DESK]: 4, 'GLUE L1 MAIN': 6 });
    // A posted correction can be corrected again, and the first one cannot.
    expect(await room.correct(MOVEMENT, movement)).toMatchObject({ ok: false });
    const again = await room.corrected(MOVEMENT, { id: draft.id });
    expect(again.draft.corrects).toBe(draft.id);
  });

  it('says beforehand what was counted since, and afterwards what to count again', async () => {
    const { receipt } = await tenInsteadOfTwelve(0);
    const count = await room.loaded();
    await room.enter(count.id, 'DESK', 10);
    expect(await room.postCount(count.id)).toMatchObject({ ok: true });
    expect(await room.proposed(RECEIPT, receipt)).toEqual({ date: day(), counted: `DESK @ MAIN (${count.number})` });
    const { draft, said } = await room.corrected(RECEIPT, receipt);
    expect(said.redirectUrl).toBeUndefined();
    expect(said).toMatchObject({ drafts: [{ number: draft.receipt_number, date: day() }], count_again: expect.stringContaining('DESK') });
  });

  it('is refused at Post while a unit holds something else than before, with both numbers, until the line is saved anew', async () => {
    const movement = await room.receive('MAIN', [{ item: 'SCREW', quantity: 2, unit: 'XBX' }]);
    const { draft, lines } = await room.corrected(MOVEMENT, movement);
    await room.unitHolds('SCREW', 'XBX', 100);
    const refused = await room.post(draft.id);
    expect(refused).toMatchObject({ ok: false, status: 409 });
    expect(refused.message).toMatch(/200.*100/);
    expect(await room.call('clerk', 'PATCH', `/data/${MOVEMENT}_line/${lines[0].id}`, { quantity: 2 })).toMatchObject({ ok: true });
    expect(await room.post(draft.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 200 });
  });

  it('is refused for a line of a closed order, and nothing is reversed', async () => {
    const { order, receipt } = await tenInsteadOfTwelve();
    await room.did('purchase', 'close', { id: order.id });
    const refused = await room.correct(RECEIPT, receipt);
    expect(refused).toMatchObject({ ok: false, status: 409, code: 'NOT_CORRECTED' });
    expect(refused.message).toContain(order.number);
    expect([(await room.goodsHead('purchase', receipt)).status, await onHand()]).toEqual(['posted', 10]);
  });

  it('a return comes along as one made by Return', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    const made = await room.press(RECEIPT, 'erp_return_receipt', receipt.id, 'clerk');
    expect(made).toMatchObject({ ok: true });
    const [back] = await room.rows(RECEIPT, { kind: 'return' });
    const [line] = await room.rows(`${RECEIPT}_line`, { purchase_receipt: back.id });
    expect(await room.editGoods('purchase', line.id, { quantity: 4 })).toMatchObject({ ok: true });
    expect(await room.postGoods('purchase', back as { id: string })).toMatchObject({ ok: true });
    const { draft, lines } = await room.corrected(RECEIPT, back as { id: string });
    expect(draft).toMatchObject({ kind: 'return' });
    expect(lines).toMatchObject([{ returned_line: receipt.lines[0] }]);
    expect(await room.postGoods('purchase', draft as { id: string })).toMatchObject({ ok: true });
    expect(await onHand()).toBe(6);
  });

  it.each([
    ['too early', day(-9)], ['in the future', day(1)],
  ])('takes a date from the window, and refuses one that is %s', async (_, wrong) => {
    const { receipt } = await tenInsteadOfTwelve();
    expect(await room.correct(RECEIPT, receipt, wrong)).toMatchObject({ ok: false });
    const { reversal, draft } = await room.corrected(RECEIPT, receipt, day(-1));
    expect([dated(reversal.receipt_date), dated(draft.receipt_date)]).toEqual([day(-1), day(-1)]);
  });

  it('nobody writes the two links by hand, and the window answers nothing for what is not posted', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    const { draft } = await room.corrected(RECEIPT, receipt);
    await room.call('manager', 'PATCH', `/data/${RECEIPT}/${draft.id}`, { corrects: null, note: 'x' });
    expect((await room.goodsHead('purchase', { id: draft.id })).corrects).toBe(receipt.id);
    expect(await room.call('manager', 'PATCH', `/data/${RECEIPT}/${receipt.id}`, { corrected_by: null, note: 'x' })).toMatchObject({ ok: false, status: 409 });
    expect(await room.call('manager', 'PATCH', `/data/${RECEIPT}/${receipt.id}`, { corrected_by: null })).toBeDefined();
    expect(await room.goodsHead('purchase', receipt)).toMatchObject({ corrected_by: draft.id, note: 'Two boxes' });
    expect(await room.proposed(RECEIPT, { id: draft.id })).toBeUndefined();
    expect(await room.proposed(RECEIPT, { id: 'nothing' })).toBeUndefined();
  });

  it('EX-07-275: a clerk may not', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    expect(await room.correct(RECEIPT, receipt, undefined, 'clerk')).toMatchObject({ ok: false, status: 403 });
    expect((await room.goodsHead('purchase', receipt)).status).toBe('posted');
  });
});
