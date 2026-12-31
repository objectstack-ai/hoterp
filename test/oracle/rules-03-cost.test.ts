import { beforeEach, describe, expect, it } from 'vitest';
import {
  bought, buy, confirm, countOf, deliver, ITEMS, model, move, OK, onDay, receive, refusedBy, reopen, sendBack, setLine, sold, T, using,
} from './bench';
import { addCost, begin, billed, billReversed, credit, credited, issued, left, missing, ordered, plain, received, setCost, valueRows, worth } from './cost-bench';
import { brokenCosts, brokenMonth, changedWhenClosed, costBooksOf, outOfBalance, summed, type CostBooks } from './cost-holds';
import type { Journal } from './cost';
import { opening, paid, startMoney } from './money-bench';
import { allowedOutcomes } from './orders';

// Points of rules 73 to 82, 88, 89 and 91 of docs/stages/03/design.md that no worked example reaches. The numbers are worked out by hand.

beforeEach(() => begin());

const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const stock = (quantity: number, value: number) => ({ quantity: String(quantity), value: String(value) });
const get = (id: string, quantity: number, day = 0, order = 'P', line = 1) => done(receive([[order, line, quantity]], { id, date: T(day) }));
const closeThrough = (day: number) => {
  done(model.close(T(day)));
  model.costs.run();
  done(model.closeAccounts(T(day)));
};
const costTax = () => done(model.money.saveTaxRate({ code: 'DUTY', percent: 10, isCost: true }));

describe('the value ledger', () => {
  it('rule 73: a transfer has no value, and a count that finds less is worth the average', () => {
    received('R', [['DESK', 10, 7]], { date: T(-2) });
    done(move('transfer', [['DESK', 4]], { id: 'M' }));
    done(countOf('DESK', 5));
    expect(valueRows('M')).toEqual([]);
    expect(model.costs.figures(null, T()).changes).toEqual({ bought: '70', counts: '-7' });
  });

  it('rule 73: a batch has no cost of its own', () => {
    model.saveBatch({ item: 'GLUE', number: 'G1' });
    model.saveBatch({ item: 'GLUE', number: 'G2' });
    for (const [id, batch, unitCost] of [['R1', 'G1', 2], ['R2', 'G2', 4]] as const) {
      done(model.save({ id, type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ item: 'GLUE', quantity: 1, batch, unitCost }] }));
      done(model.post(id));
    }
    done(move('issue', [['GLUE', 1, 'G1']], { id: 'I' }));
    expect(worth('I')).toEqual(['-3']);
  });

  it('rule 73: a warehouse has its share of what the item is worth', () => {
    received('R', [['DESK', 3, 3.33333]], {});
    done(move('transfer', [['DESK', 2]]));
    // 10.00 over 1 and 2.
    expect(model.costs.byWarehouse('DESK')).toEqual([{ warehouse: 'MAIN', quantity: '1', value: '3.33' }, { warehouse: 'SHOP', quantity: '2', value: '6.67' }]);
  });
});

describe('bought for an order', () => {
  it('rule 74: a bill is laid on the receipt that was posted first, whatever their dates', () => {
    bought('P', [['DESK', 20, { price: 10 }]]);
    get('R1', 10, -1);
    get('R2', 10, -3);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 120 }]);
    expect([worth('R1'), worth('R2')]).toEqual([['120'], ['100']]);
  });

  it('rule 74: what is expected is shared over the receipts, and nothing is lost by rounding', () => {
    // 3 × 3.33333 is 10.00. Then 6.67 over two is 3.335, rounded away from zero.
    bought('P', [['DESK', 3, { price: '3.33333' }]]);
    for (const id of ['R1', 'R2', 'R3']) get(id, 1);
    expect(['R1', 'R2', 'R3'].map((id) => worth(id)[0])).toEqual(['3.33', '3.34', '3.33']);
  });

  it('rule 74: goods have no cost on a day on which nothing was ordered', () => {
    onDay(-9, () => bought('P', [['DESK', 10, { price: 10 }], ['OIL', 1, { price: 4 }]]));
    const setTo = (quantity: number) => {
      reopen('P');
      done(setLine('P', 1, { quantity }));
      confirm('P');
    };
    onDay(-5, () => setTo(0));
    setTo(10);
    get('R', 10, -3);
    expect([worth('R', T(-1)), worth('R')]).toEqual([['0'], ['100']]);
    expect([left('DESK', T(-1)), left()]).toEqual([stock(10, 0), stock(10, 100)]);
    expect(missing()).toEqual([]);
  });

  it('rule 74: the discount counts, and what comes beyond the order costs the same per unit', () => {
    done(model.saveItem({ ...ITEMS.SCREW, mayExceed: 5 }));
    bought('P', [['SCREW', 100, { price: 1, discount: 50 }]]);
    done(receive([['P', 1, 105]], { id: 'R' }));
    expect(worth('R')).toEqual(['52.5']);
  });

  it('rule 74: goods that went back take the bill that was not credited', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -5);
    billed('B1', [{ goods: ordered('P'), quantity: 5, amount: 50 }], { date: T(-4) });
    billed('B2', [{ goods: ordered('P'), quantity: 5, amount: 70 }], { date: T(-4) });
    done(sendBack('R', [[1, 5]], { id: 'S', date: T(-3) }));
    // Until the credit, the 5 that stay take the first bill, and the second one is billed, not here.
    expect(left()).toEqual(stock(5, 50));
    expect(model.costs.figures(null, T()).billedNotHere).toBe('70');
    credited('C', [{ bill: 'B1', quantity: 5, amount: 50 }], { date: T(-2) });
    expect(left()).toEqual(stock(5, 70));
    expect(left('DESK', T(-3))).toEqual(stock(5, 50));
    expect(model.costs.figures(null, T()).billedNotHere).toBe('0');
  });

  it('rules 52 and 75: a receipt without an order is taken back, and its bill is billed, not here', () => {
    received('R', [['DESK', 10, 7]], { date: T(-6), partner: 'MILL' });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 80 }], { date: T(-5) });
    done(model.reverse('R', 'back', { date: T(-3) }));
    expect([-6, -5, -3].map((day) => [left('DESK', T(day)).value, model.costs.figures(null, T(day)).billedNotHere])).toEqual([['70', '0'], ['80', '0'], ['0', '80']]);
    credited('C', [{ bill: 'B', quantity: 10, amount: 80 }], { date: T(-1) });
    expect(model.costs.figures(null, T()).billedNotHere).toBe('0');
  });

  it('rule 74: a reversed bill leaves what is expected', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -5);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 130 }], { date: T(-4) });
    billReversed('B', T(-2));
    expect(valueRows('R')).toEqual([
      [T(-5), 'price, expected', '100'], [T(-4), 'price, expected', '-100'], [T(-4), 'price', '130'], [T(-2), 'price, expected', '100'], [T(-2), 'price', '-130'],
    ]);
  });

  it('rule 74: an order is not confirmed on a day without a rate for its currency', () => {
    buy('P', [['DESK', 10, { price: 8 }]], { partner: 'HOLZ' });
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(1), buys: '0.8' }));
    expect(model.confirm('P')).toEqual(refusedBy(55));
    expect([model.order('P').status, model.costs.orderCosts({ order: 'P', line: 1 })]).toEqual(['draft', []]);
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(0), buys: '0.5' }));
    done(model.confirm('P'));
    get('R', 10);
    expect(worth('R')).toEqual(['160']);
  });

  it('rule 74: a Confirm that changes neither price nor quantity writes no cost row, and one of a service none at all', () => {
    bought('P', [['DESK', 10, { price: 10 }], ['ASSEMBLY', 2, { price: 60 }]]);
    reopen('P');
    confirm('P');
    expect(model.costs.orderCosts({ order: 'P', line: 1 })).toHaveLength(1);
    expect(model.costs.orderCosts({ order: 'P', line: 2 })).toEqual([]);
  });

  it('rule 74: settled outside makes the cost final, also at nothing', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -5);
    billed('O', [{ goods: ordered('P'), quantity: 4, amount: 0 }], { kind: 'settled outside', date: T(-1) });
    expect(worth('R')).toEqual(['60']);
    billed('O2', [{ goods: ordered('P'), quantity: 6, amount: 90 }], { kind: 'settled outside', date: T(-1) });
    expect(worth('R')).toEqual(['90']);
    expect(model.costs.figures(null, T())).toMatchObject({ receivedNotBilled: '0', settledOutside: '90' });
  });
});

