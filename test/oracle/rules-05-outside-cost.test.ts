import { beforeEach, describe, expect, it } from 'vitest';
import { bought, confirm, model, moveTo, OK, onDay, reopen, setLine, T } from './bench';
import { begin, billed, billReversed, credited, ordered, received, valueRows, worth } from './cost-bench';
import { did, issueFor, plan, release, without } from './making-bench';
import { buys } from './money-bench';
import { beginOutside, BRIGHT, coating, PACK, pieces, receiveWork, WELD } from './outside-bench';

// What rules 88, 89, 91, 129 to 131 and 291 to 293 say beyond their examples, for part 5C: what outside work adds to a product, to the month and to its journal.

const done = (answer: unknown) => expect(answer).toMatchObject(OK);
const run = () => model.costs.run();
const [costs, outside] = [() => model.costs.making, () => model.costs.outside];
const bill = (amount: number, rest = {}, id = 'bill', quantity = 20) => billed(id, [{ goods: ordered('P'), quantity, amount }], { partner: BRIGHT, ...rest });
/** 20 FRAME of 60 TUBE and 40 HANGER, 140.00, are to be coated for 6.00 each. */
const started = (more: Parameters<typeof coating>[2] = {}) => {
  received('stock', [['TUBE', 200, 2], ['HANGER', 50, 0.5]]);
  plan('W', 'FRAME', 20);
  release('W');
  coating('P', 20, more);
  done(did('W', WELD, 20));
  done(pieces('issue', 20, [['HANGER', 40]]));
};
const packed = (count = 20, id = 'packed') => done(did('W', PACK, count, 0, { id }));
const made = () => {
  started();
  done(receiveWork('P', 20, 0, { id: 'R' }));
  packed();
  done(model.making.finish('W'));
  run();
};
/** Closes stock and accounts through a day, and gives the journal of it. */
const closed = (day: string) => {
  done(model.close(day));
  done(model.closeAccounts(day));
  const journals = model.costs.export();
  expect(Array.isArray(journals)).toBe(true);
  return (journals as { lines: Record<string, string> }[]).map(({ lines }) => lines);
};

beforeEach(() => beginOutside(() => begin(true, { outsideWorkCosts: true })));

describe('in the value ledger', () => {
  it('the kind *outside* is on what was made, and follows the bill on its day', () => {
    made();
    expect(valueRows('packed')).toEqual([[T(), 'material, expected', '140'], [T(), 'outside, expected', '120']]);
    onDay(3, () => {
      bill(126, { date: T(3) });
      run();
    });
    onDay(5, () => {
      billReversed('bill', T(5));
      run();
    });
    expect(valueRows('packed')).toEqual([[T(), 'material, expected', '140'], [T(), 'outside, expected', '120'], [T(3), 'outside', '6'], [T(5), 'outside', '-6']]);
    expect(costs().rows('W').at(-1)).toEqual({ date: T(5), document: 'packed', kind: 'outside', expected: false, quantity: '0', amount: '-6' });
  });

  it('and goes on into what is made of it, as material', () => {
    made();
    without('S', 'BOARD', 4, [{ item: 'FRAME', quantity: 1, how: 'by hand' }]);
    done(issueFor('S', [['FRAME', 4]], { id: 'I' }));
    done(did('S', 10, 4, 0, { id: 'set' }));
    done(model.making.finish('S', { anyway: true }));
    run();
    expect([worth('I'), costs().report('set')]).toEqual([['-52'], { material: '52', work: '0', outside: '0', together: '52' }]);
    onDay(2, () => {
      bill(130, { date: T(2) });
      run();
    });
    expect([worth('I'), worth('set')]).toEqual([['-54'], ['54']]);
  });

  it('of what the supplier makes altogether, on the line that his receipt brings into stock', () => {
    received('stock', [['BOARD', 30, 1]]);
    plan('D', 'DRAWER', 10);
    release('D');
    done(model.outside.order([{ order: 'D', operation: 10 }], 'P'));
    done(model.confirm('P-1'));
    done(issueFor('D', [['BOARD', 10]], { id: 'I' }));
    run();
    expect(costs().expected('D')).toMatchObject({ material: '10', outside: '90' });
    done(receiveWork('P-1', 10, 0, { id: 'R' }));
    run();
    expect(costs().report('R/1')).toEqual({ material: '10', work: '0', outside: '90', together: '100' });
    expect(costs().inProgress()).toEqual({});
  });

  it('is not there before part 5C, and an order that was finished before it is settled again', () => {
    beginOutside(() => begin(true, { workOrderCosts: true }));
    made();
    expect([costs().cost('W').outside, costs().expected('W'), worth('packed')]).toEqual(['0', expect.objectContaining({ outside: '0', withoutPrice: [] }), ['140']]);
    expect(model.costs.figures(null, T())).not.toHaveProperty('outsideWorkNotBilled');
    outside().install();
    expect(model.costs.notValued()).toEqual(['COATING']);
    run();
    expect([costs().cost('W').outside, worth('packed')]).toEqual(['120', ['260']]);
  });
});

