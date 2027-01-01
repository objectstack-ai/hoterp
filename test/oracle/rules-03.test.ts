import { beforeEach, describe, expect, it } from 'vitest';
import type { BillLine } from './bills';
import {
  bought, change, confirm, deliver, holds, line, model, move, OK, onDay, orderLines, receive, refusedBy, reopen, REPLACED, reserved, sell, sendBack, setLine, sold, T, takeBack, using,
} from './bench';
import {
  amountsOf, asSaved, beginMoney, billed, boughtPlain, buys, credit, edit, figuresOf, goodwill, open, opening, owed, owes, paid, paper, pay, pressBill, pressCredit, soldAndDelivered, stands,
  startMoney, taxRate, weOwe, write,
} from './money-bench';

// Points of rules 51 to 72 and 83 to 92 of docs/stages/03/design.md, and of what they change in stages 1 and 2, that no example reaches.

beforeEach(beginMoney);

const A1 = { order: 'A', line: 1 };
const P1 = { order: 'P', line: 1 };
/** NORTH's order A for DESK at 10.00, delivered out of stock that is there. */
const delivered = (quantity: number, more = {}) => {
  holds([['DESK', quantity]], { date: T(-20) });
  soldAndDelivered('A', [['DESK', quantity, { price: 10, ...more }]], { deliveredOn: T(-10) });
};
/** An order P to MILL at 10.00, received. */
const received = (quantity: number, came = quantity, more = {}) => {
  bought('P', [['DESK', quantity, { price: 10, ...more }]]);
  if (came > 0) expect(receive([['P', 1, came]], { id: 'R' })).toEqual(OK);
};
const fromMill = (id: string, lines: NonNullable<Parameters<typeof write>[0]['lines']>, total: number | string, more = {}) =>
  write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), ...more, id, lines });

describe('rule 51: Bill', () => {
  describe('an order that was reopened and changed counts as it was last confirmed (rules 31, 32, 52)', () => {
    const CHANGES: [string, Parameters<typeof setLine>[2]][] = [
      ['nothing', {}], ['more', { quantity: 12 }], ['fewer', { quantity: 8 }], ['set to 0', { quantity: 0 }], ['another price', { price: 30 }], ['no price', { price: null }],
      ['another discount', { discount: 10 }], ['another unit', { unit: 'piece', price: 0.25 }], ['all of it', { unit: 'piece', quantity: 1500, price: 0.25, discount: 10 }],
    ];
    beforeEach(() => {
      holds([['SCREW', 2000]]);
      soldAndDelivered('A', [['SCREW', 10, { unit: 'box', price: 40 }]]);
    });
    it.each(CHANGES)('closed again and billed: %s', (_, patch) => {
      reopen('A');
      expect(setLine('A', 1, patch)).toEqual(OK);
      expect(model.money.exposure('NORTH')).toBe('400');
      expect(model.money.monthOfMoney(T(-30), T()).deliveredNotBilled).toBe('400');
      expect(model.closeOrder('A')).toEqual(OK);
      expect(model.money.exposure('NORTH')).toBe('400');
      const id = billed('A');
      expect(amountsOf(id)).toEqual([['10', '40', '400']]);
      expect(asSaved(id).lines).toMatchObject([{ unit: 'box' }]);
      expect(pressBill('A')).toEqual([]);
    });
    it.each(CHANGES)('a draft from before is not an old one: %s', (_, patch) => {
      const [id] = pressBill('A');
      reopen('A');
      expect(setLine('A', 1, patch)).toEqual(OK);
      expect(model.money.postBill(id)).toEqual(refusedBy(30));
      expect(model.closeOrder('A')).toEqual(OK);
      expect(model.money.postBill(id)).toEqual(OK);
      expect(figuresOf(id)).toMatchObject({ net: '400' });
    });
    it.each<[string, Parameters<typeof setLine>[2], ReturnType<typeof amountsOf>[number]]>([
      ['another price', { price: 30 }, ['10', '30', '300']], ['another discount', { discount: 10 }, ['10', '40', '360']],
      ['another unit', { unit: 'piece', quantity: 2000, price: 0.25 }, ['2000', '0.25', '500']],
      // Ten of the boxes were delivered.
      ['more', { quantity: 12 }, ['10', '40', '400']], ['more, at another price', { quantity: 12, price: 30, discount: 10 }, ['10', '30', '270']],
    ])('confirmed again before it is closed, the new values count: %s', (_, patch, amounts) => {
      const [id] = pressBill('A');
      reopen('A');
      expect(setLine('A', 1, patch)).toEqual(OK);
      confirm('A');
      expect(model.closeOrder('A')).toEqual(OK);
      const isOld = amounts[2] !== '400';
      expect(model.money.postBill(id)).toEqual(isOld ? refusedBy(52) : OK);
      if (isOld) {
        expect(model.money.deleteBill(id)).toEqual(OK);
        billed('A');
      }
      expect(model.money.bills().map(amountsOf)).toEqual([[amounts]]);
    });
    it('the tax rate alone', () => {
      const rate = taxRate(10);
      const [id] = pressBill('A');
      reopen('A');
      expect(setLine('A', 1, { taxRate: rate })).toEqual(OK);
      expect(model.closeOrder('A')).toEqual(OK);
      expect(model.money.exposure('NORTH')).toBe('400');
      expect(model.money.postBill(id)).toEqual(OK);
      expect(figuresOf(id)).toMatchObject({ net: '400', tax: [], total: '400' });
    });
    it('the tax rate too, and all of it counts from the next Confirm on', () => {
      const rate = taxRate(10);
      reopen('A');
      expect(setLine('A', 1, { unit: 'piece', quantity: 2000, price: 0.25, discount: 10, taxRate: rate })).toEqual(OK);
      expect(model.closeOrder('A')).toEqual(OK);
      const [id] = pressBill('A');
      expect(model.money.showBill(id).lines).toMatchObject([{ quantity: '10', unit: 'box', price: '40', taxRate: null }]);
      reopen('A');
      confirm('A');
      expect(model.money.postBill(id)).toEqual(refusedBy(52));
      expect(model.money.deleteBill(id)).toEqual(OK);
      expect(figuresOf(billed('A'))).toMatchObject({ net: '450', tax: ['45'], total: '495' });
    });
    it('also a quantity that Confirm rounded', () => {
      expect(model.saveUnit('OIL', 'can', 3)).toEqual(OK);
      holds([['OIL', 10]]);
      soldAndDelivered('B', [['OIL', '0.33333', { unit: 'can', price: 30 }]]);
      reopen('B');
      expect(setLine('B', 1, { quantity: 2 })).toEqual(OK);
      expect(model.closeOrder('B')).toEqual(OK);
      expect(amountsOf(billed('B'))).toEqual([['0.33333', '30', '10']]);
    });
  });
  it('makes one draft for a customer and a currency, in order of document and line', () => {
    buys('EUR', { [T(-30)]: 1 });
    holds([['DESK', 9]]);
    for (const [id, rest] of [['A', {}], ['B', { partner: 'SOUTH' }], ['C', { currency: 'EUR' }], ['D', {}]] as const) soldAndDelivered(id, [['DESK', 1], ['ASSEMBLY', 1]], rest);
    const drafts = pressBill('D', 'C', { order: 'A', line: 2 }, 'B', 'A').map((id) => model.money.showBill(id));
    expect(drafts.map(({ partner, currency, lines }) => [partner, currency, lines.map(({ goods }) => goods)])).toEqual([
      ['NORTH', 'USD', [{ order: 'A', line: 1 }, { order: 'A', line: 2 }, { order: 'D', line: 1 }, { order: 'D', line: 2 }]],
      ['SOUTH', 'USD', [{ order: 'B', line: 1 }, { order: 'B', line: 2 }]],
      ['NORTH', 'EUR', [{ order: 'C', line: 1 }, { order: 'C', line: 2 }]],
    ]);
  });
  it('leaves out what drafts hold, and names lines of orders that are not confirmed', () => {
    delivered(5);
    const [first] = pressBill('A');
    edit(first, {}, { quantity: 2 });
    const [second] = pressBill('A');
    expect(model.money.showBill(second).lines[0].quantity).toBe('3');
    reopen('A');
    expect(model.money.bill('sales', ['A'], 'again')).toEqual({ ok: true, made: [], passedOver: [A1] });
  });
  it("takes the order's unit when all of it was delivered, and its price as it is", () => {
    holds([['SCREW', 400]]);
    sold('A', [['SCREW', 2, { unit: 'box', price: 9.99999 }]]);
    expect(deliver([['A', 1, 400]])).toEqual(OK);
    const id = billed('A');
    expect(model.money.showBill(id).lines[0]).toMatchObject({ quantity: '2', unit: 'box', price: '9.99999', base: '400' });
  });
  it('lets nobody change price, discount or tax rate of an ordered line, nor bill less than nothing', () => {
    delivered(5);
    const [id] = pressBill('A');
    for (const patch of [{ price: 9 }, { discount: 5 }, { taxRate: null }, { quantity: -1 }, { amount: 7 }]) {
      const [first] = asSaved(id).lines!;
      expect(model.money.saveBill({ ...asSaved(id), lines: [{ ...first, ...patch }] })).toEqual(refusedBy(51));
    }
  });
  it('searches the price of a plain line, which can be changed; without a price it is not posted', () => {
    holds([['DESK', 2]]);
    expect(move('issue', [['DESK', 2]], { id: 'M', partner: 'NORTH' })).toEqual(OK);
    const [id] = pressBill('M');
    expect(model.money.postBill(id)).toEqual(refusedBy(27));
    edit(id, {}, { price: 7, discount: 50 });
    expect(model.money.postBill(id)).toEqual(OK);
    expect(owed()).toBe('7');
  });
  it('never bills goods that name nobody', () => {
    holds([['DESK', 2]]);
    expect(move('issue', [['DESK', 2]], { id: 'M' })).toEqual(OK);
    expect([model.money.toBill({ movement: 'M', line: 1 }), pressBill('M')]).toEqual(['0', []]);
  });
});

