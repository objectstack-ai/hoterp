/** Points of rules 381 to 392 (part 7E) that no example of docs/stages/07/examples.md reaches. */
import { beforeEach, describe, expect, it } from 'vitest';
import { batch, bought, model, OK, onDay, onHand, receive, refusedBy, sold, T } from './bench';
import { did, issueFor, recipe, toMake, undo } from './making-bench';
import { beginOutside, OAK, receiveWork } from './outside-bench';
import { came, decide, finish, left, ok, undoMovement, without } from './quality-bench';
import { beginShelves, carried, carry, counted, draft, enter, enterShelves, filled, lie, linesOf, save, shelf, startCount, takeIn, takeOut, where } from './shelves-bench';

beforeEach(beginShelves);

const codes = () => model.shelves.all('MAIN')!.map(({ code }) => code);
const usual = (item: string, on: string | null, warehouse = 'MAIN') => expect(model.shelves.setUsual(item, warehouse, on)).toEqual(OK);
const isUsed = (id: string) => model.shelves.shelf(id).used;
const hold = (quantity: number, on: string | null, item = 'DESK') => ok(model.quality.holdGoods({ item, warehouse: 'MAIN', shelf: on, quantity }, { reason: 'other', what: 'broken' })).hold!;
const shelfOf = (id: string) => model.quality.hold(id).shelf ?? '–';

describe('rule 381, shelves', () => {
  it('a code is saved in capitals, holds no space and is the only one in its warehouse', () => {
    expect(shelf('C', null, { code: ' c-1 ' })).toEqual(OK);
    expect(model.shelves.shelf('C').code).toBe('C-1');
    for (const code of ['', '  ', 'C 2', 'X'.repeat(21), 'a1']) expect(shelf('D', null, { code })).toEqual(refusedBy(381));
    expect(shelf('D', null, { code: 'X'.repeat(20) })).toEqual(OK);
    expect(shelf('SA1', null, { warehouse: 'SHOP', code: 'A1' })).toEqual(OK);
  });

  it('a walk number is whole, from 0 to 999,998', () => {
    for (const walk of [-1, 1.5, 999_999]) expect(shelf('C', null, { walk })).toEqual(refusedBy(381));
    for (const walk of [0, 999_998]) expect(shelf('C', null, { walk })).toEqual(OK);
  });

  it('five levels, no circle, one warehouse', () => {
    for (const [id, on] of [['L2', 'B1'], ['L3', 'L2'], ['L4', 'L3']] as const) expect(shelf(id, on)).toEqual(OK);
    expect(shelf('L5', 'L4')).toEqual(refusedBy(381));
    expect(shelf('B', 'A')).toEqual(refusedBy(381));
    expect(shelf('B', 'L4')).toEqual(refusedBy(381));
    expect(shelf('B', 'B')).toEqual(refusedBy(381));
    expect(shelf('S', null, { warehouse: 'SHOP' })).toEqual(OK);
    expect(shelf('S1', 'S')).toEqual(refusedBy(381));
    expect(shelf('S', null)).toEqual(refusedBy(381));
  });

  it('a used one gets no shelf under it: used by a posting, by Move and by a posted count, not by a draft', () => {
    draft([['DESK', 1, 'A1']]);
    expect(isUsed('A1')).toBe(false);
    lie([['DESK', 5, 'B1']]);
    expect(model.quality.move(hold(1, 'B1'), 'A2')).toEqual(OK);
    expect(shelf('C')).toEqual(OK);
    startCount('COUNT');
    enter('COUNT', 0, 'C');
    expect(isUsed('C')).toBe(false);
    expect(model.postCount('COUNT')).toEqual(OK);
    expect(['A1', 'A2', 'B1', 'C'].map(isUsed)).toEqual([false, true, true, true]);
    expect(shelf('B2', 'B1')).toEqual(refusedBy(381));
    expect(shelf('A11', 'A1')).toEqual(OK);
  });

  it('is looked at again when the document is posted', () => {
    lie([['DESK', 5, 'A1']]);
    const [comes, goes] = [save('receipt', [['DESK', 1, 'A2']]).id, draft([['DESK', 5, 'A1']])];
    expect(shelf('A2', 'A', { active: false })).toEqual(OK);
    expect(model.post(comes)).toEqual(refusedBy(381));
    expect(shelf('A2', 'A')).toEqual(OK);
    expect(shelf('A21', 'A2')).toEqual(OK);
    expect(model.post(comes)).toEqual(refusedBy(381));
    expect(model.post(goes)).toEqual(OK);
  });

  it('an inactive one may be named by what goes out and by a count, and an active one stands in no inactive one', () => {
    expect(shelf('A1', 'A', { active: false })).toEqual(OK);
    expect(save('issue', [['DESK', 1, 'A1']]).answer).toEqual(OK);
    startCount('COUNT');
    enter('COUNT', 0, 'A1');
    expect(shelf('A2', 'A', { active: false })).toEqual(OK);
    expect(shelf('A', null, { active: false })).toEqual(OK);
    expect(shelf('A1', 'A')).toEqual(refusedBy(381));
    expect(shelf('A1', 'A', { active: false, walk: 3 })).toEqual(OK);
  });

  it('is deleted when no row, no document and no shelf names it, and its usual shelves go with it', () => {
    lie([['DESK', 5, 'A1']]);
    carried([['DESK', 5, 'A1', 'A2']]);
    draft([['DESK', 1, 'B1']], { id: 'I' });
    usual('DESK', 'B1');
    for (const id of ['A1', 'A', 'B1', 'B']) expect(model.shelves.delete(id)).toEqual(refusedBy(381));
    draft([['DESK', 1]], { id: 'I' });
    expect(model.shelves.delete('B1')).toEqual(OK);
    expect(model.shelves.usual()).toEqual([]);
    startCount('COUNT', 'B');
    expect(model.shelves.delete('B')).toEqual(refusedBy(381));
  });
});

