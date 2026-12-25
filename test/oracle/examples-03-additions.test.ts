import { beforeEach, describe, expect, it } from 'vitest';
import { confirm, deliver, holds, line, model, OK, onDay, refusedBy, reopen, setLine, sold, T } from './bench';
import type { Bill } from './bills';
import {
  amountsOf, beginMoney, billed, boughtPlain, buys, credit, edit, figuresOf, open, opening, owed, paid, pressBill, soldAndDelivered, stands, taxRate, weOwe, write,
} from './money-bench';

// The model against EX-03-161 to 174 of docs/stages/03/examples.md, which came with the additions of 25 December. Each number below is the
// example's. EX-03-165 says who may do what, and is for the app alone.

beforeEach(beginMoney);

const A1 = { order: 'A', line: 1 };
const terms = (days: number) => {
  const code = `${days} days`;
  expect(model.money.saveTerms({ code, days })).toEqual(OK);
  return code;
};
const customer = (code: string, more: { terms?: string; taxRate?: string; currency?: string }) => expect(model.saveCustomer({ code, ...more })).toEqual(OK);
const totalsOf = (id: string) => {
  const { tax, total } = figuresOf(id);
  return [tax.join() || '0', total];
};
const reverse = (id: string, as: string, day = 0) => model.money.reverseBill(id, as, { date: T(day) });
const received = (from: number, through = from) => model.money.monthOfMoney(T(from), T(through)).received;

