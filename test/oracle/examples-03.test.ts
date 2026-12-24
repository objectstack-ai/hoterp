import { beforeEach, describe, expect, it } from 'vitest';
import {
  bought, change, confirm, deliver, free, holds, line, model, move, OK, onDay, receive, refusedBy, reopen, REPLACED, reserved, sell, sendBack, setLine,
  sold, T, using,
} from './bench';
import {
  amountsOf, asSaved, beginMoney, billed, buys, credit, edit, figuresOf, goodwill, open, owed, owes, paid, paper, pay, pressBill, pressCredit, soldAndDelivered,
  stands, startMoney, taxRate, weOwe, write,
} from './money-bench';
import { allowedOutcomes, type Deed } from './orders';
import type { Bill } from './model';
import type { PermissionSet } from './roles';

// The model against the worked examples of docs/stages/03/examples.md that need no cost: 01 to 46, 74 to 78, 80 to 83, 92 to 96, 100 to
// 102, 106, 109, 110 and 114, and of 65, 66, 73, 84, 91, 104 and 105 what they say of bills. Each number below is the example's.

beforeEach(beginMoney);

/** NORTH's order A for 10 DESK at 180.00, delivered and billed; gives the bill. */
const tenDesks = (rest = {}) => {
  soldAndDelivered('A', [['DESK', 10, { price: 180 }]]);
  return billed('A', rest);
};
/** MILL's order P for 10 DESK at 100.00, received. */
const tenBought = (price = 100, received = 10, more = {}) => {
  bought('P', [['DESK', 10, { price, ...more }]]);
  if (received > 0) expect(receive([['P', 1, received]])).toEqual(OK);
};
const P1 = { order: 'P', line: 1 };
const A1 = { order: 'A', line: 1 };
/** A bill of MILL for line 1 of P, saved and posted. */
const fromMill = (id: string, quantity: number, price: number, total: number | string, more = {}) =>
  write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), ...more, id, lines: [{ goods: P1, quantity, price }] });

describe('bills to customers', () => {
  it('EX-03-01 one bill for two deliveries', () => {
    sold('A', [['DESK', 10, { price: 180 }]]);
    for (const quantity of [4, 6]) {
      holds([['DESK', quantity]]);
      expect(deliver([['A', 1, quantity]])).toEqual(OK);
    }
    const id = billed('A');
    expect(amountsOf(id)).toEqual([['10', '180', '1800']]);
    expect([model.money.billed(A1), model.money.toBill(A1), owed()]).toEqual(['10', '0', '1800']);
  });

  it('EX-03-02 billed in parts', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 180 }]]);
    const bills = [4, 6].map((quantity) => {
      expect(deliver([['A', 1, quantity]])).toEqual(OK);
      return billed('A');
    });
    expect(open(...bills)).toEqual(['720', '1080']);
    expect(owed()).toBe('1800');
  });

  it('EX-03-03 one bill for two orders', () => {
    holds([['DESK', 9]]);
    sold('A', [['DESK', 4, { price: 180 }]]);
    sold('B', [['DESK', 5, { price: 175 }]]);
    expect(deliver([['A', 1, 4], ['B', 1, 3]])).toEqual(OK);
    const drafts = pressBill('B', 'A');
    expect(drafts).toHaveLength(1);
    expect(model.money.postBill(drafts[0])).toEqual(OK);
    expect(amountsOf(drafts[0])).toEqual([['4', '180', '720'], ['3', '175', '525']]);
    expect(figuresOf(drafts[0]).total).toBe('1245');
  });

  it('EX-03-04 not before it is delivered', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 180 }]]);
    expect(deliver([['A', 1, 6]])).toEqual(OK);
    const [id] = pressBill('A');
    expect(model.money.showBill(id).lines[0].quantity).toBe('6');
    edit(id, {}, { quantity: 7 });
    expect(model.money.postBill(id)).toMatchObject({ ok: false, rule: 52, asked: '7', toBill: '6' });
  });

  it('EX-03-05 pressed twice', () => {
    const sixDelivered = () => {
      holds([['DESK', 10]]);
      sold('A', [['DESK', 10, { price: 180 }]]);
      expect(deliver([['A', 1, 6]])).toEqual(OK);
    };
    sixDelivered();
    const [id] = pressBill('A');
    expect(model.money.bill('sales', ['A'], 'again')).toEqual({ ok: true, made: [], drafts: [id] });

    const outcomes = allowedOutcomes(
      () => using(startMoney(), () => {
        sixDelivered();
        return model;
      }),
      Array<Deed>(2).fill((on, person) => using(on, () => {
        on.money.saveBill({ id: `B${person}`, side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: A1, quantity: 6 }] });
        on.money.postBill(`B${person}`);
      })),
      (on) => ({ states: on.money.bills().map((bill) => on.money.showBill(bill).status), billed: on.money.billed(A1) }),
    );
    expect(outcomes).toEqual([{ states: ['posted', 'draft'], billed: '6' }]);
  });

  it('EX-03-06 ten people bill the same goods', () => {
    const outcomes = allowedOutcomes(
      () => using(startMoney(), () => {
        soldAndDelivered0('A', 10);
        return model;
      }),
      Array<Deed>(10).fill((on, person) => using(on, () => {
        on.money.saveBill({ id: `B${person}`, side: 'sales', kind: 'bill', partner: 'NORTH', lines: [{ goods: A1, quantity: 3 }] });
        on.money.postBill(`B${person}`);
      })),
      (on) => {
        const states = on.money.bills().map((bill) => on.money.showBill(bill).status);
        const count = (state: string) => states.filter((one) => one === state).length;
        return { posted: count('posted'), refused: count('draft'), billed: on.money.billed(A1), toBill: on.money.toBill(A1) };
      },
    );
    expect(outcomes).toEqual([{ posted: 3, refused: 7, billed: '9', toBill: '1' }]);
  });

  it('EX-03-07 tax by rate', () => {
    const [low, high] = [taxRate(7.25), taxRate(20)];
    const small = { category: 'Delivery', price: 0.99, taxRate: low };
    expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', lines: [small, small, small, { category: 'Delivery', price: 10, taxRate: high }] })).toEqual(OK);
    expect(model.money.showBill('B').taxes).toMatchObject([{ rate: low, taxed: '2.97', tax: '0.22' }, { rate: high, taxed: '10', tax: '2' }]);
    expect(figuresOf('B')).toMatchObject({ net: '12.97', total: '15.19' });
  });

  it('EX-03-08 a discount', () => {
    holds([['DESK', 3]]);
    soldAndDelivered('A', [['DESK', 3, { price: 33.335, discount: 10, taxRate: taxRate(20) }]]);
    expect(figuresOf(billed('A'))).toMatchObject({ net: '90', tax: ['18'], total: '108' });
  });

  it('EX-03-09 yen', () => {
    buys('JPY', { [T(-1)]: 150 });
    holds([['DESK', 3]]);
    soldAndDelivered('A', [['DESK', 3, { price: 333.5, taxRate: taxRate(10) }]], { partner: 'SOUTH', currency: 'JPY' });
    expect(figuresOf(billed('A'))).toEqual({ net: '1001', tax: ['100'], total: '1101', company: '7.34' });
  });

  it('EX-03-10 the rate of the day', () => {
    buys('EUR', { [T(-10)]: '0.80', [T()]: '0.90' });
    owes('B1', 100, { date: T(-1), currency: 'EUR' });
    owes('B2', 100, { date: T(), currency: 'EUR' });
    expect([figuresOf('B1').company, figuresOf('B2').company]).toEqual(['125', '111.11']);
    const third: Bill = { id: 'B3', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', date: T(-11), lines: [{ category: 'Delivery', price: 100 }] };
    expect(model.money.saveBill(third)).toMatchObject({ ok: false, rule: 55, says: expect.stringContaining('EUR') });
  });

  it('EX-03-11 due dates', () => {
    model.money.saveTerms({ code: '30 days', days: 30 });
    model.money.saveTerms({ code: 'End of month', days: 10, fromMonthEnd: true });
    const due = ['30 days', 'End of month'].flatMap((terms) => ['2026-01-31', '2026-01-15'].map((date) => {
      const id = `${terms} ${date}`;
      owes(id, 100, { terms, date });
      return model.money.item(id).due;
    }));
    expect(due).toEqual(['2026-03-02', '2026-02-14', '2026-02-10', '2026-02-10']);
  });

  it('EX-03-12 goods sold without an order', () => {
    model.addSalesPrice({ item: 'DESK', unit: 'piece', currency: 'USD', from: T(-30), price: 190 });
    holds([['DESK', 2]]);
    expect(move('issue', [['DESK', 2]], { id: 'M', partner: 'NORTH' })).toEqual(OK);
    const [id] = pressBill('M');
    edit(id, { lines: [...asSaved(id).lines!, { category: 'Delivery', quantity: 1, price: 45 }] });
    expect(model.money.postBill(id)).toEqual(OK);
    expect(model.money.showBill(id).lines.map(({ amount }) => amount)).toEqual(['380', '45']);
    expect(owed()).toBe('425');
    expect(model.reverse('M', 'M back')).toEqual(refusedBy(59));
    expect(model.money.reverseBill(id, 'B back')).toEqual(OK);
    expect(model.reverse('M', 'M back')).toEqual(OK);
    expect(owed()).toBe('0');
  });

  it('EX-03-13 part of a gallon order', () => {
    holds([['OIL', 10]]);
    sold('A', [['OIL', 2, { unit: 'US gallon', price: 30 }]]);
    expect(deliver([['A', 1, '3.785']])).toEqual(OK);
    expect(amountsOf(billed('A'))).toEqual([['3.785', '7.92517', '30']]);
  });

  it('EX-03-14 goods and a service', () => {
    holds([['DESK', 2]]);
    soldAndDelivered('A', [['DESK', 2, { price: 180 }], ['ASSEMBLY', 3.5, { price: 40 }]]);
    const id = billed('A');
    expect(model.money.showBill(id).lines.map(({ amount }) => amount)).toEqual(['360', '140']);
    expect(owed()).toBe('500');
  });

  it('EX-03-15 settled outside', () => {
    soldAndDelivered0('A', 10);
    expect(write({ id: 'B', side: 'sales', kind: 'settled outside', partner: 'NORTH', lines: [{ goods: A1, quantity: 10 }] }, ['accounts manager'])).toEqual(OK);
    expect([model.money.billed(A1), model.money.toBill(A1), owed()]).toEqual(['10', '0', '0']);
    expect(model.money.items('sales')).toEqual([]);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    expect(model.money.exported('E').bills).toEqual([]);
  });

  it('EX-03-16 opening balances', () => {
    ([['O1', 700, T(-40)], ['O2', 250, T(5)], ['O3', -100, undefined]] as const).forEach(([id, amount, due]) =>
      expect(write({ id, side: 'sales', kind: 'opening', partner: 'NORTH', amount, due })).toEqual(OK));
    expect(owed()).toBe('850');
    expect(open('O1', 'O2', 'O3')).toEqual(['700', '250', '-100']);
  });
});