describe('rule 52: only what was delivered', () => {
  it('looks at now and at the bill date', () => {
    delivered(10);
    expect(sendBack(model.documents()[0], [[1, 4]], { date: T(-2) })).toEqual(OK);
    const [id] = pressBill('A');
    for (const [quantity, day, answer] of [[7, -5, refusedBy(52)], [6, -11, refusedBy(52)], [6, -5, OK]] as const) {
      edit(id, { date: T(day) }, { quantity });
      expect(model.money.postBill(id)).toEqual(answer);
    }
  });
  it('a delivery or a return that is reversed counts until the day of its reversal', () => {
    const notBilled = (...days: number[]) => days.map((day) => model.money.monthOfMoney(T(-30), T(day)).deliveredNotBilled);
    delivered(4);
    const [first] = model.documents();
    expect(sendBack(first, [[1, 2]], { id: 'back', date: T(-9) })).toEqual(OK);
    expect(notBilled(-10, -9, -5)).toEqual(['40', '20', '20']);
    expect(model.reverseDocument('back', 'back again', { date: T(-3) })).toEqual(OK);
    expect(notBilled(-10, -9, -5, -3)).toEqual(['40', '20', '20', '40']);
    expect(model.reverseDocument(first, 'never sent', { date: T(-1) })).toEqual(OK);
    expect(notBilled(-10, -9, -5, -3, -1)).toEqual(['40', '20', '20', '40', '0']);
  });
  it('what is delivered and not billed is worth what Bill would ask, also where the unit of the order holds something else by now', () => {
    const cans = (baseUnits: string) => expect(model.saveUnit('OIL', 'can', baseUnits)).toEqual(OK);
    cans('1.0005');
    holds([['OIL', 10]], { date: T(-20) });
    soldAndDelivered('A', [['OIL', '2.2', { unit: 'can', price: '501.88151' }]], { deliveredOn: T(-10) });
    const notBilled = () => model.money.monthOfMoney(T(-30), T()).deliveredNotBilled;
    // 2.2 cans are 2.201 litres, rounded to what a litre is counted in.
    expect([notBilled(), model.money.exposure('NORTH')]).toEqual(['1104.14', '1104.14']);
    cans('2.12345');
    // Per litre 501.88151 / 1.0005 = 501.63069, and 2.201 times that.
    expect([notBilled(), model.money.exposure('NORTH')]).toEqual(['1104.09', '1104.09']);
    expect(amountsOf(billed('A'))).toEqual([['2.201', '501.63069', '1104.09']]);
  });
  it('what is open on an order counts against the limit as Bill would ask it later, in the unit of then (rule 85)', () => {
    expect(model.saveUnit('OIL', 'can', '1.0005')).toEqual(OK);
    sold('A', [['OIL', '5.4', { unit: 'can', price: '938.87963' }]]);
    expect(model.money.exposure('NORTH')).toBe('5069.95');
    expect(model.saveUnit('OIL', 'can', '2.12345')).toEqual(OK);
    // 5.403 litres at 938.87963 / 1.0005 = 938.41042.
    expect(model.money.exposure('NORTH')).toBe('5070.23');
  });
  it('a part that does not come out in the unit of the order is worth what Bill would ask in the base unit', () => {
    expect(model.saveUnit('OIL', 'can', 3)).toEqual(OK);
    holds([['OIL', 3000]], { date: T(-20) });
    sold('A', [['OIL', 1000, { unit: 'can', price: 10 }]]);
    expect(deliver([['A', 1, 2999, { unit: 'litre' }]])).toEqual(OK);
    // 2,999 litres at 3.33333. Exactly it would be 9,996.67. The last litre is open, at 3.33.
    expect(model.money.monthOfMoney(T(-30), T()).deliveredNotBilled).toBe('9996.66');
    expect(model.money.exposure('NORTH')).toBe('9999.99');
    expect(amountsOf(billed('A'))).toEqual([['2999', '3.33333', '9996.66']]);
  });
  it('an order that was never confirmed counts nothing against the limit, also when its unit is gone', () => {
    expect(model.saveUnit('OIL', 'can', 3)).toEqual(OK);
    sell('A', [['OIL', 2, { unit: 'can', price: 10 }]]);
    expect(model.deleteUnit('OIL', 'can')).toEqual(OK);
    expect(model.money.exposure('NORTH')).toBe('0');
  });
  it('goods that were delivered then and are delivered now can be billed for then', () => {
    delivered(4);
    expect(takeBack(model.documents()[0])).toEqual(OK);
    expect(deliver([['A', 1, 4]])).toEqual(OK);
    const [id] = pressBill('A');
    edit(id, { date: T(-5) });
    expect(model.money.postBill(id)).toEqual(OK);
  });
  it('goods without an order count until the day of their reversal as well', () => {
    holds([['DESK', 4]], { date: T(-20) });
    for (const [from, price] of [[-30, 10], [-4, 12]]) model.addSalesPrice({ item: 'DESK', unit: 'piece', currency: 'USD', from: T(from), price });
    expect(move('issue', [['DESK', 4]], { id: 'S', reason: 'sale', partner: 'NORTH', date: T(-10) })).toEqual(OK);
    const notBilled = () => [-11, -5, -4, -1, 0].map((day) => model.money.monthOfMoney(T(-30), T(day)).deliveredNotBilled);
    // At the price of the day they left.
    expect(notBilled()).toEqual(['0', '40', '40', '40', '40']);
    expect(model.reverse('S', 'S back', { date: T(-1) })).toEqual(OK);
    expect(notBilled()).toEqual(['0', '40', '40', '0', '0']);
  });
  it('adds up the lines of one bill', () => {
    delivered(3);
    const [id] = pressBill('A');
    const [first] = asSaved(id).lines!;
    edit(id, { lines: [{ ...first, quantity: 2 }, { goods: A1, quantity: 2 }] });
    expect(model.money.postBill(id)).toMatchObject({ rule: 52, asked: '4', toBill: '3' });
  });
  it("takes the customer and the currency of the order", () => {
    delivered(1);
    for (const rest of [{ partner: 'SOUTH' }, { currency: 'JPY' }]) {
      buys('JPY', { [T(-1)]: 150 });
      expect(write({ id: `B${Object.keys(rest)}`, side: 'sales', kind: 'bill', partner: 'NORTH', ...rest, lines: [{ goods: A1, quantity: 1 }] })).toEqual(refusedBy(52));
    }
  });
  it('bills nothing of a reopened order, and all of a closed one', () => {
    delivered(1);
    const [id] = pressBill('A');
    reopen('A');
    expect(model.money.postBill(id)).toEqual(refusedBy(30));
    confirm('A');
    expect(model.closeOrder('A')).toEqual(OK);
    expect(model.money.postBill(id)).toEqual(OK);
  });
});

describe('rules 53 to 56: amounts', () => {
  it("a new order line takes the customer's rate, else the item's, and keeps it", () => {
    const [ten, five] = [taxRate(10), taxRate(5)];
    model.saveItem({ ...model.item('DESK'), taxRate: five });
    model.saveCustomer({ code: 'NORTH', taxRate: ten });
    sell('A', [['DESK', 1]]);
    sell('B', [['DESK', 1]], { partner: 'SOUTH' });
    sell('C', [['SCREW', 1]], { partner: 'SOUTH' });
    expect(['A', 'B', 'C'].map((id) => line(id).taxRate)).toEqual(['T10', 'T5', null]);
    model.saveCustomer({ code: 'NORTH', taxRate: five });
    expect(setLine('A', 1, { quantity: 2 })).toEqual(OK);
    expect(line('A').taxRate).toBe('T10');
  });
  it('shares the tax of a rate over its lines', () => {
    const rate = taxRate(10);
    const lines = [0.33, 0.33, 0.34].map((price) => ({ category: 'Delivery', price, taxRate: rate }));
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines })).toEqual(OK);
    // 0.10 × 0.33 ÷ 1.00 = 0.033, then 0.07 × 0.33 ÷ 0.67 = 0.0345, and the last takes what is left.
    expect(model.money.showBill('B').lines.map(({ tax }) => tax)).toEqual(['0.03', '0.03', '0.04']);
  });
  it('the due date is not before the bill date, and Accounts can change it later', () => {
    const bill = { id: 'B', side: 'sales' as const, kind: 'bill' as const, partner: 'NORTH', lines: [{ category: 'Delivery', price: 1 }] };
    expect(model.money.saveBill({ ...bill, due: T(-1) })).toEqual(refusedBy(54));
    expect(write({ ...bill, date: T(-5) })).toEqual(OK);
    expect(model.money.item('B').due).toBe(T(-5));
    expect(model.money.changeDue('B', T(3), ['accounts'])).toEqual(OK);
    expect(model.money.changeDue('B', T(-6))).toEqual(refusedBy(54));
    expect(model.money.item('B').due).toBe(T(3));
  });
  it('converts every line by itself', () => {
    buys('EUR', { [T(-1)]: 3 });
    const lines = [1, 1].map((price) => ({ category: 'Delivery', price }));
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', lines })).toEqual(OK);
    expect(figuresOf('B').company).toBe('0.67');
    expect(model.money.showBill('B').lines.map(({ company }) => company)).toEqual(['0.33', '0.33']);
  });
  it('refuses a total below zero, and owes nothing for zero', () => {
    const bill = (id: string, quantity: number) => write({ id, side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', price: 5 }, { category: 'Delivery', quantity, price: 5 }] });
    expect(bill('B1', -2)).toEqual(refusedBy(56));
    expect(bill('B2', -1)).toEqual(OK);
    expect(model.money.items('sales')).toEqual([]);
    expect(model.money.reverseBill('B2', 'R')).toEqual(OK);
  });
  it('a line of a draft order takes a rate anew with another item, and a line without an order takes the usual one', () => {
    model.saveCustomer({ code: 'NORTH', taxRate: taxRate(20) });
    model.saveItem({ ...model.item('SCREW'), taxRate: taxRate(5) });
    sell('A', [['DESK', 1, { taxRate: taxRate(10) }], ['SCREW', 1]], { partner: 'SOUTH' });
    expect(setLine('A', 1, { item: 'SCREW' })).toEqual(OK);
    expect([line('A').taxRate, line('A', 2).taxRate]).toEqual(['T5', 'T5']);

    const save = (partner: string, more = {}) =>
      expect(model.money.saveBill({ id: 'B', side: 'sales', kind: 'bill', partner, lines: [{ line: 1, category: 'Delivery', price: 100, ...more }] })).toEqual(OK);
    const rates = [['NORTH'], ['NORTH', { taxRate: null }], ['NORTH'], ['SOUTH', { taxRate: 'T5' }], ['SOUTH'], ['NORTH']].map(([partner, more]) => {
      save(partner as string, more as object);
      return model.money.showBill('B').lines[0].taxRate;
    });
    expect(rates).toEqual(['T20', null, null, 'T5', 'T5', 'T20']);
  });
});

