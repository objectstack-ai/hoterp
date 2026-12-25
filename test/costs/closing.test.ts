import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MonthInFigures } from '../../src/logic/accounts/month-in-figures';
import { day } from '../fixtures/stock-company';
import { openClosing, type Closingroom } from './closing-room';

/** Rules 86 to 89 of docs/stages/03/design.md. The random stories hold every figure of stock against the second calculation: stories.test.ts. */
describe('Closing the accounts', () => {
  let room: Closingroom;
  const T = day(0);
  beforeAll(async () => {
    room = await openClosing();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    // Start and changes are the end, in every month that was closed and in the one that runs.
    for (const { stock } of [...(await room.months()), await room.running()])
      expect(Math.round(Object.values(stock.changes).reduce((sum, amount) => sum + Number(amount), Number(stock.start)) * 100)).toBe(Math.round(Number(stock.end) * 100));
  });
  const stock = ({ stock: { start, changes, end } }: MonthInFigures) => ({ start: Number(start), end: Number(end), ...Object.fromEntries(Object.entries(changes).map(([cause, amount]) => [cause, Number(amount)])) });
  /** The month of EX-03-73, without the payment. */
  const month = async () => {
    const order = await room.bought(10, 100, -10);
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    await room.delivered({ with: 'NORTH', date: day(-8), lines: [{ for: sale.line, quantity: 4 }] });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: day(-7) });
    const bill = await room.billed(-6, [{ order_line: order.line, quantity: 6, price: 110 }]);
    return { order, sale, bill };
  };

  it('EX-03-68: a closed month stays as it was', async () => {
    const order = await room.bought(10, 100, -10);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'own_use', date: day(-8) });
    await room.closedThrough(day(-5));
    await room.billed(-2, [{ order_line: order.line, quantity: 10, price: 103 }]);
    await room.valued();
    expect((await room.months()).map(stock)).toEqual([{ start: 0, bought: 1000, own_use: -400, end: 600 }]);
    expect(stock(await room.running())).toEqual({ start: 600, bought: 30, own_use: -12, end: 618 });
  });

  it('EX-03-69: when accounts can be closed', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 10 }], { date: day(-9) });
    await room.closeThrough(day(-5));
    expect(await room.closeAccounts(day(-3))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: `Stock is closed only through ${day(-5)}. Ask a stock manager to close it through ${day(-3)} first.` });
    await room.run(); // at the very moment of the posting: what may still be on its way counts as new
    expect(await room.closeAccounts(day(-5))).toMatchObject({ code: 'ACCOUNTS_NOT_CLOSED', message: expect.stringMatching(/^The cost of these items is still being worked out: DESK\. Try again in \d+ minutes\.$/) });
    await room.valued();
    expect(await room.closeAccounts(day(-5))).toMatchObject({ ok: true, data: { closed: day(-5) } });
    expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(-8) })).toMatchObject({ ok: false, message: `Accounts are closed through ${day(-5)}, so stock is not reopened to an earlier day. Ask the accounts manager to reopen the accounts first.` });
    expect(await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(-5) })).toMatchObject({ ok: true });
  });

  it('EX-03-73: the month in figures', async () => {
    const { sale } = await month();
    // NORTH is billed for 3 of the 4.
    const [draft] = await room.made(room.bill(sale));
    await room.editBill(draft, { bill_date: day(-5) });
    await room.editBillLine((await room.billLines(draft))[0].id, { quantity: 3 });
    await room.posted(draft);
    const [owed] = await room.openItems();
    await room.owes('purchase', { with: 'MILL', on: -6, amount: 660 });
    await room.paid('sales', { with: 'NORTH', on: -4, amount: 300, settles: [{ item: owed.id, amount: 300 }] });
    await room.valued();
    const running = await room.running();
    expect(stock(running)).toEqual({ start: 0, bought: 1060, sold: -424, scrap: -106, end: 530 });
    expect(running).toMatchObject({
      from: null, through: T, currency: 'USD', received_not_billed: '400.00', billed_not_here: '0.00', delivered_not_billed: { at_cost: '106.00', at_price: '180.00' },
      customers: { billed: '540.00', open: [{ currency: 'USD', owed: '240.00', deposits: '0.00' }] }, suppliers: { billed: '660.00', open: [{ currency: 'USD', owed: '660.00', deposits: '0.00' }] },
      money: [{ name: 'Bank', currency: 'USD', received: '300.00', paid: '0.00' }],
    });
  });

  it('EX-03-92: a bill that is reversed in the next month', async () => {
    const [january, february] = [-60, -20];
    const sale = await room.sold(1, { lines: [{ item: 'DESK', quantity: 1, price: 500 }], order_date: day(january) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1, unit_cost: 100 }], { date: day(january) });
    await room.delivered({ with: 'NORTH', date: day(january), lines: [{ for: sale.line, quantity: 1 }] });
    const [bill] = await room.made(room.bill(sale));
    await room.editBill(bill, { bill_date: day(january) });
    await room.posted(bill);
    await room.closedThrough(day(january + 10));
    await room.reversed(bill, day(february));
    await room.closedThrough(day(february + 10));
    expect((await room.months()).map(({ from, customers: { billed, open } }) => [from, Number(billed), Number(open[0].owed)])).toEqual([[null, 500, 500], [day(january + 11), -500, 0]]);
  });

  it('EX-03-103: a month that is reopened and closed again', async () => {
    const { order } = await month();
    await room.closedThrough(day(-4));
    expect(await room.closeAccounts(day(-7))).toMatchObject({ ok: true, data: { reopened: day(-7) } });
    await room.billed(-6, [{ order_line: order.line, quantity: 4, price: 100 }]);
    await room.valued();
    expect(await room.closeAccounts(day(-4))).toMatchObject({ ok: true, data: { closed: day(-4) } });
    const months = await room.months();
    // The reopening has no figures, and the first closing does not end on a closed day any more: so the second is of the same time.
    expect(months.map(stock)).toEqual([{ start: 0, bought: 1060, sold: -424, scrap: -106, end: 530 }, { start: 0, bought: 1060, sold: -424, scrap: -106, end: 530 }]);
    expect(months.map(({ from, received_not_billed, suppliers }) => [from, Number(received_not_billed), Number(suppliers.billed)])).toEqual([[null, 400, 660], [null, 0, 1060]]);
  });

  it('EX-03-131: reopened to the middle of a month', async () => {
    /** Both months lie in the past, whatever day it is. */
    const [january, february] = [(n: number) => n - 70, (n: number) => n - 39];
    const order = await room.bought(10, 100, january(5));
    const sale = await room.sold(10, { lines: [{ item: 'DESK', quantity: 10, price: 180 }] });
    const deliver = (on: number, quantity: number) => room.delivered({ with: 'NORTH', date: day(on), lines: [{ for: sale.line, quantity }] });
    await deliver(january(7), 4);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { reason: 'scrap', date: day(january(8)) });
    await room.billed(january(9), [{ order_line: order.line, quantity: 6, price: 110 }]);
    await deliver(january(18), 2);
    await deliver(february(9), 1);
    await room.closedThrough(day(january(31)));
    await room.closedThrough(day(february(28)));
    const worth = async () => {
      const rows = await room.rows('erp_value_ledger');
      return Math.round(rows.filter(({ value_date }) => new Date(value_date).toISOString().slice(0, 10) <= day(january(15))).reduce((sum, { amount }) => sum + Number(amount), 0));
    };
    expect(await worth()).toBe(530);

    expect(await room.closeAccounts(day(january(15)))).toMatchObject({ ok: true });
    await room.billed(january(20), [{ order_line: order.line, quantity: 4, price: 105 }]);
    await room.valued();
    for (const through of [january(31), february(28)]) expect(await room.closeAccounts(day(through))).toMatchObject({ ok: true });
    const months = await room.months();
    // The journals of the example book the difference to the export before: 318, −106, 6 and −2 of stock.
    expect(months.map(({ from, stock: { start, end, ended_before } }) => [from, Number(start), Number(end), ended_before]))
      .toEqual([[null, 0, 318, undefined], [day(february(1)), 318, 212, undefined], [null, 0, 324, undefined], [day(february(1)), 324, 216, undefined]]);
    expect(months.map(({ received_not_billed }) => Number(received_not_billed))).toEqual([400, 400, 0, 0]);
    expect(months.map((of) => stock(of) as Record<string, number>).map(({ scrap = 0 }) => scrap)).toEqual([-106, 0, -108, 0]);
    expect(await worth()).toBe(530);
  });
});