/** As `soldAndDelivered` with DESK at 180.00, out of stock that was there. */
function soldAndDelivered0(id: string, quantity: number) {
  holds([['DESK', quantity]]);
  soldAndDelivered(id, [['DESK', quantity, { price: 180 }]]);
}

describe('credits and reversals', () => {
  beforeEach(() => holds([['DESK', 20]]));

  it('EX-03-17 sent back', () => {
    tenDesks();
    expect(sendBack(model.documents()[0], [[1, 2]])).toEqual(OK);
    expect(model.money.toCredit(A1)).toBe('2');
    const [id] = pressCredit('A');
    expect(model.money.postBill(id)).toEqual(OK);
    expect([figuresOf(id).total, model.money.billed(A1), line('A').delivered, line('A').returned, owed()]).toEqual(['360', '8', '10', '2', '1440']);
  });

  it('EX-03-18 sent back and replaced', () => {
    const cases = [
      () => expect(deliver([['A', 1, 2]])).toEqual(OK),
      () => expect(model.closeOrder('A')).toEqual(OK),
    ];
    const answers = cases.map((goOn) => {
      beginMoney();
      holds([['DESK', 20]]);
      tenDesks();
      expect(sendBack(model.documents()[0], [[1, 2, REPLACED]])).toEqual(OK);
      expect(model.money.toCredit(A1)).toBe('0');
      expect(pressCredit('A')).toEqual([]);
      goOn();
      return [model.money.toCredit(A1), model.money.toBill(A1)];
    });
    expect(answers).toEqual([['0', '0'], ['2', '0']]);
  });

  it('EX-03-19 a price reduction, and EX-03-22 a bill that has a credit', () => {
    const id = tenDesks();
    expect(credit(id, { amount: 50 }, { id: 'C' })).toEqual(OK);
    expect([owed(), model.money.billed(A1)]).toEqual(['1750', '10']);
    expect(credit(id, { amount: 1760 })).toMatchObject({ ok: false, rule: 57, says: expect.stringContaining('1750 left') });

    expect(model.money.reverseBill(id, 'R1')).toEqual(refusedBy(59));
    expect(model.money.reverseBill('C', 'R2')).toEqual(OK);
    expect(model.money.reverseBill(id, 'R1')).toEqual(OK);
    expect(owed()).toBe('0');
  });

  it('EX-03-20 a credit with quantity but nothing back', () => {
    expect(credit(tenDesks(), { quantity: 1 })).toEqual(refusedBy(58));
  });

  it('EX-03-21 a bill made by mistake', () => {
    const id = tenDesks();
    paid('M', 1800, [{ item: id, amount: 1800 }]);
    expect(open(id, 'M')).toEqual(['0', '0']);
    expect(model.money.reverseBill(id, 'R')).toEqual(OK);
    expect([model.money.billed(A1), model.money.toBill(A1)]).toEqual(['0', '10']);
    expect(open(id, 'R', 'M')).toEqual(['0', '0', '-1800']);
    expect(owed()).toBe('-1800');
  });
});

