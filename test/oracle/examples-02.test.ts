import { beforeEach, describe, expect, it } from 'vitest';
import {
  begin, batch, bought, buy, change, confirm, countOf, deliver, draftDocument, draftOf, free, holds, issue, ITEMS, level, line, model, move,
  next, OK, onHand, orderLines, receive, refusedBy, reopen, REPLACED, reserved, rows, runsLow, SCREW_IN_MAIN, seen, sell,
  sendBack, setLine, sold, start, T, takeBack, using, type Goods, type Rest,
} from './bench';
import { allowedOutcomes, type Deed } from './orders';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';

// The model against the worked examples of docs/stages/02/examples.md, without those of purchase requests: 01, 44 to 48, 73, 74, 76,
// 78, the first case of 79, 80, 84, 95 and the request rows of 53. Each number below is the example's, not the model's.

beforeEach(begin);

describe('from purchase to delivery', () => {
  it('EX-02-02 delivered in parts', () => {
    holds([['DESK', 50]]);
    sold('A', [['DESK', 30]]);
    expect([line('A').reserved, free()]).toEqual(['30', '20']);
    expect(deliver([['A', 1, 10]])).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '10', open: '20', reserved: '20' });
    expect(onHand()).toBe('40');
    expect(deliver([['A', 1, 12]])).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '22', open: '8', reserved: '8' });
    expect([onHand(), free()]).toEqual(['28', '20']);
  });

  it('EX-02-03 received in parts and in another unit', () => {
    bought('P', [['SCREW', 5, { unit: 'box' }]]);
    expect(receive([['P', 1, 2, { unit: 'box' }]])).toEqual(OK);
    expect(receive([['P', 1, 350]])).toEqual(OK);
    expect(line('P')).toMatchObject({ ordered: '1000', delivered: '750', open: '250' });
    expect(onHand('SCREW')).toBe('750');
    expect(model.receive('P', 'R')).toEqual({ ok: true, made: ['R-1'] });
    expect(draftOf('R-1')).toEqual({ partner: 'MILL', warehouse: 'MAIN', lines: [['P', 1, '1.25', 'box']] });
  });

  it('EX-02-04 one delivery for two orders', () => {
    holds([['DESK', 8]]);
    sold('A', [['DESK', 4]], { partner: 'SOUTH' });
    sold('B', [['DESK', 6]], { partner: 'SOUTH' });
    expect(reserved('A', 'B')).toEqual(['4', '4']);
    expect(deliver([['A', 1, 4], ['B', 1, 4]])).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '4', open: '0' });
    expect(line('B')).toMatchObject({ delivered: '4', open: '2', reserved: '0' });
    expect(onHand()).toBe('0');
    expect(rows()).toEqual(['8', '-4', '-4']);
  });

  it('EX-02-05 two customers on one delivery', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 2]]);
    sold('B', [['DESK', 2]], { partner: 'SOUTH' });
    expect(deliver([['A', 1, 2], ['B', 1, 2]])).toEqual(refusedBy(34));
    expect(onHand()).toBe('10');
  });
});

describe('not more than ordered', () => {
  it('EX-02-06 the rest and one more', () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    expect(deliver([['A', 1, 7]])).toEqual(OK);
    expect(deliver([['A', 1, 4]], { id: 'D' })).toEqual(refusedBy(35));
    expect(deliver([['A', 1, 3]], { id: 'D' })).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '10', open: '0' });
    expect(onHand()).toBe('10');
  });

  it('EX-02-07 an allowed percentage', () => {
    model.saveItem({ ...ITEMS.OIL, mayExceed: 5 });
    bought('P', [['OIL', '12.345']], { partner: 'PAINTCO' });
    expect(receive([['P', 1, '12.963']])).toEqual(refusedBy(35));
    expect(receive([['P', 1, '12.962']])).toEqual(OK);
    expect(line('P').open).toBe('0');
    expect(onHand('OIL')).toBe('12.962');
  });

  it('EX-02-08 the percentage and whole pieces', () => {
    model.saveItem({ ...ITEMS.SCREW, mayExceed: 2 });
    bought('P', [['SCREW', 130]]);
    expect(receive([['P', 1, 133]])).toEqual(refusedBy(35));
    expect(receive([['P', 1, 132]], { id: 'R' })).toEqual(OK);
    expect(takeBack('R')).toEqual(OK);
    expect(receive([['P', 1, 100]])).toEqual(OK);
    expect(receive([['P', 1, 33]])).toEqual(refusedBy(35));
    expect(receive([['P', 1, 32]])).toEqual(OK);
  });

  it('EX-02-09 two lines for one order line', () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    expect(deliver([['A', 1, 6], ['A', 1, 5]])).toEqual(refusedBy(35));
    expect(onHand()).toBe('20');
  });

  it('EX-02-10 ten deliveries at once', () => {
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        holds([['DESK', 50]]);
        sold('A', [['DESK', 10]]);
        return model;
      }),
      Array<Deed>(10).fill((on) => using(on, () => void deliver([['A', 1, 3]]))),
      (on) => using(on, () => {
        const states = on.documents().map((id) => on.document(id).status);
        const { delivered, open, reserved } = line('A');
        return { posted: states.filter((state) => state === 'posted').length, refused: states.filter((state) => state === 'draft').length, delivered, open, reserved, onHand: onHand() };
      }),
    );
    expect(outcomes).toEqual([{ posted: 3, refused: 7, delivered: '9', open: '1', reserved: '1', onHand: '41' }]);
  });
});

describe('units', () => {
  it('EX-02-11 a box that changes', () => {
    holds([['SCREW', 1000]]);
    sold('A', [['SCREW', 3, { unit: 'box' }]]);
    model.saveUnit('SCREW', 'box', 250);
    expect(model.deliver('A', 'D')).toEqual({ ok: true, made: ['D-1'] });
    expect(line('A').ordered).toBe('600');
    expect(draftOf('D-1').lines).toEqual([['A', 1, '600', 'piece']]);
    expect(deliver([['A', 1, 3, { unit: 'box' }]], { id: 'D-1' })).toEqual(refusedBy(35));
  });

  it('EX-02-12 gallons', () => {
    holds([['OIL', 20]]);
    sold('A', [['OIL', 2, { unit: 'US gallon' }]]);
    expect(line('A').ordered).toBe('7.571');
    model.deliver('A', 'D');
    expect(draftOf('D-1').lines).toEqual([['A', 1, '2', 'US gallon']]);
    expect(deliver([['A', 1, 1, { unit: 'US gallon' }]], { id: 'D-1' })).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '3.785', open: '3.786' });
    model.deliver('A', 'E');
    expect(draftOf('E-1').lines).toEqual([['A', 1, '3.786', 'litre']]);
  });

  it('EX-02-54 a box that changes between two Confirms', () => {
    bought('P', [['SCREW', 3, { unit: 'box' }]]);
    expect(line('P').ordered).toBe('600');
    model.saveUnit('SCREW', 'box', 250);
    reopen('P');
    expect(change('P', (lines) => [...lines, ...orderLines([['SCREW', 1, { unit: 'box' }]])])).toEqual(OK);
    confirm('P');
    expect([line('P', 1).ordered, line('P', 2).ordered]).toEqual(['600', '250']);
    expect(model.order('P').revision).toBe(2);
  });
});