describe('bills to customers', () => {
  it('EX-03-161 one press of Bill, three terms', () => {
    customer('NORTH', { terms: terms(30) });
    holds([['DESK', 3]]);
    soldAndDelivered('A', [['DESK', 1, { price: 180 }]]);
    soldAndDelivered('B', [['DESK', 1, { price: 180 }]], { terms: null });
    soldAndDelivered('C', [['DESK', 1, { price: 180 }]], { terms: terms(60) });
    expect(['A', 'B', 'C'].map((id) => model.order(id).terms)).toEqual(['30 days', null, '60 days']);
    const made = pressBill('A', 'B', 'C').map((id) => model.money.showBill(id));
    expect(made.map(({ total, due, lines }) => [total, due, lines.map(({ goods }) => goods)])).toEqual([
      ['360', T(30), [A1, { order: 'B', line: 1 }]], ['180', T(60), [{ order: 'C', line: 1 }]],
    ]);
  });

  it('EX-03-162 a tax rate that is no longer used', () => {
    const [old, now] = [taxRate(19), taxRate(16)];
    const retire = () => model.money.saveTaxRate({ code: old, percent: 19, active: false });
    customer('NORTH', { taxRate: old });
    expect(model.saveItem({ ...model.item('DESK'), taxRate: old })).toEqual(OK);
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 180 }]]);
    expect(retire()).toEqual({ ok: false, rule: 53, says: 'T19 is still named by 1 customer, 1 item' });
    customer('NORTH', { taxRate: now });
    expect(model.saveItem({ ...model.item('DESK'), taxRate: now })).toEqual(OK);
    expect(retire()).toEqual(OK);
    expect(deliver([['A', 1, 10]])).toEqual(OK);
    expect(totalsOf(billed('A'))).toEqual(['342', '2142']);
    expect(model.copyOrder('A', 'A2')).toEqual(OK);
    expect(line('A2').taxRate).toBe(now);
    expect(model.money.orderTotals('A2')).toMatchObject({ tax: '288', total: '2088' });
  });

  it('EX-03-163 the currency of a bill made by hand, as far as it is not the form', () => {
    customer('SOUTH', { currency: 'JPY' });
    buys('JPY', { [T(-10)]: 150 });
    const lines = [{ category: 'Delivery', price: 4500 }];
    const made = (id: string, partner: string, currency?: string) => {
      expect(write({ id, side: 'sales', kind: 'bill', partner, currency, lines })).toEqual(OK);
      const { currency: shown, total, company } = model.money.showBill(id);
      return [shown, total, company];
    };
    // The first and the fifth case are what the form sends, the third and the fourth what an import does.
    expect([made('1', 'SOUTH', 'JPY'), made('2', 'SOUTH', 'USD'), made('3', 'SOUTH'), made('4', 'SOUTH', 'USD'), made('5', 'NORTH')]).toEqual([
      ['JPY', '4500', '30'], ['USD', '4500', '4500'], ['JPY', '4500', '30'], ['USD', '4500', '4500'], ['USD', '4500', '4500'],
    ]);
    const sixth: Bill = { id: '6', side: 'sales', kind: 'bill', partner: 'SOUTH', lines };
    expect(model.money.saveBill(sixth)).toEqual(OK);
    expect(model.money.saveBill({ ...sixth, partner: 'NORTH' })).toEqual(OK);
    expect(model.money.showBill('6')).toMatchObject({ partner: 'NORTH', currency: 'JPY', total: '4500' });
    expect(model.money.saveBill({ ...sixth, currency: 'USD' })).toEqual(refusedBy(94));
  });

  it('EX-03-166 a rate that was mistyped, and corrected', () => {
    const delivery = (id: string) => write({ id, side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', date: T(-5), lines: [{ category: 'Delivery', price: 100 }] });
    buys('EUR', { [T(-10)]: '0.09' });
    expect(delivery('B1')).toEqual(OK);
    buys('EUR', { [T(-10)]: '0.90' });
    expect(reverse('B1', 'R1')).toEqual(refusedBy(59));
    buys('EUR', { [T(-10)]: '0.09' });
    expect(reverse('B1', 'R1')).toEqual(OK);
    buys('EUR', { [T(-10)]: '0.90' });
    expect(delivery('B2')).toEqual(OK);
    expect(['B1', 'R1', 'B2'].map((id) => figuresOf(id).company)).toEqual(['1111.11', '-1111.11', '111.11']);
    expect(model.money.monthOfMoney(T(-5), T()).sales.billed).toBe('111.11');
    expect(owed('NORTH', { currency: 'EUR' })).toBe('100');
  });

  it('EX-03-167 a due date that follows, and one that stays', () => {
    customer('NORTH', { terms: terms(30) });
    const draft = (id: string): Bill => ({ id, side: 'sales', kind: 'bill', partner: 'NORTH', date: T(-5), lines: [{ category: 'Delivery', price: 100 }] });
    const saved = (id: string, patch: Partial<Bill> = {}) => {
      expect(model.money.saveBill({ ...draft(id), ...patch })).toEqual(OK);
      return model.money.showBill(id).due;
    };
    expect([saved('B'), saved('B', { date: T(-3) }), saved('B', { date: T(-3), due: T(40) }), saved('B', { date: T(-2) })]).toEqual([T(25), T(27), T(40), T(28)]);
    expect([saved('C'), saved('C', { date: T(-3), due: T(10) })]).toEqual([T(25), T(10)]);
    expect(opening('O', 100, { date: T(-30), due: T(-12) })).toEqual(OK);
    customer('NORTH', { terms: terms(60) });
    expect(model.money.item('O').due).toBe(T(-12));
  });

  it('EX-03-169 a line that keeps a rate that is no longer used', () => {
    holds([['DESK', 40]]);
    const old = taxRate(19);
    for (const id of ['A', 'E']) sold(id, [['DESK', 10, { price: 180, taxRate: old }]]);
    expect(model.money.saveTaxRate({ code: old, percent: 19, active: false })).toEqual(OK);
    for (const [id, change] of [['A', {}], ['E', { taxRate: null }]] as const) {
      reopen(id);
      expect(setLine(id, 1, { quantity: 20, ...change })).toEqual(OK);
      confirm(id);
      expect(deliver([[id, 1, 20]])).toEqual(OK);
    }
    expect(totalsOf(billed('A'))).toEqual(['684', '4284']);
    // In the other case it is also settled outside, instead of billed.
    const [bill] = pressBill('E');
    expect(totalsOf(bill)).toEqual(['0', '3600']);
    expect(model.money.deleteBill(bill)).toEqual(OK);
    const answer = model.money.settleOutside('sales', ['E'], 'S');
    expect(answer).toMatchObject({ ok: true, made: ['S-1'] });
    expect(model.money.postBill('S-1')).toEqual(OK);
    expect(totalsOf('S-1')).toEqual(['0', '3600']);
  });

  it('EX-03-170 typed, and never confirmed', () => {
    for (const isPostedWhileClosed of [false, true]) {
      beginMoney();
      holds([['DESK', 10]]);
      soldAndDelivered('A', [['DESK', 10, { price: 180 }]], { deposit: 30 });
      reopen('A');
      expect(setLine('A', 1, { price: 200 })).toEqual(OK);
      expect(model.money.orderTotals('A')).toMatchObject({ total: '2000', deposit: '540' });
      expect(model.closeOrder('A')).toEqual(OK);
      const [draft] = pressBill('A');
      expect([amountsOf(draft), figuresOf(draft).total, model.money.orderTotals('A').total]).toEqual([[['10', '180', undefined]], '1800', '2000']);
      if (isPostedWhileClosed) {
        expect(model.money.postBill(draft)).toEqual(OK);
        expect(figuresOf(draft).total).toBe('1800');
        continue;
      }
      reopen('A');
      confirm('A');
      expect(model.money.orderTotals('A').deposit).toBe('600');
      expect(model.money.postBill(draft)).toMatchObject({ rule: 52, billLine: 1 });
      expect(model.money.deleteBill(draft)).toEqual(OK);
      const again = billed('A');
      expect([amountsOf(again), figuresOf(again).total]).toEqual([[['10', '200', '2000']], '2000']);
    }
  });

  it('EX-03-171 a tax rate typed before the bill', () => {
    const [agreed, typed] = [taxRate(20), taxRate(5)];
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 100, taxRate: agreed }]]);
    expect(deliver([['A', 1, 4]])).toEqual(OK);
    reopen('A');
    expect(setLine('A', 1, { taxRate: typed })).toEqual(OK);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(totalsOf(billed('A'))).toEqual(['80', '480']);
    reopen('A');
    const before = model.order('A');
    expect(model.confirm('A')).toMatchObject({ ok: false, rule: 31, says: expect.stringMatching(/Line 1 .*T20/) });
    expect(model.order('A')).toEqual(before);
    expect(setLine('A', 1, { taxRate: agreed })).toEqual(OK);
    confirm('A');
    expect(deliver([['A', 1, 6]])).toEqual(OK);
    expect(totalsOf(billed('A'))).toEqual(['120', '720']);
    expect(owed()).toBe('1200');
  });

  it('EX-03-172 a sale without an order, taken back', () => {
    const back = (id: string, day: number) => model.reverse(id, `${id} back`, { date: T(day) });
    holds([['DESK', 5]], { date: T(-20) });
    expect(model.save({ id: 'SM', type: 'issue', reason: 'sale', from: 'MAIN', partner: 'NORTH', date: T(-6), lines: [{ item: 'DESK', quantity: 5 }] })).toEqual(OK);
    expect(model.post('SM')).toEqual(OK);
    const [bill] = pressBill('SM');
    edit(bill, { date: T(-4) }, { price: 180 });
    expect(model.money.postBill(bill)).toEqual(OK);
    expect(figuresOf(bill).total).toBe('900');
    expect(back('SM', 0)).toMatchObject({ ok: false, rule: 59 });
    expect(credit(bill, { amount: 900 }, { id: 'C', date: T(-3) })).toEqual(OK);
    expect(back('SM', 0)).toEqual(refusedBy(59));
    expect([reverse('C', 'C back', -3), reverse(bill, 'B back', -2)]).toEqual([OK, OK]);
    expect(back('SM', -3)).toMatchObject({ ok: false, rule: 59, day: T(-3) });
    expect(back('SM', -2)).toEqual(OK);
    expect(owed()).toBe('0');

    boughtPlain('PM', 100, { partner: 'PAINTCO', lines: [{ item: 'DESK', quantity: 5 }] });
    const goods = { movement: 'PM', line: 1 };
    billed('PM', { number: 'P 1', paper: 500 });
    expect([model.money.billedNotHere(goods), back('PM', 0), model.money.billedNotHere(goods)]).toEqual(['0', OK, '5']);
    expect(weOwe('PAINTCO')).toBe('500');
  });

  it('EX-03-174 the rate was overwritten', () => {
    buys('EUR', { [T(-10)]: '0.80' });
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', date: T(-5), lines: [{ category: 'Delivery', price: 80 }] })).toEqual(OK);
    buys('EUR', { [T(-10)]: '0.90' });
    expect(reverse('B', 'R')).toMatchObject({ ok: false, rule: 59, says: expect.stringMatching(`0.80 of ${T(-5)}`) });
    expect(stands('B')).toBe('posted');
    buys('EUR', { [T(-10)]: '0.80' });
    expect(reverse('B', 'R')).toEqual(OK);
    buys('EUR', { [T(-10)]: '0.90' });
    expect(['B', 'R'].map((id) => figuresOf(id).company)).toEqual(['100', '-100']);
    expect(model.money.monthOfMoney(T(-5), T()).sales.billed).toBe('0');
  });
});