describe('payments from customers', () => {
  it('EX-03-23 one payment, three bills', () => {
    const amounts = { B1: '100', B2: '250', B3: '75.5' };
    for (const [id, amount] of Object.entries(amounts)) owes(id, amount);
    paid('M', 425.5, Object.entries(amounts).map(([item, amount]) => ({ item, amount })));
    expect(open('B1', 'B2', 'B3', 'M')).toEqual(['0', '0', '0', '0']);
  });

  it('EX-03-24 a part, then too much', () => {
    owes('B', 100);
    paid('M1', 60, [{ item: 'B', amount: 60 }]);
    expect(open('B')).toEqual(['40']);
    paid('M2', 50, [{ item: 'B', amount: 40 }]);
    expect(open('B', 'M2')).toEqual(['0', '-10']);
  });

  it('EX-03-25 a credit used while paying', () => {
    owes('B1', 500);
    owes('B2', 300);
    goodwill('C', 120);
    paid('M', 680, [{ item: 'B1', amount: 500 }, { item: 'B2', amount: 300 }, { item: 'C', amount: 120 }]);
    expect(open('B1', 'B2', 'C', 'M')).toEqual(['0', '0', '0', '0']);
    expect(model.money.matches().map(({ items, amount }) => [...items, amount])).toEqual([['B1', 'C', '120'], ['B1', 'M', '380'], ['B2', 'M', '300']]);
  });

  it('EX-03-26 more than is open', () => {
    owes('B', 100);
    expect(pay('M1', 200, [{ item: 'B', amount: 101 }])).toEqual(refusedBy(62));
    expect(pay('M2', 90, [{ item: 'B', amount: 100 }])).toEqual(refusedBy(62));
  });

  it('EX-03-27 early payment discount', () => {
    owes('B1', 1000);
    owes('B2', 80);
    paid('M', 980, [{ item: 'B1', amount: 980, writeOff: 20, reason: 'early payment discount' }], {}, ['accounts']);
    expect(open('B1', 'M')).toEqual(['0', '0']);
    expect(model.money.writeOff([{ item: 'B2' }], 'will not be paid', ['accounts'])).toEqual(refusedBy('role'));
    expect(model.money.writeOff([{ item: 'B2' }], 'will not be paid', ['accounts manager'])).toEqual(OK);
    expect(open('B2')).toEqual(['0']);
  });

  it('EX-03-28 forty payments for one bill', () => {
    const outcomes = allowedOutcomes(
      () => using(startMoney(), () => {
        owes('B', 50);
        return model;
      }),
      Array<Deed>(40).fill((on, person) => using(on, () => void pay(`M${person}`, 3, [{ item: 'B', amount: 3 }]))),
      (on) => {
        const states = on.money.payments().map((id) => on.money.payment(id).status);
        const entries = on.money.entries().filter(({ item }) => item === 'B').reduce((sum, { amount }) => sum + Number(amount), 0);
        return { posted: states.filter((state) => state === 'posted').length, refused: states.filter((state) => state === 'draft').length, open: on.money.open('B'), entries };
      },
    );
    expect(outcomes).toEqual([{ posted: 16, refused: 24, open: '2', entries: 2 }]);
  });

  const orderWithDeposit = () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10, { price: 180, taxRate: taxRate(20) }]], { deposit: 30 });
    expect(model.money.orderTotals('A')).toMatchObject({ total: '2160', deposit: '648' });
  };
  const deliverAndBill = (quantity: number) => {
    expect(deliver([['A', 1, quantity]])).toEqual(OK);
    return billed('A');
  };
  it('EX-03-29 a deposit', () => {
    orderWithDeposit();
    paid('M', 648, [{ order: 'A', amount: 648 }]);
    const first = deliverAndBill(4);
    expect([figuresOf(first).total, ...open(first, 'M/A')]).toEqual(['864', '216', '0']);
    const second = deliverAndBill(6);
    expect([figuresOf(second).total, ...open(second)]).toEqual(['1296', '1296']);
    expect(owed()).toBe('1512');
  });

  it('EX-03-30 a deposit for two bills', () => {
    orderWithDeposit();
    paid('M', 1000, [{ order: 'A', amount: 1000 }]);
    expect(open(deliverAndBill(4), 'M/A')).toEqual(['0', '-136']);
    expect(open(deliverAndBill(6), 'M/A')).toEqual(['1160', '0']);
  });

  it('EX-03-31 a deposit given back', () => {
    sold('A', [['DESK', 10, { price: 180 }]]);
    paid('M', 648, [{ order: 'A', amount: 648 }]);
    expect(model.money.depositsToGiveBack('sales')).toEqual([]);
    expect(model.cancel('A')).toEqual(OK);
    expect(model.money.depositsToGiveBack('sales')).toEqual([{ item: 'M/A', open: '-648' }]);
    paid('M2', 648, [{ item: 'M/A', amount: 648 }], { kind: 'paid back' });
    expect(open('M/A', 'M2')).toEqual(['0', '0']);
    expect([owed(), model.money.depositsToGiveBack('sales')]).toEqual(['0', []]);
  });

  it('EX-03-32 match', () => {
    owes('B', 200, { date: T(-20), due: T(5) });
    owes('A', 100, { date: T(-20), due: T(-10) });
    paid('M', 150);
    expect(model.money.match(['M', 'B', 'A'])).toEqual(OK);
    expect(open('A', 'B', 'M')).toEqual(['0', '150', '0']);
  });

  it('EX-03-33 two currencies', () => {
    owes('B', 100);
    paid('M', 100, [], { currency: 'EUR', inAccount: 125 });
    expect(model.money.match(['B', 'M'])).toEqual(refusedBy(65));
  });

  it('EX-03-34 when a match counts', () => {
    const matched = (closed: boolean) => {
      beginMoney();
      owes('B', 100, { date: T(-20) });
      paid('M', 100, [], { date: T(-12) });
      if (closed) for (const answer of [model.close(T(-10)), model.closeAccounts(T(-10))]) expect(answer).toEqual(OK);
      expect(model.money.match(['B', 'M'])).toEqual(OK);
      return {
        dates: model.money.entries().filter(({ kind }) => kind === 'matched').map(({ date }) => date),
        open: [-13, -12, -10, -9].map((day) => model.money.open('B', T(day))),
      };
    };
    expect(matched(false)).toEqual({ dates: [T(-12), T(-12)], open: ['100', '0', '0', '0'] });
    expect(matched(true)).toEqual({ dates: [T(-9), T(-9)], open: ['100', '100', '100', '0'] });
  });

  it('EX-03-35 a cheque comes back', () => {
    owes('B', 300);
    paid('M', 100, [{ item: 'B', amount: 100 }]);
    expect(open('B')).toEqual(['200']);
    expect(model.money.reversePayment('M', 'R')).toEqual(OK);
    expect(open('B', 'M', 'R')).toEqual(['300', '0', '0']);
  });
});