describe('bought without an order', () => {
  it('rule 75: the unit cost is that of the unit of the line', () => {
    done(model.save({ id: 'R', type: 'receipt', reason: 'opening stock', to: 'MAIN', lines: [{ item: 'SCREW', unit: 'box', quantity: 3, unitCost: '3.33333' }] }));
    done(model.post('R'));
    expect(worth('R')).toEqual(['10']);
    expect(valueRows('R')).toEqual([[T(), 'price', '10']]);
  });

  it('rule 75: what is not billed stays expected at the unit cost', () => {
    received('R', [['DESK', 10, 100]], { date: T(-3) });
    billed('B', [{ goods: plain('R'), quantity: 6, amount: 660 }]);
    expect(worth('R')).toEqual(['1060']);
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('400');
  });

  it('rule 75: a cost is set for what is not billed only, and stays expected on an order line', () => {
    bought('P', [['DESK', 10, { price: null }]]);
    get('R', 10, -5);
    billed('B', [{ goods: ordered('P'), quantity: 4, amount: 100 }], { date: T(-4) });
    // The 6 without a cost come in at the average of the other 4.
    expect(worth('R')).toEqual(['250']);
    expect(missing()).toEqual(['DESK']);
    done(setCost('C', 'R', 30, { date: T(-2) }));
    expect(worth('R')).toEqual(['280']);
    expect(missing()).toEqual([]);
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('180');
    done(model.costs.reverse('C'));
    expect(worth('R')).toEqual(['250']);
  });

  it('rule 75: of a set cost, too, the whole is rounded before it is shared', () => {
    received('R', [['DESK', 6]], { date: T(-9) });
    done(setCost('C', 'R', '10.001', { date: T(-8) }));
    billed('B', [{ goods: plain('R'), quantity: 3, amount: 31.5 }], { date: T(-7) });
    // 60.01 for all six, so 30.01 for three.
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('30.01');
  });

  it('rule 75: a set cost holds again when a Confirm takes the price away', () => {
    bought('P', [['DESK', 10, { price: null }]]);
    get('R', 10, -5);
    done(setCost('C', 'R', 30, { date: T(-4) }));
    const confirmAt = (price: number | null) => {
      reopen('P');
      done(setLine('P', 1, { price }));
      confirm('P');
      return worth('R');
    };
    expect([confirmAt(40), confirmAt(null)]).toEqual([['400'], ['300']]);
  });

  it('rule 75: a cost that was typed wrong gives way to the one set, and is back when that is reversed', () => {
    received('R', [['DESK', 10, 100]], { date: T(-5) });
    done(setCost('C', 'R', '10.005', { date: T(-3) }));
    expect(worth('R')).toEqual(['100.05']);
    done(model.costs.reverse('C', { date: T(-1) }));
    expect([T(-5), T(-3), T(-1)].map((day) => worth('R', day)[0])).toEqual(['1000', '100.05', '1000']);
  });

  it('rule 75: of several costs the latest date holds, and of one day the one posted last', () => {
    received('R', [['DESK', 10]], { date: T(-9) });
    done(setCost('C1', 'R', 30, { date: T(-4) }));
    done(setCost('C2', 'R', 20, { date: T(-6) }));
    expect([T(-6), T(-4)].map((day) => worth('R', day)[0])).toEqual(['200', '300']);
    done(setCost('C3', 'R', 40, { date: T(-4) }));
    expect(worth('R')).toEqual(['400']);
    done(model.costs.reverse('C3', { date: T(-2) }));
    expect([T(-3), T(-2)].map((day) => worth('R', day)[0])).toEqual(['400', '300']);
  });

  it('rules 74 and 75: a bill is not here on the days between the reversal of its receipt and its own', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 100 }], { date: T(-8) });
    billReversed('B', T(-2));
    done(model.reverse('R', 'R back', { date: T(-4) }));
    expect([-5, -4, -3, -2].map((day) => model.costs.figures(null, T(day)).billedNotHere)).toEqual(['0', '100', '100', '0']);
  });

  it('rules 73 and 75: a bill that is dated before the receipt of a plain line is not here until then', () => {
    received('R', [['DESK', 10, 10]], { date: T(-3) });
    billed('B', [{ goods: plain('R'), quantity: 6, amount: 66 }], { date: T(-5) });
    expect([-6, -5, -4, -3].map((day) => model.costs.figures(null, T(day))).map((all) => [all.billedNotHere, all.end])).toEqual([['0', '0'], ['66', '0'], ['66', '0'], ['0', '106']]);
  });

  it.each(['before', 'after'])('rule 32: what is typed on a reopened order costs nothing, with the costs installed %s', (when) => {
    begin(when === 'before');
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10);
    reopen('P');
    done(setLine('P', 1, { price: 20, quantity: 12 }));
    done(model.closeOrder('P'));
    if (when === 'after') model.costs.install();
    expect(worth('R')).toEqual(['100']);
  });

  it('rule 75: where no cost can be set', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -5);
    done(sendBack('R', [[1, 2]], { id: 'S', date: T(-4) }));
    sold('A', [['DESK', 3]]);
    done(deliver([['A', 1, 3]], { id: 'D', date: T(-4) }));
    done(sendBack('D', [[1, 1]], { id: 'E', date: T(-3) }));
    for (const id of ['R', 'S', 'D', 'E']) expect(setCost(`on ${id}`, id, 5)).toEqual(refusedBy(75));
    received('M', [['DESK', 10, 1]]);
    expect(setCost('below zero', 'M', -1)).toEqual(refusedBy(75));
    expect(setCost('tomorrow', 'M', 1, { date: T(1) })).toEqual(refusedBy(86));
    done(model.reverse('M', 'M back'));
    expect(setCost('reversed', 'M', 1)).toEqual(refusedBy(75));
  });
  it('rule 75: a cost that was set before the goods went holds again from the day on which the return is reversed, and is itself reversed also while they are away', () => {
    received('S', [['DESK', 10, 5]], { date: T(-9) });
    bought('P', [['DESK', 10, { price: null }]]);
    done(receive([['P', 1, 10]], { id: 'R', date: T(-8) }));
    done(setCost('E', 'R', 50, { date: T(-8) }));
    issued('I', [['DESK', 4]], { date: T(-6) });
    done(sendBack('R', [[1, 10]], { id: 'back', date: T(-4) }));
    done(model.reverseDocument('back', 'here again', { date: T(-1) }));
    // 550 - 4 × 27.50; without the 10 of 50.00 6 × 5.00 are left.
    expect([-5, -4, -2, -1].map((day) => left('DESK', T(day)))).toEqual([stock(16, 440), stock(6, 30), stock(6, 30), stock(16, 440)]);
    done(sendBack('R', [[1, 10]], { id: 'gone' }));
    expect(setCost('F', 'R', 40)).toEqual(refusedBy(75));
    done(model.costs.reverse('E'));
    expect(left()).toEqual(stock(6, 30));
  });
  it('rule 75: a cost is posted late for the days before the goods went, also when the receipt itself was reversed, and its answer names the last of them', () => {
    received('S', [['DESK', 10, 5]], { date: T(-9) });
    received('R', [['DESK', 10]], { date: T(-8) });
    done(model.reverse('R', 'R reversed', { date: T(-4) }));
    expect(setCost('A', 'R', 50, { date: T(-4) })).toMatchObject({ rule: 75, says: expect.stringContaining(T(-4)) });
    expect(setCost('B', 'R', 50, { date: T(-6) })).toEqual({ ok: true, setUntil: [{ document: 'R', line: 1, day: T(-5) }] });
    // Until the entry the 10 count at the average without them.
    expect([-7, -6, -5, -4, 0].map((day) => left('DESK', T(day)).value)).toEqual(['100', '550', '550', '50', '50']);
    done(model.costs.reverse('B', { date: T(-5) }));
    expect([-6, -5, -4].map((day) => left('DESK', T(day)).value)).toEqual(['550', '100', '50']);
    // Dated before the goods came, and with a later set cost that takes over on a day before they went: the day is the same.
    expect(setCost('C', 'R', 20, { date: T(-7) })).toEqual({ ok: true, setUntil: [{ document: 'R', line: 1, day: T(-5) }] });
    expect(setCost('D', 'R', 50, { date: T(-12) })).toEqual({ ok: true, setUntil: [{ document: 'R', line: 1, day: T(-5) }] });
    expect([-8, -7, -5, -4].map((day) => left('DESK', T(day)).value)).toEqual(['550', '250', '250', '50']);
  });
  it('rules 75 and 76: the shares that freight took by value while a set cost held stay when the goods go back', () => {
    bought('P', [['DESK', 10, { price: null }]]);
    done(receive([['P', 1, 10]], { id: 'R', date: T(-10) }));
    received('S', [['SCREW', 10, 10]], { date: T(-10) });
    done(setCost('E', 'R', 50, { date: T(-10) }));
    done(addCost('F', ['R', 'S'], { amount: '60', date: T(-10) }));
    done(sendBack('R', [[1, 10]], { id: 'back', date: T(-5) }));
    expect([left('SCREW'), left('DESK')]).toEqual([stock(10, 110), stock(0, 0)]);
  });
  it('rule 75: of an entry with several lines only those that keep nothing any more are named, and one of them is enough to refuse it', () => {
    received('S', [['DESK', 10], ['SCREW', 10]], { date: T(-8) });
    bought('P', [['DESK', 10, { price: null }], ['SCREW', 10, { price: null }]]);
    done(receive([['P', 1, 10], ['P', 2, 10]], { id: 'R', date: T(-8) }));
    done(sendBack('R', [[1, 10]], { id: 'back', date: T(-5) }));
    const both = (id: string, day: number) => model.costs.post({ id, kind: 'set cost', date: T(day), lines: [{ document: 'R', line: 2, cost: '3' }, { document: 'R', line: 1, cost: '5' }] });
    expect(both('A', -5)).toEqual(refusedBy(75));
    expect(model.costs.entries()).toEqual([]);
    expect(both('B', -6)).toEqual({ ok: true, setUntil: [{ document: 'R', line: 1, day: T(-6) }] });
    expect([worth('R', T(-6)), worth('R')]).toEqual([['50', '30'], ['0', '30']]);
  });
  it('rule 75: goods that went, came back and went again count until they went the last time, and those that went on the day they came never', () => {
    received('S', [['DESK', 10, 5]], { date: T(-9) });
    bought('P', [['DESK', 20, { price: null }]]);
    done(receive([['P', 1, 10]], { id: 'R', date: T(-8) }));
    done(sendBack('R', [[1, 10]], { id: 'once', date: T(-6) }));
    done(model.reverseDocument('once', 'here again', { date: T(-4) }));
    done(sendBack('R', [[1, 10]], { id: 'twice', date: T(-2) }));
    // Dated on a day on which there are none: it holds on the days on which there are some again.
    expect(setCost('A', 'R', 50, { date: T(-5) })).toEqual({ ok: true, setUntil: [{ document: 'R', line: 1, day: T(-3) }] });
    expect([-7, -6, -5, -4, -3, -2].map((day) => left('DESK', T(day)).value)).toEqual(['100', '50', '50', '550', '550', '50']);
    done(receive([['P', 1, 10]], { id: 'Q', date: T(-3) }));
    done(sendBack('Q', [[1, 10]], { id: 'at once', date: T(-3) }));
    for (const day of [-7, -3, 0]) expect(setCost('B', 'Q', 50, { date: T(day) }), String(day)).toMatchObject({ rule: 75, says: expect.stringContaining(T(-3)) });
  });
  it('rule 75: a cost is set for what a line keeps when the entry is posted, whatever the date of the entry', () => {
    received('S', [['DESK', 10, 5]], { date: T(-9) });
    bought('P', [['DESK', 10, { price: null }]]);
    expect(receive([['P', 1, 10]], { id: 'R', date: T(-8) })).toEqual(OK);
    expect(setCost('before', 'R', 50, { date: T(-8) })).toEqual(OK);
    expect(sendBack('R', [[1, 6]], { id: 'some', date: T(-6) })).toEqual(OK);
    expect(setCost('of the rest', 'R', 40, { date: T(-6) })).toEqual(OK);
    expect(sendBack('R', [[1, 4]], { id: 'all', date: T(-4) })).toEqual(OK);
    expect(setCost('late', 'R', 30, { date: T(-4) })).toEqual(refusedBy(75));
    expect(model.reverseDocument('all', 'here again', { date: T(-2) })).toEqual(OK);
    // What was set before the goods went stays, and holds again from the day of the reversal: 50 + 4 × 40.
    expect([-8, -6, -4, -3, -2].map((day) => left('DESK', T(day)).value)).toEqual(['550', '210', '50', '50', '210']);
  });
});