describe('rules 57 to 60: credits, reversals and what began elsewhere', () => {
  it('a credit takes the newest bill first, and is matched with the bill it names', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 5, { price: 10 }]]);
    const bills = [2, 3].map((quantity) => {
      expect(deliver([['A', 1, quantity]], { id: `D${quantity}` })).toEqual(OK);
      return billed('A');
    });
    expect(sendBack('D2', [[1, 2]])).toEqual(OK);
    expect(sendBack('D3', [[1, 2]])).toEqual(OK);
    const [id] = pressCredit('A');
    expect(model.money.showBill(id).lines.map(({ credits, quantity }) => [credits!.bill, quantity])).toEqual([[bills[1], '3'], [bills[0], '1']]);
    expect(model.money.postBill(id)).toEqual(OK);
    expect(open(...bills, id)).toEqual(['10', '0', '0']);
  });
  it('the newest bill is the one with the latest date, also when it was posted before the others, and of one day the one with the highest number', () => {
    holds([['DESK', 6]], { date: T(-9) });
    sold('A', [['DESK', 6, { price: 10 }]]);
    const bill = (id: string, day: number) => {
      expect(deliver([['A', 1, 2]], { id: `D ${id}`, date: T(-8) })).toEqual(OK);
      expect(model.money.saveBill({ id, side: 'sales', kind: 'bill', partner: 'NORTH', date: T(day), lines: [{ goods: { order: 'A', line: 1 }, quantity: 2 }] })).toEqual(OK);
      expect(model.money.postBill(id)).toEqual(OK);
    };
    bill('B2', -2);
    bill('B3', -5);
    bill('B1', -2);
    for (const id of ['B1', 'B2', 'B3']) expect(sendBack(`D ${id}`, [[1, 2]])).toEqual(OK);
    const [id] = pressCredit('A');
    expect(model.money.showBill(id).lines.map(({ credits }) => credits!.bill)).toEqual(['B2', 'B1', 'B3']);
  });
  it('of two lines of one bill for the same goods, the credit takes the one with the highest number first', () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 5, { price: 10 }]]);
    expect(deliver([['A', 1, 5]], { id: 'D' })).toEqual(OK);
    expect(model.money.saveBill({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [2, 3].map((quantity) => ({ goods: { order: 'A', line: 1 }, quantity })) })).toEqual(OK);
    expect(model.money.postBill('B')).toEqual(OK);
    expect(sendBack('D', [[1, 4]])).toEqual(OK);
    const [id] = pressCredit('A');
    expect(model.money.showBill(id).lines.map(({ credits, quantity }) => [credits!.line, quantity])).toEqual([[2, '3'], [1, '1']]);
  });
  it('a price reduction makes the goods that come back cheaper', () => {
    delivered(4);
    const bill = billed('A');
    expect(credit(bill, { amount: 10 })).toEqual(OK);
    expect(sendBack(model.documents()[0], [[1, 1]])).toEqual(OK);
    const [id] = pressCredit('A');
    expect(model.money.postBill(id)).toEqual(OK);
    expect(figuresOf(id).total).toBe('7.5');
  });
  it('a credit is not dated before its bill, and stays open where the bill was paid', () => {
    delivered(1);
    const bill = billed('A', { date: T(-3) });
    expect(credit(bill, { amount: 1 }, { date: T(-4) })).toEqual(refusedBy(57));
    paid('M', 10, [{ item: bill, amount: 10 }]);
    expect(credit(bill, { amount: 4 }, { id: 'C', date: T(-3) })).toEqual(OK);
    expect(open(bill, 'C')).toEqual(['0', '-4']);
  });
  it('a service and goods without an order are credited price only', () => {
    soldAndDelivered('A', [['ASSEMBLY', 2, { price: 10 }]]);
    const bill = billed('A');
    expect(credit(bill, { quantity: 1 })).toEqual(refusedBy(58));
    expect(credit(bill, { amount: 10 })).toEqual(OK);
  });
  it('an amount of nothing is not credited', () => {
    owes('B', 5);
    expect(credit('B', { amount: 0 })).toEqual(refusedBy(56));
  });
  it('a reversal is not reversed, not earlier than its document, and takes no part in anything', () => {
    owes('B', 5, { date: T(-3) });
    expect(model.money.reverseBill('B', 'R', { date: T(-4) })).toEqual(refusedBy(59));
    expect(model.money.reverseBill('B', 'R')).toEqual(OK);
    expect(model.money.reverseBill('R', 'RR')).toEqual(refusedBy(59));
    expect(model.money.reverseBill('B', 'RR')).toEqual(refusedBy(8));
    paid('M', 5);
    expect(model.money.match(['B', 'M'])).toEqual(refusedBy(66));
    expect(model.money.writeOff([{ item: 'B', amount: 1 }], 'bank charge')).toEqual(refusedBy(66));
    expect(pay('M2', 5, [{ item: 'B', amount: 5 }])).toEqual(refusedBy(66));
  });
  it('a reversal has the opposite amounts, and frees the goods for another bill', () => {
    buys('EUR', { [T(-20)]: 3, [T(-1)]: 4 });
    holds([['DESK', 2]], { date: T(-5) });
    soldAndDelivered('A', [['DESK', 2, { price: 10 }]], { currency: 'EUR', deliveredOn: T(-5) });
    const bill = billed('A', { date: T(-5) });
    expect(model.money.reverseBill(bill, 'R')).toEqual(OK);
    // At the rate of the bill, not of today.
    expect(figuresOf('R')).toMatchObject({ total: '-20', company: '-6.67' });
    expect(model.money.toBill(A1)).toBe('2');
  });
  it('a credit leaves enough for one of a later day that was reversed after it', () => {
    delivered(10);
    const bill = billed('A', { date: T(-9) });
    expect(credit(bill, { amount: 60 }, { id: 'C1', date: T(-5) })).toEqual(OK);
    expect(model.money.reverseBill('C1', 'R1', { date: T(-2) })).toEqual(OK);
    expect(credit(bill, { amount: 50 }, { id: 'C2', date: T(-7) })).toMatchObject({ ok: false, rule: 57, day: T(-5) });
    expect(credit(bill, { amount: 40 }, { id: 'C3', date: T(-7) })).toEqual(OK);
  });
  it('a reversed credit counts again from its own day', () => {
    delivered(2);
    const bill = billed('A', { date: T(-9) });
    expect(credit(bill, { amount: 20 }, { id: 'C', date: T(-8) })).toEqual(OK);
    expect(model.money.reverseBill('C', 'R', { date: T(-3) })).toEqual(OK);
    expect(open(bill)).toEqual(['20']);
    // The match is undone today; what NORTH owes is right on every day all the same.
    expect([-4, -3].map((day) => model.money.open(bill, T(day)))).toEqual(['0', '0']);
    expect([-4, -3].map((day) => owed('NORTH', { through: T(day) }))).toEqual(['0', '20']);
  });
  it('an opening balance needs the accounts manager and has no lines; what is settled outside follows rule 52', () => {
    delivered(2);
    const outside = { id: 'S', side: 'sales' as const, kind: 'settled outside' as const, partner: 'NORTH', lines: [{ goods: A1, quantity: 3 }] };
    expect(write(outside, ['accounts'])).toEqual(refusedBy('role'));
    expect(model.money.postBill('S')).toEqual(refusedBy(52));
    expect(write({ ...outside, lines: [{ goods: A1, quantity: 2, amount: 0 }] })).toEqual(OK);
    expect(model.money.showBill('S').lines[0].amount).toBe('0');
    expect(model.money.reverseBill('S', 'R')).toEqual(OK);
    expect(model.money.toBill(A1)).toBe('2');
  });
  it('Credit says which bill has a line below zero', () => {
    delivered(4);
    const [id] = pressBill('A');
    edit(id, { lines: [...asSaved(id).lines!, { category: 'Delivery', quantity: -1, price: 3 }] });
    expect(model.money.postBill(id)).toEqual(OK);
    expect(sendBack(model.documents()[0], [[1, 1]])).toEqual(OK);
    expect(model.money.credit(['A'], 'C')).toEqual({ ok: true, made: ['C-1'], deductions: [id] });
    expect(figuresOf('C-1').total).toBe('10');
  });
  it('an opening amount has no more decimals than its currency, its net is zero and its total the amount', () => {
    for (const currency of ['JPY', 'KWD']) expect(model.money.saveExchangeRate({ currency, from: T(-30), buys: 100 })).toEqual(OK);
    const saved = (id: string, amount: number | string, currency?: string) => model.money.saveBill({ id, side: 'sales', kind: 'opening', partner: 'NORTH', reference: id, amount, currency });
    expect([saved('A', '10.005'), saved('B', '100.5', 'JPY')]).toEqual([refusedBy(60), refusedBy(60)]);
    expect([saved('C', '10.050'), saved('D', '10.005', 'KWD'), model.money.postBill('C')]).toEqual([OK, OK, OK]);
    expect(figuresOf('C')).toMatchObject({ net: '0', tax: [], total: '10.05' });
  });
  it('an opening item below zero has no due date', () => {
    for (const [id, amount] of [['O1', 5], ['O2', -5]] as const) {
      expect(opening(id, amount, { date: T(-3), due: T(-9) })).toEqual(OK);
    }
    expect(['O1', 'O2'].map((id) => [model.money.showBill(id).due, model.money.items('sales').find((item) => item.id === id)!.due])).toEqual([[T(-9), T(-9)], [null, null]]);
  });
  it('a credit is not reversed as of a day on which its goods were billed again', () => {
    delivered(4);
    const bill = billed('A', { date: T(-10) });
    expect(sendBack(model.documents()[0], [[1, 4]], { id: 'back', date: T(-9) })).toEqual(OK);
    expect(credit(bill, { quantity: 4 }, { id: 'C', date: T(-9) })).toEqual(OK);
    expect(model.reverseDocument('back', 'back again', { date: T(-8) })).toEqual(OK);
    const again = billed('A', { date: T(-7) });
    expect(model.money.reverseBill(again, 'again back', { date: T(-3) })).toEqual(OK);
    const reverseOn = (day: number) => model.money.reverseBill('C', `C back ${day}`, { date: T(day) });
    expect([reverseOn(-8), reverseOn(-5)]).toMatchObject([{ rule: 59, day: T(-7) }, { rule: 59, day: T(-5) }]);
    expect(reverseOn(-3)).toEqual(OK);
    expect(model.money.billed(A1)).toBe('4');
  });
  describe('a sale without an order is held to its bills by the day', () => {
    beforeEach(() => {
      holds([['DESK', 4]], { date: T(-20) });
      expect(model.addSalesPrice({ item: 'DESK', unit: 'piece', price: 10, currency: 'USD', from: T(-30) })).toEqual(OK);
      expect(model.save({ id: 'M', type: 'issue', reason: 'sale', from: 'MAIN', partner: 'NORTH', date: T(-10), lines: [{ item: 'DESK', quantity: 4 }] })).toEqual(OK);
      expect(model.post('M')).toEqual(OK);
    });
    it('it is not reversed as of a day on which it was billed', () => {
      const bill = billed('M', { date: T(-8) });
      expect(model.reverse('M', 'back', { date: T(-3) })).toEqual(refusedBy(59));
      expect(model.money.reverseBill(bill, 'bill back', { date: T(-5) })).toEqual(OK);
      const reverseOn = (day: number) => model.reverse('M', `back ${day}`, { date: T(day) });
      expect([reverseOn(-9), reverseOn(-6)]).toMatchObject([{ rule: 59, day: T(-8) }, { rule: 59, day: T(-6) }]);
      expect(reverseOn(-5)).toEqual(OK);
    });
    it('a credit does not take its bill out of the way, because it is price only (rule 58)', () => {
      const bill = billed('M', { date: T(-8) });
      expect(credit(bill, { quantity: 4 })).toEqual(refusedBy(58));
      expect(credit(bill, { amount: 40 })).toEqual(OK);
      expect(model.reverse('M', 'back')).toEqual(refusedBy(59));
    });
  });
  it('two lines of one credit take the tax of a bill line one after the other', () => {
    delivered(3, { price: 0.99, taxRate: taxRate(7.25) });
    const bill = billed('A');
    const half = (amount: number) => ({ credits: { bill, line: 1 }, amount });
    // 0.22 of tax on 2.97: 0.04 for 0.50, then 0.18 for all the rest.
    expect(write({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [half(0.5), half(2.47)] })).toEqual(OK);
    expect(model.money.showBill('C').lines.map(({ tax }) => tax)).toEqual(['0.04', '0.18']);
    expect(owed()).toBe('0');
  });
});

describe('rules 61 to 68: deposits, payments and matches', () => {
  it('a payment names each item once, and only what belongs to its party and currency', () => {
    owes('B', 10);
    owes('S', 10, { partner: 'SOUTH' });
    owes('V', 10, { side: 'purchase' });
    sell('A', [['DESK', 1]]);
    expect(pay('M1', 10, [{ item: 'B', amount: 5 }, { item: 'B', amount: 5 }])).toEqual(refusedBy(62));
    expect(pay('M2', 10, [{ item: 'S', amount: 5 }])).toEqual(refusedBy(62));
    expect(pay('M3', 10, [{ item: 'V', amount: 5 }])).toEqual(refusedBy(62));
    expect(pay('M4', 10, [{ order: 'A', amount: 5 }])).toEqual(refusedBy(62));
    expect(pay('M5', 0)).toEqual(refusedBy(62));
    confirm('A');
    expect(pay('M4', 10, [{ order: 'A', amount: 5 }], { kind: 'paid back' })).toEqual(refusedBy(62));
    reopen('A');
    paid('M4', 10, [{ order: 'A', amount: 6 }]);
    expect(open('M4/A', 'M4')).toEqual(['-6', '-4']);
  });
  it('a line has a write-off within what is open, with a reason and dated as its match', () => {
    owes('B', 10, { date: T(-9) });
    expect(pay('M1', 8, [{ item: 'B', amount: 8, writeOff: 3, reason: 'bank charge' }])).toEqual(refusedBy(64));
    expect(pay('M1', 8, [{ item: 'B', amount: 8, writeOff: 2 }])).toEqual(refusedBy(64));
    paid('M1', 8, [{ item: 'B', amount: 8, writeOff: 2, reason: 'withheld tax' }], { date: T(-4) });
    expect(model.money.entries().at(-1)).toMatchObject({ kind: 'written off', date: T(-4), amount: '-2', reason: 'withheld tax' });
    expect(model.money.reversePayment('M1', 'R')).toEqual(OK);
    expect(open('B', 'M1', 'R')).toEqual(['10', '0', '0']);
  });
  it('money that is owed to a customer is written off too', () => {
    goodwill('C', 3);
    expect(model.money.writeOff([{ item: 'C', amount: 1 }], 'small difference')).toEqual(OK);
    expect([...open('C'), owed()]).toEqual(['-2', '-2']);
  });
  it('Match goes by due date, else date, then number', () => {
    owes('B1', 10, { date: T(-9), due: T(9) });
    owes('B2', 10, { date: T(-3), due: T(1) });
    owes('B3', 10, { date: T(-8), due: T(1) });
    paid('M1', 7, [], { date: T(-1) });
    paid('M2', 7, [], { date: T(-2) });
    expect(model.money.match(['B1', 'M1', 'B2', 'M2', 'B3'])).toEqual(OK);
    expect(model.money.matches().map(({ items, amount }) => [...items, amount])).toEqual([['B2', 'M2', '7'], ['B2', 'M1', '3'], ['B3', 'M1', '4']]);
  });
  it('Undo is dated today, once, and a write-off can be undone', () => {
    owes('B', 10, { date: T(-9) });
    onDay(-5, () => expect(model.money.writeOff([{ item: 'B' }], 'will not be paid')).toEqual(OK));
    expect(model.money.undo(1)).toEqual(OK);
    expect(model.money.undo(1)).toEqual(refusedBy(66));
    expect([-9, -5, -1, 0].map((day) => model.money.open('B', T(day)))).toEqual(['10', '0', '0', '10']);
  });
  it('deposits are used oldest first, and not when the bill says so', () => {
    delivered(3);
    paid('M2', 10, [{ order: 'A', amount: 10 }], { date: T(-5) });
    paid('M1', 15, [{ order: 'A', amount: 15 }], { date: T(-4) });
    const [id] = pressBill('A');
    edit(id, { useDeposits: false }, { quantity: 1 });
    expect(model.money.postBill(id)).toEqual(OK);
    expect(open(id, 'M2/A', 'M1/A')).toEqual(['10', '-10', '-15']);
    billed('A');
    expect(open('M2/A', 'M1/A')).toEqual(['0', '-5']);
    expect(model.money.depositsToGiveBack('sales')).toEqual([{ item: 'M1/A', open: '-5' }]);
  });
  it('a payment to a supplier can name an order too', () => {
    received(2);
    paid('M', 5, [{ order: 'P', amount: 5 }], { kind: 'paid' });
    expect(fromMill('B', [{ goods: P1, quantity: 2 }], 20)).toEqual(OK);
    expect([...open('B', 'M/P'), weOwe()]).toEqual(['15', '0', '15']);
  });
  it('a payment is reversed once, not before its day', () => {
    paid('M', 5, [], { date: T(-3) });
    expect(model.money.reversePayment('M', 'R', { date: T(-4) })).toEqual(refusedBy(68));
    expect(model.money.reversePayment('M', 'R')).toEqual(OK);
    expect(model.money.reversePayment('M', 'R2')).toEqual(refusedBy(8));
    expect(model.money.reversePayment('R', 'R2')).toEqual(refusedBy(68));
  });
  it('Match takes the deposits last, and those of one payment in line order', () => {
    for (const id of ['A', 'B']) sold(id, [['DESK', 1, { price: 90 }]]);
    paid('M', 100, [{ order: 'B', amount: 30 }, { order: 'A', amount: 30 }]);
    goodwill('Z', 10);
    owes('X', 60);
    expect(model.money.match(['M/A', 'M/B', 'X', 'M', 'Z'])).toEqual(OK);
    expect(open('X', 'M', 'Z', 'M/B', 'M/A')).toEqual(['0', '0', '0', '-20', '-30']);
  });
});