describe('who owes what', () => {
  it('EX-03-36 ageing', () => {
    ([['B1', 100, -45], ['B2', 200, -5], ['B3', 300, 10]] as const).forEach(([id, amount, due]) => owes(id, amount, { date: T(-60), due: T(due) }));
    paid('M1', 100, [{ item: 'B1', amount: 100 }], { date: T(-3) });
    paid('M2', 50, [], { date: T(-2) });
    expect(model.money.ageing('sales', T())).toMatchObject([{ notDue: '300', to30: '200', to60: '0', notUsed: '-50', total: '450' }]);
    expect(model.money.ageing('sales', T(-4))).toMatchObject([{ notDue: '300', to30: '200', to60: '100', notUsed: '0', total: '600' }]);
  });

  it('EX-03-37 a statement', () => {
    owes('B1', 500, { date: T(-40) });
    paid('M', 200, [], { date: T(-25) });
    owes('B2', 300, { date: T(-20) });
    goodwill('C', 50, { date: T(-10) });
    onDay(-5, () => expect(model.money.writeOff([{ item: 'B2', amount: 10 }], 'bank charge')).toEqual(OK));
    const { before, rows, end } = model.money.statement('sales', 'NORTH', { from: T(-30), to: T() });
    expect([before, rows.map(({ balance }) => balance), end]).toEqual(['500', ['300', '600', '550', '540'], '540']);
  });

  it('EX-03-38 the credit limit', () => {
    const confirmWith = (quantity: number) => {
      beginMoney();
      holds([['DESK', 5]]);
      owes('B', 3000);
      soldAndDelivered('A', [['DESK', 5, { price: 100 }]]);
      sold('C', [['DESK', 10, { price: 100 }]]);
      model.money.setCredit('NORTH', { limit: 5000 });
      sell('D', [['DESK', quantity, { price: 100 }]]);
      const answer = model.confirm('D');
      return { answer, now: model.money.exposure('NORTH') };
    };
    expect(confirmWith(5)).toEqual({ answer: OK, now: '5000' });
    expect(confirmWith(6)).toMatchObject({ answer: { ok: false, rule: 85, says: expect.stringContaining('5100') }, now: '4500' });
    expect(model.money.approveCredit('D', ['accounts manager'])).toEqual(OK);
    confirm('D');
  });

  it('EX-03-39 on hold', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 1]]);
    model.money.setCredit('NORTH', { onHold: true });
    expect(deliver([['A', 1, 1]])).toEqual(refusedBy(85));
    sell('B', [['DESK', 1]]);
    expect(model.confirm('B')).toEqual(refusedBy(85));
    expect(model.money.approveCredit('A')).toEqual(OK);
    expect(deliver([['A', 1, 1]])).toEqual(OK);
  });
});

describe('bills from suppliers', () => {
  it('EX-03-40 it agrees', () => {
    tenBought(100, 10, { taxRate: taxRate(20) });
    expect(fromMill('INV-7', 10, 100, 1200)).toEqual(OK);
    expect(weOwe()).toBe('1200');
  });

  it('EX-03-41 a cent of tax', () => {
    const rate = taxRate(20);
    tenBought(100, 10, { taxRate: rate });
    expect(fromMill('INV-7', 10, 100, '1200.01')).toEqual(refusedBy(69));
    expect(fromMill('INV-7', 10, 100, '1200.01', { taxes: { [rate]: '200.01' } })).toEqual(OK);

    const small = taxRate(7.25);
    const withTax = (id: string, tax: string) => write({
      side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, (2.97 + Number(tax)).toFixed(2)), taxes: { [small]: tax },
      lines: [{ category: 'Freight', price: 2.97, taxRate: small }],
    });
    expect(withTax('B1', '0.27')).toEqual(OK);
    expect(withTax('B2', '0.28')).toEqual(refusedBy(71));
    expect(model.money.acceptDifference('B2', ['purchasing'])).toEqual(OK);
    expect(model.money.postBill('B2')).toEqual(OK);
  });

  it('EX-03-42 the same bill twice', () => {
    const bill = (id: string, partner: string, number: string) =>
      write({ side: 'purchase', kind: 'bill', partner, ...paper(id, 10, number), lines: [{ category: 'Freight', price: 10 }] });
    expect(bill('B1', 'MILL', 'INV-7')).toEqual(OK);
    expect(bill('B2', 'MILL', ' inv-7')).toEqual(refusedBy(69));
    expect(bill('B3', 'PAINTCO', 'INV-7')).toEqual(OK);
  });

  it('EX-03-43 billed more than came', () => {
    tenBought(100, 8);
    expect(fromMill('B', 10, 100, 1000)).toEqual(OK);
    expect(model.money.billedNotHere(P1)).toBe('2');
    expect(credit('B', { quantity: 3 }, { paper: 300 })).toEqual(refusedBy(72));
    expect(credit('B', { quantity: 2 }, { paper: 200 })).toEqual(OK);
    expect(weOwe()).toBe('800');
  });

  it('EX-03-44 more or dearer than ordered', () => {
    tenBought();
    expect(fromMill('B1', 11, 100, 1100)).toEqual(refusedBy(71));
    expect(fromMill('B2', 10, 102, 1020)).toEqual(refusedBy(71));
    expect(model.money.acceptDifference('B2')).toEqual(OK);
    edit('B2', { paper: 1010 }, { price: 101 });
    expect(model.money.postBill('B2')).toEqual(refusedBy(71));
    expect(fromMill('B3', 10, 98, 980)).toEqual(OK);
  });

  it('EX-03-45 dearer in another unit', () => {
    bought('P', [['SCREW', 2, { unit: 'box', price: 8 }]]);
    expect(receive([['P', 1, 400]])).toEqual(OK);
    const bill = (id: string, price: number, total: number) => write(
      { side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), lines: [{ goods: P1, quantity: 400, unit: 'piece', price }] },
    );
    expect(bill('B1', 0.041, 16.4)).toEqual(refusedBy(71));
    expect(bill('B2', 0.04, 16)).toEqual(OK);
  });

  it('EX-03-46 ten bills at once', () => {
    const outcomes = allowedOutcomes(
      () => using(startMoney(), () => {
        tenBought();
        return model;
      }),
      Array<Deed>(10).fill((on, person) => using(on, () => void fromMill(`B${person}`, 1, 100, 100))),
      (on) => using(on, () => ({ posted: on.money.bills().every((id) => stands(id) === 'posted'), weOwe: weOwe(), billed: on.money.billed(P1), toBill: on.money.toBill(P1) })),
    );
    expect(outcomes).toEqual([{ posted: true, weOwe: '1000', billed: '10', toBill: '0' }]);
  });
});