it('rule 382: by walk number, those without one last, and what stands in a shelf right after it', () => {
  expect([shelf('C', null, { walk: 1 }), shelf('C1', 'C'), shelf('D', null, { walk: 0 }), shelf('A10', 'A')]).toEqual([OK, OK, OK, OK]);
  expect(codes()).toEqual(['D', 'C', 'C1', 'A', 'A1', 'A10', 'A2', 'B', 'B1']);
});

describe('rules 383 to 385, naming and filling in', () => {
  it('what goes on *to shelf* only a transfer says', () => {
    for (const type of ['receipt', 'issue'] as const) expect(save(type, [['DESK', 1, null, { toShelf: 'A1' }]]).answer).toEqual(refusedBy(383));
  });

  it('two lines from one shelf count together, and the answer says what is not on a shelf too', () => {
    lie([['DESK', 5, 'A1'], ['DESK', 2]]);
    expect(takeOut([['DESK', 3, 'A1'], ['DESK', 3, 'A1']])).toMatchObject({ ok: false, rule: 6, short: [{ shelf: 'A1', asked: '6', onHand: '5', elsewhere: [{ shelf: null, usable: '2' }] }] });
  });

  it('a transfer within the warehouse does not take from where it goes', () => {
    lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]);
    expect(filled(save('transfer', [['DESK', 6, null, { toShelf: 'A1' }]]).id)).toEqual([[5, 'B1'], [1, '–']]);
  });

  it('a line for a hold stays as it is, and the others do not count what is held', () => {
    lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]);
    ok(decide(hold(4, 'A1'), 'Return to Supplier', undefined, { supplier: 'MILL' }));
    const back = model.movements().at(-1)!;
    expect(model.fillBatches(back)).toEqual(OK);
    expect(linesOf(model.movement(back).lines)).toEqual([[4, '–']]);
    expect(filled(draft([['DESK', 6]]))).toEqual([[1, 'A1'], [5, 'B1']]);
  });

  it('lines that name a shelf take theirs first, wherever they stand', () => {
    lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]);
    expect(filled(draft([['DESK', 6], ['DESK', 3, 'A1']]))).toEqual([[2, 'A1'], [3, 'A1'], [4, 'B1']]);
  });

  it('a draft that would get more than 500 lines stays as it is', () => {
    lie([['DESK', 1, 'A1'], ['DESK', 1000, 'B1']]);
    const all = Array.from({ length: 500 }, () => ['DESK', 2] as [string, number]);
    const id = draft(all);
    expect(model.fillBatches(id)).toEqual(refusedBy(10));
    expect(linesOf(model.movement(id).lines).filter(([, on]) => on !== '–')).toEqual([]);
  });

  it('a return to the supplier is filled in, and its lines count together against the line of the receipt', () => {
    bought('P', [['DESK', 10]]);
    expect(receive([['P', 1, 10]], { id: 'R' })).toEqual(OK);
    carried([['DESK', 6, null, 'A1'], ['DESK', 4, null, 'B1']]);
    expect(model.saveReturn({ id: 'BACK', of: 'R', lines: [{ returns: 1, quantity: 8 }] })).toEqual(OK);
    expect(model.fillDelivery('BACK')).toEqual(OK);
    expect(linesOf(model.document('BACK').lines)).toEqual([[6, 'A1'], [2, 'B1']]);
    expect(model.postDocument('BACK')).toEqual(OK);
    expect(where()).toEqual({ B1: 2 });
    expect(model.saveReturn({ id: 'MORE', of: 'R', lines: [{ returns: 1, quantity: 3, shelf: 'B1' }] })).toEqual(OK);
    expect(model.postDocument('MORE')).toEqual(refusedBy(38));
  });

  it('an expired or a blocked batch can be put on another shelf, and that is worth nothing', () => {
    model.costs.install();
    batch('OLD', T(-1));
    batch('BAD', T(50));
    onDay(-3, () => lie([['GLUE', 2, 'A1', { batch: 'OLD', unitCost: 5 }], ['GLUE', 2, 'A1', { batch: 'BAD', unitCost: 5 }]]));
    ok(model.quality.block('GLUE', 'BAD', 'smells'));
    const before = model.costs.valueRows().length;
    expect(carry([['GLUE', 2, 'A1', 'B1', 'OLD'], ['GLUE', 2, 'A1', 'B1', 'BAD']])).toEqual(OK);
    expect(where('GLUE')).toEqual({ 'BAD B1': 2, 'OLD B1': 2 });
    expect([model.costs.valueRows().length, model.costs.onDay('GLUE').value]).toEqual([before, '20']);
  });
});

