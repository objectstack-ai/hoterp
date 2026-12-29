/** What inspection says about work done outside, on the model: rules 202, 213 and 219 of docs/stages/06-quality/design.md with rules 276 to 278 and 291 of docs/stages/05/design.md. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, line, model, OK, onDay, onHand, receive, refusedBy, reopen as reopenPurchase, setLine, T, takeBack } from './bench';
import { begin as beginWithCosts, billed, ordered } from './cost-bench';
import { recipe, step, toMake } from './making-bench';
import { beginOutside, BRIGHT, COAT, coat, coating, PACK, receiveWork, WELD } from './outside-bench';
import { brokenOutside, outsideBooksOf, type OutsideBooks } from './outside-story';
import { brokenInQuality, qualityBooksOf } from './quality-holds';
import { ANA, decide, has, left, ok, pass, person, reject, statusOf } from './quality-bench';

/** An order for 40 frames, all welded and 20 of them to be coated for 2.00 each. What comes back is inspected. */
beforeEach(() => {
  beginOutside(beginWithCosts);
  model.costs.making.install();
  model.costs.outside.install();
  ok(model.quality.savePlan({ id: 'LOOK', responsible: 'Ana' }));
  recipe('FRAME 2', 'FRAME', [{ item: 'TUBE', quantity: 3, operation: WELD }], {
    operations: [{ number: WELD, name: 'Weld', reported: true }, { number: COAT, name: 'Coat', service: 'COATING', workCenter: 'COATER', plan: 'LOOK' }, { number: PACK, name: 'Pack', reported: true }],
  });
  has([['TUBE', 500]]);
  toMake('W', 40, 'FRAME');
  ok(model.making.saveReport({ id: 'welded', order: 'W', operation: WELD, good: 40 }));
  ok(model.making.postReport('welded'));
});
const order = (paysScrap = false) => coating('P', 20, { price: 2, paysScrap });
/** So many come back, and of these so many are rejected. Gives the hold. */
const rejected = (good = 20, bad = 5, id = 'R') => reject(ok(receiveWork('P', good, 0, { id })).inspections![0], bad);
/** Delivered and open on the purchase order, and on order for the operation. */
const onOrder = () => [line('P').delivered, line('P').open, model.outside.of('W', COAT).onOrder].map(Number);
/** On the purchase order, which is reopened and confirmed again for it. */
const changeOrder = (patch: Parameters<typeof setLine>[2]) => {
  reopenPurchase('P');
  ok(setLine('P', 1, { operation: { order: 'W', number: COAT }, ...patch }));
  ok(model.confirm('P'));
};
const done = () => [step(COAT, 'W').good, step(COAT, 'W').scrapped].map(Number);
const keeps = (day?: string) => model.costs.outside.received('P', 1, day).map((one) => Number(one.keeps));

describe('the supplier of what is inspected, rules 202 and 219', () => {
  it('a report of outside work is inspected by its operation, whatever the supplier\'s item says, and names the supplier', () => {
    ok(model.quality.savePlan({ id: 'DOOR', responsible: 'Ana' }));
    ok(model.quality.setItemPlans('FRAME', { received: 'DOOR', made: 'DOOR' }));
    ok(model.quality.trust('FRAME', BRIGHT));
    ok(model.quality.trust('COATING', BRIGHT));
    order();
    const hold = rejected();
    expect(model.quality.inspection('IN-000001')).toMatchObject({ kind: 'made', plan: 'LOOK', partner: BRIGHT, source: { document: 'R/1' } });
    const { inspections } = ok(decide(hold, 'Inspect Again', 2));
    expect([model.quality.hold(hold), model.quality.inspection(inspections![0]), model.quality.hold(reject(inspections![0], 1))].map(({ partner }) => partner)).toEqual([BRIGHT, BRIGHT, BRIGHT]);
  });

  it('what a supplier made and what it sold of an item stand in one row, and what was made here in none of the suppliers', () => {
    ok(model.quality.setItemPlans('FRAME', { received: 'LOOK', made: 'LOOK' }));
    order();
    rejected(20, 5);
    bought('B', [['FRAME', 10]], { partner: BRIGHT });
    ok(decide(reject(ok(receive([['B', 1, 10]], { partner: BRIGHT })).inspections![0], 4), 'Good after All', 1));
    ok(model.making.saveReport({ id: 'packed', order: 'W', operation: PACK, good: 10 }));
    pass(ok(model.making.postReport('packed')).inspections![0]);
    const month = T().slice(0, 7);
    expect(model.quality.bySupplier()).toEqual([{ supplier: BRIGHT, item: 'FRAME', month, inspected: '30', notOk: '8', percent: '26.7' }]);
    expect(model.quality.byOperation()).toEqual([
      { item: 'FRAME', operation: COAT, month, inspected: '20', notOk: '5', percent: '25' }, { item: 'FRAME', operation: PACK, month, inspected: '10', notOk: '0', percent: '0' },
    ]);
  });

  it('of a receipt that was reversed nothing counts', () => {
    order();
    ok(decide(rejected(), 'Scrap', 2));
    expect(takeBack('R')).toEqual(OK);
    expect([model.quality.bySupplier(), model.quality.byOperation()]).toEqual([[], []]);
  });
});