describe('what later parts value, as far as it is billed', () => {
  it('EX-03-65 bought in euros', () => {
    buys('EUR', { [T(-10)]: '0.80', [T(-1)]: '0.784' });
    bought('P', [['DESK', 10, { price: 80 }]], { partner: 'HOLZ', date: T(-10) });
    expect(receive([['P', 1, 10]], { date: T(-10) })).toEqual(OK);
    expect(write({ side: 'purchase', kind: 'bill', partner: 'HOLZ', ...paper('B', 800), lines: [{ goods: P1, quantity: 10 }] })).toEqual(OK);
    expect([figuresOf('B').company, weOwe('HOLZ', { currency: 'EUR' })]).toEqual(['1020.41', '800']);
  });

  it('EX-03-66 tax that is a cost', () => {
    tenBought(100, 10, { taxRate: taxRate(7.25, true) });
    expect(fromMill('B', 10, 100, 1072.5)).toEqual(OK);
    expect(weOwe()).toBe('1072.5');
  });

  it("EX-03-84 a supplier's credit at another rate", () => {
    buys('EUR', { [T(-10)]: '0.80', [T(-1)]: '0.70' });
    bought('P', [['DESK', 10, { price: 100 }]], { partner: 'HOLZ', date: T(-10) });
    expect(receive([['P', 1, 10]], { id: 'R', date: T(-10) })).toEqual(OK);
    expect(write({ side: 'purchase', kind: 'bill', partner: 'HOLZ', ...paper('B', 1000), date: T(-9), lines: [{ goods: P1, quantity: 10 }] })).toEqual(OK);
    expect(sendBack('R', [[1, 5]])).toEqual(OK);
    expect(credit('B', { quantity: 5 }, { id: 'C', paper: 500 })).toEqual(OK);
    expect([figuresOf('B').company, figuresOf('C').company]).toEqual(['1250', '714.29']);
  });

  it('EX-03-91 tax that is a cost, on three lines', () => {
    const rate = taxRate(7.25, true);
    for (const id of ['P1', 'P2', 'P3']) {
      bought(id, [['DESK', 1, { price: 0.99, taxRate: rate }]]);
      expect(receive([[id, 1, 1]])).toEqual(OK);
    }
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B', 3.19), lines: ['P1', 'P2', 'P3'].map((order) => ({ goods: { order, line: 1 }, quantity: 1 })) })).toEqual(OK);
    expect(model.money.showBill('B').lines.map(({ amount, tax }) => (Number(amount) + Number(tax)).toFixed(2))).toEqual(['1.06', '1.07', '1.06']);
  });

  it('EX-03-104 a credit that did not fit on its day', () => {
    bought('P', [['DESK', 10, { price: 10 }]], { date: T(-9) });
    expect(receive([['P', 1, 10]], { date: T(-9) })).toEqual(OK);
    expect(fromMill('B', 10, 10, 100, { date: T(-9) })).toEqual(OK);
    expect(credit('B', { amount: 60 }, { id: 'C1', date: T(-8) })).toEqual(OK);
    expect(model.money.reverseBill('C1', 'R1', { date: T(-2) })).toEqual(OK);
    expect(credit('B', { amount: 50 }, { id: 'C2', date: T(-5) })).toMatchObject({ ok: false, rule: 57, day: T(-5) });
    expect(credit('B', { amount: 50 }, { id: 'C2', date: T(-2) })).toEqual(OK);
  });

  it('EX-03-105 sent back without a return', () => {
    holds([['DESK', 10]], { id: 'M', partner: 'MILL', date: T(-9) });
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B', 200), date: T(-9), lines: [{ goods: { movement: 'M', line: 1 }, quantity: 10, price: 20 }] })).toEqual(OK);
    expect(move('issue', [['DESK', 5]], { reason: 'returned to supplier', date: T(-3) })).toEqual(OK);
    const lines = [{ credits: { bill: 'B', line: 1 }, amount: 100, forGoodsSentBack: true }];
    expect(write({ side: 'purchase', kind: 'credit', partner: 'MILL', ...paper('C', 100), lines })).toEqual(OK);
    expect(weOwe()).toBe('100');
  });
});