describe('rule 385, who takes what', () => {
  beforeEach(() => {
    batch('G1', T(50));
    batch('G2', T(20));
  });

  it('a line without a batch leaves to the lines that name one what they want, and takes the rest', () => {
    lie([['GLUE', 4, 'B1', { batch: 'G2' }], ['GLUE', 5, 'A1', { batch: 'G1' }]]);
    const named: [string, number, null, { batch: string }] = ['GLUE', 2, null, { batch: 'G2' }];
    expect(filled(draft([['GLUE', 3], named]))).toEqual([[2, 'B1', 'G2'], [2, 'B1', 'G2'], [1, 'A1', 'G1']]);
    expect(filled(draft([named, ['GLUE', 3]]))).toEqual([[2, 'B1', 'G2'], [2, 'B1', 'G2'], [1, 'A1', 'G1']]);
  });

  it('two shelves together give no more than the warehouse had on the day', () => {
    onDay(-3, () => lie([['DESK', 5, 'A1']]));
    lie([['DESK', 5, 'B1']]);
    expect(takeOut([['DESK', 5, 'A1'], ['DESK', 5, 'B1']], { date: T(-2) })).toMatchObject({ ok: false, rule: 14 });
    expect(takeOut([['DESK', 2, 'A1'], ['DESK', 3, 'B1']], { date: T(-2) })).toEqual(OK);
  });

  it('a line that names a shelf and no batch goes before those that name neither', () => {
    lie([['GLUE', 3, 'A1', { batch: 'G1' }], ['GLUE', 3, 'B1', { batch: 'G1' }]]);
    expect(filled(draft([['GLUE', 3], ['GLUE', 2, 'A1']]))).toEqual([[1, 'A1', 'G1'], [2, 'A1', 'G1'], [2, 'B1', 'G1']]);
  });

  it('a line that is covered by what is not on a shelf keeps its unit, one that gets a shelf is in the base unit', () => {
    lie([['SCREW', 200], ['SCREW', 400, 'A1']]);
    const id = draft([['SCREW', 1, null, { unit: 'box' }], ['SCREW', 1, null, { unit: 'box' }]]);
    expect(filled(id)).toEqual([[1, '–'], [200, 'A1']]);
    expect(model.movement(id).lines.map(({ unit }) => unit)).toEqual(['box', undefined]);
  });
});

