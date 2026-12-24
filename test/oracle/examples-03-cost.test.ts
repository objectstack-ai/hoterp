/** The worked examples of docs/stages/03/examples.md that name a cost, an average or a margin. Each test names the one it checks. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, confirm, countOf, deliver, model, move, moveTo, OK, receive, refusedBy, REPLACED, reopen, sendBack, setLine, sold, T } from './bench';
import { addCost, begin, billed, billReversed, credit, credited, issued, left, missing, ordered, plain, received, setCost, valueRows, worth } from './cost-bench';
import { may } from './roles';

beforeEach(() => begin());

const stock = (quantity: number, value: number) => ({ quantity: String(quantity), value: String(value) });
const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const buyDesks = (price: number | null, quantity = 10, id = 'P') => bought(id, [['DESK', quantity, { price }]]);
const get = (id: string, quantity: number, day = 0, order = 'P') => done(receive([[order, 1, quantity]], { id, date: T(day) }));

describe('what goods cost', () => {
  it('EX-03-43 what is billed and not here is known by its cost', () => {
    buyDesks(100);
    get('R', 8);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }]);
    expect(model.costs.figures(null, T())).toMatchObject({ billedNotHere: '200', end: '800', receivedNotBilled: '0' });
  });

  it('EX-03-46 two bills at once: in every order the receipt is worth the same', () => {
    buyDesks(100);
    get('R', 10);
    for (let n = 1; n <= 10; n++) billed(`B${n}`, [{ goods: ordered('P'), quantity: 1, amount: 100 }]);
    expect(worth('R')).toEqual(['1000']);
    expect(model.costs.figures(null, T())).toMatchObject({ receivedNotBilled: '0', billedNotHere: '0' });
  });

  it('EX-03-47 the average', () => {
    received('R1', [['DESK', 10, 100]], { date: T(-10) });
    received('R2', [['DESK', 10, 130]], { date: T(-5) });
    issued('I', [['DESK', 5]], { date: T(-3) });
    expect(model.costs.average('DESK')).toEqual({ value: '2300', quantity: '20' });
    expect(worth('I')).toEqual(['-575']);
    expect(left()).toEqual(stock(15, 1725));
  });

  it('EX-03-48 within a day', () => {
    received('R1', [['DESK', 10, 10]]);
    issued('I', [['DESK', 10]]);
    received('R2', [['DESK', 10, 20]]);
    expect(worth('I')).toEqual(['-150']);
    expect(left()).toEqual(stock(10, 150));
  });

  it('EX-03-49 thirds', () => {
    received('R', [['DESK', 3, '3.33333']], { date: T(-4) });
    for (const day of [-3, -2, -1]) issued(`I${day}`, [['DESK', 1]], { date: T(day) });
    expect(['R', 'I-3', 'I-2', 'I-1'].flatMap((id) => worth(id))).toEqual(['10', '-3.33', '-3.34', '-3.33']);
    expect(left()).toEqual(stock(0, 0));
  });

  it('EX-03-50 one cost in all warehouses', () => {
    received('R1', [['DESK', 10, 10]]);
    received('R2', [['DESK', 10, 20]], { to: 'SHOP' });
    done(move('transfer', [['DESK', 5]], { id: 'X', from: 'SHOP', to: 'MAIN' }));
    issued('I', [['DESK', 10]]);
    expect(valueRows('X')).toEqual([]);
    expect(worth('I')).toEqual(['-150']);
    expect(left()).toEqual(stock(10, 150));
    expect(model.costs.byWarehouse('DESK')).toEqual([
      { warehouse: 'MAIN', quantity: '5', value: '75' }, { warehouse: 'SHOP', quantity: '5', value: '75' },
    ]);
  });

  /** An order for 10 at 100.00, received T−10, 4 issued T−8, and the bill dated T−2 says 103.00. */
  const expectedThenFinal = (between: () => void = () => {}) => {
    buyDesks(100);
    get('R', 10, -10);
    issued('I', [['DESK', 4]], { date: T(-8) });
    between();
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1030 }], { date: T(-2) });
  };

  it('EX-03-51 expected, then final', () => {
    expectedThenFinal();
    expect(valueRows('R')).toEqual([[T(-10), 'price, expected', '1000'], [T(-2), 'price, expected', '-1000'], [T(-2), 'price', '1030']]);
    expect(valueRows('I')).toEqual([[T(-8), 'average', '-400'], [T(-2), 'average', '-12']]);
    expect([left('DESK', T(-3)), left('DESK', T(-2))]).toEqual([stock(6, 600), stock(6, 618)]);
  });

  it('EX-03-52 a part is billed', () => {
    buyDesks(100);
    get('R', 10, -3);
    billed('B', [{ goods: ordered('P'), quantity: 6, amount: 660 }]);
    expect(valueRows('R')).toEqual([[T(-3), 'price, expected', '1000'], [T(), 'price, expected', '-600'], [T(), 'price', '660']]);
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('400');
  });

  it('EX-03-53 one bill for two receipts', () => {
    buyDesks(10);
    get('R1', 6);
    get('R2', 4);
    billed('B', [{ goods: ordered('P'), quantity: 8, amount: 88 }]);
    expect(valueRows('R1')).toEqual([[T(), 'price', '66']]);
    expect(valueRows('R2')).toEqual([[T(), 'price, expected', '20'], [T(), 'price', '22']]);
  });

  it('EX-03-54 one bill after a return', () => {
    buyDesks(10);
    get('R1', 6, -9);
    done(sendBack('R1', [[1, 2]], { id: 'S', date: T(-8) }));
    get('R2', 4, -7);
    billed('B', [{ goods: ordered('P'), quantity: 8, amount: 88 }], { date: T(-2) });
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('0');
    expect([worth('R1'), worth('S'), worth('R2')]).toEqual([['66'], ['-22'], ['44']]);
    expect(left()).toEqual(stock(8, 88));
  });

  it('EX-03-55 sent back after the bill, and replaced', () => {
    buyDesks(10);
    get('R1', 10, -9);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 120 }], { date: T(-7) });
    done(sendBack('R1', [[1, 3, REPLACED]], { id: 'S', date: T(-4) }));
    get('R2', 3, -2);
    const on = (day: number) => {
      const { end, billedNotHere, receivedNotBilled } = model.costs.figures(null, T(day));
      return [end, billedNotHere, receivedNotBilled];
    };
    expect([on(-9), on(-7), on(-4), on(-2)]).toEqual([['100', '0', '100'], ['120', '0', '0'], ['84', '36', '0'], ['120', '0', '0']]);
  });

  it('EX-03-56 the bill comes first', () => {
    buyDesks(50);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 500 }], { date: T(-5) });
    expect(model.costs.figures(null, T(-5)).billedNotHere).toBe('500');
    get('R', 10, -2);
    expect(valueRows('R')).toEqual([[T(-2), 'price', '500']]);
    expect(model.costs.figures(null, T(-2)).billedNotHere).toBe('0');
  });

  it('EX-03-57 a cost typed wrong, and the receipt reversed', () => {
    received('R1', [['DESK', 10, 10]], { date: T(-9) });
    received('R2', [['DESK', 10, 1000]], { date: T(-6) });
    issued('I', [['DESK', 5]], { date: T(-5) });
    expect(worth('I')).toEqual(['-2525']);
    done(model.reverse('R2', 'R2 reversed', { date: T(-3) }));
    expect(valueRows('I')).toEqual([[T(-5), 'average', '-2525'], [T(-3), 'average', '2475']]);
    expect([worth('R2'), worth('R2 reversed')]).toEqual([['100'], ['-100']]);
    expect(left()).toEqual(stock(5, 50));
  });

  it('EX-03-58 goods sent back do not change the others', () => {
    received('R1', [['DESK', 10, 10]], { date: T(-3) });
    buyDesks(20);
    get('R2', 10);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 200 }]);
    done(sendBack('R2', [[1, 10]]));
    expect(left()).toEqual(stock(10, 100));
  });

  it('EX-03-59 a customer brings goods back', () => {
    buyDesks(100);
    get('R', 10, -10);
    sold('A', [['DESK', 4]]);
    done(deliver([['A', 1, 4]], { id: 'D', date: T(-8) }));
    done(sendBack('D', [[1, 2]], { id: 'S', date: T(-5) }));
    expect(worth('S')).toEqual(['200']);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1030 }], { date: T(-2) });
    expect(valueRows('S')).toEqual([[T(-5), 'average', '200'], [T(-2), 'average', '6']]);
    expect(left()).toEqual(stock(8, 824));
  });

  it('EX-03-60 brought back on the same day', () => {
    received('R1', [['DESK', 10, 10]]);
    received('R2', [['DESK', 10, 20]]);
    sold('A', [['DESK', 5]]);
    done(deliver([['A', 1, 5]], { id: 'D' }));
    done(sendBack('D', [[1, 2]], { id: 'S' }));
    expect([worth('D'), worth('S')]).toEqual([['-75'], ['30']]);
    expect(left()).toEqual(stock(17, 255));
  });

  it('EX-03-61 goods found', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    done(countOf('DESK', 12));
    expect(left()).toEqual(stock(12, 120));
    begin();
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    issued('I', [['DESK', 10]], { date: T(-5) });
    done(countOf('DESK', 2));
    expect(left()).toEqual(stock(2, 20));
    expect(missing()).toEqual([]);
    begin();
    done(countOf('DESK', 2));
    expect(left()).toEqual(stock(2, 0));
    expect(missing()).toEqual(['DESK']);
  });

  it('EX-03-62 a cost entered later', () => {
    received('R', [['DESK', 10]], { reason: 'opening stock', date: T(-10) });
    issued('I', [['DESK', 4]], { date: T(-5) });
    expect([worth('R'), worth('I'), missing()]).toEqual([['0'], ['0'], ['DESK']]);
    done(setCost('C', 'R', 90));
    expect(valueRows('R')).toEqual([[T(), 'price', '900']]);
    expect(valueRows('I')).toEqual([[T(), 'average', '-360']]);
    expect(left()).toEqual(stock(6, 540));
    expect(missing()).toEqual([]);
  });

  it('EX-03-63 freight by value and by quantity', () => {
    const spread = (costs: number[], how: 'by value' | 'by quantity') => {
      begin();
      const quantities = [10, 30, 60];
      received('R', costs.map((cost, index) => [['DESK', 'SCREW', 'OIL'][index], quantities[index], cost / quantities[index]]));
      const before = worth('R').map(Number);
      done(addCost('F', [['R', 1], ['R', 2], ['R', 3]], { spread: how, amount: 100 }));
      return worth('R').map((amount, index) => (Number(amount) - before[index]).toFixed(2));
    };
    expect(spread([900, 300, 300], 'by value')).toEqual(['60.00', '20.00', '20.00']);
    expect(spread([900, 300, 300], 'by quantity')).toEqual(['10.00', '30.00', '60.00']);
    expect(spread([300, 300, 300], 'by value')).toEqual(['33.33', '33.34', '33.33']);
  });

  it('EX-03-64 freight for goods that are partly sold', () => {
    received('R', [['DESK', 10, 100]], { date: T(-3) });
    issued('I', [['DESK', 4]], { date: T(-2) });
    billed('FREIGHT', [{ amount: 50, category: 'freight' }]);
    done(addCost('F', ['R'], { bill: { bill: 'FREIGHT', line: 1 } }));
    expect(valueRows('R')).toEqual([[T(-3), 'price, expected', '1000'], [T(), 'added', '50']]);
    expect(valueRows('I')).toEqual([[T(-2), 'average', '-400'], [T(), 'average', '-20']]);
    expect(left()).toEqual(stock(6, 630));
  });

  const euro = (from: string, buys: string) => done(model.money.saveExchangeRate({ currency: 'EUR', from, buys }));

  it('EX-03-65 bought in euros', () => {
    euro(T(-9), '0.80');
    bought('P', [['DESK', 10, { price: 80 }]], { partner: 'HOLZ' });
    get('R', 10, -1);
    expect(worth('R')).toEqual(['1000']);
    euro(T(), '0.784');
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 800 }], { currency: 'EUR' });
    expect(valueRows('R')).toEqual([[T(-1), 'price, expected', '1000'], [T(), 'price, expected', '-1000'], [T(), 'price', '1020.41']]);
  });

  it('EX-03-66 tax that is a cost', () => {
    done(model.money.saveTaxRate({ code: 'NON-REFUNDABLE', percent: '7.25', isCost: true }));
    bought('P', [['DESK', 10, { price: 100, taxRate: 'NON-REFUNDABLE' }]]);
    get('R', 10, -1);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000, tax: '72.5' }]);
    expect(valueRows('R')).toEqual([[T(-1), 'price, expected', '1072.5'], [T(), 'price, expected', '-1072.5'], [T(), 'price', '1072.5']]);
  });

  it('EX-03-67 entered late', () => {
    received('R1', [['DESK', 10, 10]], { date: T(-20) });
    issued('I', [['DESK', 5]], { date: T(-15) });
    expect(worth('I')).toEqual(['-50']);
    received('R2', [['DESK', 10, 16]], { date: T(-18) });
    expect(valueRows('I')).toEqual([[T(-15), 'average', '-65']]);
    expect([left('DESK', T(-18)), left()]).toEqual([stock(20, 260), stock(15, 195)]);
  });

  it('EX-03-68 a closed month stays as it was', () => {
    expectedThenFinal(() => {
      done(model.close(T(-5)));
      model.costs.run();
      done(model.closeAccounts(T(-5)));
    });
    expect(model.costs.closings()).toMatchObject([{ from: null, through: T(-5), end: '600' }]);
    expect(left('DESK', T(-5))).toEqual(stock(6, 600));
  });

  it('EX-03-69 when accounts can be closed', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    model.costs.run();
    issued('I', [['DESK', 1]], { date: T(-8) });
    done(model.close(T(-5)));
    expect(model.closeAccounts(T(-3))).toEqual(refusedBy(87));
    expect(model.closeAccounts(T(-5))).toMatchObject({ ok: false, rule: 88, says: expect.stringContaining('DESK') });
    model.costs.run();
    done(model.closeAccounts(T(-5)));
    expect(model.close(T(-8))).toEqual(refusedBy(87));
  });

  it('EX-03-70 costing beside posting', () => {
    received('R', [['DESK', 100, 10]]);
    // The order of the fifty does not matter: every issue leaves at the average of the day.
    for (let n = 0; n < 40; n++) {
      issued(`I${n}`, [['DESK', 1]]);
      if (n % 4 === 0) received(`R${n}`, [['DESK', 1, 21]]);
    }
    const out = Array.from({ length: 40 }, (_, n) => worth(`I${n}`)[0]);
    expect(new Set(out)).toEqual(new Set(['-11']));
    expect(left()).toEqual(stock(70, 770));
  });
});