describe('costs missing', () => {
  it('rule 78: what was found is listed when there was no average, not when it rounds to nothing', () => {
    received('R', [['SCREW', 100, '0.004']], { date: T(-3) });
    done(countOf('SCREW', 101));
    done(countOf('DESK', 1));
    expect(model.ledger().slice(1).map(({ document }) => worth(document))).toEqual([['0'], ['0']]);
    expect(missing()).toEqual(['DESK']);
  });
});

describe('added cost', () => {
  it('rule 76: by value over goods that cost nothing is by quantity', () => {
    received('R', [['DESK', 10], ['SCREW', 30]], { date: T(-3) });
    done(addCost('F', [['R', 1], ['R', 2]], { spread: 'by value', amount: 100 }));
    expect(valueRows('R')).toEqual([[T(), 'added', '25'], [T(), 'added', '75']]);
  });

  it('rule 76: it is spread by what the lines keep, and stays when some goes back', () => {
    bought('P', [['DESK', 20, { price: 10 }]]);
    get('R1', 10, -5);
    get('R2', 5, -5);
    done(sendBack('R1', [[1, 5]], { date: T(-4) }));
    done(addCost('F', ['R1', 'R2'], { spread: 'by quantity', amount: 100, date: T(-3) }));
    expect(left()).toEqual(stock(10, 200));
    done(sendBack('R2', [[1, 4]], { date: T(-2) }));
    // The 4 come in at the average without them, 150 ÷ 6, and leave at it: their line keeps all of its 50.
    expect(left()).toEqual(stock(6, 160));
  });

  it('rule 76: the amount of a bill line comes with the tax that is a cost, at the rate of the bill', () => {
    costTax();
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(-9), buys: '0.8' }));
    received('R', [['DESK', 10, 10]], { date: T(-3) });
    done(model.money.saveBill({ id: 'B', side: 'purchase', kind: 'bill', partner: 'HOLZ', number: '1', paper: 55, lines: [{ category: 'Freight', price: 50, taxRate: 'DUTY' }] }));
    done(model.money.postBill('B'));
    done(addCost('F', ['R'], { bill: { bill: 'B', line: 1 } }));
    // 50 ÷ 0.8 and 5 ÷ 0.8.
    expect(valueRows('R').at(-1)).toEqual([T(), 'added', '68.75']);
  });

  it('rule 76: a bill line is used once, and is not credited meanwhile', () => {
    received('R', [['DESK', 10, 10]], { date: T(-3) });
    billed('B', [{ category: 'Freight', amount: 50 }]);
    const fromBill = { bill: { bill: 'B', line: 1 } };
    done(addCost('F1', ['R'], fromBill));
    expect(addCost('F2', ['R'], fromBill)).toEqual(refusedBy(76));
    expect(credit('C', [{ bill: 'B', amount: 10 }])).toEqual(refusedBy(76));
    done(model.costs.reverse('F1'));
    expect(worth('R')).toEqual(['100']);
    done(addCost('F2', ['R'], fromBill));
    done(model.costs.reverse('F2'));
    credited('C', [{ bill: 'B', amount: 10 }]);
    billReversed('C');
    billReversed('B');
    expect(addCost('F3', ['R'], fromBill)).toEqual(refusedBy(76));
  });

  it('rule 76: neither the credit nor the reversal of a bill is dated before the reversal of the cost entry that named it', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    billed('B', [{ category: 'Freight', amount: 50 }], { date: T(-8) });
    done(addCost('F', ['R'], { bill: { bill: 'B', line: 1 }, date: T(-7) }));
    done(model.costs.reverse('F', { date: T(-3) }));
    expect(credit('C1', [{ bill: 'B', amount: 10 }], { date: T(-4) })).toEqual(refusedBy(76));
    expect(model.money.reverseBill('B', 'B back', { date: T(-4) })).toEqual(refusedBy(76));
    credited('C2', [{ bill: 'B', amount: 10 }], { date: T(-3) });
    billReversed('C2', T(-3));
    billReversed('B', T(-3));
  });

  it('rule 76: a credit is not reversed while a cost entry names the line it credits, nor dated before the reversal of that entry', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    billed('B', [{ category: 'Freight', amount: 50 }], { date: T(-8) });
    credited('C', [{ bill: 'B', amount: 10 }], { date: T(-8) });
    done(addCost('F', ['R'], { bill: { bill: 'B', line: 1 }, date: T(-7) }));
    expect(worth('R')).toEqual(['140']);
    expect(model.money.reverseBill('C', 'C back')).toEqual(refusedBy(76));
    done(model.costs.reverse('F', { date: T(-3) }));
    expect(model.money.reverseBill('C', 'C back', { date: T(-4) })).toEqual(refusedBy(76));
    billReversed('C', T(-3));
    done(addCost('F2', ['R'], { bill: { bill: 'B', line: 1 }, date: T(-3) }));
    expect(worth('R')).toEqual(['150']);
  });

  it('rule 76: a bill line for a service can be named, one for goods cannot', () => {
    bought('P', [['DESK', 10, { price: 10 }], ['ASSEMBLY', 1, { price: 60 }]]);
    get('R', 10, -3);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 100 }, { goods: ordered('P', 2), quantity: 1, amount: 60 }], { date: T(-2) });
    expect(addCost('F1', ['R'], { bill: { bill: 'B', line: 1 } })).toEqual(refusedBy(76));
    done(addCost('F2', ['R'], { bill: { bill: 'B', line: 2 } }));
    expect(worth('R')).toEqual(['160']);
  });

  it('rule 76: a bill line that is credited in full has nothing to add', () => {
    received('R', [['DESK', 10, 10]], { date: T(-5) });
    billed('B', [{ category: 'Freight', amount: 50 }], { date: T(-3) });
    credited('C', [{ bill: 'B', amount: 50 }], { date: T(-2) });
    expect(addCost('F', ['R'], { bill: { bill: 'B', line: 1 } })).toEqual(refusedBy(76));
  });

  it('rule 76: a cost entry is not dated before the bill whose line it names', () => {
    received('R', [['DESK', 10, 10]], { date: T(-5) });
    billed('B', [{ category: 'Freight', amount: 50 }], { date: T(-3) });
    expect(addCost('F', ['R'], { bill: { bill: 'B', line: 1 }, date: T(-4) })).toEqual(refusedBy(76));
    done(addCost('F', ['R'], { bill: { bill: 'B', line: 1 }, date: T(-3) }));
  });

  it('rule 76: it is put back when the return that emptied its line is reversed', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -9);
    done(addCost('F', ['R'], { amount: 30, date: T(-8) }));
    done(sendBack('R', [[1, 10]], { id: 'S', date: T(-6) }));
    expect(model.costs.addedToGone()).toEqual(['F']);
    done(model.reverseDocument('S', 'S back', { date: T(-4) }));
    expect(model.costs.addedToGone()).toEqual([]);
    expect([T(-7), T(-5), T(-4)].map((day) => left('DESK', day))).toEqual([stock(10, 130), stock(0, 0), stock(10, 130)]);
    const addedIn = (from: number, to: number) => model.costs.figures(T(from), T(to)).changes['added cost'];
    expect([addedIn(-9, -7), addedIn(-6, -5), addedIn(-4, 0)]).toEqual(['30', '-30', '30']);
  });

  it('rule 76: what cannot be named, and what is no amount', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R1', 5);
    get('R2', 5);
    done(sendBack('R1', [[1, 5]], { id: 'S' }));
    done(countOf('DESK', 6));
    const count = model.ledger().at(-1)!.document;
    for (const id of ['R1', 'S', count]) expect(addCost(`on ${id}`, [id], { amount: 10 })).toEqual(refusedBy(76));
    for (const amount of [0, -5, '0.001']) expect(addCost(`of ${amount}`, ['R2'], { amount })).toEqual(refusedBy(76));
    expect(addCost('tomorrow', ['R2'], { amount: 1, date: T(1) })).toEqual(refusedBy(86));
    expect(addCost('none', [], { amount: 1 })).toEqual(refusedBy('document'));
  });

  it('rule 76: it is gone from the day on which the receipt is reversed', () => {
    received('R', [['DESK', 10, 10]], { date: T(-5) });
    received('O', [['DESK', 10, 20]], { date: T(-5) });
    done(addCost('F', ['R'], { amount: 30, date: T(-4) }));
    done(model.reverse('R', 'R back', { date: T(-2) }));
    expect(left('DESK', T(-3))).toEqual(stock(20, 330));
    expect(left()).toEqual(stock(10, 200));
    expect(model.costs.addedToGone()).toEqual(['F']);
  });

  it('a cost entry is reversed once, not before its date, and not in closed accounts', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    done(addCost('F', ['R'], { amount: 30, date: T(-4) }));
    expect(model.costs.reverse('F', { date: T(-5) })).toEqual(refusedBy(18));
    closeThrough(-3);
    expect(model.costs.reverse('F', { date: T(-3) })).toEqual(refusedBy(86));
    done(model.costs.reverse('F'));
    expect(model.costs.reverse('F')).toEqual(refusedBy(8));
  });
});

