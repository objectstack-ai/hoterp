import { beforeEach, describe, expect, it } from 'vitest';
import { bought, countOf, deliver, model, moveTo, OK, receive, REPLACED, sendBack, sold, T } from './bench';
import { begin, billed, billReversed, credited, issued, left, ordered, plain, received, valueRows, worth } from './cost-bench';
import { did, without } from './making-bench';

// The model against EX-03-253 to 265 of docs/stages/03/examples.md and EX-04-150 of stage 4, which came with the first part of the tenth
// batch of additions, on 28 December: what goes back leaves at what it came in at, and goods cost something when they are billed. Each
// number of an example is the example's. The other examples that this part changed are where they were.

beforeEach(() => begin());

const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const stock = (quantity: number, value: number) => ({ quantity: String(quantity), value: String(value) });
const [DNB, SENT_BACK] = ['delivered, not billed', 'cost of goods: sent back and reversed'];
const day = (n: number) => ({ date: T(n) });

/** Closes through a day and exports. */
const closed = (through: string) => {
  done(model.close(through));
  model.costs.run();
  done(model.closeAccounts(through));
  const journals = model.costs.export();
  if (!Array.isArray(journals)) throw new Error('refused');
  return journals.map(({ lines }) => lines);
};

/** EX-03-90: 10 at 10.00, 10 for an order at 20.00, 10 at 40.00 or another cost, and what of the 10 for the order goes back. */
const three = (last = 40) => {
  received('R1', [['DESK', 10, 10]], day(-9));
  bought('P', [['DESK', 10, { price: 20 }]]);
  done(receive([['P', 1, 10]], { id: 'R2', ...day(-5) }));
  billed('B', [{ goods: ordered('P'), quantity: 10, amount: 200 }], day(-5));
  received('R3', [['DESK', 10, last]], day(-4));
};
const back = (quantity: number, n: number, id = 'S') => done(sendBack('R2', [[1, quantity]], { id, ...day(n) }));
const left5 = (last?: number) => {
  three(last);
  back(5, -3);
  credited('C', [{ bill: 'B', quantity: 5, amount: 100 }], day(-3));
};
const out = (id: string, quantity: number, n: number) => issued(id, [['DESK', quantity]], { reason: 'sale', partner: 'NORTH', ...day(n) });