describe('reserving stock', () => {
  it('EX-02-13 forty orders at once', () => {
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        holds([['DESK', 50]]);
        return model;
      }),
      Array<Deed>(40).fill((on, person) => using(on, () => sold(`A${person}`, [['DESK', 3]]))),
      (on) => {
        const orders = on.orders().map((id) => on.order(id));
        const having = (quantity: string) => orders.filter(({ status, lines }) => status === 'confirmed' && lines[0].reserved === quantity).length;
        return { with3: having('3'), with2: having('2'), with0: having('0'), ...on.available('DESK', 'MAIN') };
      },
    );
    expect(outcomes).toEqual([{ with3: 16, with2: 1, with0: 23, usable: '50', reserved: '50', free: '0', projected: '-70' }]);
  });

  it('EX-02-14 reserved goods are not for others', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 8]]);
    expect(issue([['DESK', 3]])).toMatchObject({ rule: 42, reservedFor: ['A'] });
    expect(move('transfer', [['DESK', 3]])).toEqual(refusedBy(42));
    expect(issue([['DESK', 2]], 'own use')).toEqual(OK);
    expect(issue([['DESK', 1]], 'sample')).toEqual(refusedBy(42));
    expect([onHand(), line('A').reserved, free()]).toEqual(['8', '8', '0']);
  });

  it('EX-02-15 who comes later waits', () => {
    holds([['DESK', 10]]);
    sold('N', [['DESK', 8]]);
    sold('S', [['DESK', 5]], { partner: 'SOUTH' });
    expect(reserved('N', 'S')).toEqual(['8', '2']);
    expect(deliver([['S', 1, 5]])).toEqual(refusedBy(42));
    expect(deliver([['S', 1, 2]])).toEqual(OK);
    expect(onHand()).toBe('8');
    expect(line('S')).toMatchObject({ open: '3', reserved: '0' });
    expect(deliver([['N', 1, 8]])).toEqual(OK);
    expect(onHand()).toBe('0');
  });

  const twoBatches = () => {
    batch('L1', T(30));
    batch('L2', T(30));
    holds([['GLUE', 10, 'L1'], ['GLUE', 10, 'L2']]);
    sold('A', [['GLUE', 15]]);
  };
  it('EX-02-16 reserved across batches', () => {
    twoBatches();
    expect(issue([['GLUE', 5, 'L1']], 'own use')).toEqual(OK);
    expect(issue([['GLUE', 5, 'L2']], 'own use')).toEqual(refusedBy(42));
    expect([onHand('GLUE'), line('A').reserved, free('GLUE')]).toEqual(['15', '15', '0']);
  });

  it('EX-02-17 two batches at the same moment', () => {
    const answers: boolean[] = [];
    const take = (number: string): Deed => (on) => using(on, () => void answers.push(issue([['GLUE', 5, number]], 'own use').ok));
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        answers.length = 0;
        twoBatches();
        return model;
      }),
      [...Array<Deed>(10).fill(take('L1')), ...Array<Deed>(10).fill(take('L2'))],
      (on) => ({ posted: answers.filter(Boolean).length, refused: answers.filter((ok) => !ok).length, onHand: on.onHand('GLUE', 'MAIN') }),
      seen,
    );
    expect(outcomes).toEqual([{ posted: 1, refused: 19, onHand: '15' }]);
  });

  it('EX-02-18 expired goods cannot be reserved', () => {
    batch('L1', T(-1));
    batch('L2', T(30));
    holds([['GLUE', 4, 'L1'], ['GLUE', 10, 'L2']]);
    sold('A', [['GLUE', 12]]);
    expect(line('A')).toMatchObject({ reserved: '10', open: '12' });
    expect(issue([['GLUE', 4, 'L1']], 'scrap')).toEqual(OK);
    expect([line('A').reserved, onHand('GLUE'), free('GLUE')]).toEqual(['10', '10', '0']);
  });

  it('EX-02-19 a count finds less', () => {
    holds([['DESK', 10]]);
    sold('N', [['DESK', 6]]);
    sold('S', [['DESK', 4]], { partner: 'SOUTH' });
    expect(countOf('DESK', 7)).toEqual(OK);
    expect([onHand(), ...reserved('N', 'S'), free()]).toEqual(['7', '6', '4', '-3']);
    expect(model.reservedBeyond()).toEqual([{ item: 'DESK', warehouse: 'MAIN', usable: '7', reserved: '10', orders: ['N', 'S'] }]);
    expect(deliver([['N', 1, 6]])).toEqual(OK);
    expect([onHand(), free()]).toEqual(['1', '-3']);
    expect(deliver([['S', 1, 4]])).toEqual(refusedBy(6));
    expect(deliver([['S', 1, 1]])).toEqual(OK);
    expect(line('S')).toMatchObject({ open: '3', reserved: '3' });
    expect([onHand(), free()]).toEqual(['0', '-3']);
  });

  it('EX-02-20 giving goods to another order', () => {
    holds([['DESK', 10]]);
    sold('N', [['DESK', 8]]);
    sold('S', [['DESK', 5]], { partner: 'SOUTH' });
    const now = () => [...reserved('N', 'S'), free()];
    expect(now()).toEqual(['8', '2', '0']);
    expect(model.release('N')).toEqual(OK);
    expect(now()).toEqual(['0', '2', '8']);
    expect(model.reserve('S')).toEqual(OK);
    expect(now()).toEqual(['0', '5', '5']);
    model.shareOut();
    expect(now()).toEqual(['0', '5', '5']);
    expect(model.reserve('N')).toEqual(OK);
    expect(now()).toEqual(['5', '5', '0']);
  });

  it('EX-02-21 who gets what came in', () => {
    sold('A', [['DESK', 5, { due: T(10) }]]);
    sold('B', [['DESK', 4, { due: T(3) }]]);
    sold('C', [['DESK', 6]]);
    sold('D', [['DESK', 3, { due: T(3) }]]);
    holds([['DESK', 10]]);
    model.shareOut();
    expect(reserved('B', 'D', 'A', 'C')).toEqual(['4', '3', '3', '0']);
    expect(free()).toBe('0');
  });

  it('EX-02-22 bought for an order', () => {
    sold('N', [['DESK', 5, { due: T(1) }]]);
    sold('S', [['DESK', 6, { due: T(9) }]], { partner: 'SOUTH' });
    bought('P', [['DESK', 8, { for: { order: 'S', line: 1 } }]]);
    expect(receive([['P', 1, 8]])).toEqual(OK);
    expect([...reserved('S', 'N'), free()]).toEqual(['6', '0', '2']);
    model.shareOut();
    expect([...reserved('N'), free()]).toEqual(['2', '0']);
  });

  it('EX-02-23 delivered from the other warehouse', () => {
    holds([['DESK', 10]]);
    holds([['DESK', 4]], { to: 'SHOP' });
    sold('A', [['DESK', 6]]);
    expect(deliver([['A', 1, 4]], { warehouse: 'SHOP' })).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '4', open: '2', reserved: '2' });
    expect([onHand(), onHand('DESK', 'SHOP'), free()]).toEqual(['10', '0', '8']);
  });

  it('EX-02-24 a receipt entered by mistake', () => {
    bought('P', [['DESK', 10]]);
    receive([['P', 1, 10]], { id: 'R' });
    sold('A', [['DESK', 8]]);
    expect(takeBack('R')).toEqual(refusedBy(42));
    model.release('A');
    expect(takeBack('R')).toEqual(OK);
    expect(onHand()).toBe('0');
    expect(line('P')).toMatchObject({ delivered: '0', open: '10' });
  });

  it('EX-02-55 a batch expires after it was reserved', () => {
    batch('L2', T(30));
    batch('L3', T(30));
    holds([['GLUE', 10, 'L2'], ['GLUE', 5, 'L3']]);
    sold('A', [['GLUE', 12]]);
    batch('L2', T(-1));
    expect([line('A').reserved, free('GLUE')]).toEqual(['12', '-7']);
    expect(model.reservedBeyond()).toMatchObject([{ item: 'GLUE', warehouse: 'MAIN' }]);
    expect(issue([['GLUE', 1, 'L3']], 'own use')).toEqual(refusedBy(42));
    expect(issue([['GLUE', 10, 'L2']], 'scrap')).toEqual(OK);
    expect(free('GLUE')).toBe('-7');
    expect(deliver([['A', 1, 5, 'L3']])).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '5', open: '7', reserved: '7' });
    expect([onHand('GLUE'), free('GLUE')]).toEqual(['0', '-7']);
  });

  it('EX-02-56 the first confirmation counts', () => {
    for (const leftOpen of [false, true]) {
      begin();
      sold('A', [['DESK', 5, { due: T(3) }]]);
      sold('B', [['DESK', 5, { due: T(3) }]]);
      reopen('A');
      if (!leftOpen) confirm('A');
      holds([['DESK', 6]]);
      model.shareOut();
      expect([...reserved('A', 'B'), free()]).toEqual(leftOpen ? ['0', '5', '1'] : ['5', '1', '0']);
    }
  });

  it('EX-02-57 between two runs of the job', () => {
    sold('A', [['DESK', 5]]);
    holds([['DESK', 5]]);
    sold('B', [['DESK', 5]]);
    model.shareOut();
    expect(reserved('B', 'A')).toEqual(['5', '0']);
  });

  it('EX-02-58 a date moves', () => {
    sold('A', [['DESK', 5, { due: T(10) }]]);
    sold('B', [['DESK', 5, { due: T(3) }]]);
    expect(model.changeDates('A', [1], T(1))).toEqual(OK);
    holds([['DESK', 4]]);
    model.shareOut();
    expect(reserved('A', 'B')).toEqual(['4', '0']);
    expect(model.order('A').revision).toBe(1);
  });

  it.each([
    ['by hand', '6', ['MAIN', '2']],
    ['into SHOP', '0', ['SHOP', '8']],
    ['reopened', '0', ['MAIN', '8']],
    ['closed', '0', ['MAIN', '8']],
    ['expired', '0', ['MAIN', '0']],
  ])('EX-02-59 when goods bought for an order are not reserved for it: %s', (difference, forSouth, [warehouse, left]) => {
    const item = difference === 'expired' ? 'GLUE' : 'DESK';
    if (item === 'GLUE') batch('L1', T(-1));
    sold('S', [[item, 6]], { partner: 'SOUTH', reserve: difference === 'by hand' ? 'by hand' : 'when confirmed' });
    bought('P', [[item, 8, { for: { order: 'S', line: 1 } }]]);
    if (difference === 'reopened') reopen('S');
    if (difference === 'closed') model.closeOrder('S');
    expect(receive([['P', 1, 8, item === 'GLUE' ? 'L1' : undefined]], { warehouse })).toEqual(OK);
    expect([line('S').reserved, free(item, warehouse)]).toEqual([forSouth, left]);
  });

  it('EX-02-60 Reserve and Release', () => {
    holds([['DESK', 10]]);
    sell('A', [['DESK', 4]]);
    expect(model.reserve('A')).toEqual(refusedBy(41));
    confirm('A');
    reopen('A');
    expect(model.reserve('A')).toEqual(refusedBy(41));
    expect(model.release('A')).toEqual(OK);
    expect(free()).toBe('10');
    confirm('A');
    expect(line('A').reserved).toBe('0');
    expect(model.order('A').reserve).toBe('by hand');
  });

  it('EX-02-61 the job and a delivery at once', () => {
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        holds([['DESK', 4]]);
        sold('A', [['DESK', 10]]);
        holds([['DESK', 10]]);
        return model;
      }),
      [(on) => void on.shareOut(), (on) => using(on, () => expect(deliver([['A', 1, 4]])).toEqual(OK))],
      (on) => using(on, () => {
        on.shareOut();
        const { delivered, open, reserved } = line('A');
        return { delivered, open, reserved, onHand: onHand(), free: free() };
      }),
    );
    expect(outcomes).toEqual([{ delivered: '4', open: '6', reserved: '6', onHand: '10', free: '4' }]);
  });

  it('EX-02-62 two receipts for one order at once', () => {
    const bring = (order: string, number: string): Deed => (on) => using(on, () => expect(receive([[order, 1, 5, number]])).toEqual(OK));
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        for (const number of ['L1', 'L2']) batch(number, T(30));
        sold('S', [['GLUE', 6]], { partner: 'SOUTH' });
        for (const id of ['P1', 'P2']) bought(id, [['GLUE', 5, { for: { order: 'S', line: 1 } }]]);
        return model;
      }),
      [bring('P1', 'L1'), bring('P2', 'L2')],
      (on) => using(on, () => ({ reserved: line('S').reserved, free: free('GLUE') })),
    );
    expect(outcomes).toEqual([{ reserved: '6', free: '4' }]);
  });
});

