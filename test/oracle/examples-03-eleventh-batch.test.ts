import { beforeEach, describe, expect, it } from 'vitest';
import { beginOn, bought, deliver, holds, model, move, OK, receive, refusedBy, sell, sendBack, sold, T, takeBack } from './bench';
import { begin, left, received, worth } from './cost-bench';
import { asSaved, buys, credit, edit, figuresOf, open, opening, owes, paid, pressBill, pressCredit, soldAndDelivered, startMoney, write } from './money-bench';

// The model against EX-03-270 to 276 of docs/stages/03/examples.md, the eleventh batch, and what rules 51, 75, 77 and 85a say beside them.
// Each number of an example is the example's.

const draftLines = (id: string) => model.money.showBill(id).lines.map(({ quantity, unit, price }) => [quantity, unit, price]);
const from = (document: string) => model.costs.leftWithout(document);
const NAMES_LINE_1 = expect.objectContaining({ ok: false, rule: 51, billLine: 1 });

beforeEach(() => begin());

it('EX-03-270 the rate was corrected before the reversal', () => {
  buys('EUR', { [T(-5)]: '0.80' });
  expect(write({ id: 'B', side: 'sales', kind: 'bill', partner: 'NORTH', currency: 'EUR', date: T(-5), lines: [{ category: 'Delivery', price: '133.33' }] })).toEqual(OK);
  buys('EUR', { [T(-5)]: '0.90' });
  expect(model.money.reverseBill('B', 'R')).toEqual(OK);
  expect(['B', 'R'].map((id) => [figuresOf(id).company, model.money.showBill(id).rate])).toEqual([['166.66', '0.80'], ['-166.66', '0.80']]);
});

describe('a unit that holds something else by now (rule 51)', () => {
  const again = (id: string) => expect(model.money.saveBill({ ...asSaved(id), lines: asSaved(id).lines!.map((line) => ({ ...line, savedAnew: true })) })).toEqual(OK);
  /** 10 litres of OIL at 10.00, delivered, and the draft bill in cans. */
  const oil = () => {
    expect(model.saveItem({ code: 'OIL', unit: 'litre', decimals: 3 })).toEqual(OK);
    expect(model.saveUnit('OIL', 'can', 1)).toEqual(OK);
    holds([['OIL', 50]], { date: T(-9) });
    sold('S', [['OIL', 10, { price: 10 }]]);
    expect(deliver([['S', 1, 10]], { id: 'D' })).toEqual(OK);
    const [bill] = pressBill('S');
    edit(bill, {}, { quantity: 2, unit: 'can' });
    return bill;
  };

  it('EX-03-271 a can that holds more', () => {
    const bill = oil();
    expect(model.saveUnit('OIL', 'can', 5)).toEqual(OK);
    expect(model.money.postBill(bill)).toEqual(expect.objectContaining({ ok: false, rule: 51, billLine: 1, says: expect.stringMatching(/held 1 litre .* holds 5 now/) }));
    again(bill);
    expect(draftLines(bill)).toEqual([['2', 'can', '50']]);
    expect(model.money.postBill(bill)).toEqual(OK);
    expect(figuresOf(bill).total).toBe('100');
  });

  it('a change of the bill beside the line does not save the line, and a can that is put right again is no other can', () => {
    const bill = oil();
    model.saveUnit('OIL', 'can', 5);
    edit(bill, { reference: 'Our number' });
    expect(model.money.postBill(bill)).toEqual(NAMES_LINE_1);
    model.saveUnit('OIL', 'can', 1);
    expect(model.money.postBill(bill)).toEqual(OK);
    expect(figuresOf(bill).total).toBe('20');
  });

  it('the unit of the line that it names is not asked, and neither is the base unit', () => {
    holds([['SCREW', 1000]], { date: T(-9) });
    soldAndDelivered('S', [['SCREW', 2, { unit: 'box', price: 40 }], ['SCREW', 10, { price: 1 }]]);
    const [bill] = pressBill('S');
    expect(draftLines(bill).map(([, unit]) => unit)).toEqual(['box', 'piece']);
    model.saveUnit('SCREW', 'box', 100);
    const answer = model.money.postBill(bill);
    expect(answer.ok ? 0 : answer.rule).not.toBe(51);
  });

  it('a credit with quantity is asked in the same way, against the unit of the bill line', () => {
    const bill = oil();
    edit(bill, {}, { quantity: 10, unit: 'litre' });
    expect(model.money.postBill(bill)).toEqual(OK);
    expect(sendBack('D', [[1, 3]])).toEqual(OK);
    expect(model.money.saveBill({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill, line: 1 }, quantity: 3, unit: 'can' }] })).toEqual(OK);
    model.saveUnit('OIL', 'can', 2);
    expect(model.money.postBill('C')).toEqual(NAMES_LINE_1);
    model.saveUnit('OIL', 'can', 1);
    expect(model.money.postBill('C')).toEqual(OK);
  });
});