describe("rules 69 to 72: suppliers' bills", () => {
  it('names orders and movements of its supplier', () => {
    received(1);
    expect(write({ side: 'purchase', kind: 'bill', partner: 'PAINTCO', ...paper('B', 10), lines: [{ goods: P1, quantity: 1 }] })).toEqual(refusedBy(69));
    expect(() => model.money.saveBill({ id: 'X', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: P1, quantity: 1 }] })).toThrow();
  });
  it('a number is free again after a reversal, and a credit may have that of a bill', () => {
    const bill = (id: string, kind: 'bill' | 'credit' = 'bill') =>
      write({ side: 'purchase', kind, partner: 'MILL', ...paper(id, 5, 'A1'), lines: [{ category: 'Freight', price: 5 }] });
    expect(bill('B1')).toEqual(OK);
    expect(bill('C', 'credit')).toEqual(OK);
    expect(bill('B2')).toEqual(refusedBy(69));
    expect(model.money.reverseBill('B1', 'R')).toEqual(OK);
    expect(model.money.postBill('B2')).toEqual(OK);
  });
  it('is typed over by five of the smallest units of its currency, and the tax by 1 percent if that is more', () => {
    buys('JPY', { [T(-1)]: 150 });
    const rate = taxRate(10);
    const yen = (id: string, amount: number, tax: number) =>
      fromMill(id, [{ category: 'Freight', price: 10_000, amount, taxRate: rate }], amount + tax, { currency: 'JPY', taxes: { [rate]: tax } });
    expect(yen('B1', 10_005, 1011)).toEqual(OK);
    expect(yen('B2', 10_006, 1001)).toEqual(refusedBy(71));
    expect(yen('B3', 10_000, 1010)).toEqual(OK);
    expect(yen('B4', 10_000, 1011)).toEqual(refusedBy(71));
  });
  it('a price looks at the discount, and a line without an order price needs somebody', () => {
    received(2, 2, { discount: 10 });
    expect(fromMill('B1', [{ goods: P1, quantity: 1, price: 10, discount: 9.99 }], '9')).toEqual(refusedBy(71));
    expect(fromMill('B2', [{ goods: P1, quantity: 1, price: 9, discount: 0 }], '9')).toEqual(OK);
  });
  it('what the item may exceed an order by counts once it has come', () => {
    received(100);
    expect(fromMill('B', [{ goods: P1, quantity: 105 }], 1050)).toEqual(refusedBy(71));
    model.saveItem({ ...model.item('DESK'), mayExceed: 5 });
    expect(model.money.postBill('B')).toEqual(refusedBy(71));
    expect(receive([['P', 1, 5]])).toEqual(OK);
    expect(model.money.postBill('B')).toEqual(OK);
  });
  it('a credit with quantity may have any amount that is left', () => {
    received(4);
    expect(fromMill('B', [{ goods: P1, quantity: 4 }], 40)).toEqual(OK);
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    const back = (id: string, quantity: number, amount: number) => write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper(id, amount), lines: [{ credits: { bill: 'B', line: 1 }, quantity, amount }] });
    expect(back('C1', 1, 41)).toEqual(refusedBy(57));
    expect(back('C1', 1, 15)).toEqual(OK);
    expect(back('C2', 1, 25)).toEqual(OK);
    expect([model.money.billed(P1), weOwe()]).toEqual(['2', '0']);
  });
  it('tax typed over on a credit leaves the tax of the bill line as it was', () => {
    received(10, 10, { taxRate: taxRate(20) });
    expect(fromMill('B', [{ goods: P1, quantity: 10 }], 120)).toEqual(OK);
    expect(credit('B', { amount: 50 }, { id: 'C1', paper: '59.95', taxes: { T20: '9.95' } })).toEqual(OK);
    expect(credit('B', { amount: 50 }, { id: 'C2', paper: 60 })).toEqual(OK);
    expect([figuresOf('C1').tax, figuresOf('C2').tax, weOwe()]).toEqual([['9.95'], ['10'], '0.05']);
  });
  it('Credit leaves out what other drafts hold', () => {
    received(10);
    expect(fromMill('B', [{ goods: P1, quantity: 10 }], 100)).toEqual(OK);
    expect(sendBack('R', [[1, 4]])).toEqual(OK);
    const [first] = pressCredit('P');
    edit(first, {}, { quantity: 3 });
    const [second] = pressCredit('P');
    expect([first, second].map((id) => model.money.showBill(id).lines[0].quantity)).toEqual(['3', '1']);
    expect(pressCredit('P')).toEqual([]);
  });
  it("a plain line is held against the receipt's unit cost, else against the supplier's price", () => {
    const plain = (movement: string, price: number, quantity = 10) =>
      write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(`B${movement}`, price * quantity), lines: [{ goods: { movement, line: 1 }, quantity, price }] });
    boughtPlain('M1');
    expect(plain('M1', 1)).toEqual(refusedBy(71));
    model.saveSupplierItem({ supplier: 'MILL', item: 'DESK', unit: 'piece', currency: 'USD', price: 12 });
    boughtPlain('M2', 15);
    boughtPlain('M3');
    expect([plain('M2', 15), plain('M3', 13)]).toEqual([OK, refusedBy(71)]);
    // The unit cost is in the company currency, so it says nothing about a bill in another one.
    buys('EUR', { [T(-1)]: '0.80' });
    model.saveSupplierItem({ supplier: 'HOLZ', item: 'DESK', unit: 'piece', currency: 'EUR', price: 11 });
    boughtPlain('M5', 15, { partner: 'HOLZ' });
    expect(pressBill({ movement: 'M5', line: 1 }).map((id) => model.money.showBill(id))).toMatchObject([{ currency: 'EUR', lines: [{ price: '11' }] }]);
    expect(model.save({ id: 'M4', type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: 'box', unitCost: 20 }] })).toEqual(OK);
    expect(model.post('M4')).toEqual(OK);
    expect(pressBill({ movement: 'M4', line: 1 }).map((id) => model.money.showBill(id).lines[0])).toMatchObject([{ quantity: '1', unit: 'box', price: '20' }]);
  });
});

describe('rules 83 to 87', () => {
  it('ageing keeps currencies and parties apart, and counts from the due date', () => {
    buys('EUR', { [T(-99)]: 1 });
    ([['B0', 0], ['B1', -1], ['B2', -30], ['B3', -31], ['B4', -60], ['B5', -61], ['B6', -90], ['B7', -91]] as const).forEach(([id, due]) => owes(id, 1, { date: T(-95), due: T(due) }));
    owes('E', 5, { currency: 'EUR', partner: 'SOUTH' });
    expect(model.money.ageing('sales', T())).toEqual([
      { partner: 'SOUTH', currency: 'EUR', notDue: '5', to30: '0', to60: '0', to90: '0', more: '0', notUsed: '0', total: '5' },
      { partner: 'NORTH', currency: 'USD', notDue: '1', to30: '2', to60: '2', to90: '2', more: '1', notUsed: '0', total: '8' },
    ]);
  });
  it('an order over the limit is refused also when it is confirmed again, and approved up to its total', () => {
    model.money.setCredit('NORTH', { limit: 50 });
    sold('A', [['DESK', 5, { price: 10 }]]);
    reopen('A');
    expect(setLine('A', 1, { quantity: 6 })).toEqual(OK);
    expect(model.confirm('A')).toEqual(refusedBy(85));
    expect(model.money.approveCredit('A')).toEqual(OK);
    confirm('A');
    reopen('A');
    expect(setLine('A', 1, { quantity: 7 })).toEqual(OK);
    expect(model.confirm('A')).toEqual(refusedBy(85));
    expect(setLine('A', 1, { quantity: 6 })).toEqual(OK);
    confirm('A');
  });
  it('a limit of zero is no credit, and money paid before makes room', () => {
    model.money.setCredit('NORTH', { limit: 0 });
    sell('A', [['DESK', 1, { price: 10 }]]);
    expect(model.confirm('A')).toEqual(refusedBy(85));
    paid('M', 10);
    confirm('A');
  });
  it('a customer on hold gets no goods without an order either, and can bring some back', () => {
    delivered(2);
    holds([['DESK', 5]]);
    model.money.setCredit('NORTH', { onHold: true });
    expect(move('issue', [['DESK', 1]], { partner: 'NORTH' })).toEqual(refusedBy(85));
    expect(move('issue', [['DESK', 1]], { partner: 'SOUTH' })).toEqual(OK);
    expect(sendBack(model.documents()[0], [[1, 1]])).toEqual(OK);
  });
  it('nothing is posted into a closed day or a later one, and stock stays closed as far as the accounts', () => {
    owes('B', 5, { date: T(-9) });
    expect(model.closeAccounts(T(-5))).toEqual(refusedBy(87));
    expect(model.close(T(-4))).toEqual(OK);
    expect(model.closeAccounts(T(-5))).toEqual(OK);
    expect(model.close(T(-6))).toEqual(refusedBy(87));
    expect(model.close(T(-5))).toEqual(OK);
    const late = { id: 'B2', side: 'sales' as const, kind: 'bill' as const, partner: 'NORTH', date: T(-5), lines: [{ category: 'Delivery', price: 1 }] };
    expect(write(late)).toEqual(refusedBy(86));
    expect(pay('M', 5, [], { date: T(1) })).toEqual(refusedBy(86));
    expect(model.money.reverseBill('B', 'R', { date: T(-6) })).toEqual(refusedBy(86));
    expect(model.money.reverseBill('B', 'R', { date: T(-4) })).toEqual(OK);
    expect(model.closeAccounts(T())).toEqual(refusedBy(87));
  });
  it('accounts that are reopened take documents again', () => {
    for (const day of [-3, -3]) expect(model.close(T(day))).toEqual(OK);
    expect(model.closeAccounts(T(-3))).toEqual(OK);
    expect(model.closeAccounts(T(-8))).toEqual(OK);
    owes('B', 5, { date: T(-7) });
  });
  it('what is billed above what was delivered is taken off up to what is open on the line, settled outside or not', () => {
    holds([['DESK', 20]], { date: T(-20) });
    sold('A', [['DESK', 10, { price: 10 }], ['DESK', 5, { price: 10 }]]);
    expect(deliver([['A', 1, 10], ['A', 2, 2]], { id: 'D' })).toEqual(OK);
    expect(write({ id: 'S', side: 'sales', kind: 'settled outside', partner: 'NORTH', lines: [{ goods: A1, quantity: 10 }] })).toEqual(OK);
    const counts = () => model.money.exposure('NORTH');
    // 2 to bill and 3 open, both of the second line.
    expect(counts()).toBe('50');
    expect(sendBack('D', [[1, 2]])).toEqual(OK);
    expect(counts()).toBe('50');
    // 1 more is open, and it was billed already. The 2 that came back for good stay as they are.
    expect(sendBack('D', [[1, 1, REPLACED]])).toEqual(OK);
    expect(counts()).toBe('50');
    reopen('A');
    expect(counts()).toBe('20');
    confirm('A');
    expect(model.closeOrder('A')).toEqual(OK);
    expect(counts()).toBe('20');
  });
  it('an order that is partly delivered and billed counts in full, also when some of it is to be replaced', () => {
    holds([['DESK', 10]], { date: T(-20) });
    sold('A', [['DESK', 10, { price: 100 }]]);
    expect(deliver([['A', 1, 4]], { id: 'D' })).toEqual(OK);
    billed('A');
    expect([owed(), model.money.exposure('NORTH')]).toEqual(['400', '1000']);
    expect(sendBack('D', [[1, 1, REPLACED]])).toEqual(OK);
    expect(model.money.exposure('NORTH')).toBe('1000');
  });
  it.each([['USD', OK], ['EUR', refusedBy(85)]])('an approval of the credit goes when the currency of the order is changed: USD, then %s', (currency, answer) => {
    buys('EUR', { [T(-10)]: 1 });
    const save = (more: { currency?: string; empty?: boolean }) =>
      expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', currency: more.currency, lines: more.empty ? [] : orderLines([['DESK', 1, { price: 10 }]]) })).toEqual(OK);
    expect(model.money.setCredit('NORTH', { limit: 5 })).toEqual(OK);
    save({});
    expect(model.money.approveCredit('A')).toEqual(OK);
    // The currency stays while the order has lines (stage 2).
    save({ empty: true });
    save({ currency });
    expect(model.confirm('A')).toEqual(answer);
  });
  it('a line that is open or delivered as a whole counts with its amount, also where its base quantity was rounded', () => {
    // 3 US gallons are 11.35623 litres, 11.356 with the decimals of OIL.
    holds([['OIL', 100]], { date: T(-20) });
    sold('A', [['OIL', 3, { unit: 'US gallon', price: 5000, taxRate: taxRate(20) }]]);
    expect([model.money.orderTotals('A').total, model.money.exposure('NORTH')]).toEqual(['18000', '18000']);
    expect(deliver([['A', 1, 3, { unit: 'US gallon' }]])).toEqual(OK);
    expect([model.money.exposure('NORTH'), model.money.monthOfMoney(T(-30), T()).deliveredNotBilled]).toEqual(['18000', '15000']);
    billed('A');
    expect(model.money.exposure('NORTH')).toBe('18000');
  });
  it('the lines of an issue are taxed together, and each counts as Bill would write it', () => {
    const rate = taxRate(19);
    expect(model.saveCustomer({ code: 'NORTH', taxRate: rate })).toEqual(OK);
    holds([['DESK', 10], ['SCREW', 2000], ['OIL', 100]], { date: T(-20) });
    for (const [item, unit, price] of [['DESK', 'piece', '0.03'], ['SCREW', 'box', '0.03'], ['OIL', 'US gallon', '5000']] as const) {
      expect(model.addSalesPrice({ item, unit, price, currency: 'USD', from: T(-30) })).toEqual(OK);
    }
    expect(model.save({ id: 'M', type: 'issue', reason: 'sale', from: 'MAIN', partner: 'NORTH', lines: [
      { item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 1, unit: 'box' }, { item: 'OIL', quantity: 3, unit: 'US gallon' },
    ] })).toEqual(OK);
    expect(model.post('M')).toEqual(OK);
    // 15,000.06 and 2,850.01. By line the tax is 0.01, 0.01 and 2,850.00.
    expect([model.money.exposure('NORTH'), model.money.monthOfMoney(T(-30), T()).deliveredNotBilled]).toEqual(['17850.07', '15000.06']);
    billed({ movement: 'M', line: 3 });
    expect(owed()).toBe('17850');
  });
  it('what is billed ahead is taken off with its tax', () => {
    delivered(10, { taxRate: taxRate(20) });
    billed('A');
    expect(sendBack(model.documents()[0], [[1, 2, REPLACED]])).toEqual(OK);
    // 24.00 are open again, and 24.00 are taken off.
    expect([owed(), model.money.exposure('NORTH')]).toEqual(['120', '120']);
  });
});