describe('what the app proposes', () => {
  it('EX-02-25 what can leave now', () => {
    holds([['DESK', 6], ['SCREW', 500]]);
    sold('A', [['DESK', 10], ['DESK', 5, { warehouse: 'SHOP' }], ['SCREW', 100], ['ASSEMBLY', 2]]);
    expect(model.deliver('A', 'D')).toEqual({ ok: true, made: ['D-1'] });
    expect(draftOf('D-1')).toEqual({
      partner: 'NORTH', warehouse: 'MAIN', lines: [['A', 1, '6', 'piece'], ['A', 3, '100', 'piece'], ['A', 4, '2', 'hour']],
    });
    expect(model.deliver('A', 'E')).toEqual({ ok: true, made: [], drafts: ['D-1'] });
  });

  it('EX-02-26 free goods count too', () => {
    holds([['DESK', 10]]);
    sold('N', [['DESK', 7]]);
    sold('S', [['DESK', 2], ['DESK', 4]], { partner: 'SOUTH', reserve: 'by hand' });
    expect([line('S', 1).reserved, line('S', 2).reserved]).toEqual(['0', '0']);
    model.deliver('S', 'D');
    expect(draftOf('D-1').lines).toEqual([['S', 1, '2', 'piece'], ['S', 2, '1', 'piece']]);
  });

  const price = (item: string, unit: string, from: number, amount: string, customer?: string) =>
    model.addSalesPrice({ item, unit, currency: 'USD', from: T(from), price: amount, customer });
  /** Lines without a price of their own. */
  const unpriced = (lines: Goods[]): Goods[] => lines.map(([item, quantity, more]) => [item, quantity, { price: undefined, ...more }]);

  it('EX-02-27 a price is found', () => {
    price('SCREW', 'piece', -30, '0.05');
    price('SCREW', 'box', -30, '9.00');
    price('SCREW', 'piece', -10, '0.044', 'NORTH');
    price('SCREW', 'piece', 1, '0.04', 'NORTH');
    const lines = unpriced([['SCREW', 1, { unit: 'box' }], ['SCREW', 10]]);
    sell('N', lines);
    sell('S', lines, { partner: 'SOUTH' });
    expect([line('N', 1).price, line('N', 2).price]).toEqual(['8.8', '0.044']);
    expect([line('S', 1).price, line('S', 2).price]).toEqual(['9', '0.05']);
    sell('E', lines.slice(0, 1), { currency: 'EUR' });
    expect(line('E').price).toBe(null);
    expect(model.confirm('E')).toEqual(refusedBy(28));
  });

  it('EX-02-63 several orders share what is free', () => {
    holds([['DESK', 6]]);
    sold('A', [['DESK', 3]], { partner: 'SOUTH', reserve: 'by hand' });
    sold('B', [['DESK', 5]], { partner: 'SOUTH', reserve: 'by hand' });
    expect(model.deliver([{ order: 'B', line: 1 }, { order: 'A', line: 1 }], 'D')).toEqual({ ok: true, made: ['D-1'] });
    expect(draftOf('D-1').lines).toEqual([['A', 1, '3', 'piece'], ['B', 1, '3', 'piece']]);
  });

  it('EX-02-64 services on their own', () => {
    sold('A', [['ASSEMBLY', 4]]);
    sold('B', [['DESK', 1], ['ASSEMBLY', 2]]);
    expect(model.deliver('A', 'D')).toEqual({ ok: true, made: ['D-1'] });
    expect(draftOf('D-1')).toEqual({ partner: 'NORTH', warehouse: undefined, lines: [['A', 1, '4', 'hour']] });
    expect(model.postDocument('D-1')).toEqual(OK);
    expect(rows()).toEqual([]);
    expect(line('A')).toMatchObject({ delivered: '4', open: '0' });
    expect(model.deliver('B', 'E')).toEqual({ ok: true, made: [] });
  });

  it('EX-02-65 the latest price, and a price for the base unit', () => {
    price('SCREW', 'piece', -30, '0.05');
    price('SCREW', 'piece', -5, '0.06');
    sell('A', unpriced([['SCREW', 10]]));
    sell('B', unpriced([['SCREW', 10]]), { date: T(-10) });
    expect([line('A').price, line('B').price]).toEqual(['0.06', '0.05']);
    model.saveSupplierItem({ item: 'OIL', supplier: 'PAINTCO', unit: 'litre', currency: 'USD', price: '2.33333' });
    bought('P', unpriced([['OIL', 1, { unit: 'US gallon' }], ['DESK', 1]]), { partner: 'PAINTCO' });
    expect(line('P', 1)).toMatchObject({ price: '8.83261', amount: '8.83' });
    expect(line('P', 2)).toMatchObject({ price: null, amount: null });
    expect(model.order('P')).toMatchObject({ total: '8.83', withoutPrice: 1 });
  });

  it('EX-02-66 the item of a line changes', () => {
    price('DESK', 'piece', -30, '180');
    price('SCREW', 'piece', -30, '0.05');
    sell('A', [['DESK', 2, { price: '170.00' }]]);
    setLine('A', 1, { quantity: 3 });
    expect(line('A').price).toBe('170');
    setLine('A', 1, { item: 'SCREW' });
    expect(line('A')).toMatchObject({ price: '0.05', amount: '0.15' });
  });

  it('EX-02-102 two prices for everybody', () => {
    expect(price('DESK', 'piece', 0, '180')).toEqual(OK);
    expect(price('DESK', 'piece', 0, '185')).toEqual(refusedBy('document'));
    expect(price('DESK', 'piece', 0, '185', 'NORTH')).toEqual(OK);
  });
});

describe('money', () => {
  it('EX-02-28 amounts', () => {
    sell('A', [['DESK', 3, { price: '19.99' }], ['DESK', 1, { price: '1.005' }], ['DESK', 7, { price: '12.345', discount: '2.5' }]]);
    expect(model.order('A').lines.map((one) => one.amount)).toEqual(['59.97', '1.01', '84.25']);
    expect(model.order('A').total).toBe('145.23');
  });

  it('EX-02-29 currencies with other decimals', () => {
    sell('J', [['DESK', 3, { price: '33.5' }]], { currency: 'JPY' });
    sell('K', [['OIL', '1.5', { price: '2.3335' }]], { currency: 'KWD' });
    expect([line('J').amount, line('K').amount]).toEqual(['101', '3.5']);
  });
});