describe('rule 292: when it is worked out again', () => {
  it('also after another Release, and then for the pieces of that', () => {
    started();
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '120', material: '140' });
    done(model.making.reopen('W'));
    done(model.making.save({ id: 'W', product: 'FRAME', from: 'MAIN', to: 'MAIN', quantity: 30 }));
    release('W');
    run();
    expect(costs().expected('W')).toMatchObject({ toMake: '30', outside: '180' });
  });
  it('while it is reopened for the pieces of the last Release', () => {
    started();
    run();
    done(model.making.reopen('W'));
    done(model.making.save({ id: 'W', product: 'FRAME', from: 'MAIN', to: 'MAIN', quantity: 30 }));
    coating('Q', 5, { price: 7 });
    run();
    expect(costs().expected('W')).toMatchObject({ toMake: '20', outside: '140', material: '140' });
  });
  it('also when one line was taken back and another one confirmed since', () => {
    started({ price: 7 });
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '140' });
    done(model.cancel('P'));
    coating('Q', 5, { price: 8 });
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '160' });
  });
  it("at the supplier's price where the newest line has none, also while it is reopened for more", () => {
    /** Of the supplier. A line without a price takes it when it is saved, so it has none at that moment. */
    const offer = (price?: number) => done(model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, unit: 'piece', currency: 'USD', ...(price === undefined ? {} : { price }) }));
    const withoutPrice = (id: string) => {
      offer();
      coating(id, 5, { price: null });
      expect(model.order(id).lines[0].price).toBeNull();
    };
    started({ price: 7 });
    withoutPrice('Q');
    offer(6);
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '120', withoutPrice: [] });
    done(model.making.reopen('W'));
    done(model.making.save({ id: 'W', product: 'FRAME', from: 'MAIN', to: 'MAIN', quantity: 30 }));
    withoutPrice('S');
    offer(8);
    run();
    // Still for the 20 of the last Release.
    expect(costs().expected('W')).toMatchObject({ toMake: '20', outside: '160' });
  });
  it("at the supplier's price for another unit", () => {
    model.saveUnit('COATING', 'box', 10);
    done(model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, price: 50, unit: 'box', currency: 'USD' }));
    plan('W', 'FRAME', 20);
    release('W');
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '100', withoutPrice: [] });
  });
  it('for every outside operation', () => {
    without('X', 'FRAME', 7, [], { operations: [
      { number: 10, name: 'Coat', service: 'COATING', workCenter: 'COATER' }, { number: 20, name: 'Make', service: 'DRAWER WORK', workCenter: 'WORKS' },
    ] });
    run();
    // 7 at 6.00 and 7 at 9.00.
    expect(costs().expected('X')).toMatchObject({ outside: '105' });
  });
  it('and when part 5C is installed later', () => {
    beginOutside(() => begin(true, { workOrderCosts: true }));
    started();
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '0' });
    outside().install();
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '120', material: '140' });
  });
  it('and not when only the supplier\'s price or a rate has changed', () => {
    buys('EUR', { [T()]: '0.5', [T(1)]: '0.4' });
    const price = (amount: number) => done(model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, price: amount, unit: 'piece', currency: 'EUR' }));
    price(3);
    received('stock', [['TUBE', 200, 2], ['HANGER', 50, 0.5]]);
    plan('W', 'FRAME', 20);
    release('W');
    run();
    price(9);
    moveTo(T(1));
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '120' });
  });
  it('an order in another currency counts at the rate of its Confirm', () => {
    buys('EUR', { [T()]: '0.5', [T(1)]: '0.4' });
    done(model.saveSupplier({ code: BRIGHT, currency: 'EUR' }));
    started({ price: 4 });
    moveTo(T(1));
    run();
    expect(costs().expected('W')).toMatchObject({ outside: '160' });
  });
  it('material and work stay as they were', () => {
    started();
    run();
    received('dear', [['TUBE', 1000, 9]]);
    done(model.cancel('P'));
    run();
    // The supplier's price, 6.00 too, stands in for the order.
    expect(costs().expected('W')).toMatchObject({ material: '140', outside: '120' });
    coating('Q', 5, { price: 8 });
    run();
    expect(costs().expected('W')).toMatchObject({ material: '140', outside: '160' });
  });
});