describe('rule 386, the usual shelf', () => {
  it('counts as none while it is no lowest and active one', () => {
    usual('DESK', 'A1');
    const fresh = () => linesOf(model.movement(save('receipt', [['DESK', 1]]).id).lines)[0][1];
    expect(fresh()).toBe('A1');
    expect(shelf('A1', 'A', { active: false })).toEqual(OK);
    expect(fresh()).toBe('–');
    expect([shelf('A1', 'A'), shelf('A11', 'A1')]).toEqual([OK, OK]);
    expect(fresh()).toBe('–');
  });

  it('is for what a transfer brings from elsewhere, not for one within the warehouse, a reversal or a count', () => {
    usual('DESK', 'A1');
    lie([['DESK', 9]], { to: 'SHOP' });
    const bring = (from: string) => {
      model.save({ id: `from ${from}`, type: 'transfer', from, to: 'MAIN', lines: [{ item: 'DESK', quantity: 3 }] });
      return model.movement(`from ${from}`).lines[0].toShelf ?? '–';
    };
    expect([bring('SHOP'), bring('MAIN')]).toEqual(['A1', '–']);
    expect([model.post('from SHOP'), where()]).toEqual([OK, { A1: 3 }]);
    carried([['DESK', 3, 'A1', null]]);
    expect(takeOut([['DESK', 3]], { id: 'I' })).toEqual(OK);
    expect([undoMovement('I'), where()]).toEqual([OK, { '–': 3 }]);
    expect([counted([[4, null]]), where()]).toEqual([OK, { '–': 4 }]);
  });

  it('pieces that pass their inspection come onto it, and stay beside it when it is gone', () => {
    recipe('DESK 1', 'DESK', [{ item: 'BOARD', quantity: 1 }], { operations: [{ number: 10, name: 'Assemble', reported: true, plan: 'LOOK' }] });
    usual('DESK', 'A2');
    lie([['BOARD', 5]]);
    toMake('W', 5);
    const inspections = [3, 2].map((quantity) => ok(did('W', 10, quantity)).inspections![0]);
    expect(where()).toEqual({});
    ok(finish(inspections[0]));
    expect([where(), isUsed('A2')]).toEqual([{ A2: 3 }, true]);
    usual('DESK', null);
    ok(finish(inspections[1]));
    expect(where()).toEqual({ '–': 2, A2: 3 });
  });

  it('what a supplier made comes onto it, and that line names none', () => {
    beginOutside();
    enterShelves();
    usual('DRAWER', 'B1');
    toMake('D', 8, 'DRAWER');
    bought('P', [['DRAWER WORK', 8, { warehouse: undefined, price: undefined, operation: { order: 'D', number: 10 } }]], { partner: OAK });
    const line = { order: 'P', orderLine: 1, quantity: 8, shelf: 'B1' };
    expect(model.saveDocument({ id: 'R', kind: 'receipt', partner: OAK, warehouse: 'MAIN', lines: [line] })).toEqual(refusedBy(276));
    ok(receiveWork('P', 8));
    expect(Object.values(where('DRAWER'))).toEqual([8]);
    expect(model.balances().find(({ item }) => item === 'DRAWER')!.shelf).toBe('B1');
  });
});