describe('earned', () => {
  const stocked = (quantity: number, cost: number, day = 0) => received(`R${day}`, [['DESK', quantity, cost]], { date: T(day) });
  const marginOf = (bill: string) => model.costs.margins()!.filter((one) => one.bill === bill).map(({ margin }) => margin);

  it('EX-03-71 margin', () => {
    stocked(10, 115, -3);
    sold('A', [['DESK', 10, { price: 180 }]]);
    done(deliver([['A', 1, 10]], { id: 'D' }));
    billed('B', [{ goods: ordered('A'), quantity: 10, amount: 1800 }], { side: 'sales' });
    done(sendBack('D', [[1, 2]]));
    credited('C1', [{ bill: 'B', quantity: 2, amount: 360 }], { side: 'sales' });
    credited('C2', [{ bill: 'B', amount: 50 }], { side: 'sales' });
    expect(model.costs.margins()).toMatchObject([
      { bill: 'B', quantity: '10', amount: '1800', cost: '1150', margin: '650' }, { bill: 'C1', quantity: '-2', amount: '-360', cost: '-230', margin: '-130' },
      { bill: 'C2', quantity: '0', amount: '-50', cost: '0', margin: '-50' },
    ]);
  });

  it('EX-03-72 two deliveries at different costs', () => {
    stocked(4, 100, -5);
    sold('A', [['DESK', 10, { price: 180 }]]);
    done(deliver([['A', 1, 4]], { date: T(-5) }));
    billed('B1', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales' });
    expect(marginOf('B1')).toEqual(['320']);
    stocked(6, 110, -2);
    done(deliver([['A', 1, 6]], { date: T(-2) }));
    billed('B2', [{ goods: ordered('A'), quantity: 6, amount: 1080 }], { side: 'sales' });
    expect([marginOf('B1'), marginOf('B2')]).toEqual([['296'], ['444']]);
  });

  it('EX-03-99 no margin without a cost', () => {
    received('R', [['DESK', 10]], { date: T(-3) });
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]]));
    billed('B', [{ goods: ordered('A'), quantity: 4, amount: 720 }], { side: 'sales' });
    expect(model.costs.margins()).toMatchObject([{ amount: '720', cost: null, margin: null }]);
    done(setCost('C', 'R', 90));
    expect(model.costs.margins()).toMatchObject([{ amount: '720', cost: '360', margin: '360' }]);
  });
});