describe('rules 89, 91 and 293: the month and its journal', () => {
  it('received and not billed: the account of production has it, and the bill takes its place', () => {
    made();
    onDay(3, () => {
      expect(closed(T())).toEqual([{ stock: '545', 'received, not billed': '-545' }]);
      expect(model.costs.figures(null, T())).toMatchObject({ receivedNotBilled: '425', outsideWorkNotBilled: '120', outsideWorkNotReceived: '0', billedNotHere: '0' });
    });
    onDay(4, () => {
      bill(126, { date: T(4) });
      run();
    });
    // 6.00 more are on what was made: the bill's 126.00 stand against 120.00 and these.
    onDay(6, () => expect(closed(T(4))).toEqual([{ stock: '6', 'received, not billed': '120', production: '-126' }]));
    expect(outside().production(T(4))).toEqual({ billed: '126', used: '140', made: '-266', notBilled: '0', left: '0' });
  });
  it('billed and not received: it has no entry', () => {
    started();
    bill(120);
    run();
    onDay(3, () => {
      expect(closed(T())).toEqual([{ stock: '285', 'received, not billed': '-425', production: '140' }]);
      expect(model.costs.figures(null, T())).toMatchObject({ outsideWorkNotBilled: '0', outsideWorkNotReceived: '120', billedNotHere: '0' });
    });
    expect(outside().production()).toEqual({ billed: '120', used: '140', made: '0', notBilled: '0', left: '260' });
  });
  it('what a credit differs by its exchange rate stays on the account', () => {
    buys('EUR', { [T()]: '0.5', [T(1)]: '0.4' });
    done(model.saveSupplier({ code: BRIGHT, currency: 'EUR' }));
    started({ price: 3 });
    done(receiveWork('P', 20));
    packed();
    done(model.making.finish('W'));
    bill(60);
    onDay(1, () => {
      credited('credit', [{ bill: 'bill', amount: 10 }], { partner: BRIGHT, date: T(1) });
      run();
    });
    // 60.00 are 120.00, of which a sixth goes. The credit itself is 25.00.
    expect(costs().cost('W').outside).toBe('100');
    expect(outside().production()).toEqual({ billed: '95', used: '140', made: '-240', notBilled: '0', left: '-5' });
    expect(outside().production(T())).toMatchObject({ billed: '120', left: '0' });
  });
  it('what is *settled outside* is in no export, so it stands against opening stock', () => {
    made();
    done(model.money.saveBill({ id: 'S', side: 'purchase', kind: 'settled outside', partner: BRIGHT, lines: [{ goods: ordered('P'), quantity: 20 }] }));
    done(model.money.postBill('S'));
    run();
    expect(outside().notBilled()).toBe('0');
    onDay(3, () => {
      expect(closed(T())).toEqual([{ stock: '545', 'received, not billed': '-425', 'opening stock': '-120' }]);
      expect(model.costs.figures(null, T()).settledOutside).toBe('120');
    });
  });
  it('and a credit that names it is a credit like any other', () => {
    made();
    done(model.money.saveBill({ id: 'S', side: 'purchase', kind: 'settled outside', partner: BRIGHT, lines: [{ goods: ordered('P'), quantity: 20 }] }));
    done(model.money.postBill('S'));
    credited('credit', [{ bill: 'S', amount: 10 }], { partner: BRIGHT });
    run();
    expect(costs().cost('W').outside).toBe('110');
    // Production: 140.00 used, 250.00 made and 120.00 settled outside are 10.00, against which the credit stands in the books.
    onDay(3, () => expect(closed(T())).toEqual([{ stock: '535', 'received, not billed': '-425', 'opening stock': '-120', production: '10' }]));
  });
  it('of a second period the amounts are those at its end', () => {
    started();
    done(receiveWork('P', 10));
    run();
    onDay(2, () => closed(T()));
    onDay(3, () => {
      done(receiveWork('P', 5, 0, { date: T(3) }));
      run();
    });
    onDay(5, () => expect(closed(T(3))).toEqual([{ 'received, not billed': '-30', production: '30' }]));
    expect([T(), T(3)].map((day) => model.costs.figures(T(1), day).outsideWorkNotBilled)).toEqual(['60', '90']);
  });
  it('88: closing does not wait for a bill of the service on a line without an operation', () => {
    made();
    bought('E', [['COATING', 3, { price: 5, warehouse: undefined }]], { partner: BRIGHT });
    expect(model.costs.notValued()).toEqual([]);
    billed('extra', [{ goods: ordered('E'), quantity: 3, amount: 15 }], { partner: BRIGHT });
    expect(model.costs.notValued()).toEqual([]);
    onDay(1, () => closed(T()));
  });
  it('88: and it waits for a Confirm, a bill, a credit, and the reversal of each', () => {
    made();
    const waits = (work: () => unknown) => {
      work();
      const found = model.costs.notValued();
      run();
      expect(model.costs.notValued()).toEqual([]);
      return found.includes('COATING');
    };
    expect([
      () => bill(126), () => credited('credit', [{ bill: 'bill', amount: 10 }], { partner: BRIGHT }), () => billReversed('credit'), () => billReversed('bill'),
      () => {
        reopen('P');
        expect(setLine('P', 1, { price: 7, operation: { order: 'W', number: 20 }, warehouse: undefined })).toEqual(OK);
        confirm('P');
      },
    ].map(waits)).toEqual([true, true, true, true, true]);
  });
  it('88: closing waits until a run has seen what was received, billed and taken back', () => {
    started();
    run();
    const refuses = (n: number) => {
      done(model.close(T(n)));
      expect(model.closeAccounts(T(n))).toMatchObject({ ok: false, rule: 88, says: expect.stringContaining('COATING') });
      run();
      done(model.closeAccounts(T(n)));
    };
    done(receiveWork('P', 20, 0, { id: 'R' }));
    onDay(1, () => refuses(0));
    onDay(2, () => bill(126, { date: T(2) }));
    onDay(3, () => refuses(2));
    onDay(4, () => done(model.reverseDocument('R', 'R reversed', { date: T(4) })));
    onDay(5, () => refuses(4));
    moveTo(T(6));
    expect(model.costs.notValued()).toEqual([]);
  });
});