describe('scrap of pieces that were done outside, rule 213', () => {
  it('goes off what was delivered, comes back on order, and is taken back', () => {
    order();
    const hold = rejected();
    expect([onOrder(), done(), coat('W').at(-1)]).toEqual([[20, 0, 0], [20, 0], 20]);
    expect(decide(hold, 'Scrap', 3)).toEqual(OK);
    expect([onOrder(), done(), coat('W').at(-1), left(hold)]).toEqual([[17, 3, 3], [17, 3], 23, '2']);
    expect(model.document('R').lines).toMatchObject([{ quantity: '20', baseQuantity: '20', work: { good: '17', scrapped: '3', keeps: '17' } }]);
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(OK);
    expect([onOrder(), done(), left(hold)]).toEqual([[20, 0, 0], [20, 0], '5']);
    expect(model.document('R').lines).toMatchObject([{ work: { good: '20', scrapped: '0', keeps: '20' } }]);
  });

  it('beside what was seen at the door, and it is the same whether the clerk or the inspector saw it', () => {
    for (const paysScrap of [false, true]) {
      const id = paysScrap ? 'paid' : 'P';
      coating(id, 20, { price: 2, paysScrap });
      const { inspections } = ok(receiveWork(id, 17, 3, { id: `${id} 1` }));
      ok(decide(reject(inspections![0], 2), 'Scrap'));
      expect([line(id).delivered, line(id).open]).toEqual(paysScrap ? ['20', '0'] : ['15', '5']);
      expect(model.document(`${id} 1`).lines).toMatchObject([{ work: { good: '15', scrapped: '5', keeps: paysScrap ? '20' : '15' } }]);
    }
  });

  it('neither do the other decisions change it, nor the pieces of an operation that is done here', () => {
    order();
    const hold = rejected();
    ok(decide(hold, 'Good after All', 1));
    ok(decide(hold, 'Use as Is', 1));
    ok(decide(reject(ok(decide(hold, 'Inspect Again', 3)).inspections![0], 2), 'Good after All', 1));
    expect([onOrder(), keeps()]).toEqual([[20, 0, 0], [20]]);
    ok(model.quality.setItemPlans('FRAME', { made: 'LOOK' }));
    ok(model.making.saveReport({ id: 'packed', order: 'W', operation: PACK, good: 10 }));
    ok(decide(reject(ok(model.making.postReport('packed')).inspections![0], 4), 'Scrap'));
    expect([onOrder(), step(PACK, 'W').scrapped, onHand('FRAME')]).toEqual([[20, 0, 0], '4', '6']);
  });

  it('what is scrapped by the second inspection counts too, and the supplier can bring it again', () => {
    order();
    ok(decide(reject(ok(decide(rejected(), 'Inspect Again')).inspections![0], 2), 'Scrap'));
    expect(onOrder()).toEqual([18, 2, 2]);
    expect(receiveWork('P', 3)).toEqual(refusedBy(35));
    ok(receiveWork('P', 2));
    expect([onOrder(), done()]).toEqual([[20, 0, 0], [20, 2]]);
  });

  it('is dated that day, and so is *Take Back*, for what the line keeps and what it costs', () => {
    order();
    const hold = rejected();
    billed('bill', [{ goods: ordered('P'), quantity: 20, amount: 40 }], { partner: BRIGHT });
    onDay(2, () => ok(decide(hold, 'Scrap', 4)));
    onDay(5, () => ok(model.quality.takeBack(hold, 1, ANA)));
    onDay(7, () => ok(decide(hold, 'Scrap', 5)));
    const days = [0, 1, 2, 4, 5, 6, 7];
    expect(days.map((day) => keeps(T(day)))).toEqual([[20], [20], [16], [16], [20], [20], [15]]);
    expect(days.map((day) => model.costs.making.cost('W', T(day)).outside)).toEqual(['40', '40', '32', '32', '40', '40', '30']);
    // Rule 293: it is billed, and the pieces are to come again.
    expect(days.map((day) => model.costs.outside.billedAhead(T(day)))).toEqual(['0', '0', '8', '8', '0', '0', '10']);
  });

  it('a work order that is finished has the cost of that day', () => {
    order();
    const hold = rejected();
    ok(decide(hold, 'Good after All', 1));
    onDay(3, () => ok(decide(hold, 'Scrap', 4)));
    onDay(4, () => {
      ok(model.making.saveReport({ id: 'packed', order: 'W', operation: PACK, good: 16 }));
      ok(model.making.postReport('packed'));
      ok(model.making.finish('W'));
      model.costs.run();
    });
    expect(model.costs.making.report('packed').outside).toBe('32');
  });

  it('closing accounts waits for it, rule 88', () => {
    order();
    const hold = rejected();
    model.costs.run();
    expect(model.costs.notValued()).toEqual([]);
    onDay(3, () => ok(decide(hold, 'Scrap', 4)));
    expect([model.costs.notValued(), model.costs.notValued(T(2))]).toEqual([['COATING'], []]);
    onDay(4, () => model.costs.run());
    onDay(5, () => ok(model.quality.takeBack(hold, 1, ANA)));
    expect(model.costs.notValued()).toEqual(['COATING']);
  });

  it('needs the purchase order confirmed or closed, the scrap and *Take Back*, and the others do not', () => {
    order();
    const hold = rejected();
    ok(decide(hold, 'Scrap', 1));
    reopenPurchase('P');
    expect(decide(hold, 'Scrap', 1)).toEqual(refusedBy(213));
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(refusedBy(213));
    expect(decide(hold, 'Good after All', 1)).toEqual(OK);
    ok(model.closeOrder('P'));
    expect(decide(hold, 'Scrap', 1)).toEqual(OK);
    // Nothing is open on a closed one.
    expect(onOrder()).toEqual([18, 0, 0]);
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(OK);
    expect(onOrder()).toEqual([19, 0, 0]);
  });

  it('is refused with *Take Back* when today is closed, unless it is paid, because it changes what the line keeps (rule 13)', () => {
    const holds = [false, true].map((paysScrap) => {
      const id = paysScrap ? 'paid' : 'P';
      coating(id, 10, { price: 2, paysScrap });
      return { paysScrap, hold: reject(ok(receiveWork(id, 10)).inspections![0], 5) };
    });
    for (const { hold } of holds) ok(decide(hold, 'Scrap', 1));
    ok(model.close(T()));
    for (const { paysScrap, hold } of holds) {
      const answer = paysScrap ? OK : refusedBy(13);
      expect(decide(hold, 'Scrap', 1)).toEqual(answer);
      expect(model.quality.takeBack(hold, 1, ANA)).toEqual(answer);
      expect(decide(hold, 'Good after All', 1)).toEqual(OK);
    }
  });

  it('is not taken back once the supplier has brought others, because more would be delivered than was ordered (rule 35)', () => {
    order();
    const hold = rejected();
    ok(decide(hold, 'Scrap', 3));
    ok(receiveWork('P', 2));
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(refusedBy(35));
    expect([onOrder(), left(hold)]).toEqual([[19, 1, 1], '2']);
    changeOrder({ quantity: 22 });
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(OK);
    expect(onOrder()).toEqual([22, 0, 0]);
  });

  it('what is paid is taken back without that, and goes by what the order said when it was scrapped', () => {
    order(true);
    const hold = rejected();
    ok(decide(hold, 'Scrap', 3));
    expect([onOrder(), done(), keeps()]).toEqual([[20, 0, 0], [17, 3], [20]]);
    changeOrder({ paysScrap: false });
    expect(onOrder()).toEqual([20, 0, 0]);
    ok(decide(hold, 'Scrap', 1));
    expect(onOrder()).toEqual([19, 1, 1]);
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(OK);
    expect([onOrder(), done()]).toEqual([[19, 1, 1], [19, 1]]);
  });

  it('what is paid is taken back also when less may exceed the order by now', () => {
    const mayExceed = (percent: number) => ok(model.saveItem({ code: 'COATING', unit: 'piece', decimals: 0, kind: 'service', mayExceed: percent }));
    for (const paysScrap of [true, false]) {
      const id = paysScrap ? 'paid' : 'P';
      mayExceed(10);
      coating(id, 10, { price: 2, paysScrap });
      const hold = reject(ok(receiveWork(id, 11)).inspections![0], 1);
      ok(decide(hold, 'Scrap'));
      mayExceed(0);
      expect(model.quality.takeBack(hold, 1, ANA)).toEqual(paysScrap ? OK : refusedBy(35));
    }
  });

  it('goes with the receipt when that is reversed', () => {
    order();
    const hold = rejected();
    onDay(1, () => ok(decide(hold, 'Scrap', 3)));
    onDay(2, () => expect(takeBack('R')).toEqual(OK));
    expect([onOrder(), done(), statusOf(hold)]).toEqual([[0, 20, 20], [0, 0], 'cancelled']);
    expect([0, 1, 2].map((day) => keeps(T(day)))).toEqual([[20], [17], [0]]);
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(refusedBy(213));
    expect(model.quality.hold(hold).notOk).toBe('5');
  });

  it('a purchase order of which all was scrapped is not cancelled while its receipt is in force (rule 278)', () => {
    order();
    ok(decide(rejected(5, 5), 'Scrap'));
    expect(onOrder()).toEqual([0, 20, 20]);
    expect(model.cancel('P')).toEqual(refusedBy(278));
    ok(takeBack('R'));
    expect(model.cancel('P')).toEqual(OK);
  });

  it('asks for the right to decide, and for none on purchase orders', () => {
    order();
    const hold = rejected();
    expect(decide(hold, 'Scrap', 1, {}, person('Bea', 'purchasing'))).toEqual(refusedBy('role'));
    expect(decide(hold, 'Scrap', 1, {}, ANA)).toEqual(OK);
  });
});