it('EX-03-272 which bill is the newest', () => {
  holds([['DESK', 5]], { date: T(-9) });
  sold('A', [['DESK', 5]], { date: T(-4) });
  expect(deliver([['A', 1, 5]], { id: 'D', date: T(-4) })).toEqual(OK);
  const bill = (quantity: number, date: string) => {
    const [id] = pressBill('A');
    edit(id, { date }, { quantity });
    expect(model.money.postBill(id)).toEqual(OK);
    return id;
  };
  const [first, second] = [bill(2, T()), bill(3, T(-3))];
  expect(sendBack('D', [[1, 3]])).toEqual(OK);
  const credits = pressCredit('A').flatMap((id) => model.money.showBill(id).lines.map(({ credits: of, quantity }) => [of!.bill, quantity]));
  expect(credits).toEqual([[first, '2'], [second, '1']]);
});

describe('what Reverse says of a receipt (rule 77)', () => {
  const back = (id: string) => expect(model.reverse(id, `${id} back`)).toMatchObject(OK);
  const issue = (quantity: number, day: number) => expect(move('issue', [['DESK', quantity]], { id: `I${day}`, reason: 'own use', note: 'As told', date: T(day) })).toMatchObject(OK);

  it.each([[-6, true], [-9, false]])('EX-03-273 the first receipt was a mistake, and the right one has the date T%i', (day, isSaid) => {
    received('R1', [['DESK', 10, 20]], { date: T(-9) });
    issue(4, -8);
    received('R2', [['DESK', 10, 20]], { date: T(day) });
    back('R1');
    expect(from('R1')).toEqual(isSaid ? [{ item: 'DESK', date: T(-9) }] : []);
    // What the sentence is for: what left has cost nothing.
    expect(Number(worth('I-8'))).toBe(isSaid ? 0 : -80);
  });

  it('nothing is said when nothing has left, or what left is back, or something was there', () => {
    received('R1', [['DESK', 10, 20]], { date: T(-9) });
    back('R1');
    expect(from('R1')).toEqual([]);
    received('R2', [['DESK', 10, 20]], { date: T(-5) });
    issue(4, -4);
    expect(model.reverse('I-4', 'I-4 back')).toMatchObject(OK);
    back('R2');
    expect(from('R2')).toEqual([]);
    received('R3', [['DESK', 4, 20]], { date: T(-3) });
    received('R4', [['DESK', 10, 20]], { date: T(-2) });
    issue(4, -1);
    back('R4');
    expect(from('R4')).toEqual([]);
  });

  it('a receipt for an order is asked in the same way, and each item by itself', () => {
    model.saveItem({ code: 'CHAIR', unit: 'piece', decimals: 0 });
    bought('P', [['DESK', 5, { price: 20 }], ['CHAIR', 5, { price: 5 }]], { date: T(-9) });
    expect(receive([['P', 1, 5], ['P', 2, 5]], { id: 'G', date: T(-9) })).toMatchObject(OK);
    issue(4, -8);
    received('R', [['DESK', 4, 20]], { date: T(-7) });
    expect(takeBack('G')).toMatchObject(OK);
    expect(from('G')).toEqual([{ item: 'DESK', date: T(-9) }]);
  });
});