describe('rule 388, counting', () => {
  it('a count for one shelf takes lines of that shelf only, and loads by walking order', () => {
    startCount('ONE', 'A');
    expect(model.enter('ONE', 'DESK', null, 1, undefined, 'B1')).toEqual(refusedBy(388));
    expect(model.enter('ONE', 'DESK', null, 1)).toEqual(refusedBy(388));
    lie([['DESK', 1, 'B1'], ['BOARD', 1, 'B1'], ['DESK', 1, 'A1'], ['DESK', 1]]);
    startCount('ALL');
    expect(model.loadStock('ALL')).toEqual(OK);
    expect(model.count('ALL').lines.map(({ item, shelf: on }) => `${item} ${on ?? '–'}`)).toEqual(['DESK –', 'DESK A1', 'BOARD B1', 'DESK B1']);
  });

  it('names with each shelf the count that saw it, and the latest one where none did', () => {
    onDay(-3, () => lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1'], ['DESK', 5]]));
    for (const on of ['A1', 'B1']) {
      startCount(`of ${on}`, on);
      enter(`of ${on}`, 5, on);
      expect(model.postCount(`of ${on}`)).toEqual(OK);
    }
    const { again } = takeOut([['DESK', 1, 'B1']], { date: T(-1) }) as { again?: { shelf?: string; count: string }[] };
    expect(again!.map(({ shelf: on, count }) => [on ?? '–', count])).toEqual([['–', 'of B1'], ['A1', 'of A1'], ['B1', 'of B1']]);
  });

  it('a draft count sees a reversal on another shelf, and a late paper only up to its own day', () => {
    onDay(-3, () => lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]));
    const late = (id: string, moment: number | undefined, work: () => void) => {
      startCount(id, 'A1', moment);
      enter(id, 5, 'A1');
      work();
      return model.postCount(id);
    };
    const evening = Date.parse(`${T(-2)}T18:00:00Z`);
    expect(late('C2', evening, () => ok(takeOut([['DESK', 1, 'B1']], { date: T(-1) })))).toEqual(OK);
    expect(late('C3', evening, () => ok(takeOut([['DESK', 1, 'B1']], { date: T(-2) })))).toMatchObject({ ok: false, rule: 22 });
    expect(takeOut([['DESK', 1, 'B1']], { id: 'I' })).toEqual(OK);
    expect(late('C1', undefined, () => ok(undoMovement('I')))).toMatchObject({ ok: false, rule: 22, again: [{ shelf: 'A1' }] });
  });

  it('two shelves that were counted on one day are both posted on a later one', () => {
    onDay(-3, () => lie([['DESK', 11, 'A1'], ['DESK', 7, 'B1']]));
    onDay(-1, () => {
      for (const [id, on, quantity] of [['C1', 'A', 9], ['C2', 'B', 7]] as const) {
        startCount(id, on);
        enter(id, quantity, `${on}1`);
      }
    });
    expect([model.postCount('C1'), model.postCount('C2')]).toEqual([OK, OK]);
    expect(where()).toEqual({ A1: 9, B1: 7 });
  });

  it('a shelf that was divided after its line was entered is refused', () => {
    startCount('C');
    enter('C', 2, 'A2');
    expect(shelf('A21', 'A2')).toEqual(OK);
    expect(model.postCount('C')).toEqual(refusedBy(381));
  });

  it('a line that is there can be emptied and counted after its shelf went elsewhere, and no other one is added', () => {
    startCount('C', 'B');
    enter('C', 2, 'B1');
    expect(shelf('B1', 'A')).toEqual(OK);
    expect([model.enter('C', 'DESK', null, null, undefined, 'B1'), model.enter('C', 'DESK', null, 1, undefined, 'B1')]).toEqual([OK, OK]);
    expect(model.enter('C', 'BOARD', null, 1, undefined, 'B1')).toEqual(refusedBy(388));
  });

  it('a draft count of a shelf asks where goods only ever lay on none, and one without a shelf only when a shelf was looked at', () => {
    onDay(-3, () => lie([['DESK', 9]]));
    startCount('DRAFT');
    enter('DRAFT', 9, null);
    const again = () => (ok(takeOut([['DESK', 1]], { date: T(-1) })) as { again?: { shelf?: string }[] }).again?.map(({ shelf: on }) => on ?? '–');
    expect(again()).toBeUndefined();
    enter('DRAFT', 0, 'A2');
    expect(again()).toEqual(['–', 'A2']);
  });

  it('on a past day nobody says on which shelf something lay', () => {
    onDay(-3, () => lie([['DESK', 5, 'A1'], ['DESK', 5]]));
    expect(model.balances(T(-1))).toEqual([{ item: 'DESK', warehouse: 'MAIN', batch: null, onHand: '10' }]);
  });

  it('what is held is counted on its shelf', () => {
    lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]);
    hold(4, 'A1');
    expect(counted([[3, 'A1']])).toMatchObject({ ok: false, rule: 217, again: [{ shelf: 'A1' }] });
    expect(counted([[4, 'A1'], [0, 'B1']])).toEqual(OK);
  });

  it('a counting of another batch or warehouse asks for nothing', () => {
    onDay(-3, () => {
      lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1'], ['BOARD', 5, 'A1']]);
      lie([['DESK', 5]], { to: 'SHOP' });
    });
    expect(counted([[5, 'A1']], 'BOARD')).toEqual(OK);
    expect(takeOut([['DESK', 1, 'B1']], { date: T(-1) })).toEqual(OK);
    expect(counted([[5, 'A1']])).toEqual(OK);
    expect(takeOut([['DESK', 1]], { date: T(-1), from: 'SHOP' })).toEqual(OK);
  });
});