describe('the checks of outside-story.ts and quality-holds.ts', () => {
  it('say when a scrapped piece is still paid, or its supplier is not named', () => {
    order();
    ok(decide(rejected(), 'Scrap', 3));
    const said = (spoil: (books: OutsideBooks) => void = () => undefined) => {
      const books = structuredClone(outsideBooksOf(model));
      spoil(books);
      return brokenOutside(books);
    };
    expect(said()).toEqual([]);
    expect(said(({ purchases: [{ lines: [one] }] }) => void Object.assign(one, { delivered: '20', open: '0' }))).toEqual([`on order for operation ${COAT} of W is 3, and should be 0`, 'delivered on line 1 of P is 20, and should be 17']);
    expect(said(({ receipts: [{ lines: [one] }] }) => void (one.scrappedLater = '0'))).toEqual([
      `good of operation ${COAT} of W is 17, and should be 20`, `scrapped of operation ${COAT} of W is 3, and should be 0`, 'delivered on line 1 of P is 17, and should be 20',
    ]);
    const books = structuredClone(qualityBooksOf(model));
    expect(brokenInQuality(books)).toEqual([]);
    books.inspections[0].partner = null;
    expect(brokenInQuality(books)).toContain('IN-000001 names null, and R/1 came from BRIGHT COATING');
  });
});