describe('changing, closing, cancelling', () => {
  it('EX-02-30 a lower quantity', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 4]]);
    reopen('A');
    expect(line('A')).toMatchObject({ ordered: '10', open: '6', reserved: '6' });
    expect(deliver([['A', 1, 2]])).toEqual(refusedBy(34));
    setLine('A', 1, { quantity: 3 });
    expect(model.confirm('A')).toEqual(refusedBy(31));
    setLine('A', 1, { quantity: 7 });
    confirm('A');
    expect(model.order('A').revision).toBe(2);
    expect(line('A')).toMatchObject({ ordered: '7', open: '3', reserved: '3' });
    expect(free()).toBe('3');
  });

  it('EX-02-31 a higher quantity', () => {
    holds([['DESK', 8]]);
    sold('A', [['DESK', 6]]);
    reopen('A');
    setLine('A', 1, { quantity: 10 });
    expect(line('A')).toMatchObject({ ordered: '6', reserved: '6' });
    confirm('A');
    expect(line('A')).toMatchObject({ ordered: '10', reserved: '8', open: '10' });
    expect(free()).toBe('0');
  });

  it('EX-02-32 lines of a reopened order', () => {
    holds([['DESK', 10], ['SCREW', 100]]);
    sold('A', [['DESK', 4], ['SCREW', 50]]);
    deliver([['A', 1, 1]]);
    reopen('A');
    expect(change('A', (lines) => lines.slice(1))).toEqual(refusedBy(31));
    expect(setLine('A', 2, { item: 'OIL' })).toEqual(refusedBy(31));
    expect(change('A', (lines) => lines.slice(0, 1))).toEqual(OK);
    confirm('A');
    expect(free('SCREW')).toBe('100');
    expect(line('A')).toMatchObject({ ordered: '4', open: '3', reserved: '3' });
  });

  it('EX-02-33 the rest is not coming', () => {
    holds([['DESK', 7]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 7]]);
    holds([['DESK', 3]]);
    model.shareOut();
    expect(line('A')).toMatchObject({ open: '3', reserved: '3' });
    expect(model.closeOrder('A')).toEqual(OK);
    expect(line('A')).toMatchObject({ open: '0', reserved: '0' });
    expect(free()).toBe('3');
    reopen('A');
    confirm('A');
    expect(model.order('A').revision).toBe(2);
    expect(line('A')).toMatchObject({ ordered: '10', delivered: '7', open: '3', reserved: '3' });
  });

  it('EX-02-34 cancelling', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 5]]);
    deliver([['A', 1, 2]], { id: 'D' });
    expect(model.cancel('A')).toEqual(refusedBy(32));
    expect(takeBack('D')).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '0', open: '5', reserved: '3' });
    expect(onHand()).toBe('10');
    expect(model.cancel('A')).toEqual(OK);
    expect(line('A')).toMatchObject({ open: '0', reserved: '0' });
    expect(free()).toBe('10');
    expect(model.reopen('A')).toEqual(refusedBy(30));
  });

  it('EX-02-35 reopened while a delivery is posted', () => {
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        holds([['DESK', 10]]);
        sold('A', [['DESK', 5]]);
        return model;
      }),
      [(on) => expect(on.reopen('A')).toEqual(OK), (on) => using(on, () => void deliver([['A', 1, 5]]))],
      (on) => using(on, () => ({ status: on.order('A').status, delivered: line('A').delivered, onHand: onHand() })),
    );
    expect(outcomes).toHaveLength(2);
    expect(outcomes).toEqual(expect.arrayContaining([
      { status: 'draft', delivered: '5', onHand: '5' },
      { status: 'draft', delivered: '0', onHand: '10' },
    ]));
  });

  it('EX-02-67 what Confirm refuses', () => {
    const answerTo = (lines: Goods[], rest?: Rest) => {
      const id = `order ${next()}`;
      sell(id, lines, rest);
      return model.confirm(id);
    };
    model.saveCustomer({ code: 'WEST', active: false });
    expect(answerTo([['DESK', 1]], { partner: 'WEST' })).toEqual(refusedBy(29));
    model.saveItem({ ...ITEMS.SCREW, active: false });
    expect(answerTo([['SCREW', 1]])).toEqual(refusedBy(29));
    expect(answerTo([['DESK', 1, { warehouse: undefined }]])).toEqual(refusedBy(29));
    expect(answerTo([['DESK', 1]], { date: T(1) })).toEqual(refusedBy(29));
    expect(answerTo([['DESK', 1, { due: T(-1) }]])).toEqual(refusedBy(29));
    expect(answerTo([['ASSEMBLY', 1, { warehouse: 'MAIN' }]])).toEqual(refusedBy(29));
    expect(answerTo([['DESK', 1]])).toEqual(OK);
    sold('A', [['DESK', 1]]);
    reopen('A');
    model.saveItem({ ...ITEMS.DESK, active: false });
    expect(model.confirm('A')).toEqual(OK);
  });

  it('EX-02-68 lower than what was delivered', () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 10]], { id: 'D' });
    expect(sendBack('D', [[1, 4]])).toEqual(OK);
    reopen('A');
    setLine('A', 1, { quantity: 6 });
    expect(model.confirm('A')).toEqual(refusedBy(31));
    setLine('A', 1, { quantity: 10 });
    confirm('A');
    expect(line('A')).toMatchObject({ ordered: '10', returned: '4', open: '0' });
  });

  it('EX-02-69 a line that got more than ordered', () => {
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 10 });
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    expect(deliver([['A', 1, 11]])).toEqual(OK);
    reopen('A');
    confirm('A');
    expect(line('A').open).toBe('0');
    reopen('A');
    setLine('A', 1, { quantity: 9 });
    expect(model.confirm('A')).toEqual(refusedBy(31));
  });

  it('EX-02-70 nothing is posted for a reopened or cancelled order', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 5]]);
    deliver([['A', 1, 2]], { id: 'D' });
    reopen('A');
    expect(sendBack('D', [[1, 1]])).toEqual(refusedBy(38));
    expect(takeBack('D')).toEqual(refusedBy(40));
    sold('B', [['DESK', 1]]);
    model.deliver('B', 'E');
    expect(model.cancel('B')).toEqual(OK);
    expect(model.postDocument('E-1')).toEqual(refusedBy(34));
  });

  it('EX-02-52 five hundred lines', () => {
    const lines = (count: number) => Array.from({ length: count }, (): Goods => ['DESK', 1]);
    buy('P501', lines(501));
    expect(model.confirm('P501')).toEqual(refusedBy(29));
    buy('P500', lines(500));
    expect(model.confirm('P500')).toEqual(OK);
  });

  it('EX-02-77 linked lines have the same item', () => {
    sell('A', [['DESK', 1]]);
    buy('P', [['SCREW', 1, { for: { order: 'A', line: 1 } }]]);
    expect(model.confirm('P')).toEqual(refusedBy(29));
  });
});

describe('returns and reversals', () => {
  const delivered10 = () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    expect(deliver([['A', 1, 10]], { id: 'D' })).toEqual(OK);
  };
  /** EX-02-37 up to and with the replacement. */
  const replaced = () => {
    delivered10();
    expect(sendBack('D', [[1, 2, REPLACED]], { id: 'B' })).toEqual(OK);
    expect(line('A')).toMatchObject({ toBeReplaced: '2', open: '2' });
    expect(onHand()).toBe('12');
    expect(deliver([['A', 1, 2]], { id: 'E' })).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '12', returned: '2', net: '10', open: '0' });
    expect(onHand()).toBe('10');
  };

  it('EX-02-36 sent back', () => {
    delivered10();
    expect(sendBack('D', [[1, 2]])).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '10', returned: '2', net: '8', open: '0' });
    expect(onHand()).toBe('12');
  });

  it('EX-02-37 sent back and replaced', () => {
    replaced();
    expect(sendBack('D', [[1, 9]])).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 8]])).toEqual(OK);
    expect(line('A')).toMatchObject({ returned: '10', net: '2', open: '0' });
    expect(onHand()).toBe('18');
  });

  it('EX-02-38 reversing in the right order', () => {
    replaced();
    expect(takeBack('D')).toEqual(refusedBy(40));
    expect(takeBack('B')).toEqual(refusedBy(35));
    expect(takeBack('E')).toEqual(OK);
    expect([onHand(), line('A').open]).toEqual(['12', '2']);
    expect(takeBack('B')).toEqual(OK);
    expect([onHand(), line('A').returned, line('A').open]).toEqual(['10', '0', '0']);
    expect(takeBack('D')).toEqual(OK);
    expect([onHand(), line('A').delivered, line('A').open]).toEqual(['20', '0', '10']);
  });

  it('EX-02-39 a batch comes back', () => {
    batch('L1');
    holds([['GLUE', 8, 'L1']]);
    sold('A', [['GLUE', 2, { unit: 'pail' }]]);
    deliver([['A', 1, 2, { unit: 'pail', batch: 'L1' }]], { id: 'D' });
    expect(line('A').delivered).toBe('5');
    expect(sendBack('D', [[1, 3]])).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN', 'L1')).toBe('6');
    expect(sendBack('D', [[1, 1, { unit: 'pail' }]])).toEqual(refusedBy(38));
  });

  it('EX-02-40 sent back to the supplier', () => {
    bought('P', [['DESK', 10]]);
    receive([['P', 1, 10]], { id: 'R' });
    sold('A', [['DESK', 8]]);
    expect(sendBack('R', [[1, 5]])).toEqual(refusedBy(42));
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect(onHand()).toBe('8');
    expect(line('P')).toMatchObject({ delivered: '10', returned: '2', net: '8', open: '0' });
  });

  it('EX-02-41 reversing on a closed order', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 7]], { id: 'D' });
    model.closeOrder('A');
    expect(takeBack('D')).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '0', open: '0' });
    expect(onHand()).toBe('10');
    expect(sendBack('D', [[1, 1, REPLACED]])).toEqual(refusedBy(38));
  });

  it('EX-02-71 a return on a closed order', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 7]], { id: 'D' });
    model.closeOrder('A');
    expect(sendBack('D', [[1, 1, REPLACED]])).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 1]], { date: T(-1) })).toEqual(refusedBy(38));
    expect(sendBack('D', [[1, 1]], { warehouse: 'SHOP' })).toEqual(OK);
    expect(line('A')).toMatchObject({ returned: '1', net: '6', open: '0' });
    expect([onHand(), onHand('DESK', 'SHOP')]).toEqual(['3', '1']);
  });

  it('EX-02-104 what was delivered in all', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 5]]);
    deliver([['A', 1, 5]], { id: 'D1' });
    model.reverseDocument('D1', 'D2');
    deliver([['A', 1, 3]], { id: 'D3' });
    sendBack('D3', [[1, 1]], { id: 'D4' });
    expect(['D1', 'D2', 'D3', 'D4'].map((id) => model.document(id).status)).toEqual(['reversed', 'reversal', 'posted', 'posted']);
    expect(line('A')).toMatchObject({ delivered: '3', returned: '1', net: '2', open: '2' });
    expect(onHand()).toBe('8');
  });
});

