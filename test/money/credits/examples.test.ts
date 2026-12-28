import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { goods } from '../../orders/goods/acts';
import { till } from '../till';
import { openCrediting, type CreditOffice } from './acts';

/** The examples of docs/stages/03/examples.md that need a credit to a customer: rules 56 to 60. */
describe('Credits to customers', () => {
  let office: CreditOffice;
  beforeAll(async () => {
    office = await openCrediting();
  });
  afterAll(() => office?.close());
  beforeEach(() => office.empty());
  afterEach(async () => {
    await office.billsAddUp();
    await office.ordersAddUp();
  });
  const refused = async (credit: { id: string }, reason: RegExp) => {
    const answer = await office.postBill(credit);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_POSTED' });
    expect(answer.message).toMatch(reason);
    expect((await office.head(credit)).status).toBe('draft');
  };
  const nothing = async (on: { id: string }) => expect(await office.credit(on)).toMatchObject({ status: 409, code: 'NOTHING_TO_CREDIT' });

  it('EX-03-17 sent back', async () => {
    const { order, line, delivery } = await office.sold();
    await office.back(delivery, 2);
    expect(await office.toCredit(line)).toBe(2);
    expect(await office.sums(await office.credited(order))).toEqual([360, 0, 360]);
    expect(await office.progress(line)).toEqual({ billed: 8, to_bill: 0 });
    expect(await office.owes()).toBe(1440);
  });

  it('EX-03-18 sent back and replaced', async () => {
    const [one, two] = [await office.sold(), await office.sold()];
    for (const { order, delivery } of [one, two]) {
      await office.back(delivery, 2, { replacement: true });
      await nothing(order);
    }
    await office.delivered(one.line, 2);
    await nothing(one.order);
    expect(await office.progress(one.line)).toEqual({ billed: 10, to_bill: 0 });
    await office.did('sales', 'close', two.order);
    expect(await office.toCredit(two.line)).toBe(2);
  });

  it('EX-03-19 a price reduction, and EX-03-22 a bill that has a credit', async () => {
    const { line, bill } = await office.sold();
    const credit = await office.posted(await office.draftCredit(bill, [{ price: 50 }]));
    expect(await office.owes()).toBe(1750);
    expect((await office.progress(line)).billed).toBe(10);
    await refused(await office.draftCredit(bill, [{ price: 1760 }]), /1760\.00.*1750\.00 is left/);

    expect(await office.reverseBill(bill)).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED', message: expect.stringContaining((await office.head(credit)).bill_number) });
    await office.reversed(credit);
    await office.reversed(bill);
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-20 a credit with quantity but nothing back', async () => {
    const { line, bill } = await office.sold();
    await refused(await office.draftCredit(bill, [{ quantity: 1 }]), /At most 0 can be credited/);
    expect((await office.progress(line)).billed).toBe(10);
  });

  it('EX-03-80 goods come back one at a time', async () => {
    const { order, line, delivery, bill } = await office.sold(7, { price: 12.345, discount: 2.5 });
    expect((await office.sums(bill))[2]).toBe(84.25);
    const credits: number[] = [];
    for (let i = 0; i < 7; i++) {
      await office.back(delivery, 1);
      credits.push((await office.sums(await office.credited(order)))[2]);
    }
    expect(credits).toEqual([12.04, 12.04, 12.03, 12.04, 12.03, 12.04, 12.03]);
    expect((await office.progress(line)).billed).toBe(0);
    expect(await office.owes()).toBe(0);
  }, 60_000);

  it('EX-03-80, in another case a part of the price was credited before', async () => {
    const other = await office.sold();
    await office.posted(await office.draftCredit(other.bill, [{ price: 50 }]));
    await office.back(other.delivery, 10);
    expect(await office.sums(await office.credited(other.order))).toEqual([1750, 0, 1750]);
    expect((await office.progress(other.line)).billed).toBe(0);
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-132 reversed as of a day when some of it was back', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    const delivery = await office.delivered(order.lines[0], 10, { date: day(-8) });
    const back = await office.back(delivery, 3, { date: day(-7) });
    expect(await office.reverseGoods('sales', back, { delivery_date: day(-2) })).toMatchObject({ ok: true });
    const answer = await office.reverseGoods('sales', delivery, { delivery_date: day(-5) });
    expect(answer).toMatchObject({ ok: false, code: 'REVERSED_TOO_EARLY' });
    expect(answer.message).toContain(day(-2));
    expect(await office.reverseGoods('sales', delivery, { delivery_date: day(-2) })).toMatchObject({ ok: true });
    expect(await office.onHand()).toEqual({ 'DESK MAIN': 10 });
  });

  it('EX-03-133 a bill with tax is credited piece by piece', async () => {
    const { order, line, delivery, bill } = await office.sold(3, { price: 0.99, tax: await office.rate(7.25) });
    expect(await office.sums(bill)).toEqual([2.97, 0.22, 3.19]);
    const credits: number[][] = [];
    for (let i = 0; i < 3; i++) {
      await office.back(delivery, 1);
      credits.push(await office.sums(await office.credited(order)));
    }
    expect(credits).toEqual([[0.99, 0.07, 1.06], [0.99, 0.08, 1.07], [0.99, 0.07, 1.06]]);
    expect((await office.progress(line)).billed).toBe(0);
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-133, in another case a part of the price was credited before', async () => {
    const other = await office.sold(10, { tax: await office.rate(20) });
    expect(await office.sums(other.bill)).toEqual([1800, 360, 2160]);
    expect(await office.sums(await office.posted(await office.draftCredit(other.bill, [{ price: 50 }])))).toEqual([50, 10, 60]);
    await office.back(other.delivery, 10);
    expect(await office.sums(await office.credited(other.order))).toEqual([1750, 350, 2100]);
    expect((await office.progress(other.line)).billed).toBe(0);
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-134 a credit is reversed after its goods were billed again', async () => {
    const { order, line, delivery } = await office.sold();
    const back = await office.back(delivery, 2);
    const credit = await office.credited(order);
    expect(await office.reverseGoods('sales', back)).toMatchObject({ ok: true });
    const second = await office.billed(order);
    expect(await office.lines(second)).toEqual([[2, 'H87', 180, 360]]);
    const answer = await office.reverseBill(credit);
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED' });
    expect(answer.message).toContain((await office.head(second)).bill_number);
    await office.reversed(second);
    await office.reversed(credit);
    expect(await office.progress(line)).toEqual({ billed: 10, to_bill: 0 });
    expect(await office.owes()).toBe(1800);

    const other = await office.sold();
    await office.back(other.delivery, 2);
    await office.reversed(await office.credited(other.order));
    expect(await office.progress(other.line)).toEqual({ billed: 10, to_bill: 0 });
    expect(await office.toCredit(other.line)).toBe(2);
  });

  it('EX-03-137 lines that cancel out', async () => {
    const tax = await office.rate(20);
    const deduction = { category: office.idOf('Freight'), quantity: -1, price: 100, tax_rate: office.idOf(tax) };
    const order = (price: number) => office.ordered({ lines: [{ item: 'DESK', quantity: 1, price, tax }] });
    const [first, second] = [await order(50), await order(100)];
    await office.delivered(first.lines[0], 1);
    const delivery = await office.delivered(second.lines[0], 1);
    const [draft] = await office.made(office.bill([first, second]));
    expect(await office.addBillLine(draft, deduction)).toMatchObject({ ok: true });
    await office.posted(draft);
    expect(await office.sums(draft)).toEqual([50, 10, 60]);
    await office.back(delivery, 1);
    const answer = await office.credit(second);
    expect(answer.data.deductions).toBe((await office.head(draft)).bill_number);
    expect(answer.data).not.toHaveProperty('redirectUrl'); // the dialog has to be read
    expect(await office.sums(await office.posted(answer.data.drafts[0]))).toEqual([100, 20, 120]);

    const third = await order(100);
    await office.delivered(third.lines[0], 1);
    const [other] = await office.made(office.bill(third));
    expect(await office.addBillLine(other, deduction)).toMatchObject({ ok: true });
    await office.posted(other);
    expect(await office.sums(other)).toEqual([0, 0, 0]);
    expect(await office.rows('erp_receivable', { source_record: other.id })).toEqual([]);
    // Its lines have 20.00 and −20.00, as the credit of the first one says.
    expect(await office.sums(await office.posted(await office.draftCredit(other, [{ price: 100 }])))).toEqual([100, 20, 120]);
  });

  it('EX-03-138 one credit for two bills, the case in which nothing is paid', async () => {
    const tax = await office.rate(20);
    const [a, b] = [await office.sold(10, { price: 100, tax }), await office.sold(5, { price: 100, tax })];
    await office.back(a.delivery, 2);
    await office.back(b.delivery, 1);
    const credit = await office.credited([a.order, b.order]);
    expect((await office.sums(credit))[2]).toBe(360);
    const open = new Map((await office.openItems()).map((item) => [item.source_record, Number(item.open_amount)]));
    expect([a.bill, b.bill, credit].map(({ id }) => open.get(id))).toEqual([960, 480, 0]);
  });

  it('EX-03-138 one credit for two bills, the first of which is paid', async () => {
    const tax = await office.rate(20);
    const [a, b] = [await office.sold(10, { price: 100, tax }), await office.sold(5, { price: 100, tax })];
    await till(office).paid({ amount: 1200, lines: [{ for: a.bill.id, amount: 1200 }] });
    await office.back(a.delivery, 2);
    await office.back(b.delivery, 1);
    const credit = await office.credited([a.order, b.order]);
    const open = new Map((await office.openItems()).map((item) => [item.source_record, Number(item.open_amount)]));
    expect([a.bill, b.bill, credit].map(({ id }) => open.get(id))).toEqual([0, 480, -240]);
  });

  it('EX-03-139 goods that cost nothing come back', async () => {
    const { order, line, delivery, bill } = await office.sold(10, { discount: 100 });
    await office.back(delivery, 2);
    const credit = await office.credited(order);
    expect(await office.sums(credit)).toEqual([0, 0, 0]);
    expect(await office.openItems()).toEqual([]);
    expect(await office.progress(line)).toEqual({ billed: 8, to_bill: 0 });
    expect(await office.toCredit(line)).toBe(0);
    await refused(await office.draftCredit(bill, [{ price: 0 }]), /comes to nothing/);

    const other = await office.sold();
    await office.posted(await office.draftCredit(other.bill, [{ price: 1800 }]));
    await office.back(other.delivery, 2);
    expect(await office.sums(await office.credited(other.order))).toEqual([0, 0, 0]);
    expect((await office.progress(other.line)).billed).toBe(8);
  });

  it('EX-03-141 a credit dated before the goods were back', async () => {
    const { delivery, bill } = await office.sold(10, { on: day(-10) });
    await office.back(delivery, 2, { date: day(-2) });
    const credit = await office.draftCredit(bill, [{ quantity: 2 }], { bill_date: day(-5) });
    await refused(credit, /fewer DESK would be billed than had been delivered/);
    await office.dated(credit, day(-2));
    expect(await office.sums(await office.posted(credit))).toEqual([360, 0, 360]);
  });

  it('EX-03-143 settled outside, with tax, for a customer', async () => {
    const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180, tax: await office.rate(20) }] });
    const delivery = await office.delivered(order.lines[0], 10);
    const [outside] = await office.made(office.settle([order.lines[0]]));
    await office.posted(outside, 'accountsManager');
    expect(await office.sums(outside)).toEqual([1800, 360, 2160]);
    expect(await office.owes()).toBe(0);
    await office.back(delivery, 2);
    expect(await office.sums(await office.credited(order))).toEqual([360, 72, 432]);
    expect(await office.owes()).toBe(-432);
    expect((await office.progress(order.lines[0])).billed).toBe(8);
  });

  it('EX-03-157 a bill reversed as of a day on which its credit still held', async () => {
    const { order, line, delivery, bill } = await office.sold(10, { on: '2026-01-05' });
    await office.back(delivery, 10, { date: '2026-01-10' });
    const [credit] = await office.made(office.credit(order));
    await office.dated(credit, '2026-01-10');
    await office.posted(credit);
    await office.reversed(credit, '2026-02-01');
    const answer = await office.reverseBill(bill, '2026-01-20');
    expect(answer).toMatchObject({ status: 409, code: 'BILL_NOT_REVERSED' });
    expect(answer.message).toContain('2026-02-01');
    await office.reversed(bill, '2026-02-01');
    expect((await office.progress(line)).billed).toBe(0);
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-172 a sale without an order, taken back: its credit gives back no goods', async () => {
    await office.receive('MAIN', [{ item: 'DESK', quantity: 5 }], { date: day(-6) });
    const movement = await office.issue('MAIN', [{ item: 'DESK', quantity: 5 }], { customer: office.idOf('NORTH'), date: day(-6) });
    const bill = await office.posted(await office.draftSalesBill({ bill_date: day(-4), lines: [{ movement_line: movement.lines[0], quantity: 5, price: 180 }] }));
    const reverse = (date?: string) => office.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', date ? { movement_date: date } : {});
    const { bill_number } = await office.head(bill);
    expect(await reverse()).toMatchObject({ code: 'GOODS_ARE_BILLED', message: expect.stringContaining(bill_number) });
    const credit = await office.posted(await office.draftCredit(bill, [{ price: 900 }], { bill_date: day(-3) }));
    expect(await reverse()).toMatchObject({ code: 'GOODS_ARE_BILLED' });
    await office.reversed(credit, day(-3));
    await office.reversed(bill, day(-2));
    expect(await reverse(day(-3))).toMatchObject({ code: 'GOODS_ARE_BILLED' });
    expect(await reverse(day(-2))).toMatchObject({ ok: true });
    expect(await office.owes()).toBe(0);
  });

  it('EX-03-175 the unit of a credit that Credit makes', async () => {
    await office.batch('GLUE', 'L1');
    /** NORTH's bill, and 3 kg of GLUE and 3 litres of OIL that came back. */
    const broughtBack = async () => {
      const order = await office.ordered({ lines: [{ item: 'GLUE', quantity: 4, unit: UNITS.pail, price: 25 }, { item: 'OIL', quantity: 2, unit: UNITS.usGallon, price: 20 }] });
      await office.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }, { item: 'OIL', quantity: 7.571 }]);
      const [glue, oil] = order.lines;
      const delivery = await goods(office).delivered({ with: 'NORTH', lines: [{ for: glue, batch: 'L1', quantity: 10, unit: UNITS.kilogram }, { for: oil, quantity: 7.571, unit: UNITS.litre }] });
      const bill = await office.billed(order);
      expect((await office.lines(bill)).map(([, , , amount]) => amount)).toEqual([100, 40]);
      await office.cameBack('sales', delivery, { lines: delivery.lines.map((of) => ({ of, quantity: 3 })) });
      return { order, bill };
    };
    const said = async (credit: { id: string }) => (await office.lines(credit)).map(([quantity, unit, , amount]) => [quantity, unit, amount]);
    const wanted = [[1.2, UNITS.pail, 30], [3, UNITS.litre, 15.85]];

    const { order } = await broughtBack();
    const [ofOrder] = await office.made(office.credit(order));
    expect(await said(ofOrder)).toEqual(wanted);
    await office.posted(ofOrder);

    const { bill } = await broughtBack();
    const [ofBill] = await office.made(office.creditBill(bill));
    expect(await said(ofBill)).toEqual(wanted);
    const [ofPrice] = await office.made(office.creditBill(bill, true));
    expect((await office.billLines(ofPrice)).map(({ item, price_only, amount }) => [office.codeOf(item), price_only, amount ?? null])).toEqual([['GLUE', true, null], ['OIL', true, null]]);
  });

  it('EX-03-187 a quantity without a unit', async () => {
    await office.batch('GLUE', 'L1');
    const { lines: [glue] } = await office.ordered({ lines: [{ item: 'GLUE', quantity: 5, unit: UNITS.pail, price: 25 }] });
    await office.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 12.5 }]);
    const delivery = await goods(office).delivered({ with: 'NORTH', lines: [{ for: glue, batch: 'L1', quantity: 5, unit: UNITS.pail }] });
    const said = async (bill: { id: string }) => (await office.billLines(bill)).map(({ quantity, unit, base_quantity, amount }) => [Number(quantity), unit, Number(base_quantity), Number(amount)]);

    const bill = await office.posted(await office.draftSalesBill({ lines: [{ order_line: glue, quantity: 5 }] }));
    expect(await said(bill)).toEqual([[5, UNITS.pail, 12.5, 125]]);
    await office.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 2 }] });
    const [{ id: credited_line }] = await office.billLines(bill);
    const credit = await office.posted(await office.draftSalesBill({ kind: 'credit', lines: [{ credited_line, quantity: 2 }] }));
    expect(await said(credit)).toEqual([[2, UNITS.pail, 5, 50]]);
  });

  it('EX-03-186 credits from the older and the newer bill', async () => {
    /** 6 DESK billed at 180.00, 4 at 170.00, and so many back. */
    const twice = async (back: number) => {
      const order = await office.ordered({ lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
      const [line] = order.lines;
      const delivery = await office.delivered(line, 10);
      const older = await office.posted(await office.draftSalesBill({ lines: [{ order_line: line, quantity: 6 }] }));
      await office.did('sales', 'reopen', order);
      await office.editOrderLine('sales', line, { price: 170 });
      await office.did('sales', 'confirm', order);
      const newer = await office.billed(order);
      await office.back(delivery, back);
      return { order, older, newer };
    };
    const drafted = async (answer: ReturnType<CreditOffice['credit']>) => {
      const [draft, ...others] = await office.made(answer);
      expect(others).toEqual([]);
      return { draft, lines: (await office.lines(draft)).map(([quantity, , price, amount]) => [quantity, price, amount]) };
    };

    const few = await twice(3);
    const { draft, lines } = await drafted(office.creditBill(few.older));
    expect(lines).toEqual([[3, 180, 540]]);
    expect(await office.credit(few.order)).toMatchObject({ code: 'NOTHING_TO_CREDIT', message: expect.stringContaining((await office.head(draft)).bill_number) });

    const many = await twice(8);
    expect((await drafted(office.creditBill(many.newer))).lines).toEqual([[4, 170, 680]]);
    expect((await drafted(office.credit(many.order))).lines).toEqual([[4, 180, 720]]);
  });
});