describe('the average', () => {
  it('rule 78: with nothing there, what is found costs what the goods last did, and is missing when that was never known', () => {
    received('R', [['DESK', 2, 5]], { date: T(-5) });
    issued('I', [['DESK', 2]], { date: T(-4) });
    done(countOf('DESK', 1));
    expect(left()).toEqual(stock(1, 5));
    expect(missing()).toEqual([]);
    done(countOf('SCREW', 3));
    expect(left('SCREW')).toEqual(stock(3, 0));
    expect(missing()).toEqual(['SCREW']);
  });

  it('rule 78: a receipt without a cost does not change the average of its day', () => {
    received('R1', [['DESK', 3, '3.33333']]);
    received('R2', [['DESK', 1]]);
    done(countOf('DESK', 5));
    // 10.00 over 3, for each of the two by itself.
    expect(worth('R2')).toEqual(['3.33']);
    expect(left()).toEqual(stock(5, 16.66));
  });

  it('rule 78: brought back without a unit cost is at the average, with one it has that cost', () => {
    received('R', [['DESK', 10, 10]], { date: T(-3) });
    received('S1', [['DESK', 1]], { reason: 'brought back' });
    received('S2', [['DESK', 1, 4]], { reason: 'returned by customer', partner: undefined });
    // S1 comes in at (100 + 4) ÷ 11.
    expect([worth('S1'), worth('S2')]).toEqual([['9.45'], ['4']]);
    expect(missing()).toEqual([]);
  });

  it('rule 79: an issue reversed later comes in at what it had left at, on its own day at the average', () => {
    received('R1', [['DESK', 10, 10]], { date: T(-9) });
    issued('I', [['DESK', 4]], { date: T(-8) });
    received('R2', [['DESK', 6, 20]], { date: T(-7) });
    done(model.reverse('I', 'I back', { date: T(-5) }));
    expect(worth('I back')).toEqual(['40']);
    // On T-7 there were 12 worth 180.
    issued('J', [['DESK', 2]], { date: T(-4) });
    done(model.reverse('J', 'J back', { date: T(-4) }));
    expect(left()).toEqual(stock(16, 220));
    expect(worth('J back')).toEqual(['27.5']);
  });

  it('rule 79: what came back follows when the goods turn out to have cost something else', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -9);
    sold('A', [['DESK', 3]]);
    done(deliver([['A', 1, 3]], { id: 'D', date: T(-8) }));
    done(sendBack('D', [[1, 1]], { id: 'E', date: T(-7) }));
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 150 }], { date: T(-9) });
    expect([worth('D'), worth('E')]).toEqual([['-45'], ['15']]);
    expect(left()).toEqual(stock(8, 120));
  });

  /** Three leave at 10.00. */
  const threeLeft = () => {
    received('R', [['DESK', 3, '3.33333']], { date: T(-9) });
    sold('A', [['DESK', 3]]);
    done(deliver([['A', 1, 3]], { id: 'D', date: T(-8) }));
  };
  const back = (id: string, quantity: number, day: number) => done(sendBack('D', [[1, quantity]], { id, date: T(day) }));

  it('rule 79: what comes back in parts takes its shares by date', () => {
    threeLeft();
    back('E1', 1, -5);
    back('E2', 1, -7);
    expect([worth('E1'), worth('E2')]).toEqual([['3.34'], ['3.33']]);
  });

  it('rule 79: what came back on the day itself comes off first', () => {
    threeLeft();
    back('E1', 1, -8);
    back('E2', 1, -5);
    back('E3', 1, -5);
    expect([worth('D'), worth('E1'), worth('E2'), worth('E3')]).toEqual([['-10'], ['3.33'], ['3.34'], ['3.33']]);
    expect(left()).toEqual(stock(3, 10));
  });

  it('rule 79: nothing is left to share when the day itself took more than there was', () => {
    received('R', [['SCREW', 6, '0.005']], { date: T(-9) });
    sold('A', [['SCREW', 6]]);
    done(deliver([['A', 1, 6]], { id: 'D', date: T(-8) }));
    // Each at 0.005, which is 0.01. The delivery takes six of eleven, worth 0.08.
    for (const id of ['E1', 'E2', 'E3', 'E4', 'E5']) back(id, 1, -8);
    back('E6', 1, -7);
    expect([worth('D'), worth('E5'), worth('E6')]).toEqual([['-0.04'], ['0.01'], ['0']]);
  });

  it('rule 78: a return that is reversed comes in at the average of its day', () => {
    received('R1', [['DESK', 10, 100]], { date: T(-9) });
    sold('A', [['DESK', 5]]);
    done(deliver([['A', 1, 5]], { id: 'D', date: T(-8) }));
    received('R2', [['DESK', 5, 200]], { date: T(-7) });
    back('E', 5, -6);
    expect([worth('E'), left()]).toEqual([['500'], stock(15, 2000)]);
    done(model.reverseDocument('E', 'E back', { date: T(-4) }));
    expect([worth('E', T(-5)), worth('E'), worth('E back')]).toEqual([['500'], ['750'], ['-750']]);
    expect([left('DESK', T(-5)), left()]).toEqual([stock(15, 2000), stock(10, 1500)]);
  });

  it('rule 79: a return that is reversed gives its share back', () => {
    received('R', [['DESK', 3, '3.33333']], { date: T(-9) });
    sold('A', [['DESK', 3]]);
    done(deliver([['A', 1, 3]], { id: 'D', date: T(-8) }));
    done(sendBack('D', [[1, 2]], { id: 'E1', date: T(-7) }));
    expect(worth('E1')).toEqual(['6.67']);
    done(model.reverseDocument('E1', 'E1 back', { date: T(-6) }));
    done(sendBack('D', [[1, 3]], { id: 'E2', date: T(-5) }));
    expect(worth('E2')).toEqual(['10']);
    expect(left()).toEqual(stock(3, 10));
  });

  it('rule 81: a day closed for stock only still changes by a bill dated in it, and one closed for accounts does not', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -9);
    done(model.close(T(-4)));
    billed('B1', [{ goods: ordered('P'), quantity: 5, amount: 60 }], { date: T(-6) });
    expect(left('DESK', T(-6))).toEqual(stock(10, 110));
    closeThrough(-4);
    const before = costBooksOf(model);
    billed('B2', [{ goods: ordered('P'), quantity: 5, amount: 80 }], { date: T(-3) });
    expect(changedWhenClosed(before, costBooksOf(model))).toEqual([]);
    expect([left('DESK', T(-4)), left()]).toEqual([stock(10, 110), stock(10, 140)]);
  });
});

