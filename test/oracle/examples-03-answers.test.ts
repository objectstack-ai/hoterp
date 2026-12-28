import { beforeEach, describe, expect, it } from 'vitest';
import {
  bought, change, confirm, deliver, holds, line, model, OK, onDay, receive, refusedBy, reopen, REPLACED, sell, sendBack, setLine, sold, T, takeBack,
} from './bench';
import type { Bill } from './bills';
import { begin as beginCosts, left } from './cost-bench';
import {
  asSaved, beginMoney, billed, boughtPlain, buys, credit, edit, figuresOf, goodwill, open, opening, owed, owes, paid, paper, pay, pressBill, pressCredit, soldAndDelivered,
  stands, taxRate, weOwe, write,
} from './money-bench';

// The model against EX-03-133 to 157 of docs/stages/03/examples.md, which came with the answers to the questions on issue 109. Each number
// below is the example's.

beforeEach(beginMoney);

const A1 = { order: 'A', line: 1 };
const P1 = { order: 'P', line: 1 };
const DAY = 86_400_000;
const clockAt = (date: string) => (Date.parse(date) - Date.parse(T())) / DAY;

/** NORTH's order A for DESK, delivered and billed; gives the bill. */
const billedDesks = (quantity: number, more = {}, { deliveredOn = T(), ...bill }: Partial<Bill> & { deliveredOn?: string } = {}) => {
  holds([['DESK', quantity]], { date: T(-20) });
  soldAndDelivered('A', [['DESK', quantity, { price: 180, ...more }]], { deliveredOn });
  return billed('A', bill);
};
const comeBack = (quantity: number, rest: Parameters<typeof sendBack>[2] = {}) => expect(sendBack(delivery(), [[1, quantity]], rest)).toEqual(OK);
/** The last delivery or receipt. */
const delivery = () => model.documents().filter((id) => ['delivery', 'receipt'].includes(model.document(id).kind)).at(-1)!;
/** Presses *Credit* on A and posts what it makes, on a date. */
const credited = (order = 'A', patch: Partial<Bill> = {}) => {
  const [id] = pressCredit(order);
  edit(id, patch);
  expect(model.money.postBill(id)).toEqual(OK);
  return id;
};
const fromMill = (id: string, line: NonNullable<Bill['lines']>[0], total: number | string, more: Partial<Bill> = {}) =>
  write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), ...more, id, lines: [{ goods: P1, ...line }] });
const totalsOf = (id: string) => {
  const { net, tax, total } = figuresOf(id);
  return [net, tax.join(), total];
};
const reverse = (id: string, date = T()) => model.money.reverseBill(id, `${id} back`, { date });

