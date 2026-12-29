/** Part 7E of docs/stages/07/examples.md: EX-07-141 to 180 and 201. The paper itself of 160 and 165 is the app's. */
import { beforeEach, describe, expect, it } from 'vitest';
import { batch, free, line, model, OK, onDay, onHand, refusedBy, sold, T, using } from './bench';
import { received } from './cost-bench';
import { did, material, undo } from './making-bench';
import type { Model } from './model';
import { allowedOutcomes, type Deed } from './orders';
import { ANA, CLERK, came, decide, finish, left, ok, person, putAside, undoMovement, without } from './quality-bench';
import type { PermissionSet } from './roles';
import { beginShelves, carried, carry, counted, draft, enter, filled, lie, linesOf, save, shelf, startCount, takeIn, takeOut, where } from './shelves-bench';

beforeEach(beginShelves);

const putAwayDesks = () => {
  lie([['DESK', 20]]);
  carried([['DESK', 12, null, 'A1'], ['DESK', 8, null, 'B1']]);
};
/** The shelves that are to be counted again. */
const marked = (item = 'DESK') => model.countings().filter((one) => one.item === item && one.againSince !== null).map(({ shelf: on }) => on ?? '–');
const names = (...shelves: (string | undefined)[]) => expect.objectContaining({ ok: true, again: shelves.map((on) => expect.objectContaining({ item: 'DESK', ...(on === undefined ? {} : { shelf: on }) })) });
const elsewhere = (...found: [string | null, number][]) => expect.objectContaining({
  ok: false, short: [expect.objectContaining({ elsewhere: found.map(([on, usable]) => ({ shelf: on, batch: null, usable: String(usable) })) })],
});
const glue = () => {
  batch('G1', T(50));
  batch('G2', T(20));
  lie([['GLUE', 3, 'A2', { batch: 'G1' }], ['GLUE', 2, 'B1', { batch: 'G2' }], ['GLUE', 1, null, { batch: 'G2' }]]);
};
const order = () => model.shelves.all('MAIN')!.map(({ code }) => code);
const heldGoods = (quantity = 4) => {
  lie([['DESK', 10, 'B1']]);
  return ok(model.quality.holdGoods({ item: 'DESK', warehouse: 'MAIN', shelf: 'B1', quantity }, { reason: 'other', what: 'broken' }, CLERK)).hold!;
};
/** 10 PANEL that wait, and *Move* of the inspection to B1. */
const waitingPanels = () => {
  const [inspection] = came([['PANEL', 10]], { id: 'R' });
  expect(carry([['PANEL', 10, null, 'B1']])).toMatchObject({ ok: false, rule: 204, keptBy: [inspection] });
  expect(model.quality.move(inspection, 'B1')).toEqual(OK);
  return inspection;
};
const at = (item: string, on: string | null) => model.inStock().filter((one) => one.item === item && (one.shelf ?? null) === on).map(({ onHand: there, waiting, held, usable }) => [there, waiting, held, usable].map(Number))[0];
const outcomes = <R>(prepare: () => void, deeds: ((who: number) => void)[], read: () => R, same: () => unknown = () => model.balances()) => {
  const kinds = new Map(deeds.map((deed) => [deed, ((on: Model, who: number) => using(on, () => deed(who))) satisfies Deed]));
  const start = () => {
    beginShelves();
    prepare();
    return model;
  };
  return allowedOutcomes(start, deeds.map((deed) => kinds.get(deed)!), (on) => using(on, read), (on) => using(on, same));
};