describe('services', () => {
  const together = () => {
    holds([['DESK', 5]]);
    sold('A', [['DESK', 2], ['ASSEMBLY', '3.5']]);
    expect([line('A', 1).reserved, line('A', 2).reserved]).toEqual(['2', '0']);
    expect(deliver([['A', 1, 2], ['A', 2, '3.5']], { id: 'D' })).toEqual(OK);
  };

  it('EX-02-42 goods and a service', () => {
    together();
    expect(line('A', 1)).toMatchObject({ delivered: '2', open: '0' });
    expect(line('A', 2)).toMatchObject({ delivered: '3.5', open: '0' });
    expect(rows()).toEqual(['5', '-2']);
  });

  it('EX-02-43 a service has no stock', () => {
    together();
    const movement = { id: 'M', type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ item: 'ASSEMBLY', quantity: 1 }] } as const;
    expect(model.save({ ...movement, lines: [...movement.lines] })).toEqual(refusedBy(50));
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    expect(model.enter('C', 'ASSEMBLY', null, 1)).toEqual(refusedBy(50));
    expect(model.saveLevel({ item: 'ASSEMBLY', warehouse: 'MAIN', minimum: 1, target: 2 })).toEqual(refusedBy(50));
    expect(model.saveItem({ ...ITEMS.ASSEMBLY, kind: 'stock' })).toEqual(refusedBy(50));
  });

  it('EX-02-72 reversing goods and a service', () => {
    together();
    expect(sendBack('D', [[2, 1]])).toEqual(refusedBy(38));
    expect(takeBack('D')).toEqual(OK);
    expect(line('A', 1)).toMatchObject({ delivered: '0', open: '2', reserved: '0' });
    expect(line('A', 2)).toMatchObject({ delivered: '0', open: '3.5' });
    expect(onHand()).toBe('5');
    expect(rows()).toEqual(['5', '-2', '2']);
  });

  it('EX-02-113 who posts a service', () => {
    holds([['DESK', 5]]);
    sold('N', [['ASSEMBLY', 2]]);
    sold('S', [['DESK', 1], ['ASSEMBLY', 1]], { partner: 'SOUTH' });
    expect(deliver([['N', 1, 2]], { by: ['sales'], warehouse: undefined })).toEqual(OK);
    expect(deliver([['S', 1, 1], ['S', 2, 1]], { by: ['sales'] })).toEqual(refusedBy('role'));
  });
});

describe('running low', () => {
  const screws = () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    holds([['SCREW', 90]]);
  };
  const quantitiesOf = (id: string) => model.order(id).lines.map(({ item, quantity, unit }) => [item, quantity, unit]);

  it('EX-02-75 ordering straight from running low', () => {
    screws();
    level(100, 400);
    expect(model.orderLow(SCREW_IN_MAIN, 'P')).toEqual({ ok: true, made: ['P-1'] });
    expect(model.order('P-1').partner).toBe('MILL');
    expect(quantitiesOf('P-1')).toEqual([['SCREW', '310', 'piece']]);
    expect(model.orderLow(SCREW_IN_MAIN, 'Q')).toMatchObject({ made: [], drafts: ['P-1'], left: [{ item: 'SCREW' }] });
    expect(runsLow().low).toBe(true);
    confirm('P-1');
    expect(runsLow()).toEqual({ projected: '400', low: false, suggested: null });
  });

  it('EX-02-79, the second case: a draft made by hand', () => {
    screws();
    level(200, 400);
    buy('P', [['SCREW', 100]]);
    expect(runsLow()).toEqual({ projected: '90', low: true, suggested: '310' });
    expect(model.orderLow(SCREW_IN_MAIN, 'Q')).toEqual({ ok: true, made: ['Q-1'], partly: ['P'] });
    expect(quantitiesOf('Q-1')).toEqual([['SCREW', '210', 'piece']]);
  });

  it('EX-02-82 pressed again before the next check', () => {
    screws();
    level(100, 400);
    model.checkLevels();
    model.orderLow(SCREW_IN_MAIN, 'P');
    expect(quantitiesOf('P-1')).toEqual([['SCREW', '310', 'piece']]);
    confirm('P-1');
    expect(model.orderLow(SCREW_IN_MAIN, 'Q')).toMatchObject({ ok: true, made: [] });
    expect(model.available('SCREW', 'MAIN').projected).toBe('400');
  });

  it('EX-02-90 a sales order and running low', () => {
    screws();
    level(50, 200);
    sold('A', [['SCREW', 50]]);
    expect(runsLow()).toEqual({ projected: '40', low: true, suggested: '160' });
    reopen('A');
    expect(runsLow()).toEqual({ projected: '40', low: true, suggested: '160' });
    model.closeOrder('A');
    expect(runsLow()).toEqual({ projected: '90', low: false, suggested: null });
  });

  it('EX-02-94 orders on both sides and running low', () => {
    screws();
    level(100, 400);
    bought('P', [['SCREW', 1, { unit: 'box' }]]);
    sold('A', [['SCREW', 150]]);
    expect(runsLow()).toEqual({ projected: '140', low: false, suggested: null });
    sold('B', [['SCREW', 80]]);
    expect(runsLow()).toEqual({ projected: '60', low: true, suggested: '340' });
  });

  it('EX-02-98 two buyers press Order', () => {
    const answers: unknown[] = [];
    const press: Deed = (on, person) => answers.push(on.orderLow(SCREW_IN_MAIN, `P${person}`));
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        screws();
        level(100, 400);
        return model;
      }),
      [press, press],
      (on) => on.orders().map((id) => on.order(id).lines.map((one) => one.quantity)),
    );
    expect(outcomes).toEqual([[['310']]]);
    expect(answers).toMatchObject([{ made: ['P0-1'] }, { made: [], drafts: ['P0-1'] }]);
  });
});