describe('credits', () => {
  it('EX-03-133 a bill with tax is credited piece by piece', () => {
    const bill = billedDesks(3, { price: 0.99, taxRate: taxRate(7.25) }, { deliveredOn: T(-5), date: T(-5) });
    expect(totalsOf(bill)).toEqual(['2.97', '0.22', '3.19']);
    const credits = [-3, -2, -1].map((day) => {
      comeBack(1, { date: T(day) });
      return totalsOf(credited('A', { date: T(day) }));
    });
    expect(credits).toEqual([['0.99', '0.07', '1.06'], ['0.99', '0.08', '1.07'], ['0.99', '0.07', '1.06']]);
    expect([model.money.billed(A1), owed()]).toEqual(['0', '0']);

    beginMoney();
    const other = billedDesks(10, { taxRate: taxRate(20) });
    expect(totalsOf(other)).toEqual(['1800', '360', '2160']);
    expect(credit(other, { amount: 50 }, { id: 'C' })).toEqual(OK);
    expect(totalsOf('C')).toEqual(['50', '10', '60']);
    comeBack(10);
    expect(totalsOf(credited())).toEqual(['1750', '350', '2100']);
    expect([model.money.billed(A1), owed()]).toEqual(['0', '0']);
  });

  it('EX-03-134 a credit is reversed after its goods were billed again', () => {
    billedDesks(10);
    comeBack(2, { id: 'back' });
    const first = credited();
    expect(takeBack('back')).toEqual(OK);
    const again = billed('A');
    expect(reverse(first)).toMatchObject({ ok: false, rule: 59 });
    expect([reverse(again), reverse(first)]).toEqual([OK, OK]);
    expect([model.money.billed(A1), model.money.toBill(A1), owed()]).toEqual(['10', '0', '1800']);

    beginMoney();
    billedDesks(10);
    comeBack(2);
    expect(reverse(credited())).toEqual(OK);
    expect([model.money.billed(A1), model.money.toCredit(A1)]).toEqual(['10', '2']);
  });

  it('EX-03-137 lines that cancel out', () => {
    const rate = taxRate(20);
    const bills = (...orders: [string, number][]) => {
      holds([['DESK', 2]]);
      for (const [id, price] of orders) soldAndDelivered(id, [['DESK', 1, { price, taxRate: rate }]]);
      const [id] = pressBill(...orders.map(([order]) => order));
      edit(id, { lines: [...asSaved(id).lines!, { category: 'Delivery', quantity: -1, price: 100, taxRate: rate }] });
      expect(model.money.postBill(id)).toEqual(OK);
      return id;
    };
    const shares = (id: string) => model.money.showBill(id).lines.map(({ tax }) => tax);
    const bill = bills(['A', 50], ['B', 100]);
    expect([totalsOf(bill), shares(bill)]).toEqual([['50', '10', '60'], ['10', '20', '-20']]);
    comeBack(1);
    expect(totalsOf(credited('B'))).toEqual(['100', '20', '120']);

    beginMoney();
    taxRate(20);
    const zero = bills(['B', 100]);
    expect([totalsOf(zero), shares(zero)]).toEqual([['0', '0', '0'], ['20', '-20']]);
    expect(model.money.items('sales')).toEqual([]);
  });

  it('EX-03-138 one credit for two bills', () => {
    const creditBoth = (isPaid: boolean) => {
      beginMoney();
      const rate = taxRate(20);
      holds([['DESK', 15]]);
      soldAndDelivered('A', [['DESK', 10, { price: 100, taxRate: rate }]]);
      const first = delivery();
      const a = billed('A');
      soldAndDelivered('B', [['DESK', 5, { price: 100, taxRate: rate }]]);
      const b = billed('B');
      expect(open(a, b)).toEqual(['1200', '600']);
      if (isPaid) paid('M', 1200, [{ item: a, amount: 1200 }]);
      expect(sendBack(first, [[1, 2]])).toEqual(OK);
      comeBack(1);
      const drafts = pressCredit('A', 'B');
      expect(drafts).toHaveLength(1);
      expect(model.money.postBill(drafts[0])).toEqual(OK);
      expect(figuresOf(drafts[0]).total).toBe('360');
      return open(a, b, drafts[0]);
    };
    expect(creditBoth(true)).toEqual(['0', '480', '-240']);
    expect(owed()).toBe('240');
    expect(creditBoth(false)).toEqual(['960', '480', '0']);
  });

  it('EX-03-139 goods that cost nothing come back', () => {
    const bill = billedDesks(10, { discount: 100 });
    expect([figuresOf(bill).total, model.money.items('sales')]).toEqual(['0', []]);
    comeBack(2);
    expect(figuresOf(credited()).total).toBe('0');
    expect([model.money.items('sales'), model.money.billed(A1), model.money.toCredit(A1)]).toEqual([[], '8', '0']);
    expect(credit(bill, { amount: 0 })).toMatchObject({ ok: false });

    beginMoney();
    expect(credit(billedDesks(10), { amount: 1800 })).toEqual(OK);
    comeBack(2);
    expect([figuresOf(credited()).total, model.money.billed(A1)]).toEqual(['0', '8']);
  });

  it('EX-03-141 a credit dated before the goods were back', () => {
    billedDesks(10, {}, { deliveredOn: T(-10), date: T(-10) });
    comeBack(2, { date: T(-2) });
    const [id] = pressCredit('A');
    edit(id, { date: T(-5) });
    expect(model.money.postBill(id)).toMatchObject({ ok: false, day: T(-5) });
    edit(id, { date: T(-2) });
    expect(model.money.postBill(id)).toEqual(OK);
    expect(figuresOf(id).total).toBe('360');
  });

  it('EX-03-157 a bill reversed as of a day on which its credit still held', () => {
    const bill = onDay(clockAt('2027-01-10'), () => {
      const id = billedDesks(10, {}, { deliveredOn: '2027-01-05', date: '2027-01-05' });
      comeBack(10);
      return id;
    });
    const credit = onDay(clockAt('2027-01-10'), () => credited());
    onDay(clockAt('2027-02-01'), () => {
      expect(reverse(credit, '2027-02-01')).toEqual(OK);
      expect(reverse(bill, '2027-01-20')).toMatchObject({ ok: false, rule: 59, day: '2027-02-01' });
      expect(reverse(bill, '2027-02-01')).toEqual(OK);
    });
    expect([model.money.billed(A1), owed()]).toEqual(['0', '0']);
  });

  it('EX-03-142 billed, and still on its way', () => {
    const received = (quantity: number) => {
      bought('P', [['DESK', 10, { price: 100 }]]);
      expect(receive([['P', 1, quantity]])).toEqual(OK);
      expect(fromMill('B', { quantity: 10, price: 100 }, 1000)).toEqual(OK);
    };
    received(8);
    expect(pressCredit('P')).toEqual([]);
    expect(model.closeOrder('P')).toEqual(OK);
    const drafts = pressCredit('P');
    expect(drafts.map((id) => [model.money.showBill(id).lines[0].quantity, figuresOf(id).total])).toEqual([['2', '200']]);
    expect(pressCredit('P')).toEqual([]);

    beginMoney();
    received(10);
    expect(sendBack(delivery(), [[1, 3, REPLACED]])).toEqual(OK);
    expect(pressCredit('P')).toEqual([]);
  });
});