describe('rules 89 to 92', () => {
  it('a document that is reversed after its export goes out the other way round, with what was matched', () => {
    owes('B', 10);
    paid('M', 10, [{ item: 'B', amount: 10 }]);
    expect(model.money.makeExport('E1', T())).toEqual(OK);
    expect(model.money.reversePayment('M', 'R')).toEqual(OK);
    expect(model.money.makeExport('E2', T())).toEqual(OK);
    const { bills, payments, matches } = model.money.exported('E2');
    expect([bills, payments.map(({ id, amount, reverses }) => [id, amount, reverses])]).toEqual([[], [['R', '-10', 'M']]]);
    expect(matches.map(({ items, amount, isUndo }) => [...items, amount, isUndo])).toEqual([['B', 'M', '-10', true], ['M', 'R', '10', false]]);
  });
  it('an export through an earlier day leaves the rest for the next one', () => {
    owes('B1', 1, { date: T(-9) });
    owes('B2', 1, { date: T(-3) });
    expect(model.money.makeExport('E1', T(-5))).toEqual(OK);
    expect(model.money.makeExport('E2', T())).toEqual(OK);
    expect(['E1', 'E2'].map((id) => model.money.exported(id).bills.map((bill) => bill.id))).toEqual([['B1'], ['B2']]);
  });
  it('a match and its Undo in one export are both left out', () => {
    owes('B', 10);
    paid('M', 10, [{ item: 'B', amount: 10 }]);
    expect(model.money.undo(1)).toEqual(OK);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    expect([model.money.exported('E').bills.length, model.money.exported('E').payments.length, model.money.exported('E').matches]).toEqual([1, 1, []]);
  });
  it('accounts of lines, and a tax that is a cost stands with its line', () => {
    model.saveGroup('ALL');
    model.saveGroup('WORK', 'ALL');
    model.saveItem({ ...model.item('ASSEMBLY'), group: 'WORK' });
    model.money.saveGroupAccounts('ALL', { sales: '4000', purchases: '5000' });
    model.money.saveCategory({ code: 'Freight', account: '6000' });
    const cost = taxRate(10, true);
    bought('P', [['DESK', 1, { price: 10, taxRate: cost }], ['ASSEMBLY', 1, { price: 20 }]]);
    const lines = [{ goods: P1, quantity: 1 }, { goods: { order: 'P', line: 2 }, quantity: 1 }, { category: 'Freight', price: 5 }];
    expect(fromMill('B', lines, 36)).toEqual(OK);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    const { lines: rows, taxes, suppliers } = model.money.exported('E');
    expect(rows.map(({ account, amount }) => [account, amount])).toEqual([['cost of goods', '11'], ['5000', '20'], ['6000', '5']]);
    expect([taxes, suppliers]).toEqual([[], ['MILL']]);
  });
  it('goods that are billed and came back do not lower what is delivered and not billed', () => {
    delivered(4);
    billed('A');
    expect(sendBack(model.documents()[0], [[1, 3]])).toEqual(OK);
    holds([['DESK', 2]]);
    soldAndDelivered('B', [['DESK', 2, { price: 10 }]]);
    expect(model.money.monthOfMoney(T(-30), T()).deliveredNotBilled).toBe('20');
  });
  it('the figures of a month: less credits, tax per rate, what was brought over, money and write-offs', () => {
    const rate = taxRate(10);
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', price: 100, taxRate: rate }] })).toEqual(OK);
    expect(credit('B', { amount: 20 })).toEqual(OK);
    expect(opening('O', 7)).toEqual(OK);
    sold('A', [['DESK', 1]]);
    paid('M', 50, [{ item: 'B', amount: 45, writeOff: 5, reason: 'bank charge' }, { order: 'A', amount: 5 }]);
    owes('X', 9);
    expect(model.money.reverseBill('X', 'XR')).toEqual(OK);
    expect(model.money.monthOfMoney(T(-9), T())).toMatchObject({
      sales: { billed: '80', taxes: { T10: '8' }, opening: '7' }, received: { BANK: '50' }, writtenOff: { sales: { 'bank charge USD': '5' }, purchase: {} },
      atEnd: { sales: { open: { USD: '45' }, deposits: { USD: '5' } } },
    });
  });
  it('what is reversed or undone in another month goes out, also in the same export', () => {
    const day = (date: string) => (Date.parse(date) - Date.parse(T())) / 86_400_000;
    onDay(day('2027-01-20'), () => {
      for (const id of ['B1', 'B2']) owes(id, 100);
      paid('M', 100, [{ item: 'B1', amount: 100 }]);
      paid('N', 60, [{ item: 'B2', amount: 60 }]);
    });
    onDay(day('2027-02-10'), () => {
      expect(model.money.reverseBill('B1', 'R1')).toEqual(OK);
      expect(model.money.undo(2)).toEqual(OK);
      expect(model.money.makeExport('E', '2027-02-28')).toEqual(refusedBy(90));
      expect(model.money.makeExport('E', '2027-02-10')).toEqual(OK);
    });
    const { bills, payments, matches } = model.money.exported('E');
    expect(bills.map(({ id }) => id)).toEqual(['B1', 'B2', 'R1']);
    expect(matches.map(({ items, isUndo }) => [...items, isUndo])).toEqual([['B1', 'M', false], ['B1', 'M', true], ['B2', 'N', false], ['B2', 'N', true], ['B1', 'R1', false]]);
    expect(payments.map(({ settled }) => settled)).toEqual([[{ item: 'B1', amount: '100' }], [{ item: 'B2', amount: '60' }]]);
    expect(model.money.quickBooks('E')).toMatchObject({ files: [{ bills: ['B1', 'B2'] }], byHand: ['R1', 'M', 'N'], matches: matches.map(({ match, isUndo }) => ({ match, isUndo })) });
  });
  it('a payment says what the matches of its export settled, not those of a later one', () => {
    owes('B', 10);
    paid('M', 10, [], { date: T(-5) });
    expect(model.money.match(['B', 'M'])).toEqual(OK);
    for (const [id, through] of [['E1', -1], ['E2', 0]] as const) expect(model.money.makeExport(id, T(through))).toEqual(OK);
    const [first, second] = ['E1', 'E2'].map((id) => model.money.exported(id));
    expect([first.payments, first.matches]).toMatchObject([[{ id: 'M', settled: [] }], []]);
    expect([second.payments, second.matches]).toMatchObject([[], [{ items: ['B', 'M'] }]]);
  });
  it('an opening item is named by its write-off, and its reversal is in no export', () => {
    for (const id of ['O1', 'O2']) expect(opening(id, 9)).toEqual(OK);
    expect(model.money.writeOff([{ item: 'O1' }], 'will not be paid')).toEqual(OK);
    expect(model.money.reverseBill('O2', 'R2')).toEqual(OK);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    const { bills, matches } = model.money.exported('E');
    expect([bills, matches]).toMatchObject([[], [{ items: ['O1'], opening: [{ item: 'O1', reference: 'old O1' }], reason: 'will not be paid', amount: '9' }]]);
    expect(matches).toHaveLength(1);
  });
  it('a line of a credit names its bill, or says settled outside', () => {
    delivered(6);
    expect(write({ id: 'S', side: 'sales', kind: 'settled outside', partner: 'NORTH', lines: [{ goods: A1, quantity: 6 }] })).toEqual(OK);
    owes('B', 10);
    for (const bill of ['S', 'B']) expect(credit(bill, { amount: 1 }, { id: `C${bill}` })).toEqual(OK);
    goodwill('G', 1);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    expect(model.money.exported('E').lines.map(({ bill, credits }) => [bill, credits])).toEqual([['B', null], ['CB', { bill: 'B', line: 1 }], ['CS', 'settled outside'], ['G', null]]);
  });
  it('tax is kept apart for customers and suppliers, a service given back is not for goods, and deposits are above zero', () => {
    const rate = taxRate(10);
    bought('P', [['ASSEMBLY', 2, { price: 10, taxRate: rate }]]);
    expect(receive([['P', 1, 1]])).toEqual(OK);
    expect(fromMill('B', [{ goods: P1, quantity: 2 }], 22)).toEqual(OK);
    expect(credit('B', { quantity: 1 }, { paper: 11 })).toEqual(OK);
    expect(write({ id: 'S', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', price: 50, taxRate: rate }] })).toEqual(OK);
    paid('M', 4, [{ order: 'P', amount: 4 }], { kind: 'paid' });
    expect(model.money.monthOfMoney(T(-9), T())).toMatchObject({
      sales: { billed: '50', taxes: { T10: '5' } }, purchase: { billed: '10', taxes: { T10: '1' }, creditedForGoods: '0' },
      atEnd: { purchase: { open: { USD: '11' }, deposits: { USD: '4' } } },
    });
  });
});

describe('rule 89: credited by suppliers for goods', () => {
  const forGoods = () => model.money.monthOfMoney(T(-30), T()).purchase.creditedForGoods;
  const marked = (id: string, line: BillLine) => expect(write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper(id, 5), lines: [{ ...line, forGoodsSentBack: true }] })).toEqual(OK);

  it('the mark for goods sent back does not count on a line without goods', () => {
    bought('P', [['DESK', 1, { price: 100 }]]);
    expect(receive([['P', 1, 1]])).toEqual(OK);
    expect(fromMill('B', [{ goods: P1, quantity: 1 }, { category: 'Freight', price: 100 }], 200)).toEqual(OK);
    // Freight: on a line without a bill, and on one that names the bill.
    marked('C1', { category: 'Freight', price: 5 });
    marked('C2', { credits: { bill: 'B', line: 2 }, amount: 5 });
    expect(forGoods()).toBe('0');
    marked('C3', { credits: { bill: 'B', line: 1 }, amount: 5 });
    expect(forGoods()).toBe('5');
  });
});

describe('what changes in stages 1 and 2', () => {
  it('a tax rate that was typed before the line was billed at another is refused at Confirm, and can go back', () => {
    const rate = taxRate(10);
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 40 }]]);
    expect(deliver([['A', 1, 5]])).toEqual(OK);
    reopen('A');
    expect(setLine('A', 1, { taxRate: rate })).toEqual(OK);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(figuresOf(billed('A'))).toMatchObject({ net: '200', tax: [], total: '200' });
    reopen('A');
    expect(model.confirm('A')).toEqual(refusedBy(31));
    expect(setLine('A', 1, { price: 30 })).toEqual(OK);
    expect(model.confirm('A')).toEqual(refusedBy(31));
    expect(setLine('A', 1, { taxRate: taxRate(20) })).toEqual(refusedBy(31));
    expect(setLine('A', 1, { taxRate: null })).toEqual(OK);
    confirm('A');
    expect(deliver([['A', 1, 5]])).toEqual(OK);
    expect(figuresOf(billed('A'))).toMatchObject({ net: '150', tax: [], total: '150' });
  });
  it('a deposit is asked for by what was confirmed, while the order shows what it says now', () => {
    const figures = () => model.money.orderTotals('A');
    sell('A', [['DESK', 10, { price: 30 }]], { deposit: 50 });
    expect(figures()).toEqual({ tax: '0', total: '300', deposit: '150' });
    expect(setLine('A', 1, { price: 40 })).toEqual(OK);
    confirm('A');
    expect(figures()).toEqual({ tax: '0', total: '400', deposit: '200' });
    reopen('A');
    expect(change('A', ([one]) => [{ ...one, price: 30 }, ...orderLines([['SCREW', 1, { price: 7 }]])])).toEqual(OK);
    expect(figures()).toEqual({ tax: '0', total: '307', deposit: '200' });
    expect(model.closeOrder('A')).toEqual(OK);
    expect(figures()).toEqual({ tax: '0', total: '307', deposit: '200' });
    reopen('A');
    confirm('A');
    expect(figures()).toEqual({ tax: '0', total: '307', deposit: '153.5' });
  });
  it('a supplier is held to the price that was confirmed too', () => {
    received(10);
    reopen('P');
    expect(setLine('P', 1, { price: 20, quantity: 12 })).toEqual(OK);
    expect(model.closeOrder('P')).toEqual(OK);
    const [id] = pressBill('P');
    expect(model.money.showBill(id).lines).toMatchObject([{ quantity: '10', price: '10' }]);
    edit(id, paper(id, 200), { price: 20 });
    expect(model.money.postBill(id)).toEqual(refusedBy(71));
    edit(id, paper(id, 100), { price: 10 });
    expect(model.money.postBill(id)).toEqual(OK);
  });
  it('an order line that a bill names stays, and its tax rate once something is billed', () => {
    const rate = taxRate(10);
    delivered(2);
    const [draft] = pressBill('A');
    reopen('A');
    expect(change('A', () => orderLines([['SCREW', 1]]))).toEqual(refusedBy(31));
    expect(setLine('A', 1, { taxRate: rate })).toEqual(OK);
    confirm('A');
    expect(model.money.postBill(draft)).toEqual(refusedBy(52));
    expect(model.money.deleteBill(draft)).toEqual(OK);
    billed('A');
    reopen('A');
    expect(setLine('A', 1, { taxRate: null })).toEqual(refusedBy(31));
  });
  it('a copy takes the tax rates and the deposit, not the approval', () => {
    model.money.setCredit('NORTH', { onHold: true });
    sell('A', [['DESK', 1, { price: 10, taxRate: taxRate(10) }]], { deposit: 30 });
    expect(model.money.approveCredit('A')).toEqual(OK);
    expect(model.copyOrder('A', 'B')).toEqual(OK);
    expect([line('B').taxRate, model.order('B')]).toMatchObject(['T10', { deposit: '30', approved: false }]);
    expect(model.confirm('B')).toEqual(refusedBy(85));
  });
  it('a delivery is not reversed when more would be to credit, a receipt is', () => {
    delivered(2);
    billed('A');
    expect(takeBack(model.documents()[0])).toEqual(refusedBy(40));
    received(2);
    expect(fromMill('B', [{ goods: P1, quantity: 2 }], 20)).toEqual(OK);
    expect(takeBack('R')).toEqual(OK);
    expect(model.money.billedNotHere(P1)).toBe('2');
  });
  it('a delivery is not reversed as of a day on which more would then be to credit', () => {
    holds([['DESK', 8]], { date: T(-20) });
    sold('A', [['DESK', 8, { price: 10 }]], { date: T(-20) });
    for (const day of [-10, -2]) expect(deliver([['A', 1, 4]], { date: T(day) })).toEqual(OK);
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', date: T(-9), lines: [{ goods: A1, quantity: 4 }] })).toEqual(OK);
    const [first] = model.documents();
    const reverseOn = (day: number) => model.reverseDocument(first, `back ${day}`, { date: T(day) });
    expect([reverseOn(-10), reverseOn(-5)]).toMatchObject([{ rule: 40, day: T(-9) }, { rule: 40, day: T(-5) }]);
    expect(reverseOn(-2)).toEqual(OK);
    expect(model.money.toCredit(A1)).toBe('0');
  });
  it('goods that are reserved for a customer on hold stay so', () => {
    holds([['DESK', 3]]);
    sold('A', [['DESK', 5]]);
    model.money.setCredit('NORTH', { onHold: true });
    expect(reserved('A')).toEqual(['3']);
    holds([['DESK', 2]]);
    expect(model.reserve('A')).toEqual(OK);
    expect(reserved('A')).toEqual(['5']);
  });
});