describe("with stage 1's rules", () => {
  it('EX-02-49 a delivery dated back', () => {
    holds([['DESK', 10]], { date: T(-2) });
    sold('A', [['DESK', 4]], { date: T(-5) });
    expect(deliver([['A', 1, 4]], { date: T(-3) })).toEqual(refusedBy(14));
    expect(deliver([['A', 1, 4]], { date: T(-1) })).toEqual(OK);
    expect(onHand()).toBe('6');
  });

  it('EX-02-50 a count and a reversed delivery', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 3]]);
    deliver([['A', 1, 3]], { id: 'D' });
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'DESK', null, 7);
    expect(takeBack('D')).toEqual(OK);
    expect(model.postCount('C')).toMatchObject({ rule: 22, again: [{ item: 'DESK' }] });
    expect(onHand()).toBe('10');
  });

  it('EX-02-51 filling in batches on a delivery', () => {
    batch('L1', T(5));
    batch('L2', T(30));
    holds([['GLUE', 3, 'L1'], ['GLUE', 10, 'L2']]);
    sold('A', [['GLUE', 2, { unit: 'pail' }]]);
    model.deliver('A', 'D');
    expect(model.fillDelivery('D-1')).toEqual(OK);
    expect(model.document('D-1').lines).toMatchObject([
      { order: 'A', orderLine: 1, batch: 'L1', quantity: '3', unit: 'kilogram' },
      { order: 'A', orderLine: 1, batch: 'L2', quantity: '2', unit: 'kilogram' },
    ]);
    expect(model.postDocument('D-1')).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '5', open: '0' });
  });

  it('EX-02-99 an item that is no longer sold', () => {
    holds([['DESK', 1]]);
    sold('A', [['DESK', 1]]);
    deliver([['A', 1, 1]], { id: 'D' });
    bought('P', [['DESK', 2]]);
    model.saveItem({ ...ITEMS.DESK, active: false });
    expect(sendBack('D', [[1, 1]])).toEqual(OK);
    expect(receive([['P', 1, 2]])).toEqual(OK);
    expect(move('receipt', [['DESK', 1]])).toEqual(refusedBy(11));
    buy('Q', [['DESK', 1]]);
    expect(model.confirm('Q')).toEqual(refusedBy(29));
    expect(onHand()).toBe('3');
  });

  it('EX-02-100 an expired batch dated back', () => {
    batch('L1', T(-1));
    holds([['GLUE', 5, 'L1']], { date: T(-10) });
    sold('A', [['GLUE', 3]], { date: T(-5) });
    expect(line('A').reserved).toBe('0');
    expect(deliver([['A', 1, 2, 'L1']], { date: T(-2), by: ['clerk'], id: 'D' })).toEqual(refusedBy('role'));
    expect(model.postDocument('D', ['manager'])).toEqual(OK);
    expect(deliver([['A', 1, 1, 'L1']], { by: ['manager'] })).toEqual(refusedBy(16));
    expect(onHand('GLUE')).toBe('3');
    expect(line('A')).toMatchObject({ delivered: '2', open: '1' });
  });

  it.each([
    ['A', '10', true],
    ['B', '8', true],
    ['C', '8', false],
  ])('EX-02-105 a count that is overtaken, case %s', (example, left, again) => {
    holds([['DESK', 10]], { date: T(-5) });
    sold('O', [['DESK', 3]], { date: T(-2) });
    if (example === 'A') {
      deliver([['O', 1, 3]], { id: 'D' });
      expect(countOf('DESK', 7)).toEqual(OK);
      expect(takeBack('D')).toMatchObject(OK);
    } else {
      expect(countOf('DESK', 10)).toEqual(OK);
      expect(deliver([['O', 1, 2]], { date: example === 'B' ? T(-1) : T() })).toMatchObject(OK);
    }
    expect(onHand()).toBe(left);
    expect(model.countings().map(({ againSince }) => againSince !== null)).toEqual([again]);
  });
});

describe('who may do what', () => {
  it('EX-02-53 the role table, without requests', () => {
    holds([['DESK', 10]]);
    sold('S', [['DESK', 2, { price: '100.00' }]], { partner: 'SOUTH' });
    bought('P', [['DESK', 1]]);
    expect(may(['employee'], 'read a sales order')).toBe(false);

    const readsPrice = (order: string, set: PermissionSet) => 'price' in model.order(order, [set]).lines[0];
    expect(readsPrice('S', 'purchasing')).toBe(false);
    expect(receive([['P', 1, 1]], { by: ['purchasing'] })).toEqual(refusedBy('role'));

    expect(model.order('S', ['sales']).lines[0].price).toBe('100');
    expect(readsPrice('P', 'sales')).toBe(false);
    expect(deliver([['S', 1, 2]], { by: ['sales'] })).toEqual(refusedBy('role'));
    buy('Q', [['DESK', 1]]);
    expect(model.confirm('Q', ['sales'])).toEqual(refusedBy('role'));

    expect(may(['clerk'], 'read a sales order')).toBe(true);
    expect(readsPrice('S', 'clerk')).toBe(false);
    expect('total' in model.order('S', ['clerk'])).toBe(false);
    expect(deliver([['S', 1, 2]], { by: ['clerk'], id: 'D' })).toEqual(OK);
    expect(model.reverseDocument('D', 'X', { by: ['clerk'] })).toEqual(refusedBy('role'));
    sell('N', [['DESK', 1]]);
    expect(model.confirm('N', ['clerk'])).toEqual(refusedBy('role'));
    expect(may(['master data'], 'read a sales order')).toBe(false);

    expect(model.reverseDocument('D', 'X', { by: ['manager'] })).toEqual(OK);
    expect(model.release('S', { by: ['manager'] })).toEqual(OK);
    for (const by of [['clerk'], ADMINISTRATOR] as PermissionSet[][]) expect(may(by, "set an order line's delivered or reserved quantity")).toBe(false);
    expect(onHand()).toBe('10');
  });
});