describe('bills', () => {
  it('EX-03-136 the older delivery is billed last', () => {
    const outcomes = (deliveries: [number, number][], bills: [quantity: number, day: number][]) => {
      beginMoney();
      holds([['DESK', 10]], { date: T(-20) });
      sold('A', [['DESK', 10, { price: 180 }]], { date: T(-20) });
      for (const [quantity, day] of deliveries) expect(deliver([['A', 1, quantity]], { date: T(day) })).toEqual(OK);
      return bills.map(([quantity, day], index) =>
        write({ id: `B${index}`, side: 'sales', kind: 'bill', partner: 'NORTH', date: T(day), lines: [{ goods: A1, quantity }] }));
    };
    expect(outcomes([[4, -10], [6, 0]], [[6, 0], [4, -10]])).toEqual([OK, OK]);
    expect(outcomes([[4, -10], [6, 0]], [[4, -10], [6, 0]])).toEqual([OK, OK]);
    expect(outcomes([[4, -10], [3, -6], [3, 0]], [[7, -6], [3, -10], [3, 0]])).toMatchObject([OK, { ok: false, rule: 52, day: T(-6) }, OK]);
  });

  it('EX-03-140 a bill of an order that is being changed', () => {
    bought('P', [['DESK', 10, { price: 100 }]]);
    expect(fromMill('B', { quantity: 10, price: 100 }, 1000)).toEqual(OK);
    reopen('P');
    expect(reverse('B')).toEqual(refusedBy(30));
    confirm('P');
    expect(reverse('B')).toEqual(OK);
    expect(model.money.billed(P1)).toBe('0');
    reopen('P');
    expect(change('P', () => [])).toMatchObject({ ok: false });
    expect(model.cancel('P')).toEqual(OK);

    beginMoney();
    bought('P', [['DESK', 10, { price: 100 }]]);
    expect(fromMill('B', { quantity: 10, price: 100 }, 1000)).toEqual(OK);
    expect(credit('B', { quantity: 10 }, { id: 'C', paper: 1000 })).toEqual(OK);
    reopen('P');
    expect(model.cancel('P')).toEqual(OK);
    expect(reverse('C')).toEqual(refusedBy(30));
    expect(model.money.billed(P1)).toBe('0');
  });

  it('EX-03-143 settled outside, with tax', () => {
    holds([['DESK', 10]]);
    soldAndDelivered('A', [['DESK', 10, { price: 180, taxRate: taxRate(20) }]]);
    expect(write({ id: 'S', side: 'sales', kind: 'settled outside', partner: 'NORTH', lines: [{ goods: A1, quantity: 10 }] })).toEqual(OK);
    expect([totalsOf('S'), owed()]).toEqual([['1800', '360', '2160'], '0']);
    comeBack(2);
    expect(totalsOf(credited())).toEqual(['360', '72', '432']);
    expect([owed(), model.money.billed(A1)]).toEqual(['-432', '8']);

    beginCosts();
    bought('P', [['DESK', 10, { price: 100, taxRate: taxRate(7.25, true) }]]);
    expect(receive([['P', 1, 10]])).toEqual(OK);
    expect(left().value).toBe('1072.5');
    expect(write({ id: 'S', side: 'purchase', kind: 'settled outside', partner: 'MILL', lines: [{ goods: P1, quantity: 10 }] })).toEqual(OK);
    expect([weOwe(), left().value]).toEqual(['0', '1072.5']);
  });

  it('EX-03-144 a paper for goods that came without an order', () => {
    const goods = { movement: 'M', line: 1 };
    const paperSays = (price: number, total: number | string, more = {}) => {
      beginCosts();
      const rate = taxRate(7.25, true);
      boughtPlain('M', 20);
      const [id] = pressBill(goods);
      expect(model.money.showBill(id).lines).toMatchObject([{ quantity: '10', price: '20' }]);
      edit(id, { number: '1', paper: total }, { price, ...('taxRate' in more ? { taxRate: rate } : {}) });
      return [model.money.postBill(id), figuresOf(id).total];
    };
    expect(paperSays(21, 210)).toMatchObject([{ ok: false, rule: 71 }, '210']);
    const [id] = model.money.bills();
    expect([model.money.acceptDifference(id), model.money.postBill(id), stands(id)]).toEqual([OK, OK, 'posted']);
    expect(paperSays(19.5, 195)).toEqual([OK, '195']);
    expect(paperSays(20, '214.50', { taxRate: true })).toEqual([OK, '214.5']);
    expect(figuresOf(model.money.bills()[0])).toMatchObject({ net: '200', tax: ['14.5'] });
    expect(left()).toEqual({ quantity: '10', value: '214.5' });
  });
});