describe('what goes back leaves at what it came in at', () => {
  it.each([true, false])('EX-03-253 sent back and delivered on one day, the return first: %s', (isFirst) => {
    three();
    if (!isFirst) out('D', 10, -3);
    back(5, -3);
    if (isFirst) out('D', 10, -3);
    expect([worth('S'), worth('D'), left()]).toEqual([['-66.67'], ['-240'], stock(15, 360)]);
  });

  it('EX-03-254 the last goods go back', () => {
    three();
    out('D', 25, -4);
    expect(worth('D', T(-4))).toEqual(['-583.33']);
    back(5, -3);
    credited('C', [{ bill: 'B', quantity: 5, amount: 100 }], day(-3));
    expect(valueRows('D')).toEqual([[T(-4), 'average', '-583.33'], [T(-3), 'average', '27.77']]);
    expect([worth('D'), worth('S'), left()]).toEqual([['-555.56'], ['-111.11'], stock(0, 0)]);
    expect(model.costs.wentBack()).toMatchObject([{ cameInAt: '66.67', leftAt: '111.11' }]);
    expect(closed(T(-1))).toMatchObject([{ [SENT_BACK]: '44.44' }]);
  });

  it.each([[7, 67.33, '-66.67', 0.66], [6.6, 66.53, '-55.44', 11.09], [1, 55.33, '-46.11', 9.22]])('EX-03-255 hardly any value is left, with the last 10 at %d', (last, before, goes, stays) => {
    three(last);
    out('D', 24, -4);
    back(5, -3);
    // What the 6 are worth on the day before, worked out with what is known since.
    expect(Number(worth('S')[0]) - Number(left().value)).toBeCloseTo(-before, 5);
    expect([worth('S'), left()]).toEqual([[goes], stock(1, stays)]);
    expect(model.costs.wentBack()).toMatchObject([{ cameInAt: '66.67', leftAt: goes.slice(1) }]);
  });

  it('EX-03-256 two returns of one receipt line', () => {
    three();
    back(2, -3, 'S1');
    back(3, -2, 'S2');
    expect(valueRows('S1')).toEqual([[T(-3), 'average', '-28.89'], [T(-2), 'average', '2.22']]);
    expect([worth('S1'), worth('S2'), left()]).toEqual([['-26.67'], ['-40'], stock(25, 600)]);
  });

  it('EX-03-257 the return to the supplier was a mistake', () => {
    left5();
    billReversed('C', T(-2));
    done(model.reverseDocument('S', 'S reversed', day(-2)));
    expect(valueRows('S')).toEqual([[T(-3), 'average', '-66.67'], [T(-2), 'average', '-50']]);
    expect([worth('S'), worth('S reversed'), left()]).toEqual([['-116.67'], ['116.67'], stock(30, 700)]);
    expect(model.costs.wentBack()).toEqual([]);
  });

  it('EX-03-258 the price changes after the return', () => {
    left5();
    billReversed('C', T(-1));
    billReversed('B', T(-1));
    billed('B2', [{ goods: ordered('P'), quantity: 5, amount: 110 }], day(-1));
    expect(valueRows('S')).toEqual([[T(-3), 'average', '-66.67'], [T(-1), 'average', '-3.33']]);
    expect(left()).toEqual(stock(25, 610));
  });

  it("EX-03-259 a customer's return was entered by mistake", () => {
    received('R1', [['DESK', 10, 10]], day(-9));
    sold('A', [['DESK', 6]]);
    done(deliver([['A', 1, 6]], { id: 'D', ...day(-8) }));
    received('R2', [['DESK', 4, 25]], day(-7));
    done(sendBack('D', [[1, 3]], { id: 'S', ...day(-6) }));
    received('R3', [['DESK', 9, 30]], day(-4));
    done(model.reverseDocument('S', 'S reversed', day(-2)));
    expect([worth('D'), worth('S', T(-3)), worth('S'), worth('S reversed'), left()]).toEqual([['-60'], ['30'], ['52.5'], ['-52.5'], stock(17, 410)]);
  });

  it('EX-03-264 the last piece becomes dear', () => {
    bought('P', [['DESK', 10, { price: 10 }]]);
    done(receive([['P', 1, 10]], { id: 'R1', ...day(-9) }));
    bought('Q', [['DESK', 10, { price: 40 }]]);
    done(receive([['Q', 1, 10]], { id: 'R2', ...day(-7) }));
    out('D', 10, -6);
    done(sendBack('R1', [[1, 9]], { id: 'S', ...day(-3) }));
    expect([worth('D'), worth('S'), left()]).toEqual([['-250'], ['-90'], stock(1, 160)]);
  });
  it.each([[-6, '0', 200], [-9, '-80', 120]])('EX-03-264 the first receipt of all is reversed, and the right one is dated T%i', (right, delivery, stays) => {
    received('R1', [['DESK', 10, 20]], day(-9));
    out('D', 4, -8);
    received('R2', [['DESK', 10, 20]], day(right));
    done(model.reverse('R1', 'R1 reversed', day(-6)));
    const goes = delivery === '0' ? '0' : '-200';
    expect([worth('R1'), worth('D'), worth('R1 reversed'), left()]).toEqual([[goes.replace('-', '')], [delivery], [goes], stock(6, stays)]);
  });

  it('EX-03-265 the last known cost after a return', () => {
    left5();
    out('D', 25, -3);
    expect([worth('S'), worth('D')]).toEqual([['-66.67'], ['-600']]);
    received('F', [['DESK', 1]], { reason: 'found', partner: undefined, ...day(-1) });
    expect(worth('F')).toEqual(['24']);
  });
  it('EX-03-265 found on the day of the return instead', () => {
    left5();
    out('D', 25, -3);
    received('F', [['DESK', 1]], { reason: 'found', partner: undefined, ...day(-3) });
    expect(worth('F')).toEqual(['22.22']);
  });

  it('EX-04-150 a report reversed after the average has moved', () => {
    // What the report was valued at when it was posted needs what work costs, which is not in this model.
    without('W', 'DESK', 10, []);
    received('R1', [['DESK', 5, 100]], day(-6));
    done(did('W', 10, 10, 0, { id: 'M', ...day(-5) }));
    received('R2', [['DESK', 10, 130]], day(-4));
    done(model.making.reverse('M', 'M reversed', day(-2)));
    expect([worth('M'), worth('M reversed'), left()]).toEqual([['1000'], ['-1000'], stock(15, 1800)]);
  });
});

