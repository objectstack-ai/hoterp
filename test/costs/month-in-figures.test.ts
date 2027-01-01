import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import { day } from '../fixtures/stock-company';
import { openClosing, type Closingroom } from './closing-room';

/** The money of the month in figures: rule 89 of docs/stages/03/design.md. What is about stock is in closing.test.ts. */
describe('Money in the month in figures', () => {
  let room: Closingroom;
  beforeAll(async () => {
    room = await openClosing();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  const owed = (side: MonthInFigures['customers']) => Object.fromEntries(side.open.map(({ currency, owed: amount }) => [currency, Number(amount)]));
  const posted = async (bill: { id: string }, bill_date: string) => {
    expect(await room.editBill(bill, { bill_date })).toMatchObject({ ok: true });
    await room.posted(bill);
  };

  it('EX-03-137: lines that cancel out', async () => {
    const tax = await room.rate(20);
    const lines = [{ quantity: 1, price: 100, tax }, { quantity: -1, price: 100, tax }];
    await room.posted(await room.draftSalesBill({ lines: [{ quantity: 1, price: 50, tax }, ...lines] }));
    expect((await room.running()).customers).toMatchObject({ billed: '50.00', taxes: [{ name: '20 percent', amount: '10.00' }] });
    await room.posted(await room.draftSalesBill({ lines }));
    expect((await room.running()).customers).toMatchObject({ billed: '50.00', taxes: [{ name: '20 percent', amount: '10.00' }] });
    expect(owed((await room.running()).customers)).toEqual({ USD: 60 });
  });

  it('EX-03-153: deposits and write-offs in the month', async () => {
    await room.exchange('EUR', 0.8, day(-60));
    const { owes, paid } = room.customersTill;
    const tax_rate = room.idOf(await room.rate(20, 'On desks'));
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 100 }], { date: day(-11) });
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180, tax_rate }] });
    await paid({ with: 'NORTH', date: day(-10), amount: 1000, lines: [{ order: sale.id, amount: 1000 }] });
    // 720.00 and the tax are billed, and the deposit is used for that.
    await room.delivered({ with: 'NORTH', date: day(-9), lines: [{ for: sale.line, quantity: 4 }] });
    await room.posted((await room.made(room.bill(sale)))[0]);
    const euros = await owes({ with: 'SOUTH', date: day(-9), amount: 500, currency: 'EUR' });
    await paid({ with: 'SOUTH', date: day(-5), amount: 480, currency: 'EUR', account_amount: 600, lines: [{ for: euros, amount: 480, written_off: 20, write_off_reason: 'early_payment_discount' }] });
    const dollars = await owes({ with: 'SOUTH', date: day(-9), amount: 105 });
    await paid({ with: 'SOUTH', date: day(-5), amount: 100, lines: [{ for: dollars, amount: 100, written_off: 5, write_off_reason: 'bank_charge' }] });
    const { customers, money } = await room.running();
    expect(owed(customers)).toEqual({ USD: 0, EUR: 0 });
    expect(customers.open.map(({ currency, deposits }) => [currency, deposits])).toEqual([['EUR', '0.00'], ['USD', '136.00']]);
    expect(customers.written_off).toEqual([{ currency: 'EUR', early_payment_discount: '20.00' }, { currency: 'USD', bank_charge: '5.00' }]);
    // The bank shows what came in in its own currency.
    expect(money).toMatchObject([{ currency: 'USD', received: '1700.00', paid: '0.00' }]);
  });

  it('EX-03-154: delivered, not billed, in euros', async () => {
    /** Both months lie in the past, whatever day it is. */
    const [january, february] = [(n: number) => day(n - 70), (n: number) => day(n - 39)];
    await room.exchange('EUR', 0.8, january(1));
    await room.exchange('EUR', 0.64, february(1));
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 50 }], { date: january(2) });
    const sale = await room.sold(10, { currency: 'EUR', order_date: january(2), lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
    await room.delivered({ with: 'NORTH', date: january(28), lines: [{ for: sale.line, quantity: 10 }] });
    await room.closedThrough(january(31));
    const atPrice = async () => [(await room.running()).delivered_not_billed.at_price, ...(await room.months()).map((month) => month.delivered_not_billed.at_price)];
    expect(await atPrice()).toEqual(['1250.00', '1000.00']);
    expect(await room.press('erp_sales_order', 'erp_reopen_sales_order', sale.id, 'sales')).toMatchObject({ ok: true });
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${sale.line}`, { price: 72 })).toMatchObject({ ok: true });
    expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', sale.id, 'sales')).toMatchObject({ ok: true });
    expect(await atPrice()).toEqual(['1125.00', '1000.00']);
  });

  it('a delivery that was reversed has no part in what the next one costs', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 100 }], { date: day(-11) });
    const sale = await room.sold(10);
    const deliver = (on: number) => room.delivered({ with: 'NORTH', date: day(on), lines: [{ for: sale.line, quantity: 4 }] });
    const first = await deliver(-10);
    expect(await room.reverseGoods('sales', first, { delivery_date: day(-8) })).toMatchObject({ ok: true });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 200 }], { date: day(-7) });
    await deliver(-6);
    await room.valued();
    expect((await room.running()).delivered_not_billed).toMatchObject({ at_cost: '600.00', came_back: '0.00' });
  });

  // Rule 89 takes a line as *Bill* would write it, and rules 51 and 36 leave its unit when that holds something else by now.
  it('a line whose unit was changed counts as Bill writes it: in the base unit', async () => {
    const varnish = await room.create('masterData', 'erp_item', { code: 'VARNISH', name: 'Varnish', base_unit: 'LTR', decimals: 3 });
    room.know('VARNISH', varnish.id);
    const box = await room.create('masterData', 'erp_item_unit', { item: varnish.id, unit: 'XBX', base_units_per_unit: 1.0005 });
    await room.receive('MAIN', [{ item: 'VARNISH', quantity: 10, unit_cost: 50 }], { date: day(-9) });
    const sale = await room.sold(2.2, { lines: [{ item: 'VARNISH', quantity: 2.2, unit: 'XBX', price: 501.88151 }] });
    await room.delivered({ with: 'NORTH', date: day(-5), lines: [{ for: sale.line, quantity: 2.2, unit: 'XBX' }] });
    const atPrice = async () => (await room.running()).delivered_not_billed.at_price;
    // 2.2 × 501.88151 = 1,104.139322
    expect(await atPrice()).toBe('1104.14');
    expect(await room.call('masterData', 'PATCH', `/data/erp_item_unit/${box.id}`, { base_units_per_unit: 2.12345 })).toMatchObject({ ok: true });
    // 2.2 boxes of 1.0005 are 2.201 litres, and one is 501.88151 ÷ 1.0005 = 501.63069: 1,104.089149
    expect(await atPrice()).toBe('1104.09');
    const [bill] = await room.made(room.bill(sale));
    expect(await room.rows('erp_sales_bill_line', { sales_bill: bill.id })).toMatchObject([{ unit: 'LTR', quantity: 2.201, price: 501.63069, amount: 1104.09 }]);
  });

  it('goods without an order count at the price of the day on which they left', async () => {
    const price = (valid_from: string, amount: number) => room.create('masterData', 'erp_sales_price', { item: room.idOf('DESK'), currency: 'USD', unit: 'H87', valid_from, price: amount });
    await price(day(-30), 100);
    await price(day(-6), 120);
    await price(day(-1), 150);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 50 }], { date: day(-20) });
    for (const [on, quantity] of [[-7, 1], [-6, 2], [-3, 1]]) await room.issue('MAIN', [{ item: 'DESK', quantity }], { reason: 'sale', customer: room.idOf('NORTH'), date: day(on) });
    // 100, twice 120 and 120.
    expect((await room.running()).delivered_not_billed.at_price).toBe('460.00');
  });

  it('EX-03-155: credited for goods', async () => {
    const order = await room.bought(10, 100, -20);
    const bill = await room.billed(-19, [{ order_line: order.line, quantity: 10, price: 100 }]);
    await room.cameBack('purchase', order.receipt, { ...room.some(order.receipt, 1), date: day(-18) });
    const credited_line = bill.lines[0];
    await room.credited(-10, [{ credited_line, quantity: 1 }]);
    await room.credited(-9, [{ credited_line, price: 100, price_only: true, for_goods_sent_back: true }]);
    await room.credited(-8, [{ credited_line, price: 50, price_only: true }]);
    await room.credited(-7, [{ price: 30 }]);
    expect((await room.running()).suppliers).toMatchObject({ billed: '720.00', credited: '280.00', credited_for_goods: '200.00' });
  });

  it('EX-03-251: the mark for goods sent back on what is not goods', async () => {
    const desks = await room.bought(5, 100, -20);
    const transport = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'ASSEMBLY', quantity: 1, price: 40 }] });
    const bill = await room.billed(-19, [{ order_line: desks.line, quantity: 5, price: 100 }, { order_line: transport.lines[0], quantity: 1, price: 40 }]);
    const marks = { price_only: true, for_goods_sent_back: true };
    const credit = await room.credited(-9, [{ credited_line: bill.lines[0], price: 100, ...marks }, { credited_line: bill.lines[1], price: 40, ...marks }, { price: 30, ...marks }]);
    const marked = async () => (await room.rows('erp_purchase_bill_line', { purchase_bill: credit.id })).sort((a, b) => a.line_number - b.line_number).map(({ for_goods_sent_back }) => Boolean(for_goods_sent_back));
    expect(await marked()).toEqual([true, false, false]);
    const figures = { credited: '170.00', credited_for_goods: '100.00' };
    expect((await room.running()).suppliers).toMatchObject(figures);
    // Posted before HotERP took the mark off.
    await room.write('erp_purchase_bill_line', { id: credit.lines[1], for_goods_sent_back: true });
    expect(await marked()).toEqual([true, true, false]);
    expect((await room.running()).suppliers).toMatchObject(figures);
  });

  it('what is in another currency is converted bill by bill, its tax too', async () => {
    await room.exchange('EUR', 0.8, day(-60));
    const tax = await room.rate(100, 'All again');
    // 0.01 euros are 0.0125 dollars: 0.01 on each bill, and 0.02 and no 0.03 for two.
    for (const on of [-9, -8]) await posted(await room.draftSalesBill({ currency: 'EUR', lines: [{ quantity: 1, price: 0.01, tax }] }), day(on));
    expect((await room.running()).customers).toMatchObject({ billed: '0.02', taxes: [{ amount: '0.02' }], open: [{ currency: 'EUR', owed: '0.04' }] });
  });

  it('a payment that is reversed lowers what was received or paid', async () => {
    const { paid, reversePayment } = room.suppliersTill;
    const { id } = await paid({ with: 'MILL', date: day(-9), amount: 70 });
    expect((await room.running()).money).toMatchObject([{ received: '0.00', paid: '70.00' }]);
    expect(await reversePayment(id, { payment_date: day(-3) })).toMatchObject({ ok: true });
    expect((await room.running()).money).toMatchObject([{ received: '0.00', paid: '0.00' }]);
  });

  it('an account whose currency was changed has a row for each', async () => {
    await room.exchange('EUR', 0.8, day(-60));
    const bank = room.idOf('Bank');
    await room.customersTill.paid({ with: 'NORTH', date: day(-9), amount: 100 });
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_money_account/${bank}`, { currency: 'EUR' })).toMatchObject({ ok: true });
    await room.customersTill.paid({ with: 'NORTH', date: day(-8), amount: 50, currency: 'EUR' });
    expect((await room.running()).money).toEqual([
      { money_account: bank, name: 'Bank', currency: 'EUR', received: '50.00', paid: '0.00' }, { money_account: bank, name: 'Bank', currency: 'USD', received: '100.00', paid: '0.00' },
    ]);
  });

  it('a payment that is reversed after its account got another currency leaves the row of its own', async () => {
    await room.exchange('EUR', 0.8, day(-60));
    const { paid, reversePayment } = room.customersTill;
    const inDollars = await paid({ with: 'NORTH', date: day(-9), amount: 100 });
    const inEuros = await paid({ with: 'NORTH', date: day(-8), amount: 50, currency: 'EUR', account_amount: 62 });
    expect((await room.running()).money).toMatchObject([{ currency: 'USD', received: '162.00' }]);
    expect(await room.call('accountsManager', 'PATCH', `/data/erp_money_account/${room.idOf('Bank')}`, { currency: 'EUR' })).toMatchObject({ ok: true });
    expect(await reversePayment(inDollars.id, { payment_date: day(-3) })).toMatchObject({ ok: true });
    expect((await room.running()).money).toMatchObject([{ currency: 'USD', received: '62.00', paid: '0.00' }]);
    expect(await reversePayment(inEuros.id, { payment_date: day(-3) })).toMatchObject({ ok: true });
    expect((await room.running()).money).toMatchObject([{ currency: 'USD', received: '0.00', paid: '0.00' }]);
    const reversals = await room.rows('erp_customer_payment', { status: 'reversal' });
    expect(reversals.map(({ currency, account_currency, account_amount }) => [currency, account_currency ?? null, account_amount == null ? null : Number(account_amount)]).sort()).toEqual([['EUR', 'USD', 62], ['USD', null, null]]);
  });

  it('what was billed before HotERP came is apart, and so is the cost of goods that were settled outside', async () => {
    const order = await room.bought(10, 100, -20);
    const settled = await room.draftPurchaseBill({ kind: 'settled_outside', note: 'Billed in the old system.', bill_date: day(-10), lines: [{ order_line: order.line, quantity: 4 }] }, 'accountsManager');
    expect(await room.suppliers.postBill(settled, 'accountsManager')).toMatchObject({ ok: true });
    await room.exchange('EUR', 0.8, day(-60));
    await room.posted(await room.draftSalesBill({ kind: 'opening', opening_amount: 400, currency: 'EUR' }, 'accountsManager'), 'accountsManager');
    expect(await room.running()).toMatchObject({ customers: { billed: '0.00', opening: '500.00' }, suppliers: { billed: '0.00', settled_outside: '400.00' } });
    await room.billReversed(settled, -5);
    expect((await room.running()).suppliers).toMatchObject({ billed: '0.00', settled_outside: '0.00' });
  });
});