describe('rule 389, what waits or is held', () => {
  it('Move is for goods in stock of something open, onto another lowest and active shelf', () => {
    lie([['DESK', 5, 'A1']]);
    const id = hold(4, 'A1');
    for (const on of ['A', 'A1']) expect(model.quality.move(id, on).ok).toBe(false);
    expect(shelf('A2', 'A', { active: false })).toEqual(OK);
    expect(model.quality.move(id, 'A2')).toEqual(refusedBy(381));
    ok(decide(id, 'Good after All'));
    expect(model.quality.move(id, 'B1')).toEqual(refusedBy(389));
    recipe('DESK 1', 'DESK', [{ item: 'BOARD', quantity: 1 }], { operations: [{ number: 10, name: 'Assemble', reported: true, plan: 'LOOK' }] });
    lie([['BOARD', 5]]);
    toMake('W', 5);
    expect(model.quality.move(ok(did('W', 10, 5)).inspections![0], 'B1')).toEqual(refusedBy(389));
  });

  it('Move is dated today, which may not be closed', () => {
    lie([['DESK', 5, 'A1']]);
    const id = hold(4, 'A1');
    expect(model.close(T())).toEqual(OK);
    expect(model.quality.move(id, 'B1')).toEqual(refusedBy(13));
  });

  it('a hold that goes with its receipt names no shelf any more', () => {
    expect(model.save({ id: 'R', type: 'receipt', reason: 'purchase', partner: 'MILL', to: 'MAIN', lines: [{ item: 'PANEL', quantity: 10, shelf: 'A1' }] })).toEqual(OK);
    const [inspection] = ok(model.post('R')).inspections!;
    const rejected = ok(finish(inspection, 3)).hold!;
    expect(shelfOf(rejected)).toBe('A1');
    ok(undoMovement('R'));
    expect([shelfOf(rejected), onHand('PANEL')]).toEqual(['–', '0']);
  });

  it('others cannot take it from its shelf, though the warehouse has enough', () => {
    lie([['DESK', 5, 'A1'], ['DESK', 5, 'B1']]);
    hold(4, 'A1');
    expect(takeOut([['DESK', 2, 'A1']])).toEqual(refusedBy(204));
    expect(carry([['DESK', 2, 'A1', 'B1']])).toEqual(refusedBy(204));
    expect(takeOut([['DESK', 5, 'B1'], ['DESK', 1, 'A1']])).toEqual(OK);
  });

  it('a hold of which nothing is left names no shelf, and what comes back is not on one', () => {
    lie([['DESK', 5, 'A1']]);
    const id = hold(4, 'A1');
    ok(decide(id, 'Scrap'));
    const scrap = model.movements().at(-1)!;
    expect([shelfOf(id), where()]).toEqual(['–', { A1: 1 }]);
    ok(undoMovement(scrap));
    expect([shelfOf(id), left(id), where()]).toEqual(['–', '4', { '–': 4, A1: 1 }]);
  });

  it('a line for a hold takes no shelf, and takes the goods from where they are when it is posted', () => {
    lie([['DESK', 5, 'A1']]);
    const id = hold(4, 'A1');
    ok(decide(id, 'Return to Supplier', undefined, { supplier: 'MILL' }));
    const back = model.movements().at(-1)!;
    const { lines, ...head } = model.movement(back);
    expect(model.save({ ...head, lines: lines.map((line) => ({ ...line, shelf: 'A1' })) })).toEqual(refusedBy(389));
    expect(model.quality.move(id, 'B1')).toEqual(OK);
    ok(model.post(back));
    expect(where()).toEqual({ A1: 1 });
  });

  it('a part is moved after Split', () => {
    const [inspection] = came([['PANEL', 10]]);
    ok(model.quality.split(inspection, 4));
    const other = model.quality.inspections().at(-1)!;
    expect(model.quality.move(other, 'A1')).toEqual(OK);
    expect(where('PANEL')).toEqual({ '–': 6, A1: 4 });
    ok(finish(other, 1));
    expect(model.quality.hold(model.quality.holds().at(-1)!).shelf).toBe('A1');
  });
});