describe('part 7E', () => {
  it('EX-07-141 received and put away', () => {
    lie([['DESK', 20]]);
    expect([where(), onHand(), free()]).toEqual([{ '–': 20 }, '20', '20']);
    carried([['DESK', 12, null, 'A1'], ['DESK', 8, null, 'B1']]);
    expect([where(), onHand(), free()]).toEqual([{ A1: 12, B1: 8 }, '20', '20']);
    expect(model.ledger().map(({ reason }) => reason)).toEqual(['opening stock', ...Array(4).fill('moved within')]);
  });

  it('EX-07-142 an order from two shelves', () => {
    putAwayDesks();
    sold('S', [['DESK', 15]]);
    expect(model.deliver('S', 'D')).toMatchObject({ made: ['D-1'] });
    expect(linesOf(model.document('D-1').lines)).toEqual([[15, '–']]);
    expect(model.fillDelivery('D-1')).toEqual(OK);
    expect(linesOf(model.document('D-1').lines)).toEqual([[12, 'A1'], [3, 'B1']]);
    expect(model.postDocument('D-1')).toEqual(OK);
    expect([where(), line('S').reserved]).toEqual([{ B1: 5 }, '0']);
  });

  it('EX-07-143 not on that shelf', () => {
    putAwayDesks();
    const answer = takeOut([['DESK', 13, 'A1']]);
    expect(answer).toEqual(elsewhere(['B1', 8]));
    expect(answer).toMatchObject({ rule: 6, short: [{ shelf: 'A1', asked: '13', onHand: '12' }] });
  });

  it('EX-07-144 no shelf named', () => {
    lie([['DESK', 2], ['DESK', 10, 'A1']]);
    const issue = draft([['DESK', 5]]);
    expect(model.post(issue)).toEqual(elsewhere(['A1', 10]));
    expect(filled(issue)).toEqual([[2, '–'], [3, 'A1']]);
    expect(model.post(issue)).toEqual(OK);
    expect(where()).toEqual({ A1: 7 });
  });

  it('EX-07-145 expiry before the way', () => {
    glue();
    expect(filled(draft([['GLUE', 5]]))).toEqual([[1, '–', 'G2'], [2, 'B1', 'G2'], [2, 'A2', 'G1']]);
  });

  it('EX-07-146 a batch is named, or a shelf', () => {
    glue();
    expect(filled(draft([['GLUE', 2, null, { batch: 'G2' }]]))).toEqual([[1, '–', 'G2'], [1, 'B1', 'G2']]);
    expect(filled(draft([['GLUE', 2, 'A2']]))).toEqual([[2, 'A2', 'G1']]);
  });

  it('EX-07-147 moving what is reserved', () => {
    lie([['DESK', 10, 'A1']]);
    sold('S', [['DESK', 10]]);
    carried([['DESK', 10, 'A1', 'A2']]);
    expect([where(), line('S').reserved]).toEqual([{ A2: 10 }, '10']);
    const answer = carry([['DESK', 1, 'A2', null]], { to: 'SHOP' });
    expect(answer).toEqual(refusedBy(42));
    expect(JSON.stringify(answer)).toContain('"S"');
  });

  it('EX-07-148 a shelf with stock', () => {
    lie([['DESK', 5, 'A1']]);
    expect(shelf('A11', 'A1')).toEqual(refusedBy(381));
    expect(shelf('A1', 'A', { active: false })).toMatchObject({ ok: false, rule: 381, says: expect.stringContaining('5 DESK') });
    expect(shelf('A', null, { active: false })).toEqual(refusedBy(381));
    expect(shelf('A2', 'A', { active: false })).toEqual(OK);
  });

  it('EX-07-149 a wrong place', () => {
    lie([['DESK', 1], ['DESK', 1, 'A1']]);
    expect([save('issue', [['DESK', 1, 'A']]).answer, save('issue', [['DESK', 1, 'A1']], { from: 'SHOP' }).answer]).toEqual([refusedBy(381), refusedBy(381)]);
    expect([carry([['DESK', 1, 'A1', 'A1']]), carry([['DESK', 1, null, null]])]).toEqual([refusedBy(9), refusedBy(9)]);
    expect(shelf('B', 'A')).toEqual(OK);
    expect(shelf('A', 'B')).toEqual(refusedBy(381));
  });

  it('EX-07-150 a shelf is moved', () => {
    lie([['DESK', 5, 'A2']]);
    const before = model.ledger();
    expect(shelf('A2', 'B', { code: 'B2' })).toEqual(OK);
    expect([model.ledger(), model.shelves.shelf('A2')]).toEqual([before, expect.objectContaining({ path: 'B / B2', fullCode: 'MAIN B2' })]);
    expect([where(), order()]).toEqual([{ A2: 5 }, ['A', 'A1', 'B', 'B1', 'B2']]);
    expect([shelf('B1', 'B', { walk: 2 }), shelf('A2', 'B', { code: 'B2', walk: 1 })]).toEqual([OK, OK]);
    expect(order()).toEqual(['A', 'A1', 'B', 'B2', 'B1']);
  });

  it('EX-07-151 counting one shelf', () => {
    lie([['DESK', 10, 'A1'], ['DESK', 5, 'B1']]);
    startCount('C', 'A');
    expect(model.loadStock('C')).toEqual(OK);
    expect(model.count('C').lines).toEqual([{ item: 'DESK', batch: null, shelf: 'A1', counted: null }]);
    enter('C', 9, 'A1');
    expect(takeOut([['DESK', 2, 'B1']], { reason: 'scrap', note: 'fell' })).toEqual(OK);
    expect(model.postCount('C')).toEqual(OK);
    expect([where(), marked()]).toEqual([{ A1: 9, B1: 3 }, []]);
  });

  it('EX-07-152 lying on the wrong shelf', () => {
    model.costs.install();
    received('R', [['DESK', 15, 100]]);
    carried([['DESK', 10, null, 'A1'], ['DESK', 5, null, 'B1']]);
    expect(counted([[9, 'A1'], [6, 'B1']])).toEqual(OK);
    expect(where()).toEqual({ A1: 9, B1: 6 });
    expect(model.costs.onDay('DESK')).toMatchObject({ quantity: '15', value: '1500' });
    expect(model.costs.valueRows().slice(-2).map(({ amount }) => Number(amount))).toEqual([-100, 100]);
  });

  it.each([false, true])('EX-07-153 starting with a count, and something issued before it is posted: %s', (isLate) => {
    lie([['DESK', 10]]);
    startCount('C');
    expect(model.loadStock('C')).toEqual(OK);
    expect(model.count('C').lines).toEqual([{ item: 'DESK', batch: null, counted: null }]);
    for (const [quantity, on] of [[0, null], [6, 'A1'], [4, 'B1']] as const) enter('C', quantity, on);
    if (isLate) {
      expect(takeOut([['DESK', 2]])).toEqual(OK);
      expect(model.postCount('C')).toMatchObject({ ok: false, rule: 23, again: [{ item: 'DESK', batch: null }, { shelf: 'A1' }, { shelf: 'B1' }] });
      expect(where()).toEqual({ '–': 8 });
    } else {
      expect(model.postCount('C')).toEqual(OK);
      expect([where(), onHand()]).toEqual([{ A1: 6, B1: 4 }, '10']);
    }
  });

  it("EX-07-154 yesterday's paper", () => {
    onDay(-5, () => lie([['DESK', 10]]));
    carried([['DESK', 10, null, 'A1']]);
    expect(takeOut([['DESK', 3, 'A1']], { date: T(-2) })).toEqual(OK);
    expect(where()).toEqual({ A1: 7 });
    expect(takeOut([['DESK', 1, 'A1']], { date: T(-6) })).toEqual(refusedBy(14));
  });

  it('EX-07-155 waiting goods are moved', () => {
    const inspection = waitingPanels();
    expect([where('PANEL'), at('PANEL', 'B1'), model.quality.inspection(inspection).shelf]).toEqual([{ B1: 10 }, [10, 10, 0, 0], 'B1']);
    expect(model.ledger().slice(1).map(({ reason, document, quantity }) => [reason, document, quantity])).toEqual([['moved within', inspection, '-10'], ['moved within', inspection, '10']]);
  });

  it('EX-07-156 held goods go into the corner', () => {
    const hold = heldGoods();
    expect(model.quality.move(hold, 'A2')).toEqual(OK);
    expect([at('DESK', 'A2'), at('DESK', 'B1')]).toEqual([[4, 0, 4, 0], [6, 0, 0, 6]]);
    ok(decide(hold, 'Good after All', 3));
    expect(at('DESK', 'A2')).toEqual([4, 0, 1, 3]);
  });

  it('EX-07-157 reversed after it was put away', () => {
    lie([['DESK', 10]], { id: 'R' });
    carried([['DESK', 10, null, 'A1']], { id: 'X' });
    expect(undoMovement('R')).toEqual(elsewhere(['A1', 10]));
    expect([undoMovement('X'), undoMovement('R'), onHand()]).toEqual([OK, OK, '0']);
  });

  it('EX-07-158 the usual shelf', () => {
    expect(model.shelves.setUsual('DESK', 'MAIN', 'A1')).toEqual(OK);
    const orders = ['P1', 'P2', 'P3'].map((id, index) => {
      model.saveOrder({ id, kind: 'purchase', partner: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 1, warehouse: index === 2 ? 'SHOP' : 'MAIN' }] });
      model.confirm(id);
      model.receive(id, `R ${id}`);
      return () => linesOf(model.document(`R ${id}-1`).lines);
    });
    expect(orders.map((read) => read())).toEqual([[[10, 'A1']], [[10, 'A1']], [[10, '–']]]);
    const empty = () => model.saveDocument({ id: 'R P2-1', kind: 'receipt', partner: 'MILL', warehouse: 'MAIN', lines: [{ line: 1, order: 'P2', orderLine: 1, quantity: 10 }] });
    expect([empty(), orders[1](), empty(), orders[1]()]).toEqual([OK, [[10, '–']], OK, [[10, '–']]]);
  });

  it('EX-07-159 taken when reported', () => {
    lie([['BOARD', 1], ['BOARD', 3, 'A1'], ['BOARD', 5, 'B1']]);
    expect(model.shelves.setUsual('DESK', 'MAIN', 'A2')).toEqual(OK);
    without('W', 'DESK', 6, [{ item: 'BOARD', quantity: 1, how: 'when reported' }]);
    const row = model.ledger().length;
    ok(did('W', 10, 6));
    expect(model.ledger().slice(row).map(({ item, shelf: on, quantity }) => [item, on ?? null, quantity])).toEqual([['BOARD', null, '-1'], ['BOARD', 'A1', '-3'], ['BOARD', 'B1', '-2'], ['DESK', 'A2', '6']]);
    expect([where('BOARD'), where(), material('BOARD', 'W').taken]).toEqual([{ B1: 3 }, { A2: 6 }, '6']);
  });

  it('EX-07-160 the picking slip', () => {
    const lines = [{ item: 'DESK', shelf: 'B1' }, { item: 'BOARD', shelf: 'A2' }, { item: 'DESK', shelf: 'A1' }, { item: 'BOARD' }];
    expect(model.shelves.toPick(lines).map(({ item, shelf: on }) => [item, on ?? '–'])).toEqual([['BOARD', '–'], ['DESK', 'A1'], ['BOARD', 'A2'], ['DESK', 'B1']]);
  });

  it('EX-07-161 low or not', () => {
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 10, target: 20 })).toEqual(OK);
    lie([['DESK', 4, 'A1'], ['DESK', 8, 'B1']]);
    expect(model.checkLevels()).toEqual([]);
    carried([['DESK', 4, 'A1', 'B1']]);
    expect(model.checkLevels()).toEqual([]);
    expect(takeOut([['DESK', 3, 'B1']])).toEqual(OK);
    expect([model.checkLevels().length, model.levels()[0].projected]).toEqual([1, '9']);
  });

  it('EX-07-162 to another warehouse', () => {
    lie([['DESK', 5, 'A1']]);
    carried([['DESK', 2, 'A1', null]], { to: 'SHOP' });
    expect([where(), onHand('DESK', 'SHOP')]).toEqual([{ A1: 3 }, '2']);
    carried([['DESK', 2, null, 'A2']], { from: 'SHOP' });
    expect([where(), onHand('DESK', 'SHOP')]).toEqual([{ A1: 3, A2: 2 }, '0']);
  });

  it('EX-07-163 counted, then a late paper', () => {
    onDay(-3, () => lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]));
    expect([counted([[5, 'A1']]), counted([[5, 'B1']])]).toEqual([OK, OK]);
    expect(takeOut([['DESK', 1, 'B1']], { date: T(-1) })).toEqual(names('A1', 'B1'));
    expect([where(), marked()]).toEqual([{ A1: 5, B1: 4 }, ['A1', 'B1']]);
  });

  it('EX-07-164 the stock summary', () => {
    lie([['DESK', 10]], { date: T(-1) });
    carried([['DESK', 10, null, 'A1']]);
    ok(model.save({ id: 'M', type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 2, shelf: 'A1' }] }));
    ok(model.post('M'));
    const page = { from: T(), through: T() };
    const none = { bought: '0', made: '0', otherIn: '0', sold: '0', usedInMaking: '0', otherOut: '0' };
    expect(model.summary.byWarehouse(page)).toEqual([
      { item: 'DESK', warehouse: 'MAIN', ...none, atStart: '10', movedIn: '0', movedOut: '2', atEnd: '8' },
      { item: 'DESK', warehouse: 'SHOP', ...none, atStart: '0', movedIn: '2', movedOut: '0', atEnd: '2' },
    ]);
    expect(model.summary.byItem(page)).toEqual([{ item: 'DESK', ...none, atStart: '10', atEnd: '10' }]);
  });

  it('EX-07-165 no shelves at all', () => {
    lie([['DESK', 10]], { id: 'R', to: 'SHOP' });
    expect(takeOut([['DESK', 4]], { id: 'I', from: 'SHOP' })).toEqual(OK);
    expect(model.balances()).toEqual([{ item: 'DESK', warehouse: 'SHOP', batch: null, onHand: '6' }]);
    expect(['R', 'I'].flatMap((id) => model.movement(id).lines.map((one) => 'shelf' in one))).toEqual([false, false]);
  });

  it('EX-07-166 forty at once', () => {
    const answers: boolean[] = [];
    for (let index = 1; index <= 30; index += 1) {
      expect(shelf(`C${index}`)).toEqual(OK);
      lie([['DESK', 1, `C${index}`]]);
    }
    for (let index = 0; index < 40; index += 1) answers.push(takeOut([['DESK', 1, `C${(index % 30) + 1}`]]).ok);
    expect([answers.filter(Boolean).length, where()]).toEqual([30, {}]);
  });

  it('EX-07-167 who may', () => {
    const hold = heldGoods();
    const by = (set: PermissionSet) => [set];
    const moves = (...sets: PermissionSet[]) => model.post(save('transfer', [['DESK', 1, 'B1', { toShelf: 'A1' }]]).id, sets);
    expect([
      moves('clerk'), model.shelves.save({ id: 'C', warehouse: 'MAIN' }, by('clerk')), model.shelves.setUsual('DESK', 'MAIN', 'A1', by('clerk')), model.quality.move(hold, 'A2', person('Marcus', 'clerk')),
    ]).toEqual([OK, refusedBy('role'), OK, OK]);
    expect([model.shelves.all('MAIN', by('employee'))?.length, moves('employee')]).toEqual([5, refusedBy('role')]);
    expect(model.shelves.save({ id: 'C', warehouse: 'MAIN' }, by('master data'))).toEqual(OK);
  });

  it('EX-07-168 scrapped, moved, and the scrap reversed', () => {
    const hold = heldGoods();
    ok(decide(hold, 'Scrap', 1));
    const scrap = model.quality.hold(hold).decisions[0].document!;
    if (model.movement(scrap).status === 'draft') ok(model.post(scrap));
    expect(at('DESK', 'B1')).toEqual([9, 0, 3, 6]);
    expect(model.quality.move(hold, 'A2')).toEqual(OK);
    expect(where()).toEqual({ A2: 3, B1: 6 });
    ok(undoMovement(scrap));
    expect([where(), at('DESK', 'A2'), left(hold)]).toEqual([{ A2: 4, B1: 6 }, [4, 0, 4, 0], '4']);
    ok(decide(hold, 'Good after All', 4));
    expect([at('DESK', 'A2'), at('DESK', 'B1')]).toEqual([[4, 0, 0, 4], [6, 0, 0, 6]]);
  });

  it('EX-07-169 a paper that comes very late', () => {
    onDay(-5, () => lie([['DESK', 10]]));
    onDay(-1, () => expect(counted([[7, null]])).toEqual(OK));
    carried([['DESK', 7, null, 'A1']]);
    expect(takeOut([['DESK', 3, 'A1']], { date: T(-2) })).toEqual(names(undefined, 'A1'));
    expect([where(), marked()]).toEqual([{ A1: 4 }, ['–', 'A1']]);
    expect([counted([[7, 'A1']]), where(), marked()]).toEqual([OK, { A1: 7 }, ['–']]);
  });

  it('EX-07-170 a used shelf is divided', () => {
    lie([['DESK', 5, 'A1']]);
    expect(takeOut([['DESK', 5, 'A1']], { id: 'I' })).toEqual(OK);
    expect(shelf('A11', 'A1')).toEqual(refusedBy(381));
    expect(shelf('A1', 'A', { active: false })).toEqual(OK);
    expect([undoMovement('I'), where()]).toEqual([OK, { A1: 5 }]);
    expect([takeOut([['DESK', 5, 'A1']]), where()]).toEqual([OK, {}]);
    expect(save('receipt', [['DESK', 1, 'A1']]).answer).toEqual(refusedBy(381));
  });

  it('EX-07-171 a report beside an issue', () => {
    const prepare = () => {
      lie([['BOARD', 3, 'A1'], ['BOARD', 5, 'B1']]);
      without('W', 'DESK', 6, [{ item: 'BOARD', quantity: 1, how: 'when reported' }], { reserve: undefined });
    };
    expect(outcomes(prepare, [() => ok(did('W', 10, 6)), () => expect(takeOut([['BOARD', 2, 'B1']])).toEqual(OK)], () => where('BOARD'))).toEqual([{}]);
  });

  it('EX-07-172 a receipt reversed after its goods were moved', () => {
    const inspection = waitingPanels();
    expect(undoMovement('R')).toMatchObject({ ok: false, rule: 389, says: expect.stringMatching(new RegExp(`${inspection}.*B1`)) });
    expect(model.quality.move(inspection, null)).toEqual(OK);
    expect(undoMovement('R')).toEqual(OK);
    expect([onHand('PANEL'), model.quality.inspection(inspection).status]).toEqual(['0', 'cancelled']);
  });

  it('EX-07-173 Put Away', () => {
    lie([['DESK', 10], ['BOARD', 6]]);
    ok(putAside('DESK', 4));
    expect(model.shelves.setUsual('DESK', 'MAIN', 'A1')).toEqual(OK);
    expect(model.shelves.notOnAShelf().map(({ item, onHand: there }) => [item, there])).toEqual([['BOARD', '6'], ['DESK', '10']]);
    expect(model.shelves.putAway([{ item: 'DESK', warehouse: 'MAIN' }, { item: 'BOARD', warehouse: 'MAIN' }], 'PUT')).toEqual({ ok: true, made: ['PUT-1'] });
    expect(model.movement('PUT-1').lines.map(({ item, quantity, toShelf }) => [item, quantity, toShelf ?? '–'])).toEqual([['DESK', '6', 'A1'], ['BOARD', '6', '–']]);
    expect(model.post('PUT-1')).toEqual(refusedBy(9));
  });

  it('EX-07-174 more than there is', () => {
    lie([['DESK', 3, 'A1'], ['DESK', 2, 'B1']]);
    ok(model.quality.holdGoods({ item: 'DESK', warehouse: 'MAIN', shelf: 'B1', quantity: 1 }, { reason: 'other', what: 'broken' }, ANA));
    const issue = draft([['DESK', 6]]);
    expect(filled(issue)).toEqual([[3, 'A1'], [1, 'B1'], [2, '–']]);
    expect(model.post(issue)).toEqual(refusedBy(6));
  });

  it('EX-07-175 the warehouse of a draft changes', () => {
    lie([['DESK', 5]], { to: 'SHOP' });
    const issue = draft([['DESK', 3, 'A1', { line: 1 }]]);
    draft([['DESK', 3, 'A1', { line: 1 }]], { id: issue, from: 'SHOP' });
    expect(linesOf(model.movement(issue).lines)).toEqual([[3, '–']]);
    expect([model.post(issue), onHand('DESK', 'SHOP')]).toEqual([OK, '2']);
  });

  it('EX-07-176 a late paper beside a count that is not posted', () => {
    onDay(-5, () => lie([['DESK', 10]]));
    onDay(-1, () => {
      startCount('C');
      enter('C', 7, null);
    });
    carried([['DESK', 7, null, 'A1']]);
    expect(where()).toEqual({ '–': 3, A1: 7 });
    expect(takeOut([['DESK', 3, 'A1']], { date: T(-2) })).toEqual(names(undefined, 'A1'));
    expect([where(), marked()]).toEqual([{ '–': 3, A1: 4 }, ['–', 'A1']]);
    expect(model.postCount('C')).toMatchObject({ ok: false, again: [{ item: 'DESK', batch: null }] });
    enter('C', null, null);
    enter('C', 0, null);
    expect([model.postCount('C'), where(), marked()]).toEqual([OK, { A1: 4 }, ['A1']]);
    expect([counted([[7, 'A1']]), where(), marked()]).toEqual([OK, { A1: 7 }, []]);
  });

  it('EX-07-177 a reversal after the goods were moved and counted', () => {
    lie([['DESK', 10, 'A1']]);
    expect(takeOut([['DESK', 3, 'A1']], { id: 'I' })).toEqual(OK);
    carried([['DESK', 7, 'A1', 'B1']]);
    expect(counted([[10, 'B1']])).toEqual(OK);
    expect(undoMovement('I')).toEqual(names('A1', 'B1'));
    expect([where(), marked()]).toEqual([{ A1: 3, B1: 10 }, ['A1', 'B1']]);
    expect([counted([[0, 'A1']]), onHand()]).toEqual([OK, '10']);
  });

  it('EX-07-178 a late paper that empties its shelf', () => {
    onDay(-5, () => lie([['DESK', 5, 'A1'], ['DESK', 3, 'B1']]));
    onDay(-1, () => expect(counted([[2, 'A1']])).toEqual(OK));
    expect(takeOut([['DESK', 3, 'B1']], { date: T(-2) })).toEqual(names('A1', 'B1'));
    expect([where(), marked()]).toEqual([{ A1: 2 }, ['A1', 'B1']]);
    expect([counted([[3, 'B1']]), onHand()]).toEqual([OK, '5']);
  });

  it('EX-07-179 two lines without a shelf', () => {
    lie([['DESK', 6], ['DESK', 10, 'A1']]);
    expect(filled(draft([['DESK', 4], ['DESK', 4]]))).toEqual([[4, '–'], [2, '–'], [2, 'A1']]);
  });

  it('EX-07-180 a late paper beside goods that are not on a shelf', () => {
    onDay(-5, () => lie([['DESK', 5], ['DESK', 4, 'A1'], ['DESK', 6, 'B1']]));
    onDay(-1, () => expect(counted([[4, 'A1']])).toEqual(OK));
    expect(takeOut([['DESK', 3, 'B1']], { date: T(-2) })).toEqual(names(undefined, 'A1', 'B1'));
    expect([where(), marked()]).toEqual([{ '–': 5, A1: 4, B1: 3 }, ['–', 'A1', 'B1']]);
    expect([counted([[2, null], [6, 'B1']]), onHand()]).toEqual([OK, '12']);
  });

  it('EX-07-201 put away without asking', () => {
    lie([['DESK', 10, 'A1']]);
    model.approval.saveColleague({ who: 'BOSS', approver: true });
    expect(model.approval.saveRule({ id: 'T', kind: 'transfer', above: 0, approvers: ['BOSS'] })).toEqual(OK);
    const asClerk = <R>(work: () => R) => model.approval.as('CARL', work);
    expect(asClerk(() => carry([['DESK', 5, 'A1', 'B1']]))).toEqual(OK);
    expect(asClerk(() => carry([['DESK', 5, 'B1', null]], { to: 'SHOP' }))).toEqual({ ok: true, asked: ['BOSS'] });
    expect(where()).toEqual({ A1: 5, B1: 5 });
  });
});

describe('beside the examples', () => {
  it('a report that is reversed puts everything back where it was', () => {
    lie([['BOARD', 1], ['BOARD', 3, 'A1'], ['BOARD', 5, 'B1']]);
    without('W', 'DESK', 6, [{ item: 'BOARD', quantity: 1, how: 'when reported' }]);
    ok(did('W', 10, 6, 0, { id: 'REPORT' }));
    ok(undo('REPORT'));
    expect([where('BOARD'), where()]).toEqual([{ '–': 1, A1: 3, B1: 5 }, {}]);
  });

  it('a receipt that passes stays on its shelf', () => {
    const [inspection] = came([['PANEL', 10]]);
    expect(model.quality.move(inspection, 'A1')).toEqual(OK);
    const { hold } = ok(finish(inspection, 3));
    expect([at('PANEL', 'A1'), model.quality.hold(hold!).shelf]).toEqual([[10, 0, 3, 7], 'A1']);
  });

  it('what comes in from a shelf that is not there is refused', () => {
    expect(() => takeIn([['DESK', 1, 'NOWHERE']])).toThrow();
  });
});