describe('tax rates', () => {
  it('EX-03-145 another customer on the draft', () => {
    model.saveCustomer({ code: 'NORTH', taxRate: taxRate(20) });
    model.saveItem({ ...model.item('DESK'), taxRate: taxRate(7.25) });
    sell('A', [['DESK', 10, { price: 180 }]]);
    expect(model.money.orderTotals('A')).toMatchObject({ tax: '360', total: '2160' });
    const saveFor = (more = {}) =>
      expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'SOUTH', lines: [{ line: 1, item: 'DESK', quantity: 10, ...more }] })).toEqual(OK);
    saveFor();
    expect([model.money.orderTotals('A').total, line('A').price]).toEqual(['1930.5', '180']);
    saveFor({ taxRate: null });
    expect(model.money.orderTotals('A').total).toBe('1800');
  });

  it('EX-03-146 a percentage is changed', () => {
    const rate = taxRate(20);
    const setTo = (percent: number) => model.money.saveTaxRate({ code: rate, percent, isCost: false });
    sell('A', [['DESK', 10, { price: 180, taxRate: rate }]]);
    expect(setTo(19)).toEqual(OK);
    confirm('A');
    expect(model.money.orderTotals('A')).toMatchObject({ tax: '342', total: '2142' });
    expect(setTo(20)).toMatchObject({ ok: false });

    beginMoney();
    taxRate(20);
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', price: 1, taxRate: rate }] })).toEqual(OK);
    expect(reverse('B')).toEqual(OK);
    expect(setTo(19)).toMatchObject({ ok: false });
  });

  it('EX-03-147 one rate, bought and sold', () => {
    const taxed = { price: 100, taxRate: taxRate(7.25, true) };
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('IN', 107.25), lines: [{ category: 'Freight', ...taxed }] })).toEqual(OK);
    expect(write({ id: 'OUT', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', ...taxed }] })).toEqual(OK);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    const { bills, lines, taxes } = model.money.exported('E');
    // The row of the bill says what its lines and taxes say (rule 91).
    expect(bills.map(({ id, net, tax, total }) => [id, net, tax, total])).toEqual([['IN', '107.25', '0', '107.25'], ['OUT', '100', '7.25', '107.25']]);
    expect(lines.map(({ bill, amount }) => [bill, amount])).toEqual([['IN', '107.25'], ['OUT', '100']]);
    expect(taxes.map(({ bill, tax }) => [bill, tax])).toEqual([['OUT', '7.25']]);
  });
});