describe('month and accounting', () => {
  it('EX-03-73 the month in figures, as far as it is about bills and money', () => {
    bought('P', [['DESK', 10, { price: 100 }]], { date: T(-10) });
    expect(receive([['P', 1, 10]], { date: T(-10) })).toEqual(OK);
    sold('A', [['DESK', 4, { price: 180 }]], { date: T(-8) });
    expect(deliver([['A', 1, 4]], { date: T(-8) })).toEqual(OK);
    expect(move('issue', [['DESK', 1]], { reason: 'scrap', date: T(-7) })).toEqual(OK);
    const id = 'B1';
    expect(fromMill(id, 6, 110, 660, { date: T(-6) })).toEqual(refusedBy(71));
    expect(model.money.acceptDifference(id)).toEqual(OK);
    expect(model.money.postBill(id)).toEqual(OK);
    const [second] = pressBill('A');
    edit(second, { date: T(-5) }, { quantity: 3 });
    expect(model.money.postBill(second)).toEqual(OK);
    paid('M', 300, [{ item: second, amount: 300 }], { date: T(-4) });
    expect(model.money.monthOfMoney(T(-30), T())).toMatchObject({
      sales: { billed: '540' }, purchase: { billed: '660' }, deliveredNotBilled: '180', received: { BANK: '300' }, paid: {},
      atEnd: { sales: { open: { USD: '240' } }, purchase: { open: { USD: '660' } } },
    });
  });

  const names = (id: string) => {
    const { bills, payments } = model.money.exported(id);
    return [...bills, ...payments].map((one) => one.id);
  };
  const exportNow = (id: string, through = T()) => expect(model.money.makeExport(id, through, ['accounts'])).toEqual(OK);

  it('EX-03-74 exported once', () => {
    owes('A', 100);
    owes('B', 100);
    paid('M', 100, [{ item: 'A', amount: 100 }]);
    exportNow('E1');
    owes('C', 100);
    owes('D', 100);
    expect(model.money.reverseBill('D', 'D back')).toEqual(OK);
    expect(model.money.reverseBill('A', 'A back')).toEqual(OK);
    exportNow('E2');
    expect(model.money.takeBackExport('E1', ['accounts manager'])).toEqual(refusedBy(90));
    expect(model.money.takeBackExport('E2', ['accounts'])).toEqual(refusedBy('role'));
    expect(model.money.takeBackExport('E2', ['accounts manager'])).toEqual(OK);
    exportNow('E3');
    expect([names('E1'), names('E2')]).toEqual([['A', 'B', 'M'], ['A back', 'C']]);
    expect(model.money.exported('E3')).toEqual(model.money.exported('E2'));
    // The payment is loose again, and A is settled by its reversal.
    expect(model.money.exported('E2').matches.map(({ items, amount }) => [...items, amount])).toEqual([['A', 'M', '-100'], ['A', 'A back', '100']]);
  });

  it('EX-03-75 files for QuickBooks Online', () => {
    const bills = (count: number, lines: number) => Array.from({ length: count }, (_, index) => {
      const id = `B${String(index).padStart(3, '0')}`;
      expect(write({ id, side: 'sales', kind: 'bill', partner: 'NORTH', lines: Array.from({ length: lines }, () => ({ category: 'Delivery', price: 1 })) })).toEqual(OK);
    });
    bills(205, 1);
    exportNow('E1');
    expect(model.money.quickBooks('E1').files.map((file) => file.bills.length)).toEqual([100, 100, 5]);
    beginMoney();
    bills(90, 12);
    exportNow('E2');
    expect(model.money.quickBooks('E2').files.map((file) => [file.bills.length, file.rows])).toEqual([[83, 996], [7, 84]]);
    beginMoney();
    bills(2, 1);
    goodwill('C', 1);
    exportNow('E3');
    expect(model.money.quickBooks('E3')).toEqual({ files: [{ bills: ['B000', 'B001'], rows: 2 }], byHand: ['C'] });
  });

  it('EX-03-78 the standard spreadsheets', () => {
    holds([['DESK', 2]]);
    soldAndDelivered('A', [['DESK', 2, { price: 180, taxRate: taxRate(20) }], ['ASSEMBLY', 3.5, { price: 40 }]]);
    const id = billed('A');
    owes('B', 100, { partner: 'SOUTH' });
    paid('M', 200, [{ item: id, amount: 200 }]);
    exportNow('E1');
    const { bills, lines, taxes, payments, matches, customers, suppliers } = model.money.exported('E1');
    expect(bills.map(({ total }) => total).sort()).toEqual(['100', '572']);
    expect(lines.map(({ amount }) => amount).sort()).toEqual(['100', '140', '360']);
    expect(taxes).toMatchObject([{ taxed: '360', tax: '72' }]);
    expect(payments).toMatchObject([{ amount: '200', settled: [{ item: id, amount: '200' }] }]);
    expect(matches).toMatchObject([{ amount: '200' }]);
    expect([customers, suppliers]).toEqual([['NORTH', 'SOUTH'], []]);
  });

  it('EX-03-92 reversed in the next month', () => {
    const day = (date: string) => (Date.parse(date) - Date.parse(T())) / 86_400_000;
    onDay(day('2027-02-03'), () => {
      owes('B', 100, { date: '2027-01-20' });
      expect(model.money.reverseBill('B', 'R', { date: '2027-02-02' })).toEqual(OK);
      exportNow('E1', '2027-01-31');
    });
    onDay(day('2027-03-01'), () => exportNow('E2', '2027-02-28'));
    expect([names('E1'), names('E2')]).toEqual([['B'], ['R']]);
  });
});

describe('limits and roles', () => {
  it('EX-03-76 five hundred lines', () => {
    const bill = (id: string, count: number) =>
      write({ id, side: 'sales', kind: 'bill', partner: 'NORTH', lines: Array.from({ length: count }, () => ({ category: 'Delivery', price: 1 })) });
    expect(bill('B1', 501)).toEqual(refusedBy('document'));
    expect(bill('B2', 500)).toEqual(OK);
  });

  describe('EX-03-77 the role table', () => {
    const as = (...sets: PermissionSet[]) => sets;
    beforeEach(() => {
      soldAndDelivered0('A', 2);
      owes('MB', 100, { side: 'purchase' });
    });

    it('sales', () => {
      owes('B', 5);
      expect(model.money.items('sales', as('sales'))).toHaveLength(1);
      expect(model.money.bill('sales', ['A'], 'B1', as('sales'))).toEqual(refusedBy('role'));
      expect(model.money.items('purchase', as('sales'))).toEqual([]);
    });
    it('purchasing', () => {
      expect(model.money.mayRead('purchase', as('purchasing'))).toBe(true);
      const lines = [{ category: 'Freight', price: 1 }];
      expect(model.money.saveBill({ id: 'B', side: 'purchase', kind: 'bill', partner: 'MILL', number: '1', paper: 1, lines })).toEqual(OK);
      expect(model.money.acceptDifference('B', as('purchasing'))).toEqual(OK);
      expect(model.money.postBill('B', as('purchasing'))).toEqual(refusedBy('role'));
    });
    it('stock clerk', () => expect(model.money.mayRead('sales', as('clerk'))).toBe(false));
    it('accounts, and accounts manager', () => {
      expect(model.money.bill('sales', ['A'], 'B', as('accounts'))).toEqual({ ok: true, made: ['B-1'] });
      expect(model.money.postBill('B-1', as('accounts'))).toEqual(OK);
      paid('M', 5, [], {}, as('accounts'));
      expect(model.money.reverseBill('B-1', 'R', { by: as('accounts') })).toEqual(refusedBy('role'));
      expect(model.money.reversePayment('M', 'R', { by: as('accounts') })).toEqual(refusedBy('role'));
      expect(model.money.saveBill({ id: 'O', side: 'sales', kind: 'opening', partner: 'NORTH', amount: 1 }, as('accounts'))).toEqual(OK);
      expect(model.money.postBill('O', as('accounts'))).toEqual(refusedBy('role'));
      expect(model.closeAccounts(T(-1), as('accounts'))).toEqual(refusedBy('role'));
      expect(model.money.setCredit('NORTH', { limit: 1 }, as('accounts'))).toEqual(refusedBy('role'));

      expect(model.money.reverseBill('B-1', 'R', { by: as('accounts manager') })).toEqual(OK);
      expect(model.close(T(-1))).toEqual(OK);
      expect(model.closeAccounts(T(-1), as('accounts manager'))).toEqual(OK);
    });
    it('accounts press Bill on an issue', () => {
      holds([['DESK', 1]]);
      expect(move('issue', [['DESK', 1]], { id: 'I', partner: 'NORTH' })).toEqual(OK);
      expect(model.money.bill('sales', ['I'], 'B', as('accounts'))).toEqual({ ok: true, made: ['B-1'] });
    });
    it('a stock clerk sees no total of an order', () => expect(model.order('A', as('clerk'))).not.toHaveProperty('deposit'));
  });
});