describe('rule 77 beside the examples', () => {
  it('a return to a supplier by a stock movement, which names no receipt, leaves at the average', () => {
    received('R1', [['DESK', 10, 10]], day(-9));
    received('R2', [['DESK', 10, 20]], day(-5));
    issued('S', [['DESK', 5]], { reason: 'returned to supplier', partner: 'MILL', ...day(-3) });
    expect(worth('S')).toEqual(['-75']);
    expect(model.costs.wentBack()).toEqual([]);
  });
  it('what goes back on one day is looked at together, and so is what it leaves', () => {
    received('R1', [['DESK', 10, 10]], day(-9));
    received('R2', [['DESK', 10, 20]], day(-8));
    received('R3', [['DESK', 10, 30]], day(-7));
    // Both came in at what was there without them: 10.00 on T−8, and on T−7 what the 10 at 10.00 with the average of T−8 make of it.
    out('D', 5, -6);
    done(model.reverse('R2', 'R2 reversed', day(-3)));
    done(model.reverse('R3', 'R3 reversed', day(-3)));
    expect([worth('R2 reversed'), worth('R3 reversed'), worth('D'), left()]).toEqual([['-100'], ['-100'], ['-50'], stock(5, 50)]);
  });
  it('when everything goes back and it is worth exactly what it came in at, that is what it leaves at', () => {
    received('R1', [['DESK', 3, 10]], day(-9));
    out('D', 3, -9);
    received('R2', [['DESK', 3, 20]], day(-8));
    done(model.reverse('R2', 'R2 reversed', day(-3)));
    expect([worth('R2'), worth('R2 reversed'), left()]).toEqual([['30'], ['-30'], stock(0, 0)]);
    expect(countOf('DESK', 1)).toMatchObject(OK);
    expect(left()).toEqual(stock(1, 10));
  });
});

