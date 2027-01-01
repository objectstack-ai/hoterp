/** The worked examples of docs/stages/03/examples.md that name a cost, an average or a margin. Each test names the one it checks. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, buy, confirm, countOf, deliver, ITEMS, model, move, moveTo, OK, receive, refusedBy, REPLACED, reopen, sendBack, setLine, sold, T } from './bench';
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
    billed('FREIGHT', [{ amount: 50, category: 'Freight' }]);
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
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }]);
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
    credited('C1', [{ bill: 'B', quantity: 2 }], { side: 'sales' });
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
      receivedNotBilled: '400', billedNotHere: '0', deliveredNotBilledAtCost: '106', cameBackStillBilledAtCost: '0', settledOutside: '0',
    });
  });

  it('EX-03-79 the cost journal', () => {
    month();
    closeThrough(-1);
    expect(model.costs.export()).toEqual([
      { through: T(-1), lines: { stock: '530', scrap: '106', 'delivered, not billed': '106', 'received, not billed': '-400', 'cost of goods': '-342' } },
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
    billed('FREIGHT', [{ amount: 50, category: 'Freight' }], { date: T(-7) });
    done(addCost('F', ['R'], { bill: { bill: 'FREIGHT', line: 1 }, date: T(-7) }));
    closeThrough(-1);
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { stock: '1050', Freight: '-50', 'cost of goods': '-1000' } }]);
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
    billed('FREIGHT', [{ amount: 50, category: 'Freight' }], { date: T(-5) });
    done(addCost('F', ['R2'], { bill: { bill: 'FREIGHT', line: 1 }, date: T(-5) }));
    expect(model.costs.addedToGone()).toEqual([]);
    done(sendBack('R2', [[1, 10]], { date: T(-3) }));
    expect([left('DESK', T(-4)), left('DESK', T(-3))]).toEqual([stock(20, 1950), stock(10, 900)]);
    expect(model.costs.addedToGone()).toEqual(['F']);
    expect(model.money.reverseBill('FREIGHT', 'X')).toEqual(refusedBy(76));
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
    expect(worth('S')).toEqual(['-66.67']);
    expect(left()).toEqual(stock(25, 600));
    // Nothing on the line for goods sent back, as they left at what they came in at.
    done(model.close(T(-1)));
    model.costs.run();
    done(model.closeAccounts(T(-1)));
    expect(model.costs.export()).toEqual([{ through: T(-1), lines: { stock: '600', 'received, not billed': '-500', 'cost of goods': '-100' } }]);
  });

  it('EX-03-91 tax that is a cost, on three lines', () => {
    done(model.money.saveTaxRate({ code: 'NON-REFUNDABLE', percent: '7.25', isCost: true }));
    // On an order rule 53 shares the tax in the same way, so the three cost the same before the bill.
    bought('P', [1, 2, 3].map(() => ['DESK', 1, { price: 0.99, taxRate: 'NON-REFUNDABLE' }]));
    done(receive([1, 2, 3].map((line) => ['P', line, 1]), { id: 'R', date: T(-1) }));
    expect(worth('R')).toEqual(['1.06', '1.07', '1.06']);
    billed('B', [1, 2, 3].map((line) => ({ goods: ordered('P', line), quantity: 1, amount: 0.99 })));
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

  it('EX-03-113 the rate of an old order, and EX-03-193 a rate entered in the morning', () => {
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

describe('what the second calculation asked', () => {
  const euro = (from: string, buys: string) => done(model.money.saveExchangeRate({ currency: 'EUR', from, buys }));
  const closeThrough = (day: string) => {
    done(model.close(day));
    model.costs.run();
    done(model.closeAccounts(day));
  };
  const lines = () => {
    const journals = model.costs.export();
    if (!Array.isArray(journals)) throw new Error('refused');
    return journals.map((journal) => journal.lines);
  };
  const figure = (name: 'billedNotHere' | 'receivedNotBilled', day = 0) => model.costs.figures(null, T(day))[name];
  const marginsOf = () => model.costs.margins()!.map(({ date, amount, cost, margin }) => [date, amount, cost, margin]);

  it('EX-03-115 credited short', () => {
    const sentBack = (quantity: number) => {
      begin();
      received('S', [['DESK', 10, 10]], { date: T(-11) });
      buyDesks(100);
      get('R', 10, -10);
      billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }], { date: T(-9) });
      done(sendBack('R', [[1, quantity]], { date: T(-6) }));
    };
    sentBack(10);
    expect([left(), figure('billedNotHere')]).toEqual([stock(10, 100), '1000']);
    credited('C1', [{ bill: 'B', quantity: 10, amount: 900 }], { date: T(-5) });
    expect([left(), figure('billedNotHere')]).toEqual([stock(10, 100), '0']);
    expect(model.costs.creditedShort()).toEqual([{ bill: 'B', line: 1, amount: '100' }]);
    closeThrough(T(-4));
    expect(lines()).toMatchObject([{ 'cost of goods: credited short': '100' }]);
    credited('C2', [{ bill: 'B', amount: 100 }], { date: T(-3) });
    expect(model.costs.creditedShort()).toEqual([]);

    sentBack(6);
    const kept = (day: number) => valueRows('R').filter(([date, kind]) => date <= T(day) && kind.startsWith('price')).reduce((sum, [, , amount]) => sum + Number(amount), 0);
    expect([kept(-6), figure('billedNotHere', -6)]).toEqual([400, '600']);
    credited('C', [{ bill: 'B', quantity: 6, amount: 500 }], { date: T(-5) });
    expect([kept(-6), kept(-5), figure('billedNotHere')]).toEqual([400, 500, '0']);
    expect(model.costs.creditedShort()).toEqual([]);
  });

  it('EX-03-116 what an added cost can name', () => {
    model.saveGroup('SERVICES');
    done(model.saveItem({ ...ITEMS.ASSEMBLY, group: 'SERVICES' }));
    model.money.saveGroupAccounts('SERVICES', { purchases: 'purchased services' });
    buyDesks(100);
    bought('W', [['ASSEMBLY', 1, { price: 30 }]]);
    get('R', 10, -5);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 1000 }, { category: 'Freight', amount: 50 }, { goods: ordered('W'), quantity: 1, amount: 30 }], { date: T(-4) });
    const add = (line: number) => addCost(`F${line}`, ['R'], { bill: { bill: 'B', line }, date: T(-3) });
    expect(add(1)).toEqual(refusedBy(76));
    done(add(2));
    done(add(3));
    expect(worth('R')).toEqual(['1080']);
    closeThrough(T(-1));
    expect(lines()).toEqual([{ stock: '1080', Freight: '-50', 'purchased services': '-30', 'cost of goods': '-1000' }]);
  });

  it('EX-03-117 a set cost, and then a price', () => {
    moveTo(T(-5));
    buyDesks(null);
    get('R', 10, -10);
    done(setCost('C', 'R', 90, { date: T(-8) }));
    issued('I', [['DESK', 4]], { date: T(-7) });
    reopen('P');
    done(setLine('P', 1, { price: 100 }));
    confirm('P');
    moveTo(T());
    billed('B', [{ goods: ordered('P'), quantity: 6, amount: 660 }], { date: T(-3) });
    expect([-8, -7, -5, -3].map((day) => left('DESK', T(day)).value)).toEqual(['900', '540', '600', '636']);
    expect(valueRows('I')).toEqual([[T(-7), 'average', '-360'], [T(-5), 'average', '-40'], [T(-3), 'average', '-24']]);
    expect(valueRows('R').slice(-2)).toEqual([[T(-3), 'price, expected', '-600'], [T(-3), 'price', '660']]);

    begin();
    buyDesks(null);
    get('R', 10, -10);
    done(setCost('C1', 'R', 90, { date: T(-8) }));
    done(setCost('C2', 'R', 95, { date: T(-6) }));
    done(model.costs.reverse('C2', { date: T(-4) }));
    done(setCost('C3', 'R', 80, { date: T(-7) }));
    expect([-8, -7, -6, -5, -4, 0].map((day) => worth('R', T(day))[0])).toEqual(['900', '800', '950', '950', '800', '800']);
  });

  it.each([['3.33333', '-10', ['3.33', '3.34', '3.33'], 10], ['3.33667', '-10.01', ['3.34', '3.34', '3.33'], 10.01]] as const)(
    'EX-03-118 brought back in parts, one on the same day: received at %s', (cost, gone, back, value) => {
      received('R', [['DESK', 3, cost]], { date: T(-9) });
      sold('A', [['DESK', 3]]);
      done(deliver([['A', 1, 3]], { id: 'D', date: T(-8) }));
      for (const day of [-8, -6, -4]) done(sendBack('D', [[1, 1]], { id: `E${day}`, date: T(day) }));
      expect(worth('D')).toEqual([gone]);
      expect([-8, -6, -4].flatMap((day) => worth(`E${day}`))).toEqual(back);
      expect(left()).toEqual(stock(3, value));
    });

  it('EX-03-119 a return reversed between two others', () => {
    bought('P', [['DESK', 3, { price: '3.33333' }]]);
    get('R', 3, -10);
    sold('A', [['DESK', 3]]);
    done(deliver([['A', 1, 3]], { id: 'D', date: T(-8) }));
    for (const day of [-8, -7]) done(sendBack('D', [[1, 1]], { id: `E${day}`, date: T(day) }));
    expect(worth('E-7')).toEqual(['3.34']);
    done(model.reverseDocument('E-7', 'X', { date: T(-6) }));
    for (const day of [-5, -4]) done(sendBack('D', [[1, 1]], { id: `E${day}`, date: T(day) }));
    expect([worth('E-7', T(-7)), worth('E-7'), worth('X')]).toEqual([['3.34'], ['3.33'], ['-3.33']]);
    expect([worth('E-5'), worth('E-4'), left()]).toEqual([['3.34'], ['3.33'], stock(3, 10)]);
    billed('B', [{ goods: ordered('P'), quantity: 3, amount: 10.6 }], { date: T(-2) });
    expect(['D', 'E-8', 'E-7', 'E-5', 'E-4', 'X'].map((id) => valueRows(id).at(-1))).toEqual(
      ['-0.6', '0.2', '0.2', '0.2', '0.2', '-0.2'].map((amount) => [T(-2), 'average', amount]));
    expect(left()).toEqual(stock(3, 10.6));
  });

  it('EX-03-120 tax that is a cost, in euros', () => {
    euro(T(-9), '0.784');
    done(model.money.saveTaxRate({ code: 'NON-REFUNDABLE', percent: '7.25', isCost: true }));
    bought('P', [['DESK', 10, { price: 13, taxRate: 'NON-REFUNDABLE' }]], { partner: 'HOLZ' });
    get('R', 10);
    expect(worth('R')).toEqual(['177.84']);
    billed('B', [{ goods: ordered('P'), quantity: 10, amount: 130 }], { currency: 'EUR' });
    expect(model.money.showBill('B').lines[0].tax).toBe('9.43');
    expect(worth('R')).toEqual(['177.85']);
    credited('C1', [{ bill: 'B', amount: 100 }], { currency: 'EUR' });
    expect(worth('R')).toEqual(['41.05']);
    credited('C2', [{ bill: 'B', amount: 30 }], { currency: 'EUR' });
    expect(worth('R')).toEqual(['0']);
  });

  it('EX-03-121 a part went back, the rest has no cost', () => {
    received('S', [['DESK', 2, '3.335']], { date: T(-9) });
    buyDesks(null);
    get('R', 10, -8);
    done(sendBack('R', [[1, 3]], { id: 'E', date: T(-5) }));
    expect([worth('R', T(-6)), worth('R'), worth('E')]).toEqual([['33.35'], ['33.36'], ['-10.01']]);
    // With the 6.67 of the two others.
    expect([figure('receivedNotBilled', -6), figure('receivedNotBilled')]).toEqual(['40.02', '30.02']);
    expect(left()).toEqual(stock(9, 30.02));
  });

  it('EX-03-122 a plain receipt billed in part', () => {
    received('R', [['DESK', 6, '10.001']], { date: T(-3) });
    billed('B', [{ goods: plain('R'), quantity: 3, amount: 31.5 }]);
    expect(valueRows('R')).toEqual([[T(-3), 'price, expected', '60.01'], [T(), 'price, expected', '-30'], [T(), 'price', '31.5']]);
    expect(figure('receivedNotBilled')).toBe('30.01');
  });

  it('EX-03-123 freight on goods without a price', () => {
    received('S', [['DESK', 10, 10]], { date: T(-5) });
    buyDesks(null);
    get('R', 10, -3);
    done(addCost('F', ['R'], { amount: 50, date: T(-3) }));
    expect(valueRows('R')).toEqual([[T(-3), 'added', '50'], [T(-3), 'average', '100']]);
    expect([left(), missing()]).toEqual([stock(20, 250), ['DESK']]);
  });

  it('EX-03-124 freight that was credited in part', () => {
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: T(-8) });
    billed('FREIGHT', [{ category: 'Freight', amount: 100 }], { date: T(-7) });
    credited('C', [{ bill: 'FREIGHT', amount: 20 }], { date: T(-6) });
    done(addCost('F', ['R'], { bill: { bill: 'FREIGHT', line: 1 }, date: T(-5) }));
    expect(worth('R')).toEqual(['1080']);
    closeThrough(T(-1));
    expect(lines()).toEqual([{ stock: '1080', Freight: '-80', 'cost of goods': '-1000' }]);
  });

  it('EX-03-125 freight entered late', () => {
    for (const [order, quantity, price] of [['P1', 10, 90], ['P2', 30, 10], ['P3', 60, 5]] as const) {
      buyDesks(price, quantity, order);
      get(`R of ${order}`, quantity, -9, order);
    }
    billed('B1', [{ goods: ordered('P1'), quantity: 10, amount: 1000 }], { date: T(-3) });
    done(addCost('F', ['R of P1', 'R of P2', 'R of P3'], { amount: 100, date: T(-5) }));
    const added = () => ['P1', 'P2', 'P3'].map((order) => valueRows(`R of ${order}`).filter(([, kind]) => kind === 'added'));
    const shares = ['62.5', '18.75', '18.75'].map((amount) => [[T(-5), 'added', amount]]);
    expect(added()).toEqual(shares);
    billed('B2', [{ goods: ordered('P2'), quantity: 30, amount: 360 }]);
    expect(added()).toEqual(shares);
  });

  it('EX-03-126 a price that comes later', () => {
    moveTo(T(-30));
    buyDesks(null, 100);
    moveTo(T(-2));
    get('R', 100, -28);
    issued('I', [['DESK', 40]], { date: T(-20) });
    reopen('P');
    done(setLine('P', 1, { price: 50 }));
    confirm('P');
    expect([left('DESK', T(-3)), left('DESK', T(-2))]).toEqual([stock(60, 0), stock(60, 3000)]);
    expect([valueRows('R'), valueRows('I')]).toEqual([[[T(-2), 'price, expected', '5000']], [[T(-2), 'average', '-2000']]]);

    begin();
    euro(T(-9), '0.80');
    euro(T(-2), '0.784');
    moveTo(T(-5));
    bought('P', [['DESK', 10, { price: 80 }]], { partner: 'HOLZ' });
    get('R', 10, -5);
    moveTo(T(-1));
    reopen('P');
    confirm('P');
    expect([worth('R', T(-2)), worth('R', T(-1))]).toEqual([['1000'], ['1020.41']]);
  });

  it('EX-03-127 no rate yet', () => {
    buy('P', [['DESK', 10, { price: 80 }]], { partner: 'HOLZ' });
    expect(model.confirm('P')).toEqual(refusedBy(55));
    euro(T(), '0.8');
    done(model.confirm('P'));
  });

  it('EX-03-128 zero, but nothing is missing', () => {
    received('R', [['SCREW', 200, '0.004']], { date: T(-3) });
    done(countOf('SCREW', 201));
    expect([worth(model.ledger().at(-1)!.document), missing()]).toEqual([['0'], []]);

    begin();
    received('R', [['DESK', 10]], { reason: 'opening stock', partner: undefined, date: T(-9) });
    sold('A', [['DESK', 4]]);
    done(deliver([['A', 1, 4]], { id: 'D', date: T(-8) }));
    done(sendBack('D', [[1, 2]], { id: 'E', date: T(-7) }));
    expect([worth('E'), model.costs.missing()]).toEqual([['0'], [{ item: 'DESK', document: 'R', line: 1 }]]);
    done(setCost('C', 'R', 90));
    expect([worth('E'), missing()]).toEqual([['180'], []]);
  });

  it('EX-03-129 the margin of a bill that is reversed', () => {
    moveTo('2027-02-10');
    received('R', [['DESK', 10, 115]], { date: '2027-01-10' });
    sold('A', [['DESK', 10, { price: 180 }], ['ASSEMBLY', '3.5', { price: 40 }]]);
    done(deliver([['A', 1, 10]], { date: '2027-01-20' }));
    done(deliver([['A', 2, '3.5']], { date: '2027-01-20' }));
    billed('B', [{ goods: ordered('A'), quantity: 10, amount: 1800 }], { side: 'sales', date: '2027-01-20' });
    billReversed('B', '2027-02-02');
    billed('B2', [{ goods: ordered('A', 2), quantity: 3.5, amount: 140 }], { side: 'sales', date: '2027-02-03' });
    expect(marginsOf()).toEqual([
      ['2027-01-20', '1800', '1150', '650'], ['2027-02-02', '-1800', '-1150', '-650'], ['2027-02-03', '140', '0', '140'],
    ]);
  });

  it('EX-03-130 found without a count', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    received('F', [['DESK', 2]], { reason: 'found', partner: undefined, date: T(-8) });
    expect([worth('F'), missing()]).toEqual([['20'], []]);
    closeThrough(T(-1));
    expect(model.costs.closings()[0].changes).toEqual({ bought: '100', counts: '20' });
    expect(lines()).toEqual([{ stock: '120', 'received, not billed': '-100', 'count differences': '-20' }]);
  });

  it('EX-03-131 reopened to the middle of a month', () => {
    moveTo('2027-03-10');
    const on = (day: string) => `2027-${day}`;
    buyDesks(100);
    done(receive([['P', 1, 10]], { date: on('01-05') }));
    sold('A', [['DESK', 10]]);
    done(deliver([['A', 1, 4]], { date: on('01-07') }));
    issued('S', [['DESK', 1]], { reason: 'scrap', date: on('01-08') });
    billed('B1', [{ goods: ordered('P'), quantity: 6, amount: 660 }], { date: on('01-09') });
    done(deliver([['A', 1, 2]], { date: on('01-18') }));
    done(deliver([['A', 1, 1]], { date: on('02-09') }));
    const closeBoth = () => ['01-31', '02-28'].forEach((day) => closeThrough(on(day)));
    closeBoth();
    expect(left('DESK', on('01-15')).value).toBe('530');
    expect(lines()).toEqual([
      { stock: '318', scrap: '106', 'delivered, not billed': '636', 'received, not billed': '-400', 'cost of goods': '-660' }, { stock: '-106', 'delivered, not billed': '106' },
    ]);
    done(model.closeAccounts(on('01-15')));
    billed('B2', [{ goods: ordered('P'), quantity: 4, amount: 420 }], { date: on('01-20') });
    closeThrough(on('01-31'));
    expect(lines()).toEqual([{ stock: '6', scrap: '2', 'delivered, not billed': '12', 'received, not billed': '400', 'cost of goods': '-420' }]);
    closeThrough(on('02-28'));
    expect(lines()).toEqual([{ stock: '-2', 'delivered, not billed': '2' }]);
    expect(left('DESK', on('01-15')).value).toBe('530');
    // Rule 89: the months begin where the closings that still held had ended.
    expect(model.costs.closings().map(({ from, through }) => [from, through])).toEqual([
      [null, on('01-31')], [on('02-01'), on('02-28')], [null, on('01-31')], [on('02-01'), on('02-28')],
    ]);
  });

  it('EX-03-132 reversed as of a day when some of it was back', () => {
    received('R', [['DESK', 10, 10]], { date: T(-9) });
    sold('A', [['DESK', 10]]);
    done(deliver([['A', 1, 10]], { id: 'D', date: T(-8) }));
    done(sendBack('D', [[1, 3]], { id: 'E', date: T(-7) }));
    done(model.reverseDocument('E', 'E back', { date: T(-2) }));
    expect(model.reverseDocument('D', 'D back', { date: T(-5) })).toEqual(refusedBy(40));
    done(model.reverseDocument('D', 'D back', { date: T(-2) }));
    expect(left()).toEqual(stock(10, 100));
  });

  it.each([
    [true, '83.33', stock(15, 250)], [false, '150', stock(5, 150)],
  ])('EX-03-158 freight on a receipt that partly went back, others in stock: %s', (others, gone, rest) => {
    if (others) received('S', [['DESK', 10, 10]], { date: T(-9) });
    buyDesks(10);
    get('R', 10, -5);
    done(addCost('F', ['R'], { amount: 100, date: T(-4) }));
    done(sendBack('R', [[1, 5]], { id: 'X', date: T(-3) }));
    expect(valueRows('R')).toEqual([
      [T(-5), 'price, expected', '100'], [T(-4), 'added', '100'], [T(-3), 'price, expected', '-50'], [T(-3), 'average', gone],
    ]);
    expect(worth('X')).toEqual([`-${gone}`]);
    expect(left()).toEqual(rest);
  });

  it.each([
    [true, '233.33', '83.33', stock(15, 250)], [false, '200', '100', stock(5, 100)],
  ])('EX-03-159 freight, no price, and a part went back, others in stock: %s', (others, all, gone, rest) => {
    if (others) received('S', [['DESK', 10, 10]], { date: T(-9) });
    buyDesks(null);
    get('R', 10, -5);
    done(addCost('F', ['R'], { amount: 100, date: T(-4) }));
    done(sendBack('R', [[1, 5]], { id: 'X', date: T(-3) }));
    expect(worth('R')).toEqual([all]);
    expect(worth('X')).toEqual([`-${gone}`]);
    expect(left()).toEqual(rest);
    expect(missing()).toEqual(['DESK']);
  });

  it('EX-03-159 a delivery and its reversal on the day of the freight', () => {
    received('S', [['DESK', 10, 10]], { date: T(-9) });
    buyDesks(null);
    get('R', 10, -5);
    done(addCost('F', ['R'], { amount: 100, date: T(-5) }));
    sold('A', [['DESK', 5]]);
    done(deliver([['A', 1, 5]], { id: 'D', date: T(-5) }));
    done(model.reverseDocument('D', 'D back', { date: T(-5) }));
    expect([worth('R'), worth('D'), worth('D back')]).toEqual([['200'], ['-75'], ['75']]);
    expect(left()).toEqual(stock(20, 300));
    expect(missing()).toEqual(['DESK']);
  });

  it('EX-03-160 freight added a second time', () => {
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    billed('B', [{ goods: plain('R'), quantity: 10, amount: 1000 }], { date: T(-9) });
    billed('FREIGHT', [{ category: 'Freight', amount: 50 }], { date: T(-8) });
    const add = (id: string, day: number) => addCost(id, ['R'], { bill: { bill: 'FREIGHT', line: 1 }, date: T(day) });
    done(add('F1', -7));
    done(model.costs.reverse('F1', { date: T(-3) }));
    expect(add('F2', -5)).toEqual(refusedBy(76));
    done(add('F2', -3));
    expect(left('DESK', T(-8))).toEqual(stock(10, 1000));
    for (let day = -7; day <= 0; day++) expect(left('DESK', T(day))).toEqual(stock(10, 1050));
  });

  it('EX-03-184 freight that is on the goods already', () => {
    received('R', [['DESK', 10, 100]], { date: T(-9) });
    billed('B', [{ category: 'Freight', amount: 100 }], { partner: 'PAINTCO', date: T(-8) });
    credited('C', [{ bill: 'B', amount: 20 }], { partner: 'PAINTCO', date: T(-7) });
    const add = (id: string, day: number) => addCost(id, ['R'], { bill: { bill: 'B', line: 1 }, date: T(day) });
    done(add('F', -6));
    expect(worth('R')).toEqual(['1080']);
    expect(model.money.reverseBill('C', 'C back')).toEqual(refusedBy(76));
    done(model.costs.reverse('F', { date: T(-3) }));
    expect(model.money.reverseBill('C', 'C back', { date: T(-4) })).toEqual(refusedBy(76));
    done(model.money.reverseBill('C', 'C back', { date: T(-3) }));
    done(add('F2', -3));
    expect(worth('R')).toEqual(['1100']);
  });

  it('EX-03-280 a cost set for goods that all went back', () => {
    received('S', [['DESK', 10, 5]], { date: T(-9) });
    bought('P', [['DESK', 10, { price: null }]]);
    done(receive([['P', 1, 10]], { id: 'R', date: T(-5) }));
    done(sendBack('R', [[1, 10]], { id: 'back', date: T(-3) }));
    expect(setCost('E', 'R', 50)).toEqual(refusedBy(75));
    done(model.reverseDocument('back', 'back again', { date: T(-2) }));
    done(setCost('E', 'R', 50));
    expect(left()).toEqual(stock(20, 550));
  });
  it('EX-03-286 a cost set for the days before all of it went back', () => {
    received('S', [['DESK', 10, 5]], { date: T(-20), reason: 'opening stock' });
    bought('P', [['DESK', 10, { price: null }]]);
    done(receive([['P', 1, 10]], { id: 'R', date: T(-10) }));
    issued('I', [['DESK', 8]], { date: T(-7) });
    done(sendBack('R', [[1, 10]], { id: 'back', date: T(-5) }));
    const at = (day: number) => [...['R', 'I', 'back'].flatMap((id) => worth(id, T(day))), left('DESK', T(day))];
    const notBilled = (day: number) => model.costs.figures(null, T(day)).receivedNotBilled;
    const without = ['50', '-40', '-50', stock(2, 10)];
    expect(at(0)).toEqual(without);
    expect([notBilled(-6), notBilled(-5), missing()]).toEqual(['50', '0', []]);
    for (const day of [-5, 0]) expect(setCost('E', 'R', 50, { date: T(day) })).toMatchObject({ rule: 75, says: expect.stringContaining(T(-5)) });
    expect(setCost('E', 'R', 50, { date: T(-8) })).toEqual({ ok: true, setUntil: [{ document: 'R', line: 1, day: T(-6) }] });
    expect(at(-6)).toEqual(['500', '-220', stock(12, 330)]);
    expect([notBilled(-6), notBilled(-5)]).toEqual(['500', '0']);
    expect([at(-5), at(0)]).toEqual([without, without]);
    // What the entry changed is dated from T-8 on, and is taken back dated T-5.
    const changed = (id: string, day: number) => String(valueRows(id).filter(([date]) => date === T(day)).reduce((sum, [, , amount]) => sum + Number(amount), 0));
    expect([changed('R', -8), changed('R', -5), changed('I', -7), changed('I', -5)]).toEqual(['450', '-450', '-220', '180']);
    done(model.reverseDocument('back', 'here again', { date: T(-3) }));
    expect([...['R', 'I', 'back', 'here again'].flatMap((id) => worth(id)), left()]).toEqual(['500', '-220', '-275', '275', stock(12, 330)]);
    expect(at(-4)).toEqual(without);
  });
});