describe('returns by day, as stage 3 changes rules 38 and 40', () => {
  const returned = () => {
    received('R', [['DESK', 9, 10]], { date: T(-9) });
    sold('A', [['DESK', 4]]);
    done(deliver([['A', 1, 4]], { id: 'D', date: T(-8) }));
    done(sendBack('D', [[1, 3]], { id: 'E', date: T(-6) }));
    done(model.reverseDocument('E', 'E back', { date: T(-3) }));
  };

  it('rule 38: goods do not come back on a day on which they were back already', () => {
    returned();
    // From T-6 to T-4 three of the four were back.
    expect(sendBack('D', [[1, 2]], { date: T(-7) })).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 2]], { date: T(-4) })).toEqual(refusedBy(38));
    done(sendBack('D', [[1, 1]], { date: T(-7) }));
    done(sendBack('D', [[1, 3]], { date: T(-3) }));
  });

  it('rule 40: a delivery is not reversed as of a day on which some of it was still back', () => {
    returned();
    expect(model.reverseDocument('D', 'X', { date: T(-5) })).toEqual(refusedBy(40));
    done(model.reverseDocument('D', 'X', { date: T(-3) }));
    expect(left()).toEqual(stock(9, 90));
  });

  it('without costs only the state of now counts', () => {
    using(startMoney(), () => {
      returned();
      done(sendBack('D', [[1, 2]], { date: T(-4) }));
    });
  });
});

