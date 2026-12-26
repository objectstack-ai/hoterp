import { beforeEach, describe, expect, it } from 'vitest';
import { batch, bought, confirm, deliver, holds, line, model, move, OK, onDay, receive, refusedBy, reopen, sendBack, setLine, sold, T } from './bench';
import type { Bill } from './bills';
import {
  amountsOf, asSaved, beginMoney, billed, boughtPlain, buys, credit, edit, figuresOf, open, opening, owed, paid, pressBill, soldAndDelivered, stands, taxRate, weOwe, write,
} from './money-bench';

// The model against EX-03-161 to 186 of docs/stages/03/examples.md, which came with the additions of 25 December. Each number below is the
// example's. EX-03-165 says who may do what, and is for the app alone; EX-03-184 is in
// `examples-03-cost.test.ts`.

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
    // The first and the fifth case are what the form sends.
    expect([made('1', 'SOUTH', 'JPY'), made('2', 'SOUTH', 'USD'), made('3', 'SOUTH'), made('4', 'SOUTH', 'USD'), made('5', 'NORTH')]).toEqual([
      ['JPY', '4500', '30'], ['USD', '4500', '4500'], ['JPY', '4500', '30'], ['USD', '4500', '4500'], ['USD', '4500', '4500'],
    ]);
    const sixth: Bill = { id: '6', side: 'sales', kind: 'bill', partner: 'SOUTH', lines };
    expect(model.money.saveBill(sixth)).toEqual(OK);
    expect(model.money.saveBill({ ...sixth, partner: 'NORTH' })).toEqual(OK);
    expect(model.money.showBill('6')).toMatchObject({ partner: 'NORTH', currency: 'JPY', total: '4500' });
    expect(model.money.saveBill({ ...sixth, currency: 'USD' })).toEqual(refusedBy(94));
    // In the seventh nothing is saved before NORTH is chosen, so it is the fifth. The third and the fourth come with an import.
    const balance = { side: 'sales', kind: 'opening', partner: 'SOUTH', date: T(), amount: 4500 } as const;
    expect(model.money.importOpening([{ ...balance, reference: '1' }, { ...balance, reference: '2', currency: 'USD' }], 'file')).toMatchObject([OK, OK]);
    expect(['file-1', 'file-2'].map((id) => [model.money.showBill(id).currency, model.money.showBill(id).total])).toEqual([['JPY', '4500'], ['USD', '4500']]);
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
    const answer = model.money.importOpening([{ side: 'sales', kind: 'opening', partner: 'NORTH', date: T(), reference: '2026-0815', amount: 700 }], 'file');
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
    const row = (amount: string, currency: string, reference?: string): Omit<Bill, 'id'> => ({ side: 'sales', kind: 'opening', partner: 'NORTH', date: T(), currency, amount, reference });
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