describe('from the second review', () => {
  /** EX-02-81. */
  const anotherItem = () => {
    sell('S', [['DESK', 6]], { partner: 'SOUTH' });
    bought('P', [['DESK', 8, { for: { order: 'S', line: 1 } }]]);
    expect(setLine('S', 1, { item: 'SCREW', price: 1 })).toEqual(OK);
    confirm('S');
    expect(receive([['P', 1, 8]], { id: 'R' })).toEqual(OK);
  };
  it('EX-02-81 the line became another item', () => {
    anotherItem();
    expect(line('S').reserved).toBe('0');
    expect([onHand(), free(), free('SCREW')]).toEqual(['8', '8', '0']);
  });

  it('EX-02-83 a receipt for one order while another is confirmed', () => {
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        for (const number of ['L1', 'L2']) batch(number);
        holds([['GLUE', 6, 'L1']]);
        sold('N', [['GLUE', 10]], { reserve: 'by hand' });
        bought('P', [['GLUE', 10, { for: { order: 'N', line: 1 } }]]);
        sell('S', [['GLUE', 12]], { partner: 'SOUTH' });
        return model;
      }),
      [(on) => using(on, () => expect(receive([['P', 1, 10, 'L2']])).toEqual(OK)), (on) => expect(on.confirm('S')).toEqual(OK)],
      (on) => using(on, () => [...reserved('N', 'S'), free('GLUE')]),
    );
    expect(outcomes).toEqual([['10', '6', '0']]);
  });

  it('EX-02-85 a lower quantity while a replacement is owed', () => {
    holds([['DESK', 20]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 10]], { id: 'D' });
    sendBack('D', [[1, 2, REPLACED]], { id: 'B' });
    reopen('A');
    setLine('A', 1, { quantity: 8 });
    confirm('A');
    expect(line('A')).toMatchObject({ open: '0', toBeReplaced: '2' });
    expect(takeBack('B')).toEqual(refusedBy(35));
    reopen('A');
    setLine('A', 1, { quantity: 7 });
    expect(model.confirm('A')).toEqual(refusedBy(31));
  });

  const returnedAndReplaced = (forSouth: number, jobRuns: boolean) => {
    holds([['DESK', 20]]);
    sold('N', [['DESK', 10]]);
    deliver([['N', 1, 10]], { id: 'D' });
    sendBack('D', [[1, 2, REPLACED]], { id: 'B' });
    if (jobRuns) model.shareOut();
    sold('S', [['DESK', forSouth]], { partner: 'SOUTH' });
  };
  it('EX-02-86 a returned piece that was reserved for its own order', () => {
    returnedAndReplaced(10, true);
    expect([...reserved('N', 'S'), free()]).toEqual(['2', '10', '0']);
    expect(takeBack('B')).toEqual(OK);
    expect(line('N')).toMatchObject({ open: '0', reserved: '0' });
    expect([onHand(), line('S').reserved, free()]).toEqual(['10', '10', '0']);
  });

  it('EX-02-87 a returned piece that others have reserved', () => {
    returnedAndReplaced(12, false);
    expect(takeBack('B')).toEqual(refusedBy(42));
    model.release('S');
    expect(takeBack('B')).toEqual(OK);
    expect([onHand(), line('N').open, free()]).toEqual(['10', '0', '10']);
  });

  it('EX-02-88 nothing to share while too much is reserved', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 6]]);
    sold('B', [['DESK', 4]]);
    expect(countOf('DESK', 7)).toEqual(OK);
    sold('C', [['DESK', 2]]);
    expect([line('C').reserved, free()]).toEqual(['0', '-3']);
    holds([['DESK', 4]]);
    model.shareOut();
    expect([line('C').reserved, free()]).toEqual(['1', '0']);
  });

  it('EX-02-89 closed while a replacement is owed', () => {
    holds([['DESK', 12]]);
    sold('A', [['DESK', 10]]);
    deliver([['A', 1, 10]], { id: 'D' });
    sendBack('D', [[1, 2, REPLACED]]);
    expect(line('A').open).toBe('2');
    model.closeOrder('A');
    expect(line('A').open).toBe('0');
    reopen('A');
    expect(line('A').open).toBe('2');
    confirm('A');
    expect(line('A').reserved).toBe('2');
    expect(model.order('A').revision).toBe(2);
    expect([onHand(), free()]).toEqual(['4', '2']);
  });

  it('EX-02-91 delivered before the job came', () => {
    holds([['DESK', 3]]);
    sold('A', [['DESK', 10]]);
    holds([['DESK', 7]]);
    expect(line('A').reserved).toBe('3');
    expect(deliver([['A', 1, 5]])).toEqual(OK);
    expect(line('A')).toMatchObject({ open: '5', reserved: '0' });
    expect([onHand(), free()]).toEqual(['5', '5']);
    model.shareOut();
    expect(line('A').reserved).toBe('5');
  });

  /** EX-02-92 up to the receipt. */
  const boughtForSouth = (atTheStart = 0) => {
    if (atTheStart > 0) holds([['DESK', atTheStart]]);
    sold('S', [['DESK', 6]], { partner: 'SOUTH' });
    bought('P', [['DESK', 6, { for: { order: 'S', line: 1 } }]]);
    expect(receive([['P', 1, 6]], { id: 'R' })).toEqual(OK);
  };
  const now = () => [onHand(), line('S').reserved, free()];
  it.each([
    ['A', 0, [['6', '6', '0'], ['4', '4', '0'], ['6', '6', '0']]],
    ['B', 2, [['8', '6', '2'], ['6', '6', '0'], ['8', '6', '2']]],
  ])('EX-02-92 goods bought for an order go back, case %s', (_, atTheStart, [received, returned, replacedAgain]) => {
    boughtForSouth(atTheStart);
    expect(now()).toEqual(received);
    expect(sendBack('R', [[1, 2, REPLACED]])).toEqual(OK);
    expect(now()).toEqual(returned);
    expect(receive([['P', 1, 2]])).toEqual(OK);
    expect(now()).toEqual(replacedAgain);
    expect(model.order('S').reserve).toBe('when confirmed');
  });

  it("EX-02-93 another warehouse's reservation", () => {
    holds([['DESK', 6]]);
    holds([['DESK', 4]], { to: 'SHOP' });
    sold('N', [['DESK', 6]]);
    sold('S', [['DESK', 4, { warehouse: 'SHOP' }]], { partner: 'SOUTH' });
    expect(deliver([['N', 1, 4]], { warehouse: 'SHOP' })).toEqual(refusedBy(42));
    expect([...reserved('N', 'S'), onHand(), onHand('DESK', 'SHOP')]).toEqual(['6', '4', '6', '4']);
  });

  /** EX-02-96. */
  const lineAtZero = () => {
    holds([['DESK', 10], ['SCREW', 3]]);
    sold('A', [['DESK', 5], ['SCREW', 3]]);
    deliver([['A', 2, 3]], { id: 'D' });
    expect(takeBack('D')).toEqual(OK);
    reopen('A');
    expect(change('A', (lines) => lines.slice(0, 1))).toEqual(refusedBy(31));
    expect(setLine('A', 2, { quantity: 0 })).toEqual(OK);
    confirm('A');
  };
  it('EX-02-96 a line that cannot be deleted', () => {
    lineAtZero();
    expect(model.order('A').revision).toBe(2);
    expect(line('A', 2)).toMatchObject({ open: '0', reserved: '0' });
    expect(free('SCREW')).toBe('3');
    expect(line('A', 1)).toMatchObject({ open: '5', reserved: '5' });
  });

  it('EX-02-97 two customers and two addresses', () => {
    holds([['DESK', 20]]);
    sold('N1', [['DESK', 2]], { address: 'Plant 1' });
    sold('N2', [['DESK', 3]], { address: 'Plant 1' });
    sold('N3', [['DESK', 4]], { address: 'Plant 2' });
    sold('S', [['DESK', 5]], { partner: 'SOUTH' });
    const answer = model.deliver(['N1', 'N2', 'N3', 'S'].map((order) => ({ order, line: 1 })), 'D');
    expect(answer).toEqual({ ok: true, made: ['D-1', 'D-2', 'D-3'] });
    expect(['D-1', 'D-2', 'D-3'].map((id) => {
      const { partner, address, lines } = model.document(id);
      return [partner, address, ...lines.map((one) => one.quantity)];
    })).toEqual([['NORTH', 'Plant 1', '2', '3'], ['NORTH', 'Plant 2', '4'], ['SOUTH', '', '5']]);
  });

  it('EX-02-101 another price for the rest', () => {
    for (const example of ['A', 'B']) {
      begin();
      holds([['DESK', 10]]);
      sold('O', [['DESK', 10, { price: '200.00' }]]);
      deliver([['O', 1, 4]]);
      reopen('O');
      if (example === 'A') setLine('O', 1, { price: '180.00' });
      else change('O', ([first]) => [{ ...first, quantity: 4 }, ...orderLines([['DESK', 6, { price: '180.00' }]])]);
      confirm('O');
      const { total, lines } = model.order('O');
      if (example === 'A') expect([total, lines[0].price]).toEqual(['1800', '180']);
      else expect([total, ...lines.map(({ amount, open }) => [amount, open])]).toEqual(['1880', ['800', '0'], ['1080', '6']]);
    }
  });

  it('EX-02-103 other is not scrap', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 8]]);
    expect(issue([['DESK', 3]], 'other')).toEqual(refusedBy(42));
    expect(issue([['DESK', 3]], 'scrap')).toEqual(OK);
    expect([onHand(), line('A').reserved, free()]).toEqual(['7', '8', '-1']);
  });

  it('EX-02-106 goods of another item go back', () => {
    anotherItem();
    holds([['SCREW', 6]]);
    model.shareOut();
    sold('N', [['DESK', 8]]);
    expect(reserved('S', 'N')).toEqual(['6', '8']);
    expect(sendBack('R', [[1, 2]])).toEqual(refusedBy(42));
    expect([onHand(), free(), line('S').reserved]).toEqual(['8', '0', '6']);
  });

  it('EX-02-107 no more than what goes back', () => {
    sold('S', [['DESK', 7]], { partner: 'SOUTH' });
    bought('P', [['DESK', 7, { for: { order: 'S', line: 1 } }], ['DESK', 3]]);
    receive([['P', 1, 7], ['P', 2, 3]], { id: 'R' });
    sold('N', [['DESK', 3]]);
    expect([...reserved('S', 'N'), free()]).toEqual(['7', '3', '0']);
    expect(sendBack('R', [[1, 1], [2, 3]])).toEqual(refusedBy(42));
    expect(reserved('S', 'N')).toEqual(['7', '3']);
    expect(sendBack('R', [[1, 1]])).toEqual(OK);
    expect([onHand(), ...reserved('S', 'N'), free()]).toEqual(['9', '6', '3', '0']);
  });

  it('EX-02-108 goods go back while too much is reserved', () => {
    boughtForSouth();
    holds([['DESK', 4]]);
    sold('N', [['DESK', 4]]);
    const state = () => [onHand(), ...reserved('S', 'N'), free()];
    expect(countOf('DESK', 7)).toEqual(OK);
    expect(state()).toEqual(['7', '6', '4', '-3']);
    expect(sendBack('R', [[1, 2, REPLACED]])).toEqual(OK);
    expect(state()).toEqual(['5', '4', '4', '-3']);
    expect(receive([['P', 1, 2]])).toEqual(OK);
    expect(state()).toEqual(['7', '6', '4', '-3']);
  });

  it('EX-02-109 the order is reopened, or the receipt was wrong', () => {
    boughtForSouth();
    reopen('S');
    expect(sendBack('R', [[1, 2]])).toEqual(OK);
    expect([onHand(), line('S').reserved]).toEqual(['4', '4']);

    begin();
    boughtForSouth();
    expect(takeBack('R')).toEqual(OK);
    expect([onHand(), line('S').reserved, line('P').open, line('S').open]).toEqual(['0', '0', '6', '6']);
  });

  it('EX-02-110 the goods did not go back after all', () => {
    boughtForSouth();
    sendBack('R', [[1, 2]], { id: 'B' });
    expect([onHand(), line('S').reserved]).toEqual(['4', '4']);
    expect(takeBack('B')).toEqual(OK);
    sold('N', [['DESK', 2]]);
    expect([onHand(), ...reserved('S', 'N'), free()]).toEqual(['6', '6', '0', '0']);
  });

  it('EX-02-111 a line at zero stays confirmed', () => {
    lineAtZero();
    reopen('A');
    expect(setLine('A', 2, { item: 'OIL' })).toEqual(refusedBy(31));
    setLine('A', 1, { quantity: 4 });
    confirm('A');
    expect(model.order('A').revision).toBe(3);
    expect(line('A', 1)).toMatchObject({ open: '4', reserved: '4' });
    expect(free()).toBe('6');
    expect(line('A', 2).open).toBe('0');
    expect(model.copyOrder('A', 'B')).toEqual(OK);
    expect(model.order('B').lines.map(({ item, quantity }) => [item, quantity])).toEqual([['DESK', '4']]);
  });

  it('EX-02-112 nothing left to order, and dates', () => {
    sold('A', [['DESK', 2, { due: T(5) }]]);
    expect(model.changeDates('A', [1], null)).toEqual(OK);
    expect(model.changeDates('A', [1], T(-1))).toEqual(refusedBy(29));
    reopen('A');
    setLine('A', 1, { quantity: 0 });
    expect(model.confirm('A')).toEqual(refusedBy(29));
    expect(change('A', ([first]) => [{ ...first, quantity: 2 }, ...orderLines([['DESK', 0]])])).toEqual(OK);
    expect(model.confirm('A')).toEqual(refusedBy(26));
  });

  it('EX-02-114 several at once', () => {
    bought('P', [['DESK', 2], ['SCREW', 3, { warehouse: 'SHOP' }]]);
    bought('Q', [['OIL', 5]], { partner: 'PAINTCO' });
    const all = (...ids: string[]) => ids.flatMap((order) => model.order(order).lines.map((one) => ({ order, line: one.line })));
    const made = (ids: string[]) => ids.map(draftOf);
    expect(model.receive(all('P', 'Q'), 'R')).toEqual({ ok: true, made: ['R-1', 'R-2', 'R-3'] });
    expect(made(['R-1', 'R-2', 'R-3'])).toEqual([
      { partner: 'MILL', warehouse: 'MAIN', lines: [['P', 1, '2', 'piece']] },
      { partner: 'MILL', warehouse: 'SHOP', lines: [['P', 2, '3', 'piece']] },
      { partner: 'PAINTCO', warehouse: 'MAIN', lines: [['Q', 1, '5', 'litre']] },
    ]);
    holds([['DESK', 10]]);
    sold('N', [['DESK', 2]]);
    sold('S', [['DESK', 5], ['ASSEMBLY', 1]], { partner: 'SOUTH' });
    expect(model.deliver(all('N', 'S'), 'D')).toEqual({ ok: true, made: ['D-1', 'D-2'] });
    expect(made(['D-1', 'D-2'])).toEqual([
      { partner: 'NORTH', warehouse: 'MAIN', lines: [['N', 1, '2', 'piece']] },
      { partner: 'SOUTH', warehouse: 'MAIN', lines: [['S', 1, '5', 'piece'], ['S', 2, '1', 'hour']] },
    ]);
  });

  it('EX-02-115 one line down, another up', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 2], ['DESK', 8]]);
    const both = () => [line('A', 1).reserved, line('A', 2).reserved];
    expect(both()).toEqual(['2', '8']);
    reopen('A');
    setLine('A', 1, { quantity: 6 });
    setLine('A', 2, { quantity: 4 });
    confirm('A');
    expect([...both(), free()]).toEqual(['6', '4', '0']);
  });
});