describe('margins', () => {
  it('rule 82: a service costs nothing, and a customer in another currency pays the rate of the bill', () => {
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(-9), buys: '0.8' }));
    done(model.saveCustomer({ code: 'WEST', currency: 'EUR' }));
    received('R', [['DESK', 10, 100]], { date: T(-3) });
    sold('A', [['DESK', 2, { price: 120 }], ['ASSEMBLY', 1, { price: 40 }]], { partner: 'WEST' });
    done(deliver([['A', 1, 2], ['A', 2, 1]]));
    billed('B', [{ goods: ordered('A'), quantity: 2, amount: 240 }, { goods: ordered('A', 2), quantity: 1, amount: 40 }], { side: 'sales', partner: 'WEST', currency: 'EUR' });
    expect(model.costs.margins()).toMatchObject([{ amount: '300', cost: '200', margin: '100' }, { item: 'ASSEMBLY', amount: '50', cost: '0', margin: '50' }]);
  });

  it('rule 82: a delivery that was reversed does not count', () => {
    received('R1', [['DESK', 4, 100]], { date: T(-9) });
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]], { id: 'D1', date: T(-8) }));
    done(model.reverseDocument('D1', 'D1 back', { date: T(-7) }));
    received('R2', [['DESK', 4, 110]], { date: T(-6) });
    done(deliver([['A', 1, 4]], { id: 'D2', date: T(-5) }));
    billed('B', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales' });
    expect(model.costs.margins()).toMatchObject([{ cost: '420', margin: '300' }]);
  });

  it('rule 82: what came back is taken off, unless all of it did', () => {
    received('R1', [['DESK', 4, 100]], { date: T(-9) });
    sold('A', [['DESK', 8, { price: 180 }]]);
    done(deliver([['A', 1, 4]], { id: 'D1', date: T(-8) }));
    received('R2', [['DESK', 4, 150]], { date: T(-7) });
    done(deliver([['A', 1, 4]], { id: 'D2', date: T(-6) }));
    billed('B', [{ goods: ordered('A'), quantity: 7, amount: 1260 }], { side: 'sales' });
    expect(model.costs.margins()).toMatchObject([{ cost: '875' }]);
    done(sendBack('D2', [[1, 1]]));
    // 1,000 less 150, for seven.
    expect(model.costs.margins()).toMatchObject([{ cost: '850', margin: '410' }]);
    done(sendBack('D1', [[1, 4]]));
    done(sendBack('D2', [[1, 3]]));
    expect(model.costs.margins()).toMatchObject([{ cost: '875' }]);
  });

  it('rule 82: a bill that is reversed keeps its margin, and its reversal has it as minus', () => {
    received('R', [['DESK', 4, 100]], { date: T(-9) });
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]], { id: 'D', date: T(-8) }));
    billed('B', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales', date: T(-7) });
    done(sendBack('D', [[1, 1]], { date: T(-6) }));
    credited('C', [{ bill: 'B', quantity: 1 }], { side: 'sales', date: T(-6) });
    billReversed('C', T(-5));
    billReversed('B', T(-4));
    expect(model.costs.margins()!.map(({ bill, date, quantity, amount, cost, margin }) => [bill, date, quantity, amount, cost, margin])).toEqual([
      ['B', T(-7), '4', '720', '400', '320'], ['C', T(-6), '-1', '-180', '-100', '-80'],
      ['C reversed', T(-5), '1', '180', '100', '80'], ['B reversed', T(-4), '-4', '-720', '-400', '-320'],
    ]);
  });
});

