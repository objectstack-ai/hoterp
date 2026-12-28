import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { openCreditingFromSuppliers, type CreditingFromSuppliers } from './supplier-acts';

/** What the rules on credits from suppliers refuse, allow and propose, where docs/stages/03/examples.md has no example: rules 57, 59, 69, 71 and 72 of design.md. */
describe('Credits from suppliers, refused and allowed', () => {
  let office: CreditingFromSuppliers;
  beforeAll(async () => {
    office = await openCreditingFromSuppliers();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });
  const NOT_POSTED = { status: 409, code: 'BILL_NOT_POSTED' };
  const NEEDS_ACCEPTANCE = { status: 409, code: 'DIFFERENCE_NOT_ACCEPTED' };
  const postable = async (credit: { id: string }) => {
    await office.withPaper(credit);
    return office.postBill(credit);
  };

  it('a credit is not posted when the unit holds something else on the bill by now, but for the price only it is', async () => {
    const order = await office.bought({ lines: [{ item: 'SCREW', quantity: 2, unit: 'XBX', price: 40 }] });
    const bill = await office.draftPurchaseBill({ lines: [{ order_line: order.lines[0], quantity: 2, unit: 'XBX' }] });
    const credit = await office.draftCredit(bill, [{ quantity: 1 }]);
    const lower = await office.draftCredit(bill, [{ price: 5 }]);
    expect(await office.press('erp_purchase_order', 'erp_reopen_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    await office.unitHolds('SCREW', 'XBX', 100);
    for (const values of [{ unit: 'H87' }, { unit: 'XBX', price: 40 }]) expect(await office.call('purchasing', 'PATCH', `/data/erp_purchase_order_line/${order.lines[0]}`, values)).toMatchObject({ ok: true });
    expect(await office.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing')).toMatchObject({ ok: true });
    // The line of the bill is saved again, and that of the credit is not.
    const [line] = await office.billLines(bill);
    for (const quantity of [1, 2]) expect(await office.editBillLine(line.id, { quantity })).toMatchObject({ ok: true });
    await office.posted(bill);

    const refused = await office.postBill(credit);
    expect(refused).toMatchObject(NOT_POSTED);
    expect(refused.message).toContain(`Line 1: the unit of SCREW holds 200 on this line and 100 on ${(await office.head(bill)).bill_number}. Delete the line and enter it again.`);
    expect(await office.postBill(lower)).toMatchObject({ ok: true });
    expect(await office.postBill(await office.draftCredit(bill, [{ quantity: 1 }]))).toMatchObject({ ok: true });
  });

  describe('the paper', () => {
    it('has a number that no other credit of the supplier has, and a bill may have the same', async () => {
      const { bill, order, receipt } = await office.supplied();
      const { supplier_bill_number: number } = await office.head(bill);
      await office.back(receipt, 1);
      await office.credited(order, { number });
      const again = await office.draftCredit(bill, [{ price: 5 }]);
      await office.editBill(again, { supplier_bill_number: number });
      expect(await office.postBill(again)).toMatchObject({ ...NOT_POSTED, message: expect.stringContaining(number) });
      await office.editBill(again, { supplier_bill_number: null });
      expect(await office.postBill(again)).toMatchObject(NOT_POSTED);
    });

    it('comes to what the credit comes to', async () => {
      const { bill } = await office.supplied();
      const credit = await office.draftCredit(bill, [{ price: 50 }]);
      await office.editBill(credit, { total_on_paper: 51 });
      expect(await office.postBill(credit)).toMatchObject({ ...NOT_POSTED, message: expect.stringMatching(/51\.00.*50\.00/) });
    });

    it('may be there before the goods go back, when more is billed than came', async () => {
      const { bill } = await office.supplied(10, { came: 6 });
      expect(await office.postBill(await office.draftCredit(bill, [{ quantity: 4 }]))).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(600);
    });
  });

  it('is of a bill, not of another credit', async () => {
    const { bill } = await office.supplied();
    const credit = await office.draftCredit(bill, [{ price: 5 }]);
    await office.posted(credit);
    expect(await office.creditBill(credit, true)).toMatchObject({ code: 'NOTHING_TO_CREDIT', message: expect.stringMatching(/^Only a bill is credited, and \S+ is none\.$/) });
  });

  describe('an amount that is typed', () => {
    const twoBack = async () => {
      const goods = await office.supplied(10, { tax: await office.rate(20) });
      await office.back(goods.receipt, 2);
      const [credit] = await office.made(office.credit(goods.order));
      const [line] = await office.billLines(credit);
      return { ...goods, credit, creditLine: line.id as string };
    };

    it('may be anything up to what is left, and takes its part of the tax', async () => {
      const { credit, creditLine, line, bill } = await twoBack();
      expect(await office.editBillLine(creditLine, { amount: 150 })).toMatchObject({ ok: true });
      expect(await office.sums(credit)).toEqual([150, 30, 180]);
      expect(await postable(credit)).toMatchObject({ ok: true });
      expect((await office.progress(line)).billed).toBe(8);
      expect(await office.owed()).toBe(1020);
      // 850.00 is left for the 8 that are still billed.
      expect(await office.sums(await office.draftCredit(bill, [{ quantity: 8 }]))).toEqual([850, 170, 1020]);
    });

    it('is not more than what is left', async () => {
      const { credit, creditLine } = await twoBack();
      expect(await office.editBillLine(creditLine, { amount: 1000.01 })).toMatchObject({ ok: true });
      expect(await postable(credit)).toMatchObject({ ...NOT_POSTED, message: expect.stringMatching(/1000\.01 is too much\. 1000\.00 is left/) });
    });

    it('stays until the quantity changes, and is worked out again when it is emptied', async () => {
      const { credit, creditLine } = await twoBack();
      await office.editBillLine(creditLine, { amount: 150 });
      await office.editBillLine(creditLine, { description: 'Scratched' });
      expect(await office.sums(credit)).toEqual([150, 30, 180]);
      await office.editBillLine(creditLine, { quantity: 1 });
      expect(await office.sums(credit)).toEqual([100, 20, 120]);
      await office.editBillLine(creditLine, { amount: 90 });
      await office.editBillLine(creditLine, { amount: null });
      expect(await office.sums(credit)).toEqual([100, 20, 120]);
      expect((await office.billLines(credit))[0].amount_typed).toBeFalsy();
    });

    it('is not below zero on a line that names a bill, or more could be credited than was billed', async () => {
      const { credit, creditLine, bill } = await twoBack();
      expect(await office.editBillLine(creditLine, { amount: -50 })).toMatchObject({
        status: 400, message: 'Line 1: -50 is below zero. Enter what the supplier gives back without a minus sign.',
      });
      const [{ id: credited_line }] = await office.billLines(bill);
      expect(await office.addBillLine(credit, { credited_line, price_only: true, quantity: 1, price: 0, amount: -50 })).toMatchObject({ status: 400, message: expect.stringMatching(/^Line 2: -50 is below zero/) });
      expect(await office.sums(credit)).toEqual([200, 40, 240]);
      // It does not get past Post either, whoever wrote it.
      const priced = await office.draftCredit(bill, [{ price: 150 }, { price: 10 }]);
      await office.write('erp_purchase_bill_line', { id: priced.lines[1], amount: -50, amount_typed: true });
      expect(await office.postBill(priced)).toMatchObject({ ...NOT_POSTED, message: expect.stringContaining('Line 2: -50.00 is below zero.') });
    });

    it('may be below zero on a line that names no bill', async () => {
      const credit = await office.draftPurchaseBill({ kind: 'credit', lines: [{ quantity: 1, price: 30 }, { quantity: -1, price: 10 }] });
      expect(await office.editBillLine(credit.lines[1], { amount: -10.01 })).toMatchObject({ ok: true });
      expect(await postable(credit)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(-19.99);
    });

    it('has no more decimals than its currency', async () => {
      const { creditLine } = await twoBack();
      expect(await office.editBillLine(creditLine, { amount: 150.001 })).toMatchObject({ status: 400, message: '150.001 has more than the 2 decimals of USD.' });
    });

    it('of a line that names no bill needs somebody when it is far off', async () => {
      const credit = await office.draftPurchaseBill({ kind: 'credit', lines: [{ quantity: 3, price: 10 }] });
      expect(await office.editBillLine(credit.lines[0], { amount: 30.06 })).toMatchObject({ ok: true });
      expect(await postable(credit)).toMatchObject(NEEDS_ACCEPTANCE);
      expect(await office.accept(credit)).toMatchObject({ ok: true });
      expect(await office.postBill(credit)).toMatchObject({ ok: true });
      expect(await office.owed()).toBe(-30.06);
    });
  });

  describe('a tax that is typed', () => {
    it('changes what is owed, and not what is left of the tax of the bill', async () => {
      const { order, bill, receipt } = await office.supplied(3, { price: 0.99, tax: await office.rate(7.25) });
      await office.back(receipt, 1);
      const [first] = await office.made(office.credit(order));
      expect(await office.typeTax(first, 0.08)).toMatchObject({ ok: true });
      expect(await office.sums(first)).toEqual([0.99, 0.08, 1.07]);
      expect(await postable(first)).toMatchObject({ ok: true });
      expect(Number((await office.billLines(first))[0].tax)).toBe(0.07);
      expect(await office.owed()).toBe(2.12);
      await office.back(receipt, 2);
      // 0.15 is left of the tax of 0.22, as if nothing had been typed.
      expect(await office.sums(await office.draftCredit(bill, [{ quantity: 2 }]))).toEqual([1.98, 0.15, 2.13]);
    });

    it('is shared over the bills that the credit names', async () => {
      const tax = await office.rate(20);
      const [a, b] = [await office.supplied(10, { tax }), await office.supplied(5, { tax })];
      await office.back(a.receipt, 2);
      await office.back(b.receipt, 1);
      const [credit] = await office.made(office.credit([a.order, b.order]));
      expect(await office.typeTax(credit, 60.3)).toMatchObject({ ok: true });
      expect(await postable(credit)).toMatchObject({ ok: true });
      // 60.30 on 200.00 and 100.00: 40.20 and 20.10.
      expect((await office.openItems()).map((item) => Number(item.open_amount))).toEqual([959.8, 479.9, 0]);
    });

    it('needs somebody when it is more than 1 percent off', async () => {
      const { bill } = await office.supplied(10, { tax: await office.rate(20) });
      const credit = await office.draftCredit(bill, [{ price: 100 }]);
      expect(await office.typeTax(credit, 20.21)).toMatchObject({ ok: true });
      expect(await postable(credit)).toMatchObject({ ...NEEDS_ACCEPTANCE, message: expect.stringMatching(/20\.21.*20\.00/) });
      expect(await office.accept(credit, 'accounts')).toMatchObject({ ok: false });
      expect(await office.accept(credit)).toMatchObject({ ok: true });
      expect(await office.postBill(credit)).toMatchObject({ ok: true });
    });

    it('stays while the amount that it is on stays', async () => {
      const { bill } = await office.supplied(10, { tax: await office.rate(20) });
      const credit = await office.draftCredit(bill, [{ price: 100 }]);
      await office.typeTax(credit, 20.05);
      await office.editBillLine(credit.lines[0], { description: 'Scratched' });
      expect(await office.sums(credit)).toEqual([100, 20.05, 120.05]);
      await office.editBillLine(credit.lines[0], { price: 50 });
      expect(await office.sums(credit)).toEqual([50, 10, 60]);
    });
  });

  it('nothing is to accept on a credit without anything typed over', async () => {
    const { bill } = await office.supplied();
    expect(await office.accept(await office.draftCredit(bill, [{ price: 50 }]))).toMatchObject({ status: 409, code: 'NO_DIFFERENCE' });
  });

  describe('goods without an order', () => {
    const bought = async () => {
      const movement = await office.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 20 }], { supplier: office.idOf('MILL') });
      const [draft] = await office.made(office.billGoods(movement));
      return { movement, line: movement.lines[0], bill: await office.posted(draft) };
    };

    it('are credited with their quantity once their receipt is reversed', async () => {
      const { movement, line, bill } = await bought();
      const early = await office.draftCredit(bill, [{ quantity: 5 }]);
      expect(await office.postBill(early)).toMatchObject({ ...NOT_POSTED, message: expect.stringMatching(/At most 0 can be credited.*Send them back with a stock movement, then credit them with Price Only/) });
      expect(await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager')).toMatchObject({ ok: true });
      expect(await office.creditGoods([line])).toMatchObject({ code: 'NOTHING_TO_CREDIT' }); // it is on the draft
      expect(await office.call('accounts', 'DELETE', `/data/erp_purchase_bill/${early.id}`)).toMatchObject({ ok: true });
      const [credit] = await office.made(office.creditGoods([line]));
      expect(await office.lines(credit)).toEqual([[5, 'H87', 20, 100]]);
      expect(await postable(credit)).toMatchObject({ ok: true });
      expect(await office.progress(line, 'erp_stock_movement_line')).toEqual({ billed: 0, to_bill: 0, not_here: 0 });
      expect(await office.owed()).toBe(0);
    });

    it('are credited from the bill too', async () => {
      const { movement, bill } = await bought();
      await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager');
      expect(await office.lines((await office.made(office.creditBill(bill)))[0])).toEqual([[5, 'H87', 20, 100]]);
    });
  });

  it('for goods sent back is marked only on what gives back money and no goods', async () => {
    const { bill, receipt, order } = await office.supplied();
    await office.back(receipt, 2);
    const [credit] = await office.made(office.credit(order));
    const [line] = await office.billLines(credit);
    await office.editBillLine(line.id, { for_goods_sent_back: true });
    expect((await office.billLines(credit))[0].for_goods_sent_back).toBeFalsy();
    const other = await office.draftCredit(bill, [{ price: 20, for_goods_sent_back: true }]);
    const [marked] = await office.billLines(other);
    expect(marked.for_goods_sent_back).toBe(true);
    // Whatever else is changed on it, it stays.
    await office.editBillLine(marked.id, { price: 10 });
    expect((await office.billLines(other))[0].for_goods_sent_back).toBe(true);
  });

  it('is reversed also when the goods were billed again, which show as billed and not here', async () => {
    const { order, line, receipt } = await office.supplied(10);
    const back = await office.back(receipt, 2);
    const credit = await office.credited(order);
    await office.reversedGoods('purchase', back);
    await office.billed(order);
    expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0, not_here: 0 });
    await office.reversed(credit);
    expect(await office.progress(line)).toEqual({ billed: 12, to_bill: 0, not_here: 2 });
    expect(await office.owed()).toBe(1200);
  });

  it('a bill that a credit names is reversed after that credit', async () => {
    const { bill } = await office.supplied();
    const credit = await office.draftCredit(bill, [{ price: 50 }]);
    await office.postBill(credit);
    expect(await office.reverseBill(bill)).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED', message: expect.stringContaining((await office.head(credit)).bill_number) });
    await office.reversed(credit);
    await office.reversed(bill);
    expect(await office.owed()).toBe(0);
  });

  it('a draft made by Credit is in the unit of the bill where the quantity comes out exactly in it, also for goods without an order', async () => {
    const { id, lines: [line] } = await office.bought({ lines: [{ item: 'SCREW', unit: UNITS.box, quantity: 3, price: 20 }] });
    const receipt = await office.came(line, 600);
    await office.billed({ id });
    await office.back(receipt, 50);
    expect(await office.lines((await office.made(office.credit({ id })))[0])).toEqual([[0.25, UNITS.box, 20, 5]]);

    const movement = await office.receive('MAIN', [{ item: 'SCREW', unit: UNITS.box, quantity: 2, unit_cost: 20 }], { supplier: office.idOf('MILL') });
    const [bill] = await office.made(office.billGoods(movement));
    const [[quantity, unit, price]] = await office.lines(bill);
    await office.posted(bill);
    expect(await office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager')).toMatchObject({ ok: true });
    expect(await office.lines((await office.made(office.creditGoods(movement.lines)))[0])).toEqual([[quantity, unit, price, Number(quantity) * Number(price)]]);
  });

  it('Credit says what it left out, and is for Accounts', async () => {
    const [here, gone] = [await office.supplied(), await office.supplied(5, { came: 0 })];
    await office.did('purchase', 'close', gone.order);
    const answer = await office.credit([here.order, gone.order]);
    expect(answer).toMatchObject({ ok: true, data: { drafts: [{ party: expect.any(String), lines: 1, total: '500.00' }], succeeded: [gone.order.id], failed: [{ id: here.order.id }] } });
    expect(await office.credit(gone.order)).toMatchObject({ code: 'NOTHING_TO_CREDIT', message: expect.stringContaining(answer.data.drafts[0].number) });
    for (const role of ['clerk', 'purchasing', 'sales'] as const) expect([403, 404], role).toContain((await office.credit(gone.order, role)).status);
    expect(await office.creditBill(here.bill)).toMatchObject({ code: 'NOTHING_TO_CREDIT', message: expect.stringContaining('Price Only') });
  });
});