describe('what was brought over, and payments', () => {
  it('EX-03-164 brought over, and found again', () => {
    onDay(-10, () => {
      const mill = { date: T(-10), due: T(-12) };
      expect(opening('OM', 1200, { side: 'purchase', number: undefined, ...mill })).toEqual(refusedBy(60));
      expect(opening('OM', 1200, { side: 'purchase', number: 'INV-778', ...mill })).toEqual(OK);
      expect(opening('ON', 700, { reference: '2026-0815' })).toEqual(OK);
    });
    expect([weOwe(), model.money.item('OM').due]).toEqual(['1200', T(-12)]);
    boughtPlain('PM', 120);
    const [bill] = pressBill('PM');
    edit(bill, { number: 'inv-778 ', paper: 1200 });
    expect(figuresOf(bill).total).toBe('1200');
    expect(model.money.postBill(bill)).toEqual(refusedBy(69));

    paid('M', 700);
    expect(model.money.match(['ON', 'M'])).toEqual(OK);
    expect(model.money.statement('sales', 'NORTH', { from: T(-20), to: T() }).rows).toMatchObject([{ document: 'ON', reference: '2026-0815' }, { document: 'M', reference: null }]);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    const { bills, payments, matches } = model.money.exported('E');
    expect([bills, payments, matches]).toMatchObject([
      [], [{ id: 'M', amount: '700', settled: [{ item: 'ON', amount: '700' }] }], [{ items: ['ON', 'M'], opening: [{ item: 'ON', reference: '2026-0815' }], amount: '700' }],
    ]);
    const answer = model.money.importOpening([{ side: 'sales', kind: 'opening', partner: 'NORTH', reference: '2026-0815', amount: 700 }], 'file');
    expect(answer).toMatchObject([{ ok: true, made: ['file-1'] }]);
    expect(model.money.postBill('file-1')).toEqual(refusedBy(60));
    expect(owed()).toBe('0');
  });

  it('EX-03-168 a payment for a deposit and a bill comes back', () => {
    sold('A', [['DESK', 1, { price: 400 }]], { date: T(-9), deposit: 50 });
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', date: T(-9), lines: [{ category: 'Delivery', price: 300 }] })).toEqual(OK);
    paid('M', 500, [{ order: 'A', amount: 200 }, { item: 'B', amount: 290, writeOff: 10, reason: 'early payment discount' }], { date: T(-9) });
    expect(open('B', 'M/A', 'M')).toEqual(['0', '-200', '-10']);
    expect(model.money.reversePayment('M', 'R')).toEqual(OK);
    expect(open('B', 'M/A', 'M', 'R/A', 'R')).toEqual(['300', '0', '0', '0', '0']);
    expect(['M/A', 'M', 'R/A', 'R'].map((id) => model.money.item(id).amount)).toEqual(['-200', '-300', '200', '300']);
    expect(model.money.matches().filter(({ forGood }) => forGood).map(({ items }) => items)).toEqual([['M/A', 'R/A'], ['M', 'R']]);
    expect([received(-9), received(0), received(-9, 0)]).toEqual([{ BANK: '500' }, { BANK: '-500' }, {}]);
    expect(owed()).toBe('300');
    expect(model.money.payment('R')).toMatchObject({ status: 'reversal', reverses: 'M', kind: 'received', amount: '500', lines: [] });
    expect(['M', 'R'].map((id) => model.money.printReceipt(id))).toEqual([refusedBy(68), refusedBy(68)]);
  });

  it('EX-03-173 a balance with too many decimals', () => {
    buys('EUR', { [T(-10)]: '0.80' });
    buys('JPY', { [T(-10)]: 150 });
    const row = (amount: string, currency: string, reference?: string): Omit<Bill, 'id'> => ({ side: 'sales', kind: 'opening', partner: 'NORTH', currency, amount, reference });
    const saved = (id: string, ...given: Parameters<typeof row>) => model.money.saveBill({ id, ...row(...given) });
    expect([saved('O1', '100.005', 'EUR', '1'), saved('O2', '100.50', 'JPY', '2'), saved('O3', '100.50', 'EUR', '3')]).toEqual([refusedBy(60), refusedBy(60), OK]);
    const rows = [row('250.00', 'EUR', 'OLD-1'), row('250.005', 'EUR', 'OLD-2'), row('80.00', 'EUR'), { ...row('80.00', 'EUR', 'OLD-4'), kind: 'bill' as const }];
    expect(model.money.importOpening(rows, 'file')).toMatchObject([{ ok: true, made: ['file-1'] }, refusedBy(60), refusedBy(60), refusedBy(60)]);
    expect(model.money.bills()).toEqual(['O3', 'file-1']);
    expect([model.money.postBill('O3'), model.money.postBill('file-1')]).toEqual([OK, OK]);
    expect(figuresOf('O3')).toMatchObject({ net: '0', tax: [], total: '100.5' });
    expect(owed('NORTH', { currency: 'EUR' })).toBe('350.5');
  });
});