describe('the month and the journal', () => {
  it('rule 89: what came in at the average for want of a cost is received and not billed too', () => {
    bought('P', [['DESK', 10, { price: 7 }]]);
    bought('Q', [['DESK', 4, { price: null }]]);
    get('R1', 10, -9);
    get('R2', 4, -9, 'Q');
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('98');
  });

  it('rule 89: a delivery and a bill count until the day on which they are reversed', () => {
    received('R', [['DESK', 10, 7]], { date: T(-8) });
    sold('S', [['DESK', 4, { price: 20 }]]);
    done(deliver([['S', 1, 4]], { id: 'D', date: T(-5) }));
    billed('B', [{ goods: ordered('S'), quantity: 4, amount: 80 }], { side: 'sales', date: T(-4) });
    billReversed('B', T(-3));
    done(model.reverseDocument('D', 'D back', { date: T(-1) }));
    expect([-6, -5, -4, -3, -2, -1, 0].map((n) => model.costs.figures(null, T(n)).deliveredNotBilledAtCost)).toEqual(['0', '28', '0', '28', '28', '0', '0']);
  });

  it('rule 88: a reopening waits for nothing and stores nothing', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    done(model.close(T(-5)));
    expect(model.closeAccounts(T(-5))).toEqual(refusedBy(88));
    expect(model.costs.notValued()).toEqual(['DESK']);
    model.costs.run();
    done(model.closeAccounts(T(-5)));
    received('R2', [['DESK', 10, 10]], { date: T(-3) });
    done(model.close(T(-1)));
    // What is dated after the day that is closed is not waited for.
    expect([model.costs.notValued(), model.costs.notValued(T(-4))]).toEqual([['DESK'], []]);
    done(model.closeAccounts(T(-4)));
    expect(model.closeAccounts(T(-3))).toEqual(refusedBy(88));
    done(model.closeAccounts(T(-7)));
    expect(model.costs.closings()).toHaveLength(2);
  });

  it('rule 88: an item waits for every posting that touches it, from its own date on', () => {
    /** The first day through which the accounts cannot be closed before the next run. */
    const waitsFrom = () => {
      const day = Array.from({ length: 21 }, (_, n) => n - 20).find((n) => model.costs.notValued(T(n)).length > 0);
      model.costs.run();
      return day;
    };
    bought('P', [['DESK', 10, { price: 8 }]]);
    get('R', 10, -10);
    billed('F', [{ category: 'Freight', amount: 5 }], { date: T(-10) });
    expect([waitsFrom(), waitsFrom()]).toEqual([-10, undefined]);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 80 }], { date: T(-9) });
    expect(waitsFrom()).toBe(-9);
    credited('C', [{ bill: 'B', amount: 10 }], { date: T(-8) });
    expect(waitsFrom()).toBe(-8);
    billReversed('C', T(-7));
    expect(waitsFrom()).toBe(-7);
    done(addCost('E', ['R'], { bill: { bill: 'F', line: 1 }, date: T(-6) }));
    expect(waitsFrom()).toBe(-6);
    done(model.costs.reverse('E', { date: T(-5) }));
    expect(waitsFrom()).toBe(-5);
    reopen('P');
    done(setLine('P', 1, { price: 9 }));
    confirm('P');
    expect(waitsFrom()).toBe(0);
  });

  it('rule 88: an item waits while the rate of an order from before the costs is missing, however often the job runs', () => {
    begin(false);
    bought('P', [['DESK', 10, { price: 8 }]], { partner: 'HOLZ' });
    get('R', 10);
    model.costs.install();
    model.costs.run();
    expect([model.costs.notValued(), missing(), worth('R')]).toEqual([['DESK'], ['DESK'], ['0']]);
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(1), buys: '0.8' }));
    model.costs.run();
    expect([model.costs.notValued(), missing(), worth('R')]).toEqual([[], [], ['100']]);
    // Another posting that touches it.
    issued('I', [['DESK', 1]]);
    expect(model.costs.notValued()).toEqual(['DESK']);
  });

  it('rule 89: a month starts with what the one before ended with, and every cause has its place', () => {
    received('R', [['DESK', 20, 10]], { date: T(-20), reason: 'opening stock', partner: undefined });
    received('M', [['DESK', 10, 13]], { date: T(-19), reason: 'made', partner: undefined });
    closeThrough(-15);
    issued('U', [['DESK', 10]], { reason: 'used in making', date: T(-10) });
    issued('S', [['DESK', 5]], { reason: 'returned to supplier', date: T(-9) });
    issued('O', [['DESK', 2]], { reason: 'other', date: T(-9) });
    done(addCost('F', ['R'], { amount: 26, date: T(-8) }));
    closeThrough(-1);
    const [first, second] = model.costs.closings();
    // The freight counts for all 30 that were there on T-19: 356 for them, of which 10, 5 and 2 leave.
    expect(first.changes).toEqual({ 'opening stock': '200', production: '130' });
    expect(second.changes).toEqual({ production: '-118.67', 'sent back to suppliers': '-59.33', other: '-23.73', 'added cost': '26' });
    expect(brokenMonth(second, first)).toEqual([]);
    const journals = model.costs.export();
    if (!Array.isArray(journals)) throw new Error('refused');
    expect(journals.map(outOfBalance)).toEqual(['0', '0']);
    expect(journals[1].lines).toEqual({
      stock: '-175.73', production: '118.67',
      'cost of goods: other, and costs added without a bill': '-2.27', 'cost of goods: sent back and reversed': '59.33',
    });
  });

  it('rule 91: what goes back at another cost than it came in at, and a credit at another rate, have lines of their own', () => {
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(-9), buys: '0.8' }));
    done(model.money.saveExchangeRate({ currency: 'EUR', from: T(-5), buys: '1' }));
    received('O', [['DESK', 10, 200]], { date: T(-9), reason: 'opening stock', partner: undefined });
    bought('P', [['DESK', 10, { price: 80 }]], { partner: 'HOLZ' });
    get('R', 10, -8);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 800 }], { currency: 'EUR', date: T(-8) });
    // 3,000 over 20: five of them leave at 150 and had cost 100.
    done(sendBack('R', [[1, 5]], { date: T(-7) }));
    credited('C', [{ bill: 'B', quantity: 5, amount: 400 }], { currency: 'EUR', date: T(-4) });
    closeThrough(-1);
    const journals = model.costs.export();
    if (!Array.isArray(journals)) throw new Error('refused');
    // Without them the five come in at (2,000 + 500) ÷ 15 and leave at it; the credit was booked with 400 and takes 500 off the cost.
    expect(left()).toEqual(stock(15, 2500));
    expect(journals[0].lines).toEqual({ stock: '2500', 'opening stock': '-2000', 'cost of goods': '-600', "cost of goods: exchange rate of a credit and its bill's": '100' });
  });

  it('rule 91: what was settled outside goes to the account of opening stock', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -9);
    billed('O', [{ goods: ordered('P'), quantity: 4, amount: 44 }], { kind: 'settled outside', date: T(-8) });
    closeThrough(-1);
    expect(model.costs.export()).toMatchObject([{ lines: { stock: '104', 'received, not billed': '-60', 'opening stock': '-44' } }]);
  });

  it('rules 89 and 91: what was settled outside is taken before the credits that name it', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    get('R', 10, -9);
    billed('O', [{ goods: ordered('P'), quantity: 10, amount: 110 }], { kind: 'settled outside', date: T(-8) });
    done(sendBack('R', [[1, 4]], { date: T(-7) }));
    credited('C', [{ bill: 'O', quantity: 4, amount: 44 }], { date: T(-6) });
    expect(model.costs.figures(null, T()).settledOutside).toBe('110');
    closeThrough(-1);
    // The credit books the other 44 to cost of goods as minus.
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { stock: '66', 'opening stock': '-110', 'cost of goods': '44' } }]);
  });

  it('rules 74 and 91: a credit for all the goods, but not all the money', () => {
    bought('P', [['DESK', 10, { price: 100 }]]);
    get('R', 10, -9);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }], { date: T(-8) });
    done(sendBack('R', [[1, 10]], { date: T(-7) }));
    credited('C', [{ bill: 'B', quantity: 10, amount: 900 }], { date: T(-6) });
    expect(model.costs.creditedShort()).toEqual([{ bill: 'B', line: 1, amount: '100' }]);
    expect([left(), model.costs.figures(null, T()).billedNotHere]).toEqual([stock(0, 0), '0']);
    closeThrough(-1);
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { 'cost of goods: credited short': '100', 'cost of goods': '-100' } }]);
  });

  it('rule 74: a service is not listed as credited short', () => {
    bought('P', [['ASSEMBLY', 2, { price: 30 }]]);
    billed('B', [{ goods: ordered('P'), quantity: 2, amount: 60 }], { date: T(-3) });
    credited('C', [{ bill: 'B', quantity: 2, amount: 50 }], { date: T(-2) });
    expect(model.costs.creditedShort()).toEqual([]);
  });

  it('rules 87 and 91: a closing through a day in between has a second entry, and the later day is closed before any other', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    const exported = () => (model.costs.export() as Journal[]).map(({ through, date, lines }) => [through, date, lines.stock, lines['own use']]);
    closeThrough(-5);
    expect(exported()).toEqual([[T(-5), undefined, '100', undefined]]);
    done(model.closeAccounts(T(-7)));
    done(model.close(T(-7)));
    issued('I', [['DESK', 1]], { date: T(-6) });
    closeThrough(-6);
    // The journal of the later day has the 100 already, and was made before the issue.
    expect(exported()).toEqual([[T(-6), undefined, '90', '10'], [T(-6), T(-5), '-90', '-10']]);
    done(model.close(T(-4)));
    expect(model.closeAccounts(T(-4))).toMatchObject({ ok: false, rule: 87, says: expect.stringContaining(T(-5)) });
    done(model.closeAccounts(T(-5)));
    expect(exported()).toEqual([[T(-5), undefined, '-10', '10']]);
    done(model.closeAccounts(T(-4)));
    expect(exported()).toEqual([[T(-4), undefined, undefined, undefined]]);
  });

  it('rule 91: a later journal without rows is one too', () => {
    const exported = () => (model.costs.export() as Journal[]).map(({ through, date, lines }) => [through, date, lines.stock]);
    closeThrough(-5);
    expect(exported()).toEqual([[T(-5), undefined, undefined]]);
    received('R1', [['DESK', 10, 10]], { date: T(-4) });
    closeThrough(-3);
    expect(exported()).toEqual([[T(-3), undefined, '100']]);
    done(model.closeAccounts(T(-7)));
    done(model.close(T(-7)));
    received('R2', [['DESK', 1, 10]], { date: T(-6) });
    closeThrough(-6);
    expect(exported()).toEqual([[T(-6), undefined, '10'], [T(-6), T(-5), '-10']]);
  });

  it('rule 87: the earliest open day that had a journal is named', () => {
    for (const day of [-6, -5, -4]) closeThrough(day);
    expect(model.costs.export()).toHaveLength(3);
    done(model.closeAccounts(T(-7)));
    expect(model.closeAccounts(T(-4))).toMatchObject({ rule: 87, says: expect.stringContaining(T(-6)) });
    done(model.closeAccounts(T(-6)));
    expect(model.closeAccounts(T(-4))).toMatchObject({ rule: 87, says: expect.stringContaining(T(-5)) });
  });

  it('rule 87: a journal counts from the moment it is made until its export is taken back', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    closeThrough(-5);
    done(model.money.beginExport('E', T()));
    done(model.closeAccounts(T(-7)));
    done(model.close(T(-3)));
    const later = () => model.closeAccounts(T(-3));
    expect(later()).toEqual(refusedBy(87));
    done(model.money.finishExport());
    expect(later()).toEqual(refusedBy(87));
    done(model.money.beginToTakeBackExport('E'));
    expect(later()).toEqual(refusedBy(87));
    done(model.money.finishExport());
    done(later());
  });

  it('rules 90 and 91: an export that is taken back frees its journals', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    closeThrough(-5);
    const first = model.costs.export();
    expect(model.costs.export()).toEqual([]);
    done(model.costs.takeBackExport());
    done(model.costs.takeBackExport());
    expect(model.costs.export()).toEqual(first);
    done(model.costs.takeBackExport());
    expect(model.costs.takeBackExport()).toEqual(refusedBy(90));
  });

  it('rules 90 and 91: one export has the documents and the journals, and Take Back frees both', () => {
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: T(-9) });
    closeThrough(-5);
    done(model.money.makeExport('E1', T()));
    expect(model.money.exported('E1')).toMatchObject({ bills: [{ id: 'B' }], journals: [{ through: T(-5), lines: { stock: '1000', 'cost of goods': '-1000' } }] });
    done(model.money.makeExport('E2', T()));
    expect(model.money.exports()).toMatchObject([{ id: 'E1', isEmpty: false, closings: [T(-5)] }, { id: 'E2', isEmpty: true, closings: [] }]);
    for (const id of ['E2', 'E1']) done(model.money.takeBackExport(id));
    done(model.money.makeExport('E3', T()));
    expect(model.money.exported('E3')).toEqual(model.money.exported('E1'));
  });

  it('rule 90: an export holds what there was when it was begun, and nothing else is done with exports meanwhile', () => {
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: T(-9) });
    done(model.money.makeExport('E1', T(-10)));
    done(model.money.beginExport('E2', T()));
    const busy = () => [model.money.makeExport('E', T()), model.money.takeBackExport('E1'), model.money.takeBackExport('E2')];
    expect(busy()).toEqual([refusedBy(90), refusedBy(90), refusedBy(90)]);
    expect([model.money.downloadExport('E1'), model.money.downloadExport('E2')]).toEqual([OK, refusedBy(90)]);
    billReversed('B');
    closeThrough(-5);
    done(model.money.finishExport());
    expect(model.money.exported('E2')).toMatchObject({ bills: [{ id: 'B' }], journals: [] });
    expect(model.money.downloadExport('E2', ['sales'])).toEqual(refusedBy('role'));
    done(model.money.downloadExport('E2', ['accounts']));

    done(model.money.makeExport('E3', T()));
    expect(model.money.exported('E3')).toMatchObject({ bills: [{ id: 'B reversed' }], journals: [{ through: T(-5) }] });
    done(model.money.beginToTakeBackExport('E3'));
    expect([...busy(), model.money.downloadExport('E3')]).toEqual([refusedBy(90), refusedBy(90), refusedBy(90), refusedBy(90)]);
    done(model.money.finishExport());
    expect(model.money.downloadExport('E3')).toEqual(refusedBy(90));
    done(model.money.takeBackExport('E2'));
  });

  it('rule 91: another account takes what changes from then on, and nothing that was exported', () => {
    const freight = (account: string) => done(model.money.saveCategory({ code: 'Freight', account }));
    const exported = () => (model.costs.export() as Journal[]).map(({ lines }) => lines);
    freight('6000');
    model.costs.accountForBroughtBack(false);
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    received('S', [['DESK', 1]], { reason: 'brought back', date: T(-9) });
    billed('F', [{ category: 'Freight', amount: 22 }, { category: 'Freight', amount: 11 }], { date: T(-9) });
    done(addCost('E1', ['R'], { bill: { bill: 'F', line: 1 }, date: T(-9) }));
    closeThrough(-7);
    const [first] = exported();
    expect(first).toMatchObject({ '6000': '-22', 'own use': expect.stringMatching(/^-/) });
    freight('6100');
    model.costs.accountForBroughtBack(true);
    billed('G', [{ category: 'Freight', amount: 33 }], { date: T(-6) });
    done(addCost('E2', ['R'], { bill: { bill: 'F', line: 2 }, date: T(-6) }));
    done(addCost('E3', ['R'], { bill: { bill: 'G', line: 1 }, date: T(-6) }));
    closeThrough(-5);
    // The second line of F was exported on 6000. What was brought back is worth the average, and that has risen by 4.40.
    expect(exported()).toEqual([{ stock: '48.4', '6000': '-11', '6100': '-33', 'brought back': '-4.4' }]);
  });

  it('rules 60 and 90: a payment that settled an opening item says so', () => {
    done(opening('O', 9));
    paid('M', 9, [{ item: 'O', amount: 9 }]);
    done(model.money.makeExport('E', T()));
    expect(model.money.exported('E').payments).toMatchObject([{ id: 'M', settled: [{ item: 'O', amount: '9', opening: 'old O' }] }]);
  });
});