describe('payments and credit', () => {
  it('EX-03-148 a payment and its deposit are matched', () => {
    owes('B', 500);
    sold('A', [['DESK', 10, { price: 180 }]]);
    paid('M', 1000, [{ order: 'A', amount: 600 }]);
    expect(model.money.match(['B', 'M/A', 'M'])).toEqual(OK);
    expect(open('B', 'M', 'M/A')).toEqual(['0', '0', '-500']);
    expect(pay('M2', 600, [{ order: 'A', amount: 300 }, { order: 'A', amount: 300 }])).toMatchObject({ ok: false });
  });

  it('EX-03-149 two deposits and a deduction', () => {
    holds([['DESK', 2]]);
    soldAndDelivered('A', [['DESK', 1, { price: 100 }]]);
    soldAndDelivered('B', [['DESK', 1, { price: 220 }]]);
    paid('MB', 300, [{ order: 'B', amount: 300 }]);
    paid('MA', 80, [{ order: 'A', amount: 80 }]);
    const [id] = pressBill('A', 'B');
    edit(id, { lines: [...asSaved(id).lines!, { category: 'Delivery', quantity: -1, price: 250 }] });
    expect(model.money.postBill(id)).toEqual(OK);
    expect([figuresOf(id).total, ...open('MA/A', 'MB/B')]).toEqual(['70', '-10', '-300']);
  });

  it('EX-03-150 who undoes a write-off', () => {
    owes('B1', 500);
    owes('B2', 300);
    expect(model.money.writeOff([{ item: 'B1' }], 'will not be paid', ['accounts manager'])).toEqual(OK);
    expect(model.money.writeOff([{ item: 'B2', amount: 10 }], 'bank charge', ['accounts manager'])).toEqual(OK);
    expect([1, 2].map((id) => model.money.undo(id, ['accounts']))).toEqual([refusedBy('role'), OK]);
    expect(open('B1', 'B2')).toEqual(['0', '300']);
  });

  it('EX-03-151 the limit and three orders in euros', () => {
    const confirmOf = (price: number, inYen = false) => {
      beginMoney();
      buys('EUR', { [T(-1)]: '0.70' });
      for (const id of ['A', 'B', 'C']) sold(id, [['DESK', 1, { price: 100 }]], { currency: 'EUR' });
      if (inYen) sold('J', [['DESK', 1, { price: 100 }]], { currency: 'JPY' });
      model.money.setCredit('NORTH', { limit: 1000 });
      sell('D', [['DESK', 1, { price }]]);
      return model.confirm('D');
    };
    expect(confirmOf(571.43)).toEqual(OK);
    expect(confirmOf(571.44)).toMatchObject({ ok: false, rule: 85, says: expect.stringContaining('1000.01') });
    expect(confirmOf(1, true)).toMatchObject({ ok: false, says: expect.stringContaining('JPY') });
  });
});