describe('where two rules meet', () => {
  it('EX-03-80 goods come back one at a time', () => {
    holds([['DESK', 7]], { date: T(-8) });
    soldAndDelivered('A', [['DESK', 7, { price: 12.345, discount: 2.5 }]], { deliveredOn: T(-8) });
    const bill = billed('A', { date: T(-8) });
    expect(owed()).toBe('84.25');
    const credits = Array.from({ length: 7 }, (_, day) => {
      expect(sendBack(model.documents()[0], [[1, 1]], { date: T(day - 7) })).toEqual(OK);
      const [id] = pressCredit('A');
      edit(id, { date: T(day - 7) });
      expect(model.money.postBill(id)).toEqual(OK);
      return figuresOf(id).total;
    });
    expect(credits).toEqual(['12.04', '12.04', '12.03', '12.04', '12.03', '12.04', '12.03']);
    expect([model.money.billed(A1), owed(), ...open(bill)]).toEqual(['0', '0', '0']);

    beginMoney();
    holds([['DESK', 10]]);
    const second = tenDesks();
    expect(credit(second, { amount: 50 })).toEqual(OK);
    expect(sendBack(model.documents()[0], [[1, 10]])).toEqual(OK);
    const [id] = pressCredit('A');
    expect(model.money.postBill(id)).toEqual(OK);
    expect([figuresOf(id).total, model.money.billed(A1), owed()]).toEqual(['1750', '0', '0']);
  });

  it('EX-03-81 a bill with a write-off is reversed', () => {
    owes('B', 1000);
    paid('M', 980, [{ item: 'B', amount: 980, writeOff: 20, reason: 'early payment discount' }]);
    expect(model.money.reverseBill('B', 'R')).toEqual(OK);
    expect([...open('B', 'R', 'M'), owed()]).toEqual(['0', '0', '-980', '-980']);
  });

  it('EX-03-82 the wrong payment', () => {
    owes('B', 100, { date: T(-20) });
    paid('M1', 100, [{ item: 'B', amount: 100 }], { date: T(-17) });
    expect(model.money.undo(1)).toEqual(OK);
    paid('M2', 100, [{ item: 'B', amount: 100 }], { date: T(-16) });
    const on = (day: number) => ['B', 'M1', 'M2'].map((item) => model.money.open(item, T(day)));
    expect([on(-15), on(0)]).toEqual([['0', '0', '-100'], ['0', '-100', '0']]);

    owes('B2', 5);
    expect(model.money.reverseBill('B2', 'R')).toEqual(OK);
    expect(model.money.undo(model.money.matches().length)).toEqual(refusedBy(66));
  });

  it('EX-03-83 money paid back', () => {
    const both = [{ item: 'C', amount: 150 }, { item: 'B', amount: 100 }];
    goodwill('C', 150);
    owes('B', 100);
    expect(pay('M1', 10, both)).toEqual(refusedBy(62));
    paid('M2', 50, both, { kind: 'paid back' });
    expect(open('C', 'B', 'M2')).toEqual(['0', '0', '0']);
  });

  it('EX-03-93 what counts for the limit', () => {
    const confirmWith = (price: number) => {
      beginMoney();
      buys('EUR', { [T(-1)]: '0.80' });
      owes('B', 400, { partner: 'SOUTH', currency: 'EUR' });
      paid('M', 100, [], { partner: 'SOUTH' });
      model.money.setCredit('SOUTH', { limit: 1000 });
      sell('A', [['DESK', 1, { price, taxRate: taxRate(20) }]], { partner: 'SOUTH' });
      return model.confirm('A');
    };
    expect(confirmWith(500)).toEqual(OK);
    expect(model.money.exposure('SOUTH')).toBe('1000');
    expect(confirmWith(510)).toMatchObject({ ok: false, rule: 85, says: expect.stringContaining('1012') });
  });

  it('EX-03-94 a deposit and a bill for two orders', () => {
    const rate = taxRate(10);
    holds([['DESK', 2]]);
    soldAndDelivered('A', [['DESK', 1, { price: 200, taxRate: rate }]]);
    soldAndDelivered('B', [['DESK', 1, { price: 2000, taxRate: rate }]]);
    paid('M', 1000, [{ order: 'A', amount: 1000 }]);
    const [id] = pressBill('A', 'B');
    edit(id, { lines: [...asSaved(id).lines!, { category: 'Delivery', price: 50 }] });
    expect(model.money.postBill(id)).toEqual(OK);
    expect([figuresOf(id).total, ...open(id, 'M/A')]).toEqual(['2470', '2250', '-780']);
  });

  it('EX-03-95 reversed while it is paid', () => {
    const outcomes = allowedOutcomes(
      () => using(startMoney(), () => {
        owes('B', 100);
        return model;
      }),
      [(on) => void on.money.reverseBill('B', 'R'), (on) => using(on, () => void pay('M', 100, [{ item: 'B', amount: 100 }]))],
      (on) => ({ payment: on.money.payment('M').status, bill: [on.money.open('B'), on.money.open('R')], paid: on.money.items('sales').find(({ id }) => id === 'M')?.open ?? null }),
    );
    expect(outcomes).toEqual([{ payment: 'draft', bill: ['0', '0'], paid: null }, { payment: 'posted', bill: ['0', '0'], paid: '-100' }]);
  });

  it('EX-03-96 an order that is billed ahead', () => {
    tenBought(100, 0);
    expect(fromMill('B', 10, 100, 1000)).toEqual(OK);
    reopen('P');
    expect(change('P', () => [])).toEqual(refusedBy(31));
    expect(setLine('P', 1, { quantity: 4 })).toEqual(OK);
    expect(model.confirm('P')).toEqual(refusedBy(31));
    expect(model.cancel('P')).toEqual(refusedBy(32));
    expect(setLine('P', 1, { quantity: 10 })).toEqual(OK);
    confirm('P');
    expect(model.closeOrder('P')).toEqual(OK);
    expect([model.money.billedNotHere(P1), weOwe()]).toEqual(['10', '1000']);
    expect(credit('B', { quantity: 10 }, { paper: 1000 })).toEqual(OK);
    expect(model.money.billedNotHere(P1)).toBe('0');
  });

  it('EX-03-100 a bill dated before the delivery', () => {
    holds([['DESK', 10]], { date: T(-9) });
    soldAndDelivered('A', [['DESK', 10, { price: 180 }]], { deliveredOn: T(-2) });
    const [id] = pressBill('A');
    edit(id, { date: T(-3) });
    expect(model.money.postBill(id)).toEqual(refusedBy(52));
    edit(id, { date: T(-2) });
    expect(model.money.postBill(id)).toEqual(OK);
  });

  it('EX-03-101 a cent on the paper', () => {
    const typed = (id: string, amount: string) =>
      write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, amount), lines: [{ category: 'Freight', price: 33.34, amount }] });
    expect(typed('B1', '33.29')).toEqual(OK);
    expect(typed('B2', '33.28')).toEqual(refusedBy(71));
  });

  it('EX-03-102 paid from an account in another currency', () => {
    buys('EUR', { [T(-1)]: '0.80' });
    owes('B', 1000, { side: 'purchase', partner: 'HOLZ' });
    const lines = [{ item: 'B', amount: 1000 }];
    expect(pay('M1', 1000, lines, { kind: 'paid', partner: 'HOLZ' })).toEqual(refusedBy(63));
    paid('M2', 1000, lines, { kind: 'paid', partner: 'HOLZ', inAccount: '1262.50' });
    expect(open('B', 'M2')).toEqual(['0', '0']);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    expect(model.money.exported('E').payments).toMatchObject([{ currency: 'EUR', amount: '1000', inAccount: '1262.5' }]);
  });

  it('EX-03-106 a deposit and a deduction', () => {
    holds([['DESK', 2]]);
    soldAndDelivered('A', [['DESK', 1, { price: 100 }]]);
    soldAndDelivered('B', [['DESK', 1, { price: 220 }]]);
    paid('M', 300, [{ order: 'B', amount: 300 }]);
    const [id] = pressBill('A', 'B');
    edit(id, { lines: [...asSaved(id).lines!, { category: 'Delivery', quantity: -1, price: 250 }] });
    expect(model.money.postBill(id)).toEqual(OK);
    expect([figuresOf(id).total, ...open('M/B')]).toEqual(['70', '-230']);
  });

  it('EX-03-109 an order from before the tax', () => {
    const before = () => {
      const old = startMoney({ billing: false });
      using(old, () => {
        holds([['DESK', 10]]);
        sold('A', [['DESK', 10, { price: 180 }]]);
        expect(deliver([['A', 1, 4]])).toEqual(OK);
        old.money.install();
        old.saveCustomer({ code: 'NORTH', taxRate: taxRate(20) });
      });
      return old;
    };
    using(before(), () => {
      expect(model.money.bill('sales', ['A'], 'B')).toEqual(refusedBy(53));
      expect(model.money.bills()).toEqual([]);
      reopen('A');
      confirm('A');
      expect(line('A')).toMatchObject({ taxRate: 'T20' });
      expect(model.money.orderTotals('A').total).toBe('2160');
      expect(figuresOf(billed('A'))).toMatchObject({ net: '720', tax: ['144'], total: '864' });
    });
    using(before(), () => {
      expect(write({ id: 'B', side: 'sales', kind: 'settled outside', partner: 'NORTH', lines: [{ goods: A1, quantity: 4 }] })).toEqual(OK);
      reopen('A');
      confirm('A');
      expect(line('A')).toMatchObject({ taxRate: 'T20' });
      expect(deliver([['A', 1, 6]])).toEqual(OK);
      expect(figuresOf(billed('A'))).toMatchObject({ net: '1080', tax: ['216'], total: '1296' });
    });
  });

  it('EX-03-110 stock for a customer on hold', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 30]]);
    expect(model.changeDates('A', [1], T(2))).toEqual(OK);
    sold('B', [['DESK', 15]], { partner: 'SOUTH' });
    expect(model.changeDates('B', [1], T(5))).toEqual(OK);
    model.money.setCredit('NORTH', { onHold: true });
    expect(reserved('A', 'B')).toEqual(['10', '0']);
    holds([['DESK', 20]]);
    model.shareOut();
    expect([...reserved('A', 'B'), free()]).toEqual(['10', '15', '5']);
    expect(model.money.heldOnHold()).toEqual([{ order: 'A', line: 1, reserved: '10' }]);
    expect(model.money.approveCredit('A')).toEqual(OK);
    model.shareOut();
    expect([...reserved('A', 'B'), free()]).toEqual(['15', '15', '0']);
  });

  it('EX-03-114 the price changes when a part is billed', () => {
    holds([['DESK', 12]]);
    sold('A', [['DESK', 12, { price: 150 }]]);
    expect(deliver([['A', 1, 7]])).toEqual(OK);
    const [first] = pressBill('A');
    edit(first, {}, { quantity: 5 });
    expect(model.money.postBill(first)).toEqual(OK);
    const [old] = pressBill('A');
    reopen('A');
    expect(setLine('A', 1, { price: 135 })).toEqual(OK);
    confirm('A');
    expect(model.money.postBill(old)).toMatchObject({ ok: false, rule: 52, billLine: 1 });
    expect(model.money.deleteBill(old)).toEqual(OK);
    const second = billed('A');
    expect(deliver([['A', 1, 5]])).toEqual(OK);
    const last = billed('A');
    expect([first, second, last].map((id) => figuresOf(id).total)).toEqual(['750', '270', '675']);
    expect([owed(), model.money.orderTotals('A').total]).toEqual(['1695', '1620']);
  });
});