describe('from the second calculation', () => {
  it('EX-02-116 a box that changes under a draft', () => {
    holds([['SCREW', 1000]]);
    sold('A', [['SCREW', 5, { unit: 'box' }]]);
    expect(line('A').ordered).toBe('1000');
    model.deliver('A', 'D');
    draftDocument('delivery', [['A', 1, 2, { line: 1, unit: 'box' }]], { id: 'D-1' });
    model.saveUnit('SCREW', 'box', 250);
    model.deliver('A', 'E');
    expect(draftOf('E-1').lines).toEqual([['A', 1, '500', 'piece']]);
    expect(model.postDocument('D-1')).toEqual(OK);
    expect(line('A').delivered).toBe('500');
    expect(model.postDocument('E-1')).toEqual(OK);
    expect([line('A').delivered, line('A').open, onHand('SCREW')]).toEqual(['1000', '0', '0']);
  });

  it('EX-02-117 goods on a draft are not proposed again', () => {
    holds([['DESK', 10]]);
    sold('N', [['DESK', 3]]);
    expect(model.deliver('N', 'N')).toEqual({ ok: true, made: ['N-1'] });
    sold('A', [['DESK', 4], ['DESK', 4]], { partner: 'SOUTH', reserve: 'by hand' });
    expect(model.deliver('A', 'A')).toEqual({ ok: true, made: ['A-1'] });
    expect(draftOf('A-1').lines).toEqual([['A', 1, '4', 'piece'], ['A', 2, '3', 'piece']]);
    expect(model.deliver('A', 'X')).toEqual({ ok: true, made: [], drafts: ['A-1'] });
    sold('B', [['DESK', 2]], { partner: 'SOUTH', reserve: 'by hand' });
    expect(model.deliver('B', 'Y')).toEqual({ ok: true, made: [], drafts: ['A-1'] });
    for (const id of ['N-1', 'A-1']) expect(model.postDocument(id)).toEqual(OK);
    expect([onHand(), line('A', 2).open, line('B').open]).toEqual(['0', '1', '2']);
  });

  it('EX-02-151 more may come than may leave', () => {
    const above = (percent: number) => expect(model.saveItem({ ...ITEMS.DESK, mayExceed: 10, mayBeDeliveredAbove: percent })).toEqual(OK);
    above(0);
    bought('P', [['DESK', 10]]);
    expect(receive([['P', 1, 11]])).toEqual(OK);
    expect(onHand()).toBe('11');
    sold('A', [['DESK', 10]]);
    const tooMuch = { rule: 35, says: expect.stringContaining('10 at most') };
    expect(deliver([['A', 1, 11]], { id: 'D' })).toMatchObject(tooMuch);
    above(5);
    expect(model.postDocument('D')).toMatchObject(tooMuch);
    above(10);
    expect(model.postDocument('D')).toEqual(OK);
    expect(onHand()).toBe('0');
  });

  it('EX-02-118 a percentage that is lowered', () => {
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 10 });
    holds([['DESK', 30]]);
    sold('A', [['DESK', 10]]);
    expect(deliver([['A', 1, 11]], { id: 'D' })).toEqual(OK);
    expect(sendBack('D', [[1, 1]], { id: 'R' })).toEqual(OK);
    model.saveItem({ ...ITEMS.DESK, mayBeDeliveredAbove: 0 });
    expect(takeBack('R')).toEqual(OK);
    expect(line('A')).toMatchObject({ delivered: '11', returned: '0', open: '0' });
    expect(onHand()).toBe('19');
    sold('B', [['DESK', 10]]);
    expect(deliver([['B', 1, 11]])).toEqual(refusedBy(35));
    expect([onHand(), ...reserved('B')]).toEqual(['19', '10']);
  });

  it.each([true, false])('EX-02-119 an expired batch goes back with a good one: %s', (hasExpired) => {
    for (const number of ['L1', 'L2']) batch(number, T(30));
    sold('S', [['GLUE', 3]], { partner: 'SOUTH' });
    bought('P', [['GLUE', 3, { for: { order: 'S', line: 1 } }], ['GLUE', 3]], { partner: 'PAINTCO' });
    expect(receive([['P', 1, 3, 'L1'], ['P', 2, 3, 'L2']], { id: 'R' })).toEqual(OK);
    expect([...reserved('S'), free('GLUE')]).toEqual(['3', '3']);
    if (!hasExpired) {
      expect(sendBack('R', [[1, 3], [2, 3]])).toEqual(OK);
      expect([onHand('GLUE'), ...reserved('S')]).toEqual(['0', '0']);
      return;
    }
    batch('L1', T(-1));
    expect(model.available('GLUE', 'MAIN')).toMatchObject({ usable: '3', reserved: '3', free: '0' });
    expect(sendBack('R', [[1, 3], [2, 3]])).toEqual(refusedBy(42));
    expect(sendBack('R', [[1, 3]])).toEqual(OK);
    expect(model.balances()).toMatchObject([{ item: 'GLUE', batch: 'L2', onHand: '3' }]);
    expect([...reserved('S'), free('GLUE')]).toEqual(['3', '0']);
  });

  it('EX-02-120 a price that comes later', () => {
    bought('P', [['OIL', 10, { price: undefined }]], { partner: 'PAINTCO' });
    expect(receive([['P', 1, 4]])).toEqual(OK);
    model.saveSupplierItem({ item: 'OIL', supplier: 'PAINTCO', unit: 'litre', currency: 'USD', price: '2.50' });
    expect(receive([['P', 1, 6]])).toEqual(OK);
    expect([line('P').price, model.order('P').total]).toEqual([null, '0']);
    expect(model.copyOrder('P', 'Q')).toEqual(OK);
    expect(line('Q')).toMatchObject({ price: '2.5', amount: '25' });
    reopen('P');
    expect(setLine('P', 1, { quantity: 12 })).toEqual(OK);
    confirm('P');
    expect(line('P')).toMatchObject({ price: '2.5', amount: '30', open: '2' });
    expect(model.order('P')).toMatchObject({ total: '30', revision: 2 });
  });

  it.each(['A', 'B'])('EX-02-121 a unit changed and changed back: case %s', (which) => {
    bought('P', [['SCREW', 3, { unit: 'box', price: undefined }]]);
    model.saveUnit('SCREW', 'box', 250);
    reopen('P');
    if (which === 'A') {
      expect(setLine('P', 1, { quantity: 600, unit: 'piece' })).toEqual(OK);
      expect(setLine('P', 1, { quantity: 3, unit: 'box' })).toEqual(OK);
    } else expect(setLine('P', 1, { quantity: 4 })).toEqual(OK);
    expect(line('P').ordered).toBe('600');
    confirm('P');
    expect(line('P').ordered).toBe(which === 'A' ? '750' : '800');
    model.receive('P', 'D');
    expect(draftOf('D-1').lines).toEqual([which === 'A' ? ['P', 1, '3', 'box'] : ['P', 1, '800', 'piece']]);
    expect(model.order('P').revision).toBe(2);
  });
});