describe('goods cost something when they are billed', () => {
  const on = (at: string) => ({ date: at });
  /** Received and billed in December, closed and exported, on an order of its own. */
  const inDecember = (quantity: number, price: number) => {
    bought('P', [['DESK', quantity, { price }]]);
    done(receive([['P', 1, quantity]], { id: 'R', ...on('2026-12-10') }));
    billed('B', [{ goods: ordered('P'), quantity, amount: quantity * price }], on('2026-12-10'));
    closed('2026-12-31');
  };
  beforeEach(() => moveTo('2027-04-05'));

  it.each(['credit', 'replacement'])('EX-03-260 sent back after it was billed, and then a %s', (then) => {
    inDecember(10, 106);
    sold('A', [['DESK', 10, { price: 180 }]], { partner: 'SOUTH' });
    done(deliver([['A', 1, 10]], { id: 'D', ...on('2027-01-10') }));
    billed('N', [{ goods: ordered('A'), quantity: 10, amount: 1800 }], { side: 'sales', partner: 'SOUTH', ...on('2027-01-10') });
    done(sendBack('D', [[1, 2, then === 'credit' ? {} : REPLACED]], { ...on('2027-01-30') }));
    expect(model.costs.figures(null, '2027-01-31')).toMatchObject({ deliveredNotBilledAtCost: '0', cameBackStillBilledAtCost: '212' });
    expect(model.costs.notBilled('2027-01-31')).toEqual([{ goods: ordered('A'), quantity: '-2', cost: '-212' }]);
    expect(closed('2027-01-31')).toEqual([{ stock: '-848', [DNB]: '-212', 'cost of goods': '1060' }]);
    if (then === 'credit') credited('C', [{ bill: 'N', quantity: 2 }], { side: 'sales', partner: 'SOUTH', ...on('2027-02-05') });
    else done(deliver([['A', 1, 2]], on('2027-02-05')));
    expect(closed('2027-02-28')).toEqual([then === 'credit' ? { [DNB]: '212', 'cost of goods': '-212' } : { stock: '-212', [DNB]: '212' }]);
  });

  it('EX-03-261 billed and not billed at two costs', () => {
    inDecember(4, 100);
    sold('A', [['DESK', 10, { price: 180 }]]);
    done(deliver([['A', 1, 4]], on('2027-01-10')));
    billed('N', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales', ...on('2027-01-10') });
    expect(closed('2027-01-31')).toEqual([{ stock: '-400', 'cost of goods': '400' }]);
    received('R2', [['DESK', 6, 110]], on('2027-02-03'));
    billed('B2', [{ goods: plain('R2'), quantity: 6, amount: 660 }], on('2027-02-03'));
    done(deliver([['A', 1, 6]], on('2027-02-10')));
    expect(closed('2027-02-28')).toEqual([{ [DNB]: '636', 'cost of goods': '-636' }]);
    expect(model.costs.margins()).toMatchObject([{ bill: 'N', cost: '424' }]);
  });

  it('EX-03-262 delivered and never billed', () => {
    inDecember(4, 100);
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]], on('2027-01-10')));
    expect(closed('2027-01-31')).toEqual([{ stock: '-400', [DNB]: '400' }]);
    model.closeOrder('A');
    expect(model.order('A').status).toBe('closed');
    expect(closed('2027-02-28')).toEqual([{}]);
    billed('O', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales', kind: 'settled outside', ...on('2027-03-10') });
    expect(closed('2027-03-31')).toEqual([{ [DNB]: '-400', 'cost of goods': '400' }]);
  });

  it.each([false, true])('EX-03-263 the first journal after the update, with the 4 billed in February: %s', (isBilled) => {
    received('R', [['DESK', 10, 100]], on('2027-01-05'));
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], on('2027-01-05'));
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]], on('2027-01-10')));
    expect(model.costs.beforeDeliveredNotBilled(() => closed('2027-01-31'))).toEqual([{ stock: '600', 'cost of goods': '-600' }]);
    if (isBilled) billed('N', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales', ...on('2027-02-10') });
    expect(closed('2027-02-28')).toEqual([isBilled ? {} : { [DNB]: '400', 'cost of goods': '-400' }]);
  });
});

describe('rule 77, what goes back, where no example reaches', () => {
  it('leaves with everything else where the rest would be worth exactly nothing', () => {
    received('R1', [['DESK', 10, 10]], day(-5));
    received('R2', [['DESK', 10, 12]], day(-5));
    received('R3', [['DESK', 10, 0]], day(-4));
    issued('X', [['DESK', 15]], day(-4));
    done(model.reverse('R2', 'R2 reversed', day(-1)));
    // R2 came in at 100.00, and that is what the 15 are worth.
    expect(model.costs.wentBack()).toMatchObject([{ cameInAt: '100', leftAt: '66.67' }]);
    expect(left()).toEqual(stock(5, 33.33));
  });

  it('is shared by date, and not in the order of posting', () => {
    received('R1', [['DESK', 2, '0.025']], day(-5));
    bought('P', [['DESK', 2, { price: 20 }]]);
    done(receive([['P', 1, 2]], { id: 'R2', ...day(-5) }));
    back(1, -1, 'S1');
    back(1, -2, 'S2');
    // The 2 came in at 0.05.
    const amounts = Object.fromEntries(model.costs.wentBack().map(({ date, leftAt }) => [date, leftAt]));
    expect(amounts).toEqual({ [T(-2)]: '0.03', [T(-1)]: '0.02' });
    expect(left()).toEqual(stock(2, 0.05));
  });
});