describe('when several people act at once', () => {
  const outcomes = (deeds: (() => unknown)[], prepare: () => void, read: () => unknown) =>
    allowedOutcomes(() => {
      const fresh = startMoney({ costs: true });
      using(fresh, prepare);
      return fresh;
    }, deeds.map((deed) => (on) => void using(on, deed)), (on) => using(on, read));

  it('rule 76: a cost added while the goods go back is refused, or gone', () => {
    const found = outcomes([() => addCost('F', ['R'], { amount: 30 }), () => sendBack('R', [[1, 10]])], () => {
      bought('P', [['DESK', 10, { price: 10 }]]);
      get('R', 10);
    }, () => [left().value, model.costs.addedToGone()]);
    expect(found).toEqual(expect.arrayContaining([['0', ['F']], ['0', []]]));
    expect(found).toHaveLength(2);
  });

  it('rule 76: a freight bill is reversed or its cost is added, never both', () => {
    const found = outcomes([() => addCost('F', ['R'], { bill: { bill: 'B', line: 1 } }), () => model.money.reverseBill('B', 'B back')], () => {
      received('R', [['DESK', 10, 10]]);
      billed('B', [{ category: 'Freight', amount: 50 }]);
    }, () => [worth('R')[0], model.money.showBill('B').status]);
    expect(found).toEqual(expect.arrayContaining([['150', 'posted'], ['100', 'reversed']]));
    expect(found).toHaveLength(2);
  });

  it('rules 74 and 75: a set cost beside a bill, and two sales beside a receipt, end the same in every order', () => {
    const deeds = [
      () => setCost('C', 'R', 12), () => billed('B', [{ goods: plain('R'), quantity: 4, amount: 60 }]),
      () => received('R2', [['DESK', 5, 20]]), () => issued('I', [['DESK', 3]], { reason: 'sale' }),
    ];
    // 60 + 6 × 12 + 100 over 15.
    expect(outcomes(deeds, () => received('R', [['DESK', 10, 10]]), () => [left(), worth('I')])).toEqual([[stock(12, 185.6), ['-46.4']]]);
  });
});

describe('the checks', () => {
  const books: CostBooks = {
    closedThrough: '',
    ledger: [
      { row: 1, date: '2026-12-01', item: 'DESK', reason: 'purchase', quantity: '10' }, { row: 2, date: '2026-12-02', item: 'DESK', reason: 'transfer', quantity: '-1' },
      { row: 3, date: '2026-12-02', item: 'DESK', reason: 'transfer', quantity: '1' }, { row: 4, date: '2026-12-03', item: 'DESK', reason: 'sale', quantity: '-10' },
    ],
    values: [
      { row: 1, date: '2026-12-01', kind: 'price', expected: true, amount: '100' }, { row: 4, date: '2026-12-03', kind: 'average', expected: false, amount: '-100' },
    ],
  };
  type Value = CostBooks['values'][number];
  const having = (...values: Partial<Value>[]) => brokenCosts({ ...books, values: [...books.values, ...values.map((value) => ({ ...books.values[1], ...value }) as Value)] });

  it('say what does not hold', () => {
    expect(brokenCosts(books)).toEqual([]);
    expect(having({ row: 9 })).toEqual([expect.stringContaining('no such row')]);
    expect(having({ row: 2, amount: '-1' })).toEqual(expect.arrayContaining([expect.stringContaining('values a transfer')]));
    expect(having({ date: '2026-12-02', amount: '0' })).toEqual([expect.stringContaining('before the goods moved')]);
    expect(having({ expected: true, amount: '0' })).toEqual([expect.stringContaining('is expected')]);
    expect(having({ kind: 'added', amount: '0' })).toEqual([expect.stringContaining('goods that left')]);
    expect(having({ row: 1, amount: '0.005' }, { amount: '-0.005' })).toEqual([expect.stringContaining('is 0.005'), expect.stringContaining('is -0.005')]);
    expect(having({ date: '2026-12-05', amount: '1' })).toEqual(['0 DESK are worth 1 on 2026-12-05']);
    expect(having({ row: 1, date: '2026-12-03', amount: '-101' }, { amount: '101' })).toEqual([expect.stringContaining('Row 1'), expect.stringContaining('Row 4')]);
  });

  it('say what a closing changed, and add up the rows of the app', () => {
    const later = (date: string): CostBooks => ({ ...books, closedThrough: '2026-12-02', values: [...books.values, { ...books.values[0], date, amount: '5' }] });
    expect(changedWhenClosed({ ...books, closedThrough: '2026-12-02' }, later('2026-12-03'))).toEqual([]);
    expect(changedWhenClosed({ ...books, closedThrough: '2026-12-02' }, later('2026-12-02'))).toHaveLength(1);
    const [price, average] = books.values;
    expect(summed([average, { ...price, amount: '60' }, { ...price, amount: '40' }, { ...price, kind: 'added', expected: false, amount: '3' }, { ...price, kind: 'added', expected: false, amount: '-3' }]))
      .toEqual(books.values);
    expect(brokenMonth({ start: '1', changes: { sold: '-1' }, end: '1' }, { end: '2' })).toHaveLength(2);
  });
});