describe('drafts', () => {
  it('are changed and deleted, posted documents are not', () => {
    owes('B', 5);
    expect(model.money.saveBill(asSaved('B'))).toEqual(refusedBy(8));
    expect(model.money.deleteBill('B')).toEqual(refusedBy(8));
    expect(model.money.postBill('B')).toEqual(refusedBy(8));
    expect(stands('B')).toBe('posted');
  });
  it('show what they come to', () => {
    delivered(3, { taxRate: taxRate(10) });
    const [id] = pressBill('A');
    expect([figuresOf(id).total, amountsOf(id)]).toEqual(['33', [['3', '10', undefined]]]);
  });
});

describe('rules 51, 54 and 69: the terms of an order', () => {
  const terms = (code: string, days: number) => expect(model.money.saveTerms({ code, days })).toEqual(OK);
  beforeEach(() => {
    for (const days of [7, 30, 60]) terms(`N${days}`, days);
    expect(model.saveCustomer({ code: 'NORTH', terms: 'N30' })).toEqual(OK);
    expect(model.saveSupplier({ code: 'MILL', terms: 'N30' })).toEqual(OK);
    holds([['DESK', 10]]);
  });
  const termsOf = (...ids: string[]) => ids.map((id) => model.money.showBill(id).terms);

  it('a draft whose customer changes takes the terms of the other one, unless some are entered with it', () => {
    sell('A', [['DESK', 1]]);
    const saved = (rest: { partner: string; terms?: string | null }) => {
      expect(model.saveOrder({ id: 'A', kind: 'sales', ...rest, lines: orderLines([['DESK', 1]]) })).toEqual(OK);
      return model.order('A').terms;
    };
    expect([model.order('A').terms, saved({ partner: 'SOUTH' }), saved({ partner: 'NORTH' }), saved({ partner: 'NORTH', terms: 'N7' }), saved({ partner: 'NORTH' })])
      .toEqual(['N30', null, 'N30', 'N7', 'N7']);
    expect([saved({ partner: 'SOUTH', terms: 'N60' }), saved({ partner: 'SOUTH', terms: null })]).toEqual(['N60', null]);
    expect(model.copyOrder('A', 'B')).toEqual(OK);
    expect(model.order('B').terms).toBeNull();
  });
  it('terms changed on a reopened order hold for the drafts made after that', () => {
    soldAndDelivered('A', [['DESK', 4, { price: 10 }]], { terms: 'N7' });
    const [first] = pressBill({ order: 'A', line: 1 });
    edit(first, {}, { quantity: 1 });
    reopen('A');
    expect(model.saveOrder({ id: 'A', kind: 'sales', partner: 'NORTH', terms: 'N60', lines: [{ line: 1, item: 'DESK', quantity: 4, warehouse: 'MAIN' }] })).toEqual(OK);
    confirm('A');
    expect(termsOf(first, ...pressBill('A'))).toEqual(['N7', 'N60']);
  });
  it('they do not split the bills of a supplier, whose own hold when they differ or a line has no order', () => {
    for (const [id, more] of [['P1', { terms: 'N7' }], ['P2', { terms: 'N7' }], ['P3', { terms: null }], ['P4', { terms: 'N30' }]] as const) {
      bought(id, [['DESK', 1, { price: 10 }]], more);
      expect(receive([[id, 1, 1]])).toEqual(OK);
    }
    boughtPlain('M', 10);
    const pressed = (...what: string[]) => {
      const ids = pressBill(...what);
      const found = termsOf(...ids);
      for (const id of ids) expect(model.money.deleteBill(id)).toEqual(OK);
      return found;
    };
    expect([pressed('P1', 'P2'), pressed('P1', 'M'), pressed('P1', 'P3'), pressed('P3', 'P4'), pressed('M')]).toEqual([['N7'], ['N30'], ['N30'], ['N30'], ['N30']]);
  });
  it('the days of terms that are edited later change no bill, not even a draft', () => {
    const draft = { id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', date: T(-5), lines: [{ category: 'Delivery', price: 1 }] } as const;
    const saved = (patch = {}) => {
      expect(model.money.saveBill({ ...draft, lines: [...draft.lines], ...patch })).toEqual(OK);
      return model.money.showBill('B').due;
    };
    expect(saved()).toBe(T(25));
    terms('N30', 40);
    expect([saved(), saved({ terms: 'N7' }), saved({ terms: null })]).toEqual([T(25), T(2), T(-5)]);
    expect([saved({ due: T(1) }), saved()]).toEqual([T(1), T(1)]);
  });
});

describe('rule 53: a tax rate that is inactive', () => {
  const retire = (percent: number) => model.money.saveTaxRate({ code: `T${percent}`, percent, active: false });

  it('is not made so while somebody names it, also an inactive supplier, and is given to nobody after that', () => {
    const rate = taxRate(19);
    expect(model.saveSupplier({ code: 'MILL', active: false, taxRate: rate })).toEqual(OK);
    expect(model.saveSupplier({ code: 'PAINTCO', taxRate: rate })).toEqual(OK);
    expect(retire(19)).toEqual({ ok: false, rule: 53, says: 'T19 is still named by 2 suppliers' });
    for (const code of ['MILL', 'PAINTCO']) expect(model.saveSupplier({ code })).toEqual(OK);
    expect(retire(19)).toEqual(OK);
    const answers = [model.saveSupplier({ code: 'MILL', taxRate: rate }), model.saveCustomer({ code: 'NORTH', taxRate: rate }), model.saveItem({ ...model.item('DESK'), taxRate: rate })];
    expect(answers).toEqual([refusedBy(53), refusedBy(53), refusedBy(53)]);
    expect(model.money.saveTaxRate({ code: rate, percent: 19 })).toEqual(OK);
    expect(model.saveCustomer({ code: 'NORTH', taxRate: rate })).toEqual(OK);
  });
  it('is not chosen on a line, but an order line that was confirmed with it can take it back', () => {
    const [old, now] = [taxRate(19), taxRate(16)];
    delivered(4, { taxRate: old });
    expect(retire(19)).toEqual(OK);
    reopen('A');
    expect(setLine('A', 1, { taxRate: now })).toEqual(OK);
    expect(setLine('A', 1, { taxRate: old })).toEqual(OK);
    expect(change('A', ([one]) => [one, ...orderLines([['SCREW', 1, { taxRate: old }]])])).toEqual(refusedBy(53));
    expect(setLine('A', 1, { taxRate: now })).toEqual(OK);
    confirm('A');
    reopen('A');
    expect(setLine('A', 1, { taxRate: old })).toEqual(refusedBy(53));
    expect(model.money.saveBill({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ category: 'Delivery', price: 1, taxRate: old }] })).toEqual(refusedBy(53));
  });
  it('stays on the line of a draft that is saved again, and comes from the order to its bill', () => {
    const old = taxRate(19);
    received(2, 2, { taxRate: old });
    expect(retire(19)).toEqual(OK);
    const [id] = pressBill('P');
    edit(id, paper(id, '23.8'));
    expect(model.money.postBill(id)).toEqual(OK);
    expect(figuresOf(id)).toMatchObject({ net: '20', tax: ['3.8'] });
  });
});