describe('the other documents', () => {
  it('a return to a supplier names the shelf where the goods are, and needs nothing brought back', () => {
    bought('P', [['DESK', 10]]);
    expect(receive([['P', 1, 10, { shelf: 'A1' }]], { id: 'R' })).toEqual(OK);
    carried([['DESK', 10, 'A1', 'B1']]);
    expect(model.reverseDocument('R', 'R taken back')).toEqual(refusedBy(6));
    expect(model.saveReturn({ id: 'BACK', of: 'R', lines: [{ returns: 1, quantity: 10, shelf: 'B1' }] })).toEqual(OK);
    expect([model.postDocument('BACK'), where()]).toEqual([OK, {}]);
    expect([model.reverseDocument('BACK', 'BACK taken back'), where()]).toEqual([OK, { B1: 10 }]);
  });

  it('a service has no shelf', () => {
    sold('S', [['ASSEMBLY', 2]]);
    expect(model.saveDocument({ id: 'D', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [{ order: 'S', orderLine: 1, quantity: 1, shelf: 'A1' }] }).ok).toBe(false);
  });

  it('materials are taken from the shelf that is named and come back to one', () => {
    lie([['BOARD', 5, 'A1']]);
    without('W', 'DESK', 5, [{ item: 'BOARD', quantity: 1 }]);
    const lines = [{ material: 1, item: 'BOARD', quantity: 5, shelf: 'A1' }];
    expect(issueFor('W', [['BOARD', 5]])).toEqual(refusedBy(6));
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'W', warehouse: 'MAIN', lines })).toEqual(OK);
    expect([model.making.postIssue('I'), where('BOARD')]).toEqual([OK, {}]);
    expect(model.making.saveIssue({ id: 'B', kind: 'return', order: 'W', warehouse: 'MAIN', lines: [{ ...lines[0], quantity: 2, shelf: 'B1' }] })).toEqual(OK);
    expect([model.making.postIssue('B'), where('BOARD')]).toEqual([OK, { B1: 2 }]);
    ok(undo('B'));
    ok(undo('I'));
    expect(where('BOARD')).toEqual({ A1: 5 });
  });

  it('a conversion takes from a shelf, puts onto one, and is reversed on both', () => {
    lie([['DESK', 5, 'A1']]);
    usual('BOARD', 'B1');
    const lines = [{ side: 'out' as const, item: 'DESK', quantity: 5 }, { side: 'in' as const, item: 'BOARD', quantity: 5 }];
    expect(model.converting.save({ id: 'C', warehouse: 'MAIN', lines })).toEqual(OK);
    expect(model.converting.post('C')).toEqual(refusedBy(6));
    expect(model.converting.fillBatches('C')).toEqual(OK);
    expect([model.converting.post('C'), where(), where('BOARD')]).toEqual([OK, {}, { B1: 5 }]);
    expect([model.converting.reverse('C', 'C reversed'), where(), where('BOARD')]).toEqual([OK, { A1: 5 }, {}]);
  });

  it('a report leaves what is held on a shelf and takes the rest from the next one', () => {
    lie([['BOARD', 5, 'A1'], ['BOARD', 5, 'B1']]);
    hold(4, 'A1', 'BOARD');
    without('W', 'DESK', 3, [{ item: 'BOARD', quantity: 1, how: 'when reported' }]);
    ok(did('W', 10, 3));
    expect(where('BOARD')).toEqual({ A1: 4, B1: 3 });
  });

  it('two materials that are one item share what lies on a shelf', () => {
    lie([['BOARD', 3, 'A1'], ['BOARD', 5, 'B1']]);
    without('W', 'DESK', 2, [1, 2].map((quantity) => ({ item: 'BOARD', quantity, how: 'when reported' })));
    ok(did('W', 10, 2));
    expect(where('BOARD')).toEqual({ B1: 2 });
    expect(model.ledger().filter(({ reason }) => reason === 'used in making').map(({ line, shelf: on, quantity }) => [line, on, quantity])).toEqual([[1, 'A1', '-2'], [2, 'A1', '-1'], [2, 'B1', '-3']]);
  });

  it('a shelf that a delivery, an issue of materials or a conversion names is not deleted', () => {
    sold('S', [['DESK', 1]]);
    expect(model.saveDocument({ id: 'D', kind: 'delivery', partner: 'NORTH', warehouse: 'MAIN', lines: [{ order: 'S', orderLine: 1, quantity: 1, shelf: 'A1' }] })).toEqual(OK);
    without('W', 'DESK', 5, [{ item: 'BOARD', quantity: 1 }]);
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'W', warehouse: 'MAIN', lines: [{ material: 1, item: 'BOARD', quantity: 5, shelf: 'A2' }] })).toEqual(OK);
    expect(model.converting.save({ id: 'C', warehouse: 'MAIN', lines: [{ side: 'out', item: 'DESK', quantity: 5, shelf: 'B1' }, { side: 'in', item: 'BOARD', quantity: 5 }] })).toEqual(OK);
    for (const id of ['A1', 'A2', 'B1']) expect(model.shelves.delete(id)).toEqual(refusedBy(381));
  });

  it('a copy of a conversion has no shelves, and the reversal of a transfer has them the other way round', () => {
    usual('BOARD', 'B1');
    expect(model.converting.save({ id: 'C', warehouse: 'MAIN', lines: [{ side: 'out', item: 'DESK', quantity: 5, shelf: 'A1' }, { side: 'in', item: 'BOARD', quantity: 5 }] })).toEqual(OK);
    expect(model.converting.copy('C', 'COPY')).toEqual(OK);
    expect(['C', 'COPY'].map((id) => linesOf(model.converting.conversion(id)!.lines).map(([, on]) => on))).toEqual([['A1', 'B1'], ['–', '–']]);
    lie([['DESK', 5, 'A1']]);
    carried([['DESK', 5, 'A1', 'B1']], { id: 'X' });
    expect(model.reverse('X', 'X reversed')).toEqual(OK);
    expect(model.movement('X reversed').lines[0]).toMatchObject({ shelf: 'B1', toShelf: 'A1' });
  });

  it('Put Away makes a draft for each warehouse and one for every 500 lines, of what is usable', () => {
    expect(shelf('S', null, { warehouse: 'SHOP' })).toEqual(OK);
    lie([['DESK', 5], ['BOARD', 3]]);
    lie([['DESK', 2]], { to: 'SHOP' });
    hold(3, null, 'BOARD');
    const rows = ['MAIN', 'SHOP'].flatMap((warehouse) => ['DESK', 'BOARD'].map((item) => ({ item, warehouse })));
    expect(model.shelves.putAway(rows, 'PUT')).toEqual({ ok: true, made: ['PUT-1', 'PUT-2'] });
    expect(model.shelves.putAway(rows, 'NO', ['employee'])).toEqual(refusedBy('role'));
    const many = Array.from({ length: 501 }, (_, index) => `G${index}`);
    for (const number of many) batch(number);
    lie(many.slice(0, 500).map((number) => ['GLUE', 1, null, { batch: number }]));
    lie([['GLUE', 1, null, { batch: 'G500' }]]);
    const made = ok(model.shelves.putAway(many.map((number) => ({ item: 'GLUE', warehouse: 'MAIN', batch: number })), 'MANY')).made!;
    expect(made.map((id) => model.movement(id).lines.length)).toEqual([500, 1]);
  });

  it('once every shelf is inactive the warehouse has none, and all goes on without', () => {
    lie([['DESK', 5]]);
    for (const [id, on] of [['A1', 'A'], ['A2', 'A'], ['A', null], ['B1', 'B'], ['B', null]] as const) expect(shelf(id, on, { active: false })).toEqual(OK);
    expect(model.shelves.notOnAShelf()).toEqual([]);
    expect([filled(draft([['DESK', 6]])), takeOut([['DESK', 5]]), onHand()]).toEqual([[[6, '–']], OK, '0']);
  });

  it('what goes onto a shelf of another warehouse is refused', () => {
    lie([['DESK', 5]]);
    expect(shelf('S', null, { warehouse: 'SHOP' })).toEqual(OK);
    expect(save('transfer', [['DESK', 1, null, { toShelf: 'A1' }]], { to: 'SHOP' }).answer).toEqual(refusedBy(381));
    expect(carry([['DESK', 1, null, 'S']], { to: 'SHOP' })).toEqual(OK);
    expect(takeIn([['DESK', 1, 'S']], { to: 'SHOP' })).toEqual(OK);
  });
});