describe('month and accounting', () => {
  const names = (id: string) => {
    const { bills, payments, matches } = model.money.exported(id);
    return [...bills.map((one) => one.id), ...payments.map((one) => one.id), ...matches.map(({ items }) => items)];
  };

  it('EX-03-135 what hangs on a bill that is left out', () => {
    onDay(clockAt('2027-03-05'), () => {
      owes('B', 100);
      paid('M', 100, [{ item: 'B', amount: 100 }]);
    });
    onDay(clockAt('2027-03-20'), () => {
      expect(reverse('B', '2027-03-06')).toEqual(OK);
      for (const [id, through] of [['E1', '2027-03-10'], ['E2', '2027-03-20']]) expect(model.money.makeExport(id, through)).toEqual(OK);
    });
    expect([names('E1'), names('E2')]).toEqual([['M'], []]);
    expect(model.money.exported('E1').payments).toMatchObject([{ settled: [] }]);

    beginMoney();
    expect(opening('O', 100, { date: T(-5) })).toEqual(OK);
    paid('M', 100, [{ item: 'O', amount: 100 }], { date: T(-5) });
    expect(model.money.makeExport('E1', T(-3))).toEqual(OK);
    expect(names('E1')).toEqual(['M', ['O', 'M']]);
    expect(model.money.exported('E1').matches).toMatchObject([{ opening: [{ item: 'O', reference: 'old O' }] }]);
  });

  it('EX-03-152 billed in yen', () => {
    buys('JPY', { [T(-1)]: 150 });
    const small = { category: 'Delivery', price: 100 };
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'JPY', lines: [small, small, small] })).toEqual(OK);
    expect(model.money.monthOfMoney(T(-30), T()).sales.billed).toBe('2.01');
    expect(figuresOf('B').company).toBe('2');
  });

  it('EX-03-153 deposits and write-offs in the month', () => {
    buys('EUR', { [T(-30)]: '0.80' });
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 180, taxRate: taxRate(20) }]]);
    paid('M', 1000, [{ order: 'A', amount: 1000 }]);
    expect(deliver([['A', 1, 4]])).toEqual(OK);
    billed('A');
    owes('E', 500, { partner: 'SOUTH', currency: 'EUR' });
    paid('ME', 480, [{ item: 'E', amount: 480, writeOff: 20, reason: 'early payment discount' }], { partner: 'SOUTH', currency: 'EUR', inAccount: 600 });
    owes('U', 105, { partner: 'SOUTH' });
    paid('MU', 100, [{ item: 'U', amount: 100, writeOff: 5, reason: 'bank charge' }], { partner: 'SOUTH' });
    expect(model.money.monthOfMoney(T(-30), T())).toMatchObject({
      atEnd: { sales: { open: {}, deposits: { USD: '136' } } },
      writtenOff: { sales: { 'early payment discount EUR': '20', 'bank charge USD': '5' } },
    });
  });

  it('EX-03-154 delivered, not billed, in euros', () => {
    const through = '2027-01-31';
    const notBilled = (day: string) => model.money.monthOfMoney('2027-01-01', day).deliveredNotBilled;
    onDay(clockAt('2027-01-28'), () => {
      buys('EUR', { '2027-01-01': '0.80', '2027-02-01': '0.64' });
      holds([['DESK', 10]]);
      sold('A', [['DESK', 10, { price: 80 }]], { currency: 'EUR' });
      expect(deliver([['A', 1, 10]])).toEqual(OK);
    });
    onDay(clockAt('2027-02-05'), () => {
      expect([model.close(through), model.closeAccounts(through)]).toEqual([OK, OK]);
      expect(notBilled(through)).toBe('1000');
      expect(notBilled('2027-02-05')).toBe('1250');
      reopen('A');
      expect(setLine('A', 1, { price: 72 })).toEqual(OK);
      confirm('A');
      expect(notBilled('2027-02-05')).toBe('1125');
    });
  });

  it('EX-03-155 credited for goods', () => {
    bought('P', [['DESK', 10, { price: 100 }]]);
    expect(receive([['P', 1, 10]])).toEqual(OK);
    expect(fromMill('B', { quantity: 10, price: 100 }, 1000)).toEqual(OK);
    expect(sendBack(delivery(), [[1, 1]])).toEqual(OK);
    expect(credit('B', { quantity: 1 }, { paper: 100 })).toEqual(OK);
    const lines = (amount: number, more = {}) => [{ credits: { bill: 'B', line: 1 }, amount, ...more }];
    const fromPaper = (id: string, total: number, lines: Bill['lines']) =>
      expect(write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper(id, total), lines })).toEqual(OK);
    fromPaper('C2', 100, lines(100, { forGoodsSentBack: true }));
    fromPaper('C3', 50, lines(50));
    fromPaper('C4', 30, [{ category: 'Freight', price: 30 }]);
    expect(model.money.monthOfMoney(T(-30), T())).toMatchObject({ purchase: { billed: '720', creditedForGoods: '200' } });
  });

  it('EX-03-156 the list beside the file', () => {
    owes('B1', 10);
    owes('B2', 10);
    expect(write({ id: 'B3', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', price: 5 }, { category: 'Delivery', quantity: -1, price: 1 }] })).toEqual(OK);
    goodwill('C', 1);
    paid('M1', 1);
    paid('M2', 1);
    for (const id of ['S1', 'S2']) owes(id, 10, { side: 'purchase' });
    expect(write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper('SC', 1), lines: [{ category: 'Freight', price: 1 }] })).toEqual(OK);
    paid('SM', 1, [], { kind: 'paid' });
    expect(model.money.makeExport('E', T())).toEqual(OK);
    const { files, byHand } = model.money.quickBooks('E');
    expect(files.flatMap(({ bills }) => bills)).toEqual(['B1', 'B2']);
    expect([...byHand].sort()).toEqual(['B3', 'C', 'M1', 'M2', 'S1', 'S2', 'SC', 'SM']);
  });
});