describe('rule 60: the number that something had before', () => {
  it('is there once among the opening documents of a customer that are in force', () => {
    const again = (id: string, more = {}) => opening(id, 5, { reference: ' 2026-A ', ...more });
    expect([opening('O', 5, { reference: '2026-a' }), again('O2'), again('O3', { partner: 'SOUTH' }), again('O4', { reference: ' ' })]).toEqual([OK, refusedBy(60), OK, refusedBy(60)]);
    owes('B', 3, { reference: '2026-A' });
    expect(model.money.reverseBill('O', 'R')).toEqual(OK);
    expect(model.money.postBill('O2')).toEqual(OK);
  });
  it('at a supplier it counts among the bills above zero, and among the credits below', () => {
    const line = [{ category: 'Freight', price: 10 }];
    const fromPaper = (id: string, kind: 'bill' | 'credit', number: string) => write({ side: 'purchase', kind, partner: 'MILL', ...paper(id, 10, number), lines: line });
    const brought = (id: string, amount: number, number: string) => opening(id, amount, { side: 'purchase', number });
    expect([fromPaper('B1', 'bill', 'X1'), fromPaper('C1', 'credit', 'X2')]).toEqual([OK, OK]);
    expect([brought('O1', 5, 'x1'), brought('O2', -5, 'x1'), brought('O3', -5, 'x2'), brought('O4', 5, 'x2')]).toEqual([refusedBy(60), OK, refusedBy(60), OK]);
    // The opening documents know each other by the number alone.
    expect(brought('O5', 5, 'x1 ')).toEqual(refusedBy(60));
    expect([brought('O6', 5, 'X3'), brought('O7', -5, 'X3')]).toEqual([OK, refusedBy(60)]);
    expect([fromPaper('B2', 'bill', 'x3'), fromPaper('C2', 'credit', 'x3')]).toEqual([refusedBy(69), OK]);
  });
  it('one below zero has no due date, on the draft either', () => {
    expect(model.money.saveBill({ id: 'O', side: 'sales', kind: 'opening', partner: 'NORTH', reference: '1', amount: -5, due: T(3) })).toEqual(OK);
    expect(model.money.showBill('O').due).toBeNull();
  });
  it('without a due date it is due on its date, whatever the terms are', () => {
    expect(model.money.saveTerms({ code: 'N30', days: 30 })).toEqual(OK);
    expect(model.saveCustomer({ code: 'NORTH', terms: 'N30' })).toEqual(OK);
    expect([opening('O1', 5, { date: T(-3) }), opening('O2', -5, { date: T(-3) })]).toEqual([OK, OK]);
    expect(['O1', 'O2'].map((id) => model.money.item(id).due)).toEqual([T(-3), null]);
  });
  it('a corrected file changes the drafts of the first, and makes what was posted again', () => {
    const row = (reference: string, amount: string) => ({ side: 'sales', kind: 'opening', partner: 'NORTH', date: T(), reference, amount }) as const;
    expect(model.money.importOpening([row('1', '10'), row('2', '20')], 'F')).toMatchObject([{ made: ['F-1'] }, { made: ['F-2'] }]);
    expect(model.money.postBill('F-1')).toEqual(OK);
    expect(model.money.importOpening([row('1', '10'), row(' 2', '25')], 'G')).toMatchObject([{ made: ['G-1'] }, { made: ['F-2'] }]);
    expect([model.money.postBill('G-1'), model.money.postBill('F-2'), owed()]).toEqual([refusedBy(60), OK, '35']);
  });
  it('a row of a file needs a date, and does not touch a draft of another kind that has its number', () => {
    const row = { side: 'purchase', kind: 'opening', partner: 'MILL', number: 'x1', amount: 70 } as const;
    const bill: Parameters<typeof write>[0] = { id: 'B', side: 'purchase', kind: 'bill', partner: 'MILL', number: 'X1', paper: 5, lines: [{ category: 'Freight', quantity: 1, price: 5 }] };
    expect(model.money.saveBill(bill)).toEqual(OK);
    expect(model.money.importOpening([row, { ...row, date: T() }], 'F')).toMatchObject([refusedBy(60), refusedBy(60)]);
    expect(model.money.showBill('B')).toMatchObject({ kind: 'bill', status: 'draft' });
    expect(model.money.saveBill({ ...bill, number: 'X2' })).toEqual(OK);
    expect(model.money.importOpening([{ ...row, date: T() }], 'F')).toMatchObject([{ made: ['F-1'] }]);
    expect(model.money.saveBill({ ...row, id: 'O2' })).toEqual(OK);
    expect(model.money.importOpening([{ ...row, date: T() }], 'G')).toMatchObject([refusedBy(60)]);
  });
});