describe('overdue at Confirm (rule 85a)', () => {
  const orders = (id: string, price: number) => {
    sell(id, [['DESK', 1, { price }]]);
    return model.confirm(id);
  };

  it('EX-03-274 a customer with overdue bills orders again', () => {
    beginOn(startMoney());
    const bills = (days: [number, number]) => {
      owes('B1', 3000, { date: T(-100), due: T(days[0]) });
      owes('B2', 1500, { date: T(-100), due: T(days[1]) });
      paid('P', 500, [{ item: 'B2', amount: 500 }]);
    };
    bills([-75, -20]);
    expect(model.money.setCredit('NORTH', { limit: 10_000 })).toEqual(OK);
    expect(model.money.overdue('NORTH')).toEqual([{ currency: 'USD', overdue: '4000', days: 75 }]);
    expect(orders('A', 3000)).toEqual(OK);
    expect(model.money.setCredit('NORTH', {})).toEqual(OK);
    expect(model.money.overdue('NORTH')).toEqual([{ currency: 'USD', overdue: '4000', days: 75 }]);
    beginOn(startMoney());
    bills([0, 0]);
    expect(model.money.overdue('NORTH')).toEqual([]);
  });

  it('EX-03-275 overdue in two currencies, and money nobody has matched', () => {
    beginOn(startMoney());
    buys('EUR', { [T(-300)]: '0.9' });
    model.saveCustomer({ code: 'SOUTH' });
    owes('B1', 800, { partner: 'SOUTH', date: T(-60), due: T(-10) });
    owes('B2', 600, { partner: 'SOUTH', date: T(-60), due: T(-40), currency: 'EUR' });
    model.money.saveMoneyAccount({ code: 'EURO', kind: 'bank', currency: 'EUR' });
    paid('P', 600, [], { partner: 'SOUTH', currency: 'EUR', account: 'EURO' });
    expect(model.money.overdue('SOUTH')).toEqual([{ currency: 'EUR', overdue: '600', days: 40, notUsed: '600' }, { currency: 'USD', overdue: '800', days: 10 }]);
    expect(['purchasing', 'accounts', 'sales'].map((one) => model.money.overdue('SOUTH', [one as 'sales']).length)).toEqual([0, 2, 2]);
    expect(model.money.match(['B2', 'P'])).toEqual(OK);
    expect(open('B2', 'P')).toEqual(['0', '0']);
    expect(model.money.overdue('SOUTH')).toEqual([{ currency: 'USD', overdue: '800', days: 10 }]);
  });

  it('a credit that nobody has used is not overdue, and a balance from the old system is by its own date', () => {
    beginOn(startMoney());
    opening('O', 100, { date: T(-30), due: T(-1) });
    opening('C', -30, { date: T(-30) });
    expect(model.money.overdue('NORTH')).toEqual([{ currency: 'USD', overdue: '100', days: 1, notUsed: '30' }]);
  });

  it('money paid back that nobody has matched is overdue from the day after its own date, as in Ageing', () => {
    beginOn(startMoney());
    paid('P', 50, [], { kind: 'paid back', date: T(-5) });
    paid('Q', 20, [], { kind: 'paid back' });
    expect(model.money.overdue('NORTH')).toEqual([{ currency: 'USD', overdue: '50', days: 5 }]);
  });
});

it('EX-03-276 the goods became another item', () => {
  const draft = (item: string) => model.save({ id: 'R', type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', lines: [{ line: 1, item, quantity: 10 }] });
  expect([draft('DESK'), draft('SCREW'), model.post('R')]).toMatchObject([OK, OK, OK]);
  const set = (id: string, cost: number | string, item: string) => model.costs.post({ id, kind: 'set cost', lines: [{ document: 'R', line: 1, cost, item }] });
  expect(set('E', 5, 'DESK')).toEqual(expect.objectContaining({ ok: false, rule: 75, says: expect.stringMatching(/line 1 of R .* DESK, .* SCREW/) }));
  expect(set('E', '0.05', 'SCREW')).toEqual(OK);
  expect(left('SCREW')).toMatchObject({ value: '0.5' });
});