describe('month and accounting', () => {
  /** EX-03-73. */
  const month = () => {
    buyDesks(100);
    get('R', 10, -10);
    sold('A', [['DESK', 4, { price: 180 }]]);
    done(deliver([['A', 1, 4]], { date: T(-8) }));
    done(move('issue', [['DESK', 1]], { reason: 'scrap', date: T(-7) }));
    billed('B', [{ goods: ordered('P'), quantity: 6, amount: 660 }], { date: T(-6) });
    billed('N', [{ goods: ordered('A'), quantity: 3, amount: 540 }], { side: 'sales', date: T(-5) });
  };
  const closeThrough = (day: number) => {
    done(model.close(T(day)));
    model.costs.run();
    done(model.closeAccounts(T(day)));
  };

  it('EX-03-73 the month in figures, as far as goods and their cost', () => {
    month();
    expect(model.costs.figures(null, T())).toEqual({
      from: null, through: T(), start: '0', changes: { bought: '1060', sold: '-424', scrap: '-106' }, end: '530',
      receivedNotBilled: '400', billedNotHere: '0', deliveredNotBilledAtCost: '106', settledOutside: '0',
    });
  });

  it('EX-03-79 the cost journal', () => {
    month();
    closeThrough(-1);
    expect(model.costs.export()).toEqual([
      { through: T(-1), lines: { stock: '530', scrap: '106', 'received, not billed': '-400', 'cost of goods': '-236' } },
    ]);
  });

  it('EX-03-103 a month closed again', () => {
    month();
    closeThrough(-1);
    model.costs.export();
    done(model.closeAccounts(T(-20)));
    billed('B2', [{ goods: ordered('P'), quantity: 4, amount: 400 }], { date: T(-6) });
    closeThrough(-1);
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { 'received, not billed': '400', 'cost of goods': '-400' } }]);
  });

  it('EX-03-108 freight in the journal', () => {
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: T(-8) });
    billed('FREIGHT', [{ amount: 50, category: 'freight' }], { date: T(-7) });
    done(addCost('F', ['R'], { bill: { bill: 'FREIGHT', line: 1 }, date: T(-7) }));
    closeThrough(-1);
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { stock: '1050', freight: '-50', 'cost of goods': '-1000' } }]);
  });

  it('EX-03-111 bought and sold without a name', () => {
    received('R', [['DESK', 10, 100]], { partner: undefined, date: T(-9) });
    issued('I', [['DESK', 3]], { reason: 'sale', date: T(-8) });
    expect(valueRows('R')).toEqual([[T(-9), 'price', '1000']]);
    expect(worth('I')).toEqual(['-300']);
    expect(model.costs.figures(null, T())).toMatchObject({ receivedNotBilled: '0', deliveredNotBilledAtCost: '0' });
    expect(model.costs.margins()).toEqual([]);
    closeThrough(-1);
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { stock: '700', 'cost of goods': '-700' } }]);
  });

  it.each([true, false])('EX-03-112 samples that come back, with an account of their own: %s', (isOwn) => {
    received('R', [['DESK', 15, 115]], { date: T(-40), reason: 'opening stock' });
    issued('I', [['DESK', 5]], { reason: 'sample', date: T(-39) });
    expect(left()).toEqual(stock(10, 1150));
    model.costs.accountForBroughtBack(isOwn);
    closeThrough(-30);
    expect(model.costs.closings()).toMatchObject([{ changes: { samples: '-575' } }]);
    model.costs.export();
    received('S', [['DESK', 2]], { reason: 'brought back', date: T(-20) });
    expect(missing()).toEqual([]);
    closeThrough(-1);
    expect(model.costs.closings()[1]).toMatchObject({ from: T(-29), changes: { 'brought back': '230' } });
    expect(Object.keys(model.costs.closings()[1].changes)).toEqual(['brought back']);
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { stock: '230', [isOwn ? 'brought back' : 'own use']: '-230' } }]);
  });
});