describe('what the third batch says', () => {
  const linesOf = (id: string) => asSaved(id).lines!.map(({ quantity, unit, price }) => [quantity, unit, price]);

  it.each(['the order', 'the bill'])('EX-03-175 the unit of a credit that Credit makes, pressed on %s', (where) => {
    batch('G1');
    holds([['GLUE', 10, 'G1'], ['OIL', 10]], { date: T(-3) });
    sold('A', [['GLUE', 4, { unit: 'pail', price: 25 }], ['OIL', 2, { unit: 'US gallon', price: 20 }]]);
    expect(deliver([['A', 1, 10, 'G1'], ['A', 2, 7.571]], { id: 'D' })).toEqual(OK);
    const bill = billed('A');
    expect(amountsOf(bill).map(([, , amount]) => amount)).toEqual(['100', '40']);
    expect(sendBack('D', [[1, 3], [2, 3]])).toEqual(OK);
    expect(where === 'the order' ? model.money.credit(['A'], 'C') : model.money.creditBill(bill, 'C')).toEqual({ ok: true, made: ['C-1'] });
    expect(linesOf('C-1')).toEqual([['1.2', 'pail', undefined], ['3', 'litre', undefined]]);
    if (where === 'the bill') {
      expect(model.money.creditBill(bill, 'P', { priceOnly: true })).toEqual({ ok: true, made: ['P-1'] });
      expect(asSaved('P-1').lines).toMatchObject([1, 2].map((line) => ({ credits: { bill, line }, quantity: undefined, amount: undefined })));
    }
    expect(model.money.postBill('C-1')).toEqual(OK);
    expect(amountsOf('C-1').map(([, , amount]) => amount)).toEqual(['30', '15.85']);
  });

  it('EX-03-176 a bill for one of two receipts', () => {
    const twoReceipts = (order: string) => {
      bought(order, [['DESK', 10, { price: 100 }]]);
      expect(receive([[order, 1, 4]], { id: `${order} 4` })).toEqual(OK);
      expect(receive([[order, 1, 6]], { id: `${order} 6` })).toEqual(OK);
    };
    const pressed = (as: string, ...what: string[]) => {
      expect(model.money.bill('purchase', what, as)).toMatchObject({ ok: true, made: [`${as}-1`] });
      return [asSaved(`${as}-1`).lines![0].quantity, model.money.showBill(`${as}-1`).total];
    };
    twoReceipts('P');
    expect([pressed('B', 'P 4'), pressed('C', 'P')]).toEqual([['4', '400'], ['6', '600']]);
    twoReceipts('Q');
    expect(pressed('D', 'Q 4', 'Q 6')).toEqual(['10', '1000']);

    boughtPlain('R', undefined, { lines: [{ item: 'DESK', quantity: 5 }] });
    pressed('E', 'R');
    expect(linesOf('E-1')).toEqual([['5', 'piece', undefined]]);
    edit('E-1', { number: 'E', paper: 475 }, { price: 95 });
    expect([model.money.postBill('E-1'), model.money.acceptDifference('E-1'), model.money.postBill('E-1')]).toEqual([refusedBy(71), OK, OK]);
  });

  it('EX-03-177 billed, not here, when paying', () => {
    bought('P', [['DESK', 10, { price: 100 }]]);
    const bills = ['B4', 'B6'];
    for (const [index, quantity] of [4, 6].entries()) {
      expect(write({ id: bills[index], side: 'purchase', kind: 'bill', partner: 'MILL', number: bills[index], paper: quantity * 100, lines: [{ goods: { order: 'P', line: 1 }, quantity }] })).toEqual(OK);
    }
    expect(receive([['P', 1, 5]])).toEqual(OK);
    expect(model.money.billedNotHere({ order: 'P', line: 1 })).toBe('5');
    expect(model.money.pay(bills, 'M', { account: 'BANK' })).toEqual({ ok: true, made: ['M-1'], notHere: [{ bill: 'B6', item: 'DESK', quantity: '5' }] });
    expect(model.money.payment('M-1')).toMatchObject({ status: 'draft', kind: 'paid', partner: 'MILL', amount: '1000' });
  });

  it('EX-03-178 new terms on a reopened order', () => {
    holds([['DESK', 10]]);
    soldAndDelivered('A', [['DESK', 10, { price: 180 }]], { terms: terms(30) });
    reopen('A');
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', terms: terms(60), lines: [{ line: 1, item: 'DESK', quantity: 10, warehouse: 'MAIN', price: 170 }] })).toEqual(OK);
    expect(model.money.bill('sales', [A1], 'B')).toEqual({ ok: true, made: [], passedOver: [A1] });
    expect(model.closeOrder('A')).toEqual(OK);
    const id = billed(A1);
    expect([amountsOf(id), model.money.showBill(id).due]).toEqual([[['10', '180', '1800']], T(60)]);
  });

  it('EX-03-179 accepted, and overtaken', () => {
    bought('P', [['DESK', 10, { price: 100 }]]);
    expect(receive([['P', 1, 10]])).toEqual(OK);
    const fromMill = (id: string, price: number, quantity = 10) =>
      model.money.saveBill({ id, side: 'purchase', kind: 'bill', partner: 'MILL', number: id, paper: quantity * price, lines: [{ goods: { order: 'P', line: 1 }, quantity, price }] });
    expect([fromMill('A', 102), model.money.acceptDifference('A', ['purchasing'])]).toEqual([OK, OK]);
    expect([fromMill('B', 100), model.money.postBill('B')]).toEqual([OK, OK]);
    expect([model.money.postBill('A'), weOwe()]).toEqual([refusedBy(71), '1000']);
    expect([model.money.acceptDifference('A', ['purchasing']), model.money.postBill('A')]).toEqual([OK, OK]);
    expect([model.money.billed({ order: 'P', line: 1 }), weOwe()]).toEqual(['20', '2020']);

    expect(['A', 'B'].map((id) => model.money.reverseBill(id, `${id} back`))).toEqual([OK, OK]);
    expect([fromMill('A2', 100, 11), model.money.acceptDifference('A2', ['purchasing'])]).toEqual([OK, OK]);
    expect([fromMill('B2', 100), model.money.postBill('B2'), model.money.postBill('A2')]).toEqual([OK, OK, refusedBy(71)]);
  });

  it('EX-03-180 whose terms a bill takes', () => {
    customer('NORTH', { terms: terms(30) });
    holds([['DESK', 12]]);
    soldAndDelivered('A', [['DESK', 10, { price: 180 }]], { terms: terms(60) });
    expect(move('issue', [['DESK', 2]], { id: 'M', partner: 'NORTH' })).toEqual(OK);
    const dueOf = (id: string) => model.money.showBill(id).due;
    expect(pressBill('A', 'M').map((id) => [asSaved(id).lines![0].goods, dueOf(id)])).toEqual([[{ movement: 'M', line: 1 }, T(30)], [A1, T(60)]]);
    expect(model.money.saveBill({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: A1, quantity: 10 }] })).toEqual(OK);
    expect(dueOf('B')).toBe(T(30));
  });

  it('EX-03-181 half a desk on a bill', () => {
    bought('P', [['DESK', 10, { price: 100 }], ['OIL', 10, { price: 4 }]]);
    const typed = (orderLine: number, quantity: string, unit?: string) => model.money.saveBill({
      id: 'B', side: 'purchase', kind: 'bill', partner: 'MILL', lines: [{ goods: { order: 'P', line: orderLine }, quantity, unit }],
    });
    expect([typed(1, '2.5'), typed(2, '2', 'US gallon')]).toEqual([refusedBy(2), OK]);
    edit('B', { number: 'B', paper: 8 }, { price: 4 });
    expect([model.money.postBill('B'), model.money.billed({ order: 'P', line: 2 })]).toEqual([OK, '7.571']);
    expect(model.money.saveBill({ id: 'C', side: 'purchase', kind: 'bill', partner: 'MILL', lines: [{ goods: { order: 'P', line: 2 }, quantity: '1.2345', unit: 'litre' }] })).toEqual(refusedBy(2));
  });

  it('EX-03-182 what an import of open bills may touch', () => {
    const draft = (id: string, partner: string, number: string) =>
      expect(model.money.saveBill({ id, side: 'purchase', kind: 'bill', partner, number, lines: [{ category: 'Freight', price: 5 }] })).toEqual(OK);
    expect(model.money.saveBill({ id: 'A', side: 'purchase', kind: 'opening', partner: 'MILL', number: 'INV-1', amount: 100 })).toEqual(OK);
    draft('B', 'MILL', 'INV-7');
    draft('C', 'PAINTCO', 'INV-8');
    expect(model.money.saveBill({ id: 'D', side: 'sales', kind: 'bill', partner: 'NORTH', reference: 'PO-5', lines: [{ category: 'Delivery', price: 5 }] })).toEqual(OK);
    const before = asSaved('D');
    const row = (number: string, amount: number, day: number | null = -30): Omit<Bill, 'id' | 'lines'> =>
      ({ side: 'purchase', kind: 'opening', partner: 'MILL', number, amount, ...(day === null ? {} : { date: T(day) }) });
    const rows = [row('inv-1', 120), row('INV-7', 50), row('INV-8', 60), row('INV-9', 70), row('INV-9', 80), { ...row('INV-9', 55), partner: 'PAINTCO' }, row('INV-10', 90, null)];
    expect(model.money.importOpening(rows, 'file')).toMatchObject([{ made: ['A'] }, refusedBy(60), { made: ['file-3'] }, refusedBy(60), refusedBy(60), { made: ['file-6'] }, refusedBy(60)]);
    expect(['A', 'file-3', 'file-6'].map((id) => model.money.showBill(id).total)).toEqual(['120', '60', '55']);
    expect(model.money.bills()).toEqual(['A', 'B', 'C', 'D', 'file-3', 'file-6']);
    expect(model.money.importOpening([{ side: 'sales', kind: 'opening', partner: 'NORTH', reference: 'PO-5', amount: 40, date: T(-30) }], 'other')).toMatchObject([{ made: ['other-1'] }]);
    expect(model.money.showBill('other-1')).toMatchObject({ kind: 'opening', status: 'draft', total: '40' });
    expect(asSaved('D')).toEqual(before);
  });

  it.each(['with quantity', 'Credit'])('EX-03-183 a credit for goods that were never kept: %s', (how) => {
    boughtPlain('M', 100, { lines: [{ item: 'DESK', quantity: 5 }] });
    const goods = { movement: 'M', line: 1 };
    expect(write({ id: 'B', side: 'purchase', kind: 'bill', partner: 'MILL', number: 'B', paper: 500, lines: [{ goods, quantity: 5, price: 100 }] })).toEqual(OK);
    expect(credit('B', { amount: 40 })).toEqual(OK);
    expect(model.reverse('M', 'M back')).toEqual(OK);
    expect(model.money.billedNotHere(goods)).toBe('5');
    if (how === 'Credit') {
      expect(model.money.creditBill('B', 'C')).toMatchObject({ made: ['C-1'] });
      expect([asSaved('C-1').lines![0].quantity, figuresOf('C-1').total]).toEqual(['5', '460']);
      return;
    }
    expect(credit('B', { quantity: 2 }, { id: 'C', paper: 184 })).toEqual(OK);
    expect([figuresOf('C').total, model.money.billed(goods), weOwe()]).toEqual(['184', '3', '276']);
  });

  it.each([false, true])('EX-03-185 back to a tax rate that is not in use any more, confirmed in between: %s', (isConfirmed) => {
    const [s20, s10] = [taxRate(20), taxRate(10)];
    sold('A', [['DESK', 1, { price: 100, taxRate: s20 }]]);
    reopen('A');
    expect(setLine('A', 1, { taxRate: s10 })).toEqual(OK);
    if (isConfirmed) {
      confirm('A');
      reopen('A');
    }
    expect(model.money.saveTaxRate({ code: s20, percent: 20, active: false })).toEqual(OK);
    expect(setLine('A', 1, { taxRate: s20 })).toEqual(isConfirmed ? refusedBy(53) : OK);
  });

  it.each([[3, 'older'], [8, 'newer']] as const)('EX-03-186 credits from the older and the newer bill: %i come back, and the %s is credited first', (back, first) => {
    holds([['DESK', 10]]);
    soldAndDelivered('A', [['DESK', 10, { price: 180 }]]);
    const [older] = pressBill('A');
    edit(older, {}, { quantity: 6 });
    expect(model.money.postBill(older)).toEqual(OK);
    reopen('A');
    expect(setLine('A', 1, { price: 170 })).toEqual(OK);
    confirm('A');
    const newer = billed('A');
    expect([amountsOf(older), amountsOf(newer)]).toEqual([[['6', '180', '1080']], [['4', '170', '680']]]);
    expect(sendBack(model.documents()[0], [[1, back]])).toEqual(OK);
    const drafted = (id: string) => [asSaved(id).lines!.map(({ credits, quantity }) => [credits!.bill, quantity]), figuresOf(id).total];
    expect(model.money.creditBill(first === 'older' ? older : newer, 'C')).toEqual({ ok: true, made: ['C-1'] });
    expect(drafted('C-1')).toEqual(first === 'older' ? [[[older, '3']], '540'] : [[[newer, '4']], '680']);
    expect(model.money.credit(['A'], 'D')).toEqual({ ok: true, made: first === 'older' ? [] : ['D-1'], drafts: ['C-1'] });
    if (first === 'newer') expect(drafted('D-1')).toEqual([[[older, '4']], '720']);
  });
});
