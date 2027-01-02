import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openCosting } from '../costs/costing-room';
import { day } from '../fixtures/stock-company';
import { ownerOf } from '../restored/bin';
import { correcting } from './acts';

const RECEIPT = 'erp_purchase_receipt', DELIVERY = 'erp_delivery', MOVEMENT = 'erp_stock_movement';
const dated = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value)).slice(0, 10);

/** Rules 408 to 410 of docs/stages/07/design.md, for documents that move goods. */
describe('Correct, on documents of goods', () => {
  const open = async () => {
    const room = await openCosting();
    return { ...room, ...correcting(room) };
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
    expect(await room.proposed(RECEIPT, receipt)).toEqual({ date: day(-3), counted: null, left: null });
    const { original, reversal, draft, lines, said } = await room.corrected(RECEIPT, receipt);
    expect([dated(reversal.receipt_date), dated(draft.receipt_date)]).toEqual([day(-3), day(-3)]);
    expect(draft).toMatchObject({ supplier: room.idOf('MILL'), warehouse: room.idOf('MAIN'), supplier_document_number: 'DN-7', note: 'Two boxes', kind: 'receipt', corrects: receipt.id, last_line_number: 1 });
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

  it('says which day the draft needs when goods have left since (rule 77 of stage 3)', async () => {
    for (const bring of [
      async () => [RECEIPT, (await tenInsteadOfTwelve()).receipt] as const,
      async () => [MOVEMENT, await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { date: day(-3) })] as const,
    ]) {
      await room.start();
      const [object, document] = await bring();
      await deliverDesks(3, 2);
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 60 }], { date: day(-1) });
      expect(await room.proposed(object, document), object).toEqual({ date: day(), counted: null, left: 'DESK' });
      const { said } = await room.corrected(object, document);
      expect(said, object).toMatchObject({ left_since: 'DESK', right_date: day(-3), dated_today: day() });
    }
  });

  describe('EX-07-290: goods of the receipt have left', () => {
    /** 10 at 100.00 on T−3, 3 of them delivered on T−2, and 5 at 60.00 on T−1. */
    const threeHaveLeft = async () => {
      const { receipt } = await tenInsteadOfTwelve();
      const delivery = await deliverDesks(3, 2);
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 60 }], { date: day(-1) });
      return { receipt, delivery };
    };
    const costOf = async ({ id }: { id: string }) => {
      await room.run();
      return room.worth(id, day());
    };

    it.each([['as it is', undefined, 0], ['with the date that the answer names', day(-3), -300]] as const)('the draft is posted %s', async (_, receipt_date, cost) => {
      const { receipt, delivery } = await threeHaveLeft();
      expect(await costOf(delivery)).toBe(-300);
      const { draft, said } = await room.corrected(RECEIPT, receipt);
      expect(said).toMatchObject({ left_since: 'DESK', right_date: day(-3) });
      if (receipt_date) expect(await room.call('clerk', 'PATCH', `/data/${RECEIPT}/${draft.id}`, { receipt_date })).toMatchObject({ ok: true });
      expect(await room.postGoods('purchase', draft as { id: string })).toMatchObject({ ok: true });
      expect(await costOf(delivery)).toBe(cost);
    });

    it.each([['', undefined], [', also with a day that somebody typed', day()]])('and that day is closed: refused, and nothing is reversed%s', async (_, typed) => {
      const { receipt } = await threeHaveLeft();
      await room.closeThrough(day(-3));
      expect(await room.proposed(RECEIPT, receipt)).toEqual({ date: day(), counted: null, left: null, left_closed: 'DESK' });
      const refused = await room.correct(RECEIPT, receipt, typed);
      expect(refused).toMatchObject({ ok: false, status: 409, code: 'NOT_CORRECTED' });
      expect(refused.message).toMatch(new RegExp(`^DESK came with ${receipt.number} on ${day(-3)}, `));
      expect([(await room.goodsHead('purchase', receipt)).status, (await room.rows(RECEIPT)).length, await onHand()]).toEqual(['posted', 1, 12]);
      // *Reverse* alone goes through, and names them.
      expect(await room.press(RECEIPT, 'erp_reverse_receipt', receipt.id, 'manager')).toMatchObject({ ok: true, data: { left_since: 'DESK', right_date: day(-3) } });
    });

    it('a stock movement that brought them is refused too', async () => {
      const movement = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { date: day(-3) });
      await deliverDesks(3, 2);
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 60 }], { date: day(-1) });
      await room.closeThrough(day(-3));
      expect(await room.correct(MOVEMENT, movement)).toMatchObject({ ok: false, code: 'NOT_CORRECTED', message: expect.stringMatching(/^DESK came with /) });
      expect(await room.status(movement.id)).toBe('posted');
    });

    it('goes through on a closed day while others were there', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 90 }], { date: day(-4) });
      const { receipt } = await threeHaveLeft();
      await room.closeThrough(day(-3));
      const { said } = await room.corrected(RECEIPT, receipt);
      expect([said.left_since, said.right_date]).toEqual([undefined, undefined]);
    });
  });

  it('a day that somebody typed is never replaced (rule 409)', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    await deliverDesks(3, 2);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-1) });
    const untouched = async () => expect([(await room.goodsHead('purchase', receipt)).status, (await room.rows(RECEIPT)).length]).toEqual(['posted', 1]);
    // That day would be short, and today would not.
    expect(await room.correct(RECEIPT, receipt, day(-3))).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK_THEN' });
    await untouched();
    await room.closeThrough(day(-3));
    expect(await room.correct(RECEIPT, receipt, day(-3))).toMatchObject({ ok: false, code: 'PERIOD_CLOSED' });
    await untouched();
  });

  it('says nothing of that day when the draft has it', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    const { said } = await room.corrected(RECEIPT, receipt);
    expect(Object.keys(said).filter((field) => said[field] != null).sort()).toEqual(['drafts', 'openIn', 'redirectUrl']);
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
    expect(await room.proposed(RECEIPT, receipt)).toEqual({ date: day(), counted: `DESK @ MAIN (${count.number})`, left: null });
    const { draft, said } = await room.corrected(RECEIPT, receipt);
    // The draft is opened, and the dialog stands over it.
    expect(said.redirectUrl).toContain(draft.id);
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

  it('names the posted cost entries of a receipt and of a movement, to be entered again', async () => {
    const { receipt } = await tenInsteadOfTwelve();
    const movement = await room.receive('MAIN', [{ item: 'SCREW', quantity: 4, unit_cost: 2 }], { supplier: room.idOf('MILL') });
    for (const [object, document, line] of [[RECEIPT, receipt, { receipt_line: receipt.lines[0] }], [MOVEMENT, movement, { movement_line: movement.lines[0] }]] as const) {
      const entry = await room.entered({ kind: 'added_cost', amount: 50 }, [line]);
      expect(await room.postEntry(entry)).toMatchObject({ ok: true });
      // One that is a draft still was never added.
      await room.entered({ kind: 'added_cost', amount: 7 }, [line]);
      const { said } = await room.corrected(object, document);
      expect(said.cost_entries, object).toBe(entry.number);
    }
  });

  it('a receipt and a delivery are refused at Post too while a unit holds something else', async () => {
    const line = { item: 'SCREW', quantity: 2, unit: 'XBX' };
    const [bought, sold] = [await room.confirmed('purchase', { with: 'MILL', lines: [line] }), await room.confirmed('sales', { with: 'NORTH', lines: [line] })];
    const receipt = await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 2, unit: 'XBX' }] });
    await room.receive('MAIN', [line]);
    const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: sold.lines[0], quantity: 2, unit: 'XBX' }] });
    const drafts = [['sales', (await room.corrected(DELIVERY, delivery)).draft], ['purchase', (await room.corrected(RECEIPT, receipt)).draft]] as const;
    await room.unitHolds('SCREW', 'XBX', 100);
    try {
      for (const [side, draft] of drafts) {
        const refused = await room.postGoods(side, draft as { id: string });
        expect(refused, side).toMatchObject({ ok: false, status: 409 });
        expect(refused.message, side).toMatch(/200.*100/);
      }
    } finally {
      await room.unitHolds('SCREW', 'XBX', 200);
    }
    for (const [side, draft] of [...drafts].reverse()) expect(await room.postGoods(side, draft as { id: string }), side).toMatchObject({ ok: true });
  });

  describe('what a corrected delivery reserves again', () => {
    const reservedFor = async (line: string) => Number((await room.rows('erp_sales_order_line', { id: line }))[0].reserved_quantity ?? 0);

    it('is no more than its draft asks for, though the order waits for more and more is free', async () => {
      const { line } = await room.sold(20, { reserve_stock: 'by_hand' });
      await room.desks(15);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 4 }] });
      expect(await reservedFor(line)).toBe(0);
      await room.corrected(DELIVERY, delivery);
      expect(await reservedFor(line)).toBe(4);
    });

    it('is nothing in another warehouse than that of the order line', async () => {
      const { line } = await room.sold(4, { reserve_stock: 'by_hand' });
      await room.desks(4);
      await room.desks(4, 'SHOP');
      const delivery = await room.delivered({ with: 'NORTH', warehouse: 'SHOP', lines: [{ for: line, quantity: 4 }] });
      await room.corrected(DELIVERY, delivery);
      expect(await reservedFor(line)).toBe(0);
    });

    it('is nothing for a batch that has expired since, though another one is free', async () => {
      await room.batch('GLUE', 'OLD', day(5));
      await room.batch('GLUE', 'NEW', day(300));
      const order = await room.confirmed('sales', { with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: 'GLUE', quantity: 3 }] });
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'OLD', quantity: 3 }, { item: 'GLUE', batch: 'NEW', quantity: 9 }]);
      const send = (batch: string) => room.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity: 3, batch }] });
      const first = await send('OLD');
      await room.write('erp_batch', { id: room.idOf('OLD'), expires_on: day(-1) });
      const { draft } = await room.corrected(DELIVERY, first);
      expect(await reservedFor(order.lines[0])).toBe(0);
      expect(await room.call('manager', 'DELETE', `/data/${DELIVERY}/${draft.id}`)).toMatchObject({ ok: true });
      await room.corrected(DELIVERY, await send('NEW'));
      expect(await reservedFor(order.lines[0])).toBe(3);
    });

    it('is nothing for a return', async () => {
      const { line } = await room.sold(10, { reserve_stock: 'by_hand' });
      await room.desks(10);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: line, quantity: 6 }] });
      const back = await room.cameBack('sales', delivery, room.some(delivery, 2, true));
      const before = await reservedFor(line);
      await room.corrected(DELIVERY, back);
      expect(await reservedFor(line)).toBe(before);
    });
  });

  it('a return is corrected though its order is closed by now', async () => {
    const { order, receipt } = await tenInsteadOfTwelve();
    const back = await room.cameBack('purchase', receipt, room.some(receipt, 4));
    await room.did('purchase', 'close', { id: order.id });
    const { draft } = await room.corrected(RECEIPT, back);
    expect(await room.postGoods('purchase', draft as { id: string })).toMatchObject({ ok: true });
    expect(await onHand()).toBe(6);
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