describe('where two rules meet', () => {
  it("EX-03-84 a supplier's credit at another rate", () => {
    for (const [day, buys] of [[-9, '0.80'], [-2, '0.70']] as const) done(model.money.saveExchangeRate({ currency: 'EUR', from: T(day), buys }));
    bought('P', [['DESK', 10, { price: 100 }]], { partner: 'HOLZ' });
    get('R', 10, -5);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }], { currency: 'EUR', date: T(-4) });
    expect(worth('R')).toEqual(['1250']);
    done(sendBack('R', [[1, 5]], { date: T(-3) }));
    credited('C', [{ bill: 'B', quantity: 5, amount: 500 }], { currency: 'EUR', date: T(-2) });
    expect(left()).toEqual(stock(5, 625));
  });

  it('EX-03-85 a delivery entered after the bill', () => {
    buyDesks(null, 100);
    get('R', 100, -30);
    billed('B', [{ goods: ordered('P'), quantity: 100, amount: 5000 }], { date: T(-4) });
    sold('A', [['DESK', 100]]);
    done(deliver([['A', 1, 100]], { id: 'D', date: T(-7) }));
    expect(left('DESK', T(-5))).toEqual(stock(0, 0));
    expect(valueRows('R')).toEqual([[T(-4), 'price', '5000']]);
    expect(valueRows('D')).toEqual([[T(-4), 'average', '-5000']]);
    for (let day = -30; day <= 0; day++) expect(left('DESK', T(day)).value).toBe('0');
  });

  it('EX-03-86 two postings in one run', () => {
    received('R1', [['DESK', 8, 10]], { date: T(-20) });
    received('R2', [['DESK', 1, 10]]);
    issued('I', [['DESK', 1]], { date: T(-13) });
    expect(valueRows('I')).toEqual([[T(-13), 'average', '-10']]);
    expect(left('DESK', T(-8))).toEqual(stock(7, 70));
  });

  it('EX-03-87 freight on goods that went back', () => {
    received('R1', [['DESK', 10, 90]], { date: T(-9) });
    buyDesks(100);
    get('R2', 10, -6);
    billed('FREIGHT', [{ amount: 50, category: 'freight' }], { date: T(-5) });
    done(addCost('F', ['R2'], { bill: { bill: 'FREIGHT', line: 1 }, date: T(-5) }));
    expect(model.costs.addedToGone()).toEqual([]);
    done(sendBack('R2', [[1, 10]], { date: T(-3) }));
    expect([left('DESK', T(-4)), left('DESK', T(-3))]).toEqual([stock(20, 1950), stock(10, 900)]);
    expect(model.costs.addedToGone()).toEqual(['F']);
    expect(model.plainBills.reverse('FREIGHT', 'X', T())).toEqual(refusedBy(76));
    done(model.costs.reverse('F'));
    billReversed('FREIGHT');
  });

  it('EX-03-88 found twice on one day', () => {
    received('R', [['DESK', 3, '3.33333']], { date: T(-2) });
    done(countOf('DESK', 4));
    model.startCount({ id: 'SHOP', warehouse: 'SHOP' });
    model.enter('SHOP', 'DESK', null, 1);
    done(model.postCount('SHOP'));
    expect(model.ledger().slice(1).map(({ document }) => worth(document))).toEqual([['3.33'], ['3.33']]);
    expect(left()).toEqual(stock(5, 16.66));
  });

  it('EX-03-89 brought back in three parts', () => {
    received('R', [['DESK', 3, '3.33333']], { date: T(-5) });
    sold('A', [['DESK', 3]]);
    done(deliver([['A', 1, 3]], { id: 'D', date: T(-4) }));
    for (const day of [-3, -2, -1]) done(sendBack('D', [[1, 1]], { id: `S${day}`, date: T(day) }));
    expect(['D', 'S-3', 'S-2', 'S-1'].flatMap((id) => worth(id))).toEqual(['-10', '3.33', '3.34', '3.33']);
  });

  it('EX-03-90 sent back after the average has moved', () => {
    received('R1', [['DESK', 10, 10]], { date: T(-9) });
    buyDesks(20);
    get('R2', 10, -5);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 200 }], { date: T(-5) });
    received('R3', [['DESK', 10, 40]], { date: T(-4) });
    done(sendBack('R2', [[1, 5]], { id: 'S', date: T(-3) }));
    credited('C', [{ bill: 'B', quantity: 5, amount: 100 }], { date: T(-3) });
    expect(worth('S')).toEqual(['-111.11']);
    expect(left()).toEqual(stock(25, 555.56));
  });

  it('EX-03-91 tax that is a cost, on three lines', () => {
    done(model.money.saveTaxRate({ code: 'NON-REFUNDABLE', percent: '7.25', isCost: true }));
    // On an order rule 53 shares the tax in the same way, so the three cost the same before the bill.
    bought('P', [1, 2, 3].map(() => ['DESK', 1, { price: 0.99, taxRate: 'NON-REFUNDABLE' }]));
    done(receive([1, 2, 3].map((line) => ['P', line, 1]), { id: 'R', date: T(-1) }));
    expect(worth('R')).toEqual(['1.06', '1.07', '1.06']);
    billed('B', [['0.07', 1], ['0.08', 2], ['0.07', 3]].map(([tax, line]) => ({ goods: ordered('P', Number(line)), quantity: 1, amount: 0.99, tax })));
    expect(worth('R')).toEqual(['1.06', '1.07', '1.06']);
    expect(model.costs.figures(null, T()).receivedNotBilled).toBe('0');
  });

  it('EX-03-97 a cost for what was found', () => {
    done(countOf('DESK', 2));
    const [{ document }] = model.ledger();
    done(setCost('C', document, 15));
    expect(worth(document)).toEqual(['30']);
    expect(missing()).toEqual([]);
  });

  it('EX-03-98 the first valuation beside a bill, whichever comes first', () => {
    for (const isInstalledFirst of [true, false]) {
      begin(false);
      buyDesks(100);
      get('R', 10, -3);
      if (isInstalledFirst) model.costs.install();
      billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }]);
      if (!isInstalledFirst) model.costs.install();
      model.costs.run();
      expect(worth('R')).toEqual(['1000']);
      expect(model.costs.figures(null, T()).receivedNotBilled).toBe('0');
    }
  });

  it('EX-03-104 a credit that did not fit on its day', () => {
    buyDesks(10);
    get('R', 10, -9);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 100 }], { date: T(-9) });
    credited('C1', [{ bill: 'B', amount: 60 }], { date: T(-8) });
    billReversed('C1', T(-2));
    expect(credit('C2', [{ bill: 'B', amount: 50 }], { date: T(-5) })).toEqual(refusedBy(57));
    credited('C2', [{ bill: 'B', amount: 50 }], { date: T(-2) });
    expect([left('DESK', T(-3)), left('DESK', T(-2))]).toEqual([stock(10, 40), stock(10, 50)]);
  });

  it('EX-03-105 sent back without a return', () => {
    received('R', [['DESK', 10, 20]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 200 }], { date: T(-8) });
    issued('S', [['DESK', 5]], { reason: 'returned to supplier', date: T(-5) });
    credited('C', [{ bill: 'B', amount: 100, forGoodsSentBack: true }], { date: T(-4) });
    expect(left()).toEqual(stock(5, 100));
  });

  it('EX-03-107 the price of an order changes', () => {
    moveTo(T(-5));
    buyDesks(100);
    get('R', 10, -5);
    moveTo(T());
    reopen('P');
    done(setLine('P', 1, { price: 110 }));
    confirm('P');
    issued('I', [['DESK', 4]], { date: T(-3) });
    expect([left('DESK', T(-5)), left('DESK', T(-3)), left()]).toEqual([stock(10, 1000), stock(6, 600), stock(6, 660)]);
  });

  it('EX-03-113 the rate of an old order', () => {
    const euro = (from: string, buys: string) => done(model.money.saveExchangeRate({ currency: 'EUR', from, buys }));
    const received20October = (before: () => void) => {
      begin(false);
      moveTo('2026-10-10');
      bought('P', [['DESK', 50, { price: 80 }]], { partner: 'HOLZ' });
      moveTo('2026-10-20');
      done(receive([['P', 1, 50]], { id: 'R', date: '2026-10-20' }));
      moveTo('2027-02-10');
      before();
      model.costs.install();
      model.costs.run();
    };
    const closeOctober = () => model.closeAccounts('2026-10-31');

    received20October(() => {
      euro('2026-10-01', '0.90');
      euro('2027-02-01', '0.80');
    });
    expect(valueRows('R')).toEqual([['2026-10-20', 'price, expected', '4444.44']]);

    received20October(() => euro('2027-02-01', '0.80'));
    expect(worth('R')).toEqual(['5000']);
    euro('2026-10-01', '0.90');
    model.costs.run();
    expect(worth('R')).toEqual(['5000']);

    received20October(() => {});
    done(model.close('2026-10-31'));
    expect([worth('R'), missing()]).toEqual([['0'], ['DESK']]);
    expect(closeOctober()).toEqual(refusedBy(88));
    euro('2027-02-01', '0.80');
    model.costs.run();
    expect([worth('R'), missing()]).toEqual([['5000'], []]);
    done(closeOctober());
  });

  it('EX-03-77 the role table, as far as costs and margins', () => {
    received('R', [['DESK', 10]]);
    expect(model.costs.average('DESK', ['clerk'])).toBeNull();
    expect(model.costs.average('DESK', ['manager'])).toEqual({ value: '0', quantity: '10' });
    expect(model.costs.average('DESK', ['accounts'])).not.toBeNull();
    expect(model.costs.post({ id: 'C', kind: 'set cost', lines: [{ document: 'R', line: 1, cost: 10 }] }, ['accounts'])).toEqual(refusedBy('role'));
    done(model.costs.post({ id: 'C', kind: 'set cost', lines: [{ document: 'R', line: 1, cost: 10 }] }, ['manager']));
    expect([model.costs.margins(['manager']), model.costs.margins(['accounts']), model.costs.margins(['accounts manager'])]).toEqual([null, null, []]);
    done(model.close(T(-1)));
    model.costs.run();
    expect(model.closeAccounts(T(-1), ['accounts'])).toEqual(refusedBy('role'));
    done(model.closeAccounts(T(-1), ['accounts manager']));
    expect(may(['employee', 'clerk', 'manager', 'accounts', 'accounts manager'], 'write a value row')).toBe(false);
  });
});