describe('what else the design says since 25 December', () => {
  it('rule 51: a quantity that does not come out in the decimals of the item is refused when the line is saved', () => {
    model.saveUnit('SCREW', 'strip', '12.5');
    holds([['SCREW', 100]], { date: T(-20) });
    soldAndDelivered('A', [['SCREW', 4, { unit: 'strip', price: 10 }]], { deliveredOn: T(-10) });
    const [id] = pressBill('A');
    const typed = (quantity: number | string, unit = 'strip') => model.money.saveBill({ ...asSaved(id), lines: [{ ...asSaved(id).lines![0], quantity, unit }] });
    expect([typed(1), typed('2.04'), typed('1.5', 'piece'), typed(3, 'piece')]).toEqual([refusedBy(2), refusedBy(2), refusedBy(2), OK]);
    // How much there is to bill is a matter for Post, as before.
    expect([typed(0), typed(6), model.money.postBill(id), typed(4), model.money.postBill(id)]).toEqual([OK, OK, refusedBy(52), OK, OK]);
    const back = (quantity: number, unit?: string) =>
      model.money.saveBill({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill: id, line: 1 }, quantity, unit }] });
    expect([back(1, 'strip'), back(0.5, 'piece'), back(2, 'strip'), back(1, 'piece')]).toEqual([refusedBy(2), refusedBy(2), OK, OK]);
  });
  it('rule 51: a unit that the item has lost since stays on the draft, and Post refuses it', () => {
    model.saveUnit('SCREW', 'strip', '12.5');
    holds([['SCREW', 100]], { date: T(-20) });
    soldAndDelivered('A', [['SCREW', 4, { unit: 'strip', price: 10 }]]);
    const [id] = pressBill('A');
    model.deleteUnit('SCREW', 'strip');
    edit(id, {}, { quantity: 1 });
    expect(model.money.postBill(id)).toEqual(refusedBy(2));
  });
  it('rule 55: a rate that is corrected reaches a draft at Post', () => {
    buys('EUR', { [T(-10)]: '0.09' });
    expect(model.money.saveBill({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', date: T(-5), lines: [{ category: 'Delivery', price: 100 }] })).toEqual(OK);
    buys('EUR', { [T(-10)]: '0.90' });
    expect(model.money.postBill('B')).toEqual(OK);
    expect(figuresOf('B').company).toBe('111.11');
  });
  it('rule 59: a credit too is reversed at its own rate, also when that is in force on no day', () => {
    buys('EUR', { [T(-10)]: '0.8' });
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', date: T(-5), lines: [{ category: 'Delivery', price: 80 }] })).toEqual(OK);
    goodwill('C', 8, { currency: 'EUR', date: T(-5) });
    buys('EUR', { [T(-10)]: '0.9' });
    expect(['B', 'C'].map((id) => model.money.reverseBill(id, `${id} back`))).toEqual([OK, OK]);
    expect(['B back', 'C back'].map((id) => [figuresOf(id).company, model.money.showBill(id).rate])).toEqual([['-100', '0.8'], ['-10', '0.8']]);
  });
  it('rule 64: an amount is typed for one item, several are written off in full', () => {
    for (const id of ['B1', 'B2']) owes(id, 10);
    const writeOff = (...items: { item: string; amount?: number }[]) => model.money.writeOff(items, 'small difference');
    expect(writeOff({ item: 'B1', amount: 4 }, { item: 'B2' })).toEqual(refusedBy(64));
    expect([0, -1, 11].map((amount) => writeOff({ item: 'B1', amount }))).toEqual([refusedBy(64), refusedBy(64), refusedBy(64)]);
    expect([writeOff({ item: 'B1', amount: 4 }), open('B1', 'B2')]).toEqual([OK, ['6', '10']]);
    expect([writeOff({ item: 'B1' }, { item: 'B2' }), owed()]).toEqual([OK, '0']);
  });
  it('rules 52 and 72: a purchase without an order that was taken back is credited, and not billed again', () => {
    boughtPlain('M', 10);
    const goods = { movement: 'M', line: 1 };
    const id = billed(goods, { number: 'I 1', paper: 100 });
    expect(model.reverse('M', 'back')).toEqual(OK);
    expect(model.money.billedNotHere(goods)).toBe('10');
    expect(fromMill('B2', [{ goods, quantity: 1, price: 10 }], 10)).toEqual(refusedBy(69));
    expect(credit(id, { quantity: 10 }, { paper: 100 })).toEqual(OK);
    expect([model.money.billedNotHere(goods), weOwe()]).toEqual(['0', '0']);
  });
  it('a draft made by Credit is in the unit of the line of the bill, where the quantity comes out there and the unit still holds the same', () => {
    const creditedAs = (item: string, unit: string, sold: number, back: number, before = () => {}) => {
      beginMoney();
      holds([[item, 2000]], { date: T(-20) });
      soldAndDelivered('A', [[item, sold, { unit, price: 10 }]], { deliveredOn: T(-10) });
      const bill = billed('A');
      expect(sendBack(model.documents()[0], [[1, back]])).toEqual(OK);
      before();
      const [id] = pressCredit('A');
      const { quantity, unit: shown } = model.money.showBill(id).lines[0];
      expect(model.money.postBill(id)).toEqual(OK);
      return [quantity, shown, figuresOf(id).total, figuresOf(bill).total];
    };
    expect(creditedAs('SCREW', 'box', 10, 500)).toEqual(['2.5', 'box', '25', '100']);
    expect(creditedAs('SCREW', 'box', 10, 500, () => expect(model.saveUnit('SCREW', 'box', 250)).toEqual(OK))).toEqual(['500', 'piece', '25', '100']);
    // Two gallons are 7.571 litres. One litre is no number of gallons with five decimals.
    expect(creditedAs('OIL', 'US gallon', 2, 7.571)).toEqual(['2', 'US gallon', '20', '20']);
    expect(creditedAs('OIL', 'US gallon', 2, 1)).toEqual(['1', 'litre', '2.64', '20']);
  });
  it('rule 69: a ticked receipt proposes what it keeps, up to what is to bill, and one that is reversed or a return is named', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    for (const [id, quantity] of [['R4', 4], ['R5', 5], ['R1', 1]] as const) expect(receive([['P', 1, quantity]], { id })).toEqual(OK);
    expect(sendBack('R4', [[1, 1]], { id: 'S' })).toEqual(OK);
    expect(takeBack('R1')).toEqual(OK);
    boughtPlain('M', 10);
    expect(model.reverse('M', 'M back')).toEqual(OK);
    const pressed = (as: string, ...what: string[]) => {
      const answer = model.money.bill('purchase', what, as);
      if (!answer.ok) throw new Error(answer.says);
      return [answer.made!.flatMap((id) => asSaved(id).lines!.map(({ quantity }) => quantity)), answer.receiptsPassedOver];
    };
    expect(pressed('X', 'S', 'R1', 'M')).toEqual([[], ['S', 'R1', 'M']]);
    // With its order ticked too, all that the order has to bill counts.
    expect([pressed('Y', 'R4', 'P'), model.money.deleteBill('Y-1')]).toEqual([[['8'], undefined], OK]);
    expect(pressed('A', 'R4')).toEqual([['3'], undefined]);
    // 5 are left to bill, and 3 of them are what the draft holds.
    expect(fromMill('B', [{ goods: P1, quantity: 2 }], 20)).toEqual(OK);
    expect(pressed('C', 'R5')).toEqual([['3'], undefined]);
    expect(model.money.deleteBill('C-1')).toEqual(OK);
    expect(pressed('D', 'R5', 'P')).toEqual([['3'], undefined]);
    expect(() => model.money.bill('sales', ['R4'], 'E')).toThrow('not a receipt');
  });
  it('rule 58: Credit on a bill takes the goods of that bill alone, and price only what is left of its lines above zero', () => {
    holds([['DESK', 10]], { date: T(-20) });
    sold('A', [['DESK', 10, { price: 10 }]]);
    const bills = ['D1', 'D2'].map((id) => {
      expect(deliver([['A', 1, 5]], { id })).toEqual(OK);
      const [bill] = pressBill('A');
      edit(bill, { lines: [...asSaved(bill).lines!, { category: 'Delivery', price: 7 }, { category: 'Delivery', price: 7, quantity: -1 }] });
      expect(model.money.postBill(bill)).toEqual(OK);
      return bill;
    });
    expect(sendBack('D1', [[1, 4]])).toEqual(OK);
    expect(sendBack('D2', [[1, 3]])).toEqual(OK);
    expect(model.money.creditBill(bills[0], 'C')).toEqual({ ok: true, made: ['C-1'], deductions: [bills[0]] });
    expect(asSaved('C-1').lines).toMatchObject([{ credits: { bill: bills[0], line: 1 }, quantity: '5' }]);
    // Of the 7 that came back 2 are left for the other one, and then nothing.
    expect(model.money.creditBill(bills[1], 'E')).toMatchObject({ made: ['E-1'] });
    expect(asSaved('E-1').lines).toMatchObject([{ quantity: '2' }]);
    expect(model.money.creditBill(bills[1], 'F')).toEqual({ ok: true, made: [], drafts: ['C-1', 'E-1'] });
    expect(model.money.postBill('C-1')).toEqual(OK);
    expect(model.money.creditBill(bills[0], 'P', { priceOnly: true })).toEqual({ ok: true, made: ['P-1'] });
    expect(asSaved('P-1').lines).toMatchObject([{ credits: { line: 2 } }]);
    expect(model.money.postBill('P-1')).toEqual(refusedBy(57));
    edit('P-1', {}, { amount: 7 });
    expect(model.money.postBill('P-1')).toEqual(OK);
    expect(model.money.creditBill(bills[0], 'Q', { priceOnly: true })).toEqual({ ok: true, made: [] });
    expect([model.money.creditBill('C-1', 'Z'), model.money.creditBill('E-1', 'Z')]).toEqual([refusedBy(57), refusedBy(57)]);
  });
  it('rule 70: Pay makes a draft for each supplier and currency, and lays what came on what the earlier bills still bill', () => {
    received(10, 5);
    expect([fromMill('B1', [{ goods: P1, quantity: 4 }], 40), fromMill('B2', [{ goods: P1, quantity: 4 }], 40)]).toEqual([OK, OK]);
    owes('O', 30, { side: 'purchase', partner: 'PAINTCO' });
    const pressed = (as: string, ...items: string[]) => model.money.pay(items, as, { account: 'BANK' });
    expect(pressed('M', 'B1', 'B2', 'O')).toEqual({ ok: true, made: ['M-1', 'M-2'], notHere: [{ bill: 'B2', item: 'DESK', quantity: '3' }] });
    expect(['M-1', 'M-2'].map((id) => model.money.payment(id))).toMatchObject([{ partner: 'MILL', amount: '80' }, { partner: 'PAINTCO', amount: '30' }]);
    expect(pressed('N', 'B1')).toEqual({ ok: true, made: ['N-1'] });
    // 3 of the first bill are credited, so 4 of the 5 are for the second.
    expect(credit('B1', { quantity: 3 }, { paper: 30 })).toEqual(OK);
    expect(model.money.pay(['B1', 'B2'], 'Q', { account: 'BANK' })).toEqual({ ok: true, made: ['Q-1'] });
    expect(model.money.postPayment('Q-1')).toEqual(OK);
    expect([weOwe(), pressed('X', 'B1')]).toEqual(['0', { ok: true, made: [] }]);
  });
  it('a line that is entered by hand without a unit takes that of the line it names', () => {
    holds([['SCREW', 2000]], { date: T(-20) });
    soldAndDelivered('A', [['SCREW', 5, { unit: 'box', price: 40 }]], { deliveredOn: T(-10) });
    const unitOf = (id: string) => model.money.showBill(id).lines[0].unit;
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: A1, quantity: 5 }] })).toEqual(OK);
    expect([unitOf('B'), figuresOf('B').total]).toEqual(['box', '200']);
    expect(sendBack(model.documents()[0], [[1, 400]])).toEqual(OK);
    expect(credit('B', { quantity: 2 }, { id: 'C' })).toEqual(OK);
    expect([unitOf('C'), figuresOf('C').total]).toEqual(['box', '80']);
  });
  it('rule 71: a price that *Bill* gives in another unit needs nobody, though rounding made it higher', () => {
    model.saveUnit('OIL', 'can', '1.0005');
    // 123.34613 ÷ 1.0005 = 123.284487…, and *Bill* writes 123.28449.
    bought('P', [['OIL', 10, { unit: 'can', price: '123.34613' }]]);
    const bill = (id: string, price: string) =>
      write({ id, side: 'purchase', kind: 'bill', partner: 'MILL', number: id, paper: '123.28', lines: [{ goods: { order: 'P', line: 1 }, quantity: 1, unit: 'litre', price }] });
    expect(bill('A', '123.28449')).toEqual(OK);
    expect(bill('B', '123.2845')).toEqual(refusedBy(71));
  });
  it('rule 71: a price below the order needs nobody, though it is above what *Bill* rounded down', () => {
    // 2 ÷ 3.78541 = 0.528344…, and *Bill* writes 0.52834. 0.55615 less 5 % is 0.5283425, 0.55616 less 5 % is 0.528352.
    bought('P', [['OIL', 1000, { unit: 'US gallon', price: 2 }]]);
    const bill = (id: string, price: string, paper: string) =>
      write({ id, side: 'purchase', kind: 'bill', partner: 'MILL', number: id, paper, lines: [{ goods: { order: 'P', line: 1 }, quantity: 100, unit: 'litre', price, discount: 5 }] });
    expect(bill('A', '0.55615', '52.83')).toEqual(OK);
    expect(bill('B', '0.55616', '52.84')).toEqual(refusedBy(71));
  });
  it('rule 65: an item that is settled is no open item, so a match with it ticked is refused and changes nothing', () => {
    owes('A', 100);
    owes('B', 200);
    paid('M', 100, [{ item: 'A', amount: 100 }]);
    paid('N', 150);
    expect(open('A', 'B', 'N')).toEqual(['0', '200', '-150']);
    expect(model.money.match(['A', 'B', 'N'])).toEqual(refusedBy(65));
    expect(open('B', 'N')).toEqual(['200', '-150']);
    expect(model.money.match(['B', 'N'])).toEqual(OK);
    expect(open('B', 'N')).toEqual(['50', '0']);
  });
  describe('rule 71: an acceptance holds for the differences it was given for', () => {
    const draft = (id: string, quantity: number, price: number) =>
      model.money.saveBill({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, quantity * price), id, lines: [{ goods: P1, quantity, price }] });
    const accept = (id: string) => expect(model.money.acceptDifference(id)).toEqual(OK);
    const confirmedAt = (price: number) => {
      reopen('P');
      expect(setLine('P', 1, { price })).toEqual(OK);
      confirm('P');
    };

    it('a quantity that another bill has made bigger is asked for again, and one that is smaller is not', () => {
      received(10);
      expect(draft('A', 12, 10)).toEqual(OK);
      accept('A');
      expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B', 10), id: 'B', lines: [{ goods: P1, quantity: 1, price: 10 }] })).toEqual(OK);
      expect(model.money.postBill('A')).toEqual(refusedBy(71));
      expect(model.money.reverseBill('B', 'RB')).toEqual(OK);
      expect(model.money.postBill('A')).toEqual(OK);

      expect(draft('C', 5, 10)).toEqual(OK);
      accept('C');
      expect(model.money.reverseBill('A', 'RA')).toEqual(OK);
      expect(model.money.postBill('C')).toEqual(OK);
    });
    it('a price is asked for again when the order is confirmed at a lower one', () => {
      received(10);
      expect(draft('A', 10, 12)).toEqual(OK);
      accept('A');
      confirmedAt(9);
      expect(model.money.postBill('A')).toEqual(refusedBy(71));
      confirmedAt(11);
      expect(model.money.postBill('A')).toEqual(OK);
    });
    it('no price is another difference than a price that is too high', () => {
      bought('P', [['DESK', 10, { price: null }]]);
      expect(draft('A', 10, 12)).toEqual(OK);
      expect(model.money.postBill('A')).toEqual(refusedBy(71));
      accept('A');
      confirmedAt(11);
      expect(model.money.postBill('A')).toEqual(refusedBy(71));
      confirmedAt(12);
      expect(model.money.postBill('A')).toEqual(OK);
    });
    it('what comes on top is asked for, whatever was accepted', () => {
      received(10);
      expect(draft('A', 10, 12)).toEqual(OK);
      accept('A');
      expect([draft('B', 1, 10), model.money.postBill('B')]).toEqual([OK, OK]);
      expect(model.money.postBill('A')).toEqual(refusedBy(71));
      accept('A');
      expect(model.money.postBill('A')).toEqual(OK);
    });
  });
  it('rule 31: a line that is billed for more than it orders is confirmed again, and only a lower quantity is refused', () => {
    received(10);
    expect(fromMill('B', [{ goods: P1, quantity: 12, price: 10 }], 120)).toEqual(refusedBy(71));
    expect(model.money.acceptDifference('B')).toEqual(OK);
    expect(model.money.postBill('B')).toEqual(OK);
    const confirmedWith = (quantity: number) => {
      reopen('P');
      expect(setLine('P', 1, { quantity })).toEqual(OK);
      return model.confirm('P');
    };
    // Unchanged, and raised to what is still below the 12 that are billed.
    expect([confirmedWith(10), confirmedWith(11)]).toEqual([OK, OK]);
    // Lowered, though not below what came.
    expect(confirmedWith(10)).toEqual(refusedBy(31));
    expect(setLine('P', 1, { quantity: 13 })).toEqual(OK);
    confirm('P');
    // Lowered to what is billed, and then below it.
    expect([confirmedWith(12), confirmedWith(11)]).toEqual([OK, refusedBy(31)]);
    expect([model.money.billed(P1), line('P').ordered]).toEqual(['12', '12']);
  });
  it('rule 72: goods of a receipt without an order that was reversed are credited with quantity, for what is left of the bill line', () => {
    boughtPlain('R', 10);
    const billOfR = [{ goods: { movement: 'R', line: 1 }, quantity: 10, price: 10 }];
    expect(fromMill('B', billOfR, 100)).toEqual(OK);
    const back = (id: string, total: number, given: { quantity?: number; amount?: number }) =>
      write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper(id, total), id, lines: [{ credits: { bill: 'B', line: 1 }, ...given }] });
    expect(back('C1', 30, { amount: 30 })).toEqual(OK);
    expect(back('C2', 70, { quantity: 10 })).toEqual(refusedBy(72));
    expect(model.reverse('R', 'R back')).toEqual(OK);
    expect(model.money.deleteBill('C2')).toEqual(OK);
    expect(back('C2', 70, { quantity: 10 })).toEqual(OK);
    expect([model.money.billed({ movement: 'R', line: 1 }), weOwe()]).toEqual(['0', '0']);
  });
  it("rules 69 and 72: the amount of a line that names no bill is typed over on a supplier's credit as on a bill", () => {
    const vat = taxRate(19);
    const write7 = (id: string, amount: number, total: number) =>
      write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper(id, total), id, lines: [{ category: 'Freight', price: 6.99, amount, taxRate: vat }] });
    expect([write7('C', 7.01, 8.34), figuresOf('C'), weOwe()]).toMatchObject([OK, { net: '7.01', total: '8.34' }, '-8.34']);
    expect([write7('D', 7.05, 8.39), model.money.acceptDifference('D'), model.money.postBill('D')]).toEqual([refusedBy(71), OK, OK]);
  });
  it.each(['bill', 'credit'] as const)('rule 69: 5 of the smallest units beside what is worked out are taken on a %s, 6 are not', (kind) => {
    const typed = (id: string, amount: string) =>
      write({ side: 'purchase', kind, partner: 'MILL', ...paper(id, amount), id, lines: [{ category: 'Freight', price: 10, amount }] });
    expect(['9.95', '10.05', '9.94', '10.06'].map((amount) => typed(`F ${amount}`, amount))).toEqual([OK, OK, refusedBy(71), refusedBy(71)]);
    if (kind === 'credit') return;
    received(10);
    const goods = (id: string, quantity: number, amount: string) => fromMill(id, [{ goods: P1, quantity, price: 10, amount }], amount);
    expect([goods('G1', 1, '9.95'), goods('G2', 1, '9.94')]).toEqual([OK, refusedBy(71)]);
  });
  it('rule 84: a statement shows the reference of each document', () => {
    owes('B', 10, { reference: 'PO 7' });
    paid('M', 10, [{ item: 'B', amount: 10 }], { reference: 'wire 1' });
    expect(model.money.statement('sales', 'NORTH', { from: T(-1), to: T() }).rows.map(({ document, reference }) => [document, reference])).toEqual([['B', 'PO 7'], ['M', 'wire 1']]);
  });
  it('an order from before the tax gets its terms and rates at its next Confirm, also one that was never confirmed', () => {
    const old = startMoney({ billing: false });
    using(old, () => {
      sold('A', [['DESK', 1, { price: 10 }]]);
      sell('D', [['DESK', 1, { price: 10 }]]);
      old.money.install();
      expect(old.money.saveTerms({ code: 'N30', days: 30 })).toEqual(OK);
      expect(old.saveCustomer({ code: 'NORTH', terms: 'N30', taxRate: taxRate(20) })).toEqual(OK);
      expect(setLine('D', 1, { price: 11 })).toEqual(OK);
      expect(['A', 'D'].map((id) => [old.order(id).terms, line(id).taxRate])).toEqual([[null, null], [null, null]]);
      expect(old.copyOrder('A', 'C')).toEqual(OK);
      reopen('A');
      for (const id of ['A', 'D']) confirm(id);
      expect(['A', 'C', 'D'].map((id) => [old.order(id).terms, line(id).taxRate])).toEqual([['N30', 'T20'], ['N30', 'T20'], ['N30', 'T20']]);
      // Of an order from after it, what somebody emptied stays empty, in a copy too.
      sell('E', [['DESK', 1, { price: 10 }]], { terms: null });
      expect(setLine('E', 1, { taxRate: null })).toEqual(OK);
      confirm('E');
      expect(old.copyOrder('E', 'F')).toEqual(OK);
      expect(['E', 'F'].map((id) => [old.order(id).terms, line(id).taxRate])).toEqual([[null, null], [null, null]]);
    });
  });
  it('Settled Outside is pressed by the accounts manager, also for an order from before the tax, whose rate can be changed', () => {
    const old = startMoney({ billing: false });
    using(old, () => {
      holds([['DESK', 4]]);
      soldAndDelivered('A', [['DESK', 4, { price: 10 }]]);
      old.money.install();
      expect(old.saveCustomer({ code: 'NORTH', taxRate: taxRate(20) })).toEqual(OK);
      const other = taxRate(5);
      expect(old.money.settleOutside('sales', ['A'], 'S', ['accounts'])).toEqual(refusedBy('role'));
      expect(old.money.settleOutside('sales', ['A'], 'S')).toMatchObject({ ok: true, made: ['S-1'] });
      expect(figuresOf('S-1').total).toBe('48');
      edit('S-1', {}, { taxRate: other });
      expect(old.money.postBill('S-1')).toEqual(OK);
      expect(figuresOf('S-1')).toMatchObject({ net: '40', tax: ['2'], total: '42' });
      expect([old.money.toBill(A1), owed()]).toEqual(['0', '0']);
    });
  });
});
