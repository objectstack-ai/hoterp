import { beforeEach, describe, expect, it } from 'vitest';
import { createModel, type Model, type Movement, type MovementLine } from './model';

// Points of the rules in docs/stages/01/design.md that no worked example reaches. The numbers are worked out by hand.

const DAY = 86_400_000;
const NOON = Date.UTC(2026, 11, 23, 12);
/** The day T + n. */
const T = (n = 0) => new Date(NOON + n * DAY).toISOString().slice(0, 10);
const OK = { ok: true };
const refusedBy = (rule: number | string) => expect.objectContaining({ ok: false, rule });

let clock: number;
let model: Model;

function start(timeZone?: string) {
  // Moves on by a second with every look.
  const fresh = createModel({ now: () => (clock += 1000), timeZone });
  for (const code of ['MAIN', 'SHOP']) fresh.saveWarehouse(code);
  fresh.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, group: 'desks' });
  fresh.saveItem({ code: 'GLUE', unit: 'kilogram', decimals: 3, batches: true, group: 'supplies' });
  return fresh;
}
beforeEach(() => {
  clock = NOON;
  model = start();
});

type Rest = Partial<Omit<Movement, 'id' | 'type' | 'lines'>>;
const desk = (quantity: number): MovementLine => ({ item: 'DESK', quantity });
const glue = (quantity: number, batch?: string): MovementLine => ({ item: 'GLUE', quantity, batch });
const save = (id: string, type: Movement['type'], lines: MovementLine[], rest: Rest = {}) => {
  const usual = {
    receipt: { reason: 'purchase', to: 'MAIN' },
    issue: { reason: 'sale', from: 'MAIN' },
    transfer: { from: 'MAIN', to: 'SHOP' },
  }[type];
  return model.save({ ...usual, ...rest, id, type, lines });
};
/** Saves and posts, and returns the answer to the posting. */
const post = (...movement: Parameters<typeof save>) => {
  expect(save(...movement)).toEqual(OK);
  return model.post(movement[0]);
};
const loaded = (id: string) => model.count(id).lines.map((line) => line.item);
const filled = (id: string) => model.movement(id).lines.map((line) => [line.batch, line.quantity]);

describe('lines', () => {
  it('rule 10: a count is posted with at most 500 lines', () => {
    for (let i = 0; i <= 500; i++) model.saveItem({ code: `ITEM${i}`, unit: 'piece', decimals: 0 });
    for (const [id, lines] of [['C500', 500], ['C501', 501]] as const) {
      model.startCount({ id, warehouse: 'MAIN' });
      for (let i = 0; i < lines; i++) model.enter(id, `ITEM${i}`, null, 0);
    }
    expect(model.postCount('C501')).toEqual(refusedBy(10));
    expect(model.postCount('C500')).toEqual(OK);
  });

  it("rule 15: another item's batch is refused", () => {
    model.saveItem({ code: 'PASTE', unit: 'kilogram', decimals: 3, batches: true });
    model.saveBatch({ item: 'GLUE', number: 'L1' });
    expect(post('R', 'receipt', [{ item: 'PASTE', quantity: 1, batch: 'L1' }])).toEqual(refusedBy(15));
  });

  it('rule 15: an item without batches takes none', () => {
    model.saveBatch({ item: 'DESK', number: 'L1' });
    expect(post('R', 'receipt', [{ ...desk(1), batch: 'L1' }])).toEqual(refusedBy(15));
  });

  it('rule 4: an item is held by its own ledger rows only', () => {
    post('R', 'receipt', [desk(1)]);
    expect(model.saveItem({ code: 'GLUE', unit: 'gram', decimals: 0 })).toEqual(OK);
    expect(model.saveItem({ code: 'DESK', unit: 'pair', decimals: 0 })).toEqual(refusedBy(4));
  });

  it('another unit is not the base unit and holds something', () => {
    expect(model.saveUnit('DESK', 'piece', 2)).toEqual(refusedBy(2));
    expect(model.saveUnit('DESK', 'pair', 0)).toEqual(refusedBy(2));
    expect(model.saveUnit('DESK', 'pair', '2.000001')).toEqual(refusedBy(2));
  });

  it('a unit cost is for receipts and has at most 5 decimals', () => {
    expect(post('R1', 'receipt', [{ ...desk(5), unitCost: '1.23456' }])).toEqual(OK);
    expect(post('R2', 'receipt', [{ ...desk(5), unitCost: '1.234567' }])).toEqual(refusedBy('document'));
    // Anywhere else it is refused when it is saved.
    expect(save('I', 'issue', [{ ...desk(5), unitCost: '1' }])).toEqual(refusedBy('document'));
    expect(save('T', 'transfer', [desk(5), { ...desk(5), unitCost: '1' }])).toEqual(refusedBy('document'));
  });

  it('a unit that the item does not have is refused when it is entered', () => {
    model.saveUnit('DESK', 'pair', 2);
    model.saveUnit('GLUE', 'pail', 5);
    expect(save('R', 'receipt', [{ ...desk(1), unit: 'pail' }])).toEqual(refusedBy(2));
    expect(save('R', 'receipt', [{ ...desk(1), unit: 'piece' }, { ...desk(1), unit: 'pair' }])).toEqual(OK);
  });

  it('a unit that the item has lost since stays on the line, and posting refuses it', () => {
    model.saveUnit('DESK', 'pair', 2);
    model.saveItem({ code: 'SHELF', unit: 'piece', decimals: 0 });
    save('R', 'receipt', [{ ...desk(1), unit: 'pair' }, desk(1)]);
    expect(model.deleteUnit('DESK', 'pair')).toEqual(OK);
    expect(save('R', 'receipt', [{ ...desk(3), line: 1, unit: 'pair' }, { ...desk(1), line: 2 }])).toEqual(OK);
    expect(model.post('R')).toEqual(refusedBy(2));
    // Entered again, on another line or for another item, it is refused.
    for (const line of [{ ...desk(3), unit: 'pair' }, { ...desk(3), line: 2, unit: 'pair' }, { item: 'SHELF', quantity: 3, line: 1, unit: 'pair' }]) {
      expect(save('R', 'receipt', [line])).toEqual(refusedBy(2));
    }
    expect(save('R', 'receipt', [{ ...desk(3), line: 1 }])).toEqual(OK);
    expect(model.post('R')).toEqual(OK);
  });

  it('role table: a clerk who does not see costs cannot save one', () => {
    const movement: Movement = { id: 'R', type: 'receipt', reason: 'purchase', to: 'MAIN', lines: [{ ...desk(1), unitCost: '9.50' }] };
    expect(model.save(movement, ['clerk'])).toEqual(refusedBy('role'));
    expect(model.save({ ...movement, lines: [desk(1), ...movement.lines] }, ['clerk'])).toEqual(refusedBy('role'));
    expect(model.save(movement, ['clerk', 'sees costs'])).toEqual(OK);
  });
});

describe('line numbers', () => {
  const numbers = (id: string) => model.movement(id).lines.map((line) => [line.line, line.quantity]);

  it('the system numbers the lines and does not use the number of a deleted line again', () => {
    save('R', 'receipt', [desk(10), desk(20), desk(30)]);
    expect(numbers('R')).toEqual([[1, 10], [2, 20], [3, 30]]);
    save('R', 'receipt', [{ ...desk(10), line: 1 }, { ...desk(25), line: 2 }]);
    expect(numbers('R')).toEqual([[1, 10], [2, 25]]);
    // Line 3 is gone and 9 was never given: both are ignored.
    save('R', 'receipt', [{ ...desk(40), line: 3 }, { ...desk(50), line: 9 }, { ...desk(25), line: 2 }]);
    expect(numbers('R')).toEqual([[2, 25], [4, 40], [5, 50]]);
    expect(model.post('R')).toEqual(OK);
    expect(model.reverse('R', 'X')).toEqual(OK);
    expect(model.ledger().map((row) => [row.line, row.quantity])).toEqual([[2, '25'], [4, '40'], [5, '50'], [2, '-25'], [4, '-40'], [5, '-50']]);
    expect(numbers('X')).toEqual([[2, '25'], [4, '40'], [5, '50']]);
  });

  it('rule 17: the first piece keeps the number of the line, the others get the next ones of the document', () => {
    for (const [number, days] of [['L1', 10], ['L2', 20], ['L3', 30]] as const) model.saveBatch({ item: 'GLUE', number, expires: T(days) });
    post('R', 'receipt', [glue(2, 'L1'), glue(2, 'L2'), glue(2, 'L3'), desk(9)]);
    save('I', 'issue', [glue(3), desk(9), glue(4), desk(1)]);
    // Line 4 is deleted, so the next number is 5.
    save('I', 'issue', [{ ...glue(3), line: 1 }, { ...desk(9), line: 2 }, { ...glue(4), line: 3 }]);
    expect(model.fillBatches('I')).toEqual(OK);
    expect(model.movement('I').lines.map(({ line, item, batch, quantity }) => [line, item, batch, quantity])).toEqual([
      [1, 'GLUE', 'L1', '2'], [2, 'DESK', undefined, 9], [3, 'GLUE', 'L2', '1'],
      [5, 'GLUE', 'L2', '1'], [6, 'GLUE', 'L3', '2'], [7, 'GLUE', undefined, '1'],
    ]);
  });
});

describe('dates', () => {
  it('rule 12: today is the day in the time zone of the organization', () => {
    clock = Date.UTC(2026, 11, 23, 20);
    model = start('Europe/London');
    expect(post('R', 'receipt', [desk(1)], { date: T(1) })).toEqual(refusedBy(12));
    model = start('Asia/Shanghai');
    expect(post('R', 'receipt', [desk(1)], { date: T(1) })).toEqual(OK);
  });

  it('rule 14: the refusal names the first day below zero, whatever the order of posting', () => {
    post('R1', 'receipt', [desk(10)], { date: T(-9) });
    post('R2', 'receipt', [desk(30)]);
    // T−3 is posted before T−6: the days end with 4 on T−6 and with 1 on T−3.
    post('I1', 'issue', [desk(3)], { date: T(-3) });
    post('I2', 'issue', [desk(6)], { date: T(-6) });
    expect(post('I3', 'issue', [desk(6)], { date: T(-8) })).toMatchObject({ rule: 14, day: T(-6), left: '-2' });
  });

  it('rule 12: counted at is not in the future', () => {
    expect(model.startCount({ id: 'C1', warehouse: 'MAIN', countedAt: NOON + DAY })).toEqual(refusedBy(12));
    model.startCount({ id: 'C2', warehouse: 'MAIN' });
    expect(model.setCountedAt('C2', NOON + 3_600_000)).toEqual(refusedBy(12));
  });
});

describe('batches', () => {
  it('rule 16: an expired batch can go back to its supplier', () => {
    model.saveBatch({ item: 'GLUE', number: 'L1', expires: T(-1) });
    post('R', 'receipt', [glue(5, 'L1')]);
    expect(post('I', 'issue', [glue(2, 'L1')], { reason: 'returned to supplier' })).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN')).toBe('3');
  });

  it("rule 16: the document's date decides whether a manager may issue a batch, not today", () => {
    model.saveBatch({ item: 'GLUE', number: 'L1', expires: T(-2) });
    post('R', 'receipt', [glue(5, 'L1')], { date: T(-5) });
    expect(post('I1', 'issue', [glue(1, 'L1')], { date: T(-2) })).toEqual(OK);
    expect(post('I2', 'issue', [glue(1, 'L1')], { date: T(-1) })).toEqual(refusedBy(16));
  });

  it('rule 16: a clerk issues a batch dated back until it has expired, and moves it and sends it back after that', () => {
    model.saveBatch({ item: 'GLUE', number: 'L1', expires: T() });
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T(-1) });
    post('R', 'receipt', [glue(5, 'L1'), glue(5, 'L2')], { date: T(-5) });
    const clerk = (id: string, ...rest: [Movement['type'], MovementLine[], Rest]) => {
      expect(save(id, ...rest)).toEqual(OK);
      return model.post(id, ['clerk']);
    };
    expect(clerk('I1', 'issue', [glue(1, 'L1')], { date: T(-3) })).toEqual(OK);
    // One such line is enough, and its place does not matter.
    expect(clerk('I2', 'issue', [glue(1, 'L1'), glue(1, 'L2')], { date: T(-3), reason: 'used in making' })).toEqual(refusedBy('role'));
    expect(clerk('I3', 'issue', [glue(1, 'L2')], { date: T(-3), reason: 'returned to supplier' })).toEqual(OK);
    expect(clerk('T', 'transfer', [glue(1, 'L2')], { date: T(-3) })).toEqual(OK);
    expect(clerk('R2', 'receipt', [glue(1, 'L2')], { date: T(-3) })).toEqual(OK);
  });

  it("rule 17: a batch is left out once it has expired on the document's date or by today", () => {
    model.saveBatch({ item: 'GLUE', number: 'L1', expires: T(-2) });
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T() });
    model.saveBatch({ item: 'GLUE', number: 'L3' });
    post('R', 'receipt', [glue(3, 'L1'), glue(3, 'L2'), glue(3, 'L3')], { date: T(-5) });
    for (const [id, date] of [['I1', T(-3)], ['I2', T()]]) {
      save(id, 'issue', [glue(2)], { date });
      expect(model.fillBatches(id)).toEqual(OK);
      expect(filled(id)).toEqual([['L2', '2']]);
    }
    // A draft of yesterday for goods that expired yesterday, filled in today. And the other way round: dated after today, which
    // posting refuses, but a draft may be.
    clock = NOON + DAY;
    save('I3', 'issue', [glue(2)], { date: T() });
    model.fillBatches('I3');
    expect(filled('I3')).toEqual([['L3', '2']]);
    clock = NOON;
    save('I4', 'issue', [glue(2)], { date: T(1) });
    model.fillBatches('I4');
    expect(filled('I4')).toEqual([['L3', '2']]);
  });

  it('rule 17: the earliest date of a batch counts, not the row that was posted first', () => {
    for (const number of ['L1', 'L2']) model.saveBatch({ item: 'GLUE', number, expires: T(30) });
    post('R1', 'receipt', [glue(2, 'L1')], { date: T(-3) });
    post('R2', 'receipt', [glue(2, 'L2')], { date: T(-1) });
    // Posted last and in another warehouse, and taken back again: it still makes L2 the older batch.
    post('R3', 'receipt', [glue(2, 'L2')], { date: T(-13), to: 'SHOP' });
    expect(model.reverse('R3', 'X')).toEqual(OK);
    save('I', 'issue', [glue(3)]);
    model.fillBatches('I');
    expect(filled('I')).toEqual([['L2', '2'], ['L1', '1']]);
  });

  it('rule 17: batches equal in expiry and date go by number, whatever the order they came in', () => {
    for (const number of ['L3', 'L1', 'L2']) model.saveBatch({ item: 'GLUE', number, expires: T(30) });
    post('R', 'receipt', [glue(1, 'L2'), glue(1, 'L3'), glue(1, 'L1')]);
    save('I', 'issue', [glue(3)]);
    model.fillBatches('I');
    expect(filled('I')).toEqual([['L1', '1'], ['L2', '1'], ['L3', '1']]);
  });
});

describe('reasons', () => {
  it('the old name of a return is not a reason, and a reason belongs to its type', () => {
    expect(save('R1', 'receipt', [desk(1)], { reason: 'returned' })).toEqual(refusedBy('document'));
    expect(save('R2', 'receipt', [desk(1)], { reason: 'used in making' })).toEqual(refusedBy('document'));
    expect(save('I', 'issue', [desk(1)], { reason: 'made' })).toEqual(refusedBy('document'));
    expect(save('R3', 'receipt', [desk(1)], { reason: 'returned by customer' })).toEqual(OK);
    expect(model.post('R3', ['clerk'])).toEqual(OK);
  });

  it('*other* needs a note at posting, on an issue too, and one of spaces is none', () => {
    post('R', 'receipt', [desk(5)]);
    expect(post('I1', 'issue', [desk(1)], { reason: 'other' })).toEqual(refusedBy('document'));
    expect(post('I2', 'issue', [desk(1)], { reason: 'other', note: '  ' })).toEqual(refusedBy('document'));
    expect(save('I3', 'issue', [desk(1)], { reason: 'other', note: 'Lent to a fair' })).toEqual(OK);
    expect(model.post('I3', ['clerk'])).toEqual(refusedBy('role'));
    expect(model.post('I3')).toEqual(OK);
    expect(post('I4', 'issue', [desk(1)], { reason: 'scrap' })).toEqual(OK);
  });
});

describe('reversing', () => {
  it('a reversal is neither edited, posted nor filled in, and cannot be reversed', () => {
    post('R', 'receipt', [desk(9)]);
    post('I', 'issue', [desk(4)]);
    expect(model.reverse('I', 'X')).toEqual(OK);
    expect(['R', 'I', 'X'].map((id) => model.movement(id).status)).toEqual(['posted', 'reversed', 'reversal']);
    expect(save('X', 'issue', [desk(1)])).toEqual(refusedBy(8));
    expect(model.post('X')).toEqual(refusedBy(8));
    expect(model.fillBatches('X')).toEqual(refusedBy(8));
    expect(model.reverse('X', 'Y')).toEqual(refusedBy(18));
  });

  it('rule 18: the reversal of a transfer swaps the warehouses and mirrors every row', () => {
    post('R', 'receipt', [desk(9)]);
    post('M', 'transfer', [desk(4), desk(3)]);
    expect(model.reverse('M', 'X')).toEqual(OK);
    expect(model.movement('X')).toMatchObject({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: [{ quantity: '4' }, { quantity: '3' }] });
    expect(model.ledger().slice(1).map((row) => [row.warehouse, row.quantity, row.line, row.reverses])).toEqual([
      ['MAIN', '-4', 1, null], ['SHOP', '4', 1, null], ['MAIN', '-3', 2, null], ['SHOP', '3', 2, null],
      ['MAIN', '4', 1, 2], ['SHOP', '-4', 1, 3], ['MAIN', '3', 2, 4], ['SHOP', '-3', 2, 5],
    ]);
  });

  it('rule 18: the reversal is in the base unit and has no unit cost', () => {
    model.saveUnit('DESK', 'pair', 2);
    post('R', 'receipt', [{ ...desk(3), unit: 'pair', unitCost: '80' }]);
    model.reverse('R', 'X');
    expect(model.movement('X')).toMatchObject({ type: 'receipt', reason: 'purchase', reverses: 'R' });
    expect(model.movement('X').lines).toEqual([{ line: 1, item: 'DESK', quantity: '6', unit: 'piece', baseUnitsPerUnit: '1', baseQuantity: '6' }]);
  });

  it('rule 18: a reversal is not dated before the original', () => {
    post('R', 'receipt', [desk(5)], { date: T(-3) });
    expect(model.reverse('R', 'X', { date: T(-4) })).toEqual(refusedBy(18));
    expect(model.reverse('R', 'X', { date: T(-3) })).toEqual(OK);
  });

  it('rules 12 and 18: a reversal is not dated tomorrow', () => {
    post('R', 'receipt', [desk(5)]);
    expect(model.reverse('R', 'X', { date: T(1) })).toEqual(refusedBy(12));
  });

  it('rules 13 and 18: a reversal is not dated in a closed period', () => {
    post('R', 'receipt', [desk(5)], { date: T(-3) });
    model.close(T(-2));
    expect(model.reverse('R', 'X', { date: T(-2) })).toEqual(refusedBy(13));
    expect(model.reverse('R', 'X', { date: T(-1) })).toEqual(OK);
  });

  it('rule 11: a movement of a warehouse that is now inactive is not reversed', () => {
    post('R', 'receipt', [desk(5)]);
    post('I', 'issue', [desk(5)]);
    expect(model.saveWarehouse('MAIN', false)).toEqual(OK);
    expect(model.reverse('I', 'X')).toEqual(refusedBy(11));
  });
});

describe('counting', () => {
  it('rule 19: an item group loads the groups below it, and only them', () => {
    model.saveGroup('furniture');
    model.saveGroup('desks', 'furniture');
    model.saveGroup('supplies');
    model.saveBatch({ item: 'GLUE', number: 'L1' });
    post('R', 'receipt', [desk(5), glue(5, 'L1')]);
    model.startCount({ id: 'C', warehouse: 'MAIN', group: 'furniture' });
    model.loadStock('C');
    expect(loaded('C')).toEqual(['DESK']);
  });

  it('rule 19: only a draft count of the same warehouse keeps goods from being loaded', () => {
    post('R1', 'receipt', [desk(5)]);
    post('R2', 'receipt', [desk(5)], { to: 'SHOP' });
    model.startCount({ id: 'shop', warehouse: 'SHOP' });
    model.loadStock('shop');
    model.startCount({ id: 'first', warehouse: 'MAIN' });
    model.loadStock('first');
    expect(loaded('first')).toEqual(['DESK']);
    model.startCount({ id: 'second', warehouse: 'MAIN' });
    model.loadStock('second');
    expect(loaded('second')).toEqual([]);
    model.enter('first', 'DESK', null, 5);
    expect(model.postCount('first')).toEqual(OK);
    model.loadStock('second');
    expect(loaded('second')).toEqual(['DESK']);
  });

  it('rule 19: lines that are already there count towards the 500', () => {
    const batches = Array.from({ length: 500 }, (_, i) => `B${String(i).padStart(3, '0')}`);
    for (const number of batches) model.saveBatch({ item: 'GLUE', number });
    post('R', 'receipt', batches.map((batch) => glue(1, batch)));
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'DESK', null, 0);
    model.loadStock('C');
    expect(model.count('C').lines.length).toBe(500);
    expect(model.count('C').lines.at(-1)!.batch).toBe('B498');
  });

  it('rule 11: an inactive warehouse is not counted', () => {
    model.startCount({ id: 'C', warehouse: 'SHOP' });
    model.enter('C', 'DESK', null, 1);
    model.saveWarehouse('SHOP', false);
    expect(model.loadStock('C')).toEqual(refusedBy(11));
    expect(model.postCount('C')).toEqual(refusedBy(11));
  });

  it('rule 8: a posted count stays as it is', () => {
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'DESK', null, 1);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.postCount('C')).toEqual(refusedBy(8));
    expect(model.enter('C', 'DESK', null, 2)).toEqual(refusedBy(8));
    expect(model.loadStock('C')).toEqual(refusedBy(8));
    expect(model.setCountedAt('C', NOON)).toEqual(refusedBy(8));
  });

  it('rule 20: what was posted at the very moment of counting is included', () => {
    post('R', 'receipt', [desk(5)]);
    model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: model.ledger()[0].postedAt });
    model.enter('C', 'DESK', null, 5);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('5');
  });

  it('rule 21: a count in which nothing was counted is refused', () => {
    post('R', 'receipt', [desk(5)]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.loadStock('C');
    expect(model.postCount('C')).toEqual(refusedBy(21));
  });

  it('rules 2 and 15: a count line is checked again when the item has changed since', () => {
    model.saveItem({ code: 'ROPE', unit: 'metre', decimals: 2 });
    for (const id of ['C1', 'C2']) {
      model.startCount({ id, warehouse: 'MAIN' });
      model.enter(id, 'ROPE', null, 1.25);
    }
    model.saveItem({ code: 'ROPE', unit: 'metre', decimals: 1 });
    expect(model.postCount('C1')).toEqual(refusedBy(2));
    model.saveItem({ code: 'ROPE', unit: 'metre', decimals: 2, batches: true });
    expect(model.postCount('C2')).toEqual(refusedBy(15));
    expect(model.ledger()).toEqual([]);
  });

  it('rule 21: a line left empty is skipped, also when its item has changed since', () => {
    model.saveItem({ code: 'ROPE', unit: 'metre', decimals: 2 });
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'ROPE', null, null);
    model.enter('C', 'DESK', null, 3);
    model.saveItem({ code: 'ROPE', unit: 'metre', decimals: 2, batches: true });
    expect(model.postCount('C')).toEqual(OK);
    expect(model.balances()).toEqual([{ item: 'DESK', warehouse: 'MAIN', batch: null, onHand: '3' }]);
  });

  it('rules 22 and 23: a refused count names every line to count again, and no other', () => {
    for (const code of ['A', 'B', 'C']) model.saveItem({ code, unit: 'piece', decimals: 0 });
    const each = (quantity: number) => ['A', 'B', 'C'].map((item) => ({ item, quantity }));
    const again = [{ item: 'A', batch: null }, { item: 'C', batch: null }];
    const countAll = (id: string, quantity: number) => {
      model.startCount({ id, warehouse: 'MAIN' });
      for (const { item } of each(0)) model.enter(id, item, null, quantity);
    };
    post('R', 'receipt', each(10));
    // 5 of each are missing. Then 9 of A and of C leave and 2 of B, so that 1, 8 and 1 are on hand.
    countAll('K1', 5);
    post('I', 'issue', [{ item: 'A', quantity: 9 }, { item: 'B', quantity: 2 }, { item: 'C', quantity: 9 }]);
    expect(model.postCount('K1')).toEqual(expect.objectContaining({ rule: 23, again }));
    // A and C are written off after they were counted, B is sold.
    countAll('K2', 1);
    post('S', 'issue', [{ item: 'A', quantity: 1 }, { item: 'C', quantity: 1 }], { reason: 'scrap' });
    post('I2', 'issue', [{ item: 'B', quantity: 1 }]);
    expect(model.postCount('K2')).toEqual(expect.objectContaining({ rule: 22, again }));
  });

  it('rule 22: a reversal since the counting asks for a new count', () => {
    post('R', 'receipt', [desk(9)]);
    post('I', 'issue', [desk(2)]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'DESK', null, 7);
    expect(model.reverse('I', 'X')).toEqual(OK);
    expect(model.postCount('C')).toMatchObject({ ok: false, rule: 22, again: [{ item: 'DESK', batch: null }] });
    expect(model.onHand('DESK', 'MAIN')).toBe('9');
  });

  it('rule 22: a late movement dated after the day of counting is no reason to count again', () => {
    clock = NOON - 5 * DAY;
    post('R', 'receipt', [desk(100)]);
    clock = NOON;
    // Counted on T−2, when 100 were there and 98 were found; 10 left on T−1, which is entered today.
    expect(post('I', 'issue', [desk(10)], { date: T(-1) })).toEqual(OK);
    model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: NOON - 2 * DAY });
    model.enter('C', 'DESK', null, 98);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.onHand('DESK', 'MAIN')).toBe('88');
  });

  it('rule 22: *other* and its reversal are corrections, *made* is not', () => {
    for (const code of ['A', 'B', 'C']) model.saveItem({ code, unit: 'piece', decimals: 0 });
    post('R', 'receipt', [desk(9)]);
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    for (const item of ['A', 'B', 'DESK']) model.enter('C', item, null, 9);
    post('R1', 'receipt', [{ item: 'A', quantity: 1 }], { reason: 'other', note: 'Lay in the yard' });
    post('R2', 'receipt', [{ item: 'B', quantity: 1 }], { reason: 'made' });
    post('I', 'issue', [desk(1)], { reason: 'other', note: 'Lent to a fair' });
    expect(model.postCount('C')).toMatchObject({ rule: 22, again: [{ item: 'A' }, { item: 'DESK' }] });
  });

  it('rule 23: a line is dated the day it was counted, on paper and on the screen', () => {
    model.startCount({ id: 'paper', warehouse: 'MAIN', countedAt: NOON - 2 * DAY });
    model.enter('paper', 'DESK', null, 4);
    expect(model.postCount('paper')).toEqual(OK);
    clock = NOON - DAY;
    model.startCount({ id: 'screen', warehouse: 'SHOP' });
    model.enter('screen', 'DESK', null, 5);
    clock = NOON;
    // Correcting a quantity keeps the moment.
    model.enter('screen', 'DESK', null, 6);
    expect(model.postCount('screen')).toEqual(OK);
    expect(model.ledger().map((row) => [row.document, row.date, row.quantity])).toEqual([['paper', T(-2), '4'], ['screen', T(-1), '6']]);
  });

  it("rule 23: the day of a line is a day in the organization's time zone", () => {
    model = start('Asia/Shanghai');
    // 17:00 in London is 1:00 of the next day in Shanghai.
    clock = NOON + 5 * 3_600_000;
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    model.enter('C', 'DESK', null, 4);
    clock += DAY;
    expect(model.postCount('C')).toEqual(OK);
    expect(model.ledger()[0].date).toBe(T(1));
  });

  it('rules 13 and 23: one line of a closed day refuses the whole count', () => {
    for (const code of ['LAMP', 'SOFA']) model.saveItem({ code, unit: 'piece', decimals: 0 });
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    // The closed one stands between two others.
    for (const item of ['LAMP', 'DESK', 'SOFA']) model.enter('C', item, null, null);
    clock = NOON - DAY;
    model.enter('C', 'DESK', null, 4);
    clock = NOON;
    for (const item of ['LAMP', 'SOFA']) model.enter('C', item, null, 2);
    model.close(T(-1));
    expect(model.postCount('C')).toEqual(refusedBy(13));
    expect(model.ledger()).toEqual([]);
    // Emptied and counted again, the line is of today.
    model.enter('C', 'DESK', null, null);
    model.enter('C', 'DESK', null, 4);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.ledger().map((row) => row.date)).toEqual([T(), T(), T()]);
  });

  it('rules 13 and 23: a count on paper is refused when its day is closed', () => {
    model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: NOON - 2 * DAY });
    model.enter('C', 'DESK', null, 4);
    model.close(T(-2));
    expect(model.postCount('C')).toEqual(refusedBy(13));
    model.close(T(-3));
    expect(model.postCount('C')).toEqual(OK);
  });

  it('rules 14 and 23: a day since the counting that would end below zero names the lines too', () => {
    clock = NOON - 5 * DAY;
    post('R', 'receipt', [desk(10)]);
    clock = NOON - DAY;
    post('I', 'issue', [desk(9)]);
    clock = NOON;
    post('R2', 'receipt', [desk(20)]);
    // Counted on T−2: 10 were there and 7 were found. On hand is 21, but T−1 ended with 1 and would end with −2.
    model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: NOON - 2 * DAY });
    model.enter('C', 'DESK', null, 7);
    expect(model.postCount('C')).toMatchObject({ ok: false, rule: 23, again: [{ item: 'DESK', batch: null }] });
    expect(model.onHand('DESK', 'MAIN')).toBe('21');
  });
});

describe('working out differences', () => {
  const system = (id: string) => model.count(id).lines.map((line) => line.system);
  const counted = (id: string, quantity: number) => {
    model.startCount({ id, warehouse: 'MAIN' });
    model.enter(id, 'DESK', null, quantity);
  };

  it('rule 20: a line loses the number when it is emptied and keeps it when it is corrected', () => {
    post('R', 'receipt', [desk(9)]);
    counted('C', 7);
    model.enter('C', 'GLUE', null, null);
    expect(system('C')).toEqual([undefined]);
    expect(model.workOut('C')).toEqual(OK);
    expect(system('C')).toEqual(['9']);
    model.enter('C', 'DESK', null, 8);
    expect(model.count('C').lines[0]).toMatchObject({ system: '9', difference: '-1' });
    model.enter('C', 'DESK', null, null);
    model.enter('C', 'DESK', null, 8);
    expect(system('C')).toEqual([undefined]);
  });

  it('rule 20: every line loses the number when counted at changes, and only then', () => {
    post('R', 'receipt', [desk(9)]);
    counted('C', 7);
    model.workOut('C');
    model.setCountedAt('C', null);
    expect(system('C')).toEqual(['9']);
    model.setCountedAt('C', NOON);
    expect(system('C')).toEqual([undefined]);
  });

  it('rule 20: it writes the numbers also where Post would refuse by rule 22 or 23, and names those lines', () => {
    for (const code of ['A', 'B', 'C']) model.saveItem({ code, unit: 'piece', decimals: 0 });
    const each = (quantity: number) => ['A', 'B', 'C'].map((item) => ({ item, quantity }));
    post('R', 'receipt', each(10));
    model.startCount({ id: 'K', warehouse: 'MAIN' });
    for (const { item } of each(0)) model.enter('K', item, null, 4);
    // C is corrected, B goes on as usual, and of A 6 are missing where only 3 are left.
    post('S', 'issue', [{ item: 'C', quantity: 1 }], { reason: 'scrap' });
    post('I', 'issue', [{ item: 'B', quantity: 1 }, { item: 'A', quantity: 7 }]);
    const before = model.ledger();
    expect(model.workOut('K')).toEqual({ ok: true, again: [{ item: 'A', batch: null }, { item: 'C', batch: null }] });
    expect(system('K')).toEqual(['10', '10', '10']);
    expect(model.ledger()).toEqual(before);
    expect(model.postCount('K')).toMatchObject({ rule: 22, again: [{ item: 'C' }] });
    expect(model.countings()).toEqual([]);
  });

  it('rule 20: it is for whoever may post the count, and other rules than 13, 22 and 23 refuse it too', () => {
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    expect(model.workOut('C')).toEqual(refusedBy(10));
    model.enter('C', 'DESK', null, null);
    expect(model.workOut('C')).toEqual(refusedBy(21));
    model.enter('C', 'DESK', null, 3);
    expect(model.workOut('C', ['clerk'])).toEqual(refusedBy('role'));
    model.saveWarehouse('MAIN', false);
    expect(model.workOut('C')).toEqual(refusedBy(11));
    expect(system('C')).toEqual([undefined]);
    model.saveWarehouse('MAIN');
    model.close(T());
    expect(model.workOut('C')).toEqual({ ok: true, again: [{ item: 'DESK', batch: null }] });
    expect(system('C')).toEqual(['0']);
    expect(model.postCount('C')).toEqual(refusedBy(13));
    model.close(T(-1));
    expect(model.postCount('C')).toEqual(OK);
    expect(model.workOut('C')).toEqual(refusedBy(8));
  });

  it('rule 20: Post writes the numbers too, also when nothing was worked out before', () => {
    post('R', 'receipt', [desk(9)]);
    model.startCount({ id: 'C', warehouse: 'MAIN', countedAt: clock + 500 });
    post('I', 'issue', [desk(2)]);
    model.enter('C', 'DESK', null, 9);
    model.workOut('C');
    expect(model.count('C').lines[0]).toMatchObject({ system: '9', difference: '0' });
    // It was counted on the screen after all, when 2 had left.
    model.setCountedAt('C', null);
    expect(model.postCount('C')).toEqual(OK);
    expect(model.count('C').lines[0]).toMatchObject({ system: '7', difference: '2' });
    expect(model.onHand('DESK', 'MAIN')).toBe('9');
  });
});

describe('overtaken counts, rule 22a', () => {
  /** What is known of the last counting of DESK in MAIN: by which count, and whether it is to be repeated. */
  const last = (warehouse = 'MAIN') => {
    const counting = model.countings().find((one) => one.item === 'DESK' && one.warehouse === warehouse);
    return counting && [counting.count, counting.againSince !== null];
  };
  const countDesks = (id: string, quantity: number, rest: { warehouse?: string; countedAt?: number } = {}) => {
    model.startCount({ id, warehouse: 'MAIN', ...rest });
    model.enter(id, 'DESK', null, quantity);
    return model.postCount(id);
  };
  const names = (count: string, warehouse = 'MAIN') => ({ ok: true, again: [{ item: 'DESK', warehouse, batch: null, count }] });
  beforeEach(() => {
    clock = NOON - 5 * DAY;
    post('R', 'receipt', [desk(100)]);
    clock = NOON;
  });

  it('a count without a difference is remembered too, and a draft or refused one is not', () => {
    model.startCount({ id: 'draft', warehouse: 'MAIN' });
    model.enter('draft', 'DESK', null, 100);
    expect(model.countings()).toEqual([]);
    expect(countDesks('C', 100)).toEqual(OK);
    expect(model.ledger()).toHaveLength(1);
    expect(last()).toEqual(['C', false]);
    expect(post('I', 'issue', [desk(1)], { date: T(-1) })).toEqual(names('C'));
    expect(last()).toEqual(['C', true]);
  });

  it('a late movement counts through the day of the counting, not after it', () => {
    expect(countDesks('C', 100, { countedAt: NOON - 2 * DAY })).toEqual(OK);
    expect(post('I1', 'issue', [desk(1)], { date: T(-1) })).toEqual(OK);
    expect(last()).toEqual(['C', false]);
    expect(post('I2', 'issue', [desk(1)], { date: T(-2) })).toEqual(names('C'));
    expect(last()).toEqual(['C', true]);
  });

  it('a movement of its own day marks nothing, a correction neither, but a late correction does', () => {
    countDesks('C', 100);
    expect(post('I1', 'issue', [desk(1)])).toEqual(OK);
    expect(post('I2', 'issue', [desk(1)], { reason: 'scrap' })).toEqual(OK);
    expect(last()).toEqual(['C', false]);
    expect(post('I3', 'issue', [desk(1)], { reason: 'scrap', date: T(-1) })).toEqual(names('C'));
  });

  it('a reversal marks when the movement it takes back was posted by the time of counting, whatever its own date', () => {
    post('I1', 'issue', [desk(5)]);
    countDesks('C', 95);
    post('I2', 'issue', [desk(5)]);
    expect(model.reverse('I2', 'X2')).toEqual(OK);
    expect(last()).toEqual(['C', false]);
    expect(model.reverse('I1', 'X1')).toEqual(names('C'));
    expect(last()).toEqual(['C', true]);
  });

  it('a reversal dated back of a movement that came after the counting is not a late movement', () => {
    countDesks('C', 100, { countedAt: NOON - 2 * DAY });
    clock = NOON - DAY;
    post('I', 'issue', [desk(5)]);
    clock = NOON;
    expect(model.reverse('I', 'X', { date: T(-1) })).toEqual(OK);
    // This one was entered late and is marked; its reversal, posted late as well, adds nothing.
    expect(post('L', 'issue', [desk(5)], { date: T(-2) })).toEqual(names('C'));
    expect(model.reverse('L', 'Y', { date: T(-2) })).toEqual(OK);
    expect(last()).toEqual(['C', true]);
  });

  it('what was posted at the very moment of counting had been seen', () => {
    countDesks('C', 100, { countedAt: model.ledger()[0].postedAt });
    expect(model.reverse('R', 'X')).toEqual(names('C'));
  });

  it('the two warehouses of a transfer are looked at one by one', () => {
    countDesks('C1', 100);
    expect(post('T1', 'transfer', [desk(5)], { date: T(-1) })).toEqual(names('C1'));
    expect([last(), last('SHOP')]).toEqual([['C1', true], undefined]);
    countDesks('C2', 95);
    countDesks('C3', 5, { warehouse: 'SHOP' });
    const { again } = post('T2', 'transfer', [desk(1), desk(2)], { date: T(-1) }) as { again: object[] };
    expect(again).toMatchObject([{ warehouse: 'MAIN', count: 'C2' }, { warehouse: 'SHOP', count: 'C3' }]);
  });

  it('only the batch that moved is marked, and it stays listed at zero on hand', () => {
    for (const number of ['L1', 'L2']) model.saveBatch({ item: 'GLUE', number });
    post('G', 'receipt', [glue(3, 'L1'), glue(3, 'L2')], { date: T(-5) });
    model.startCount({ id: 'C', warehouse: 'MAIN' });
    for (const batch of ['L1', 'L2']) model.enter('C', 'GLUE', batch, 3);
    model.postCount('C');
    const again = [{ item: 'GLUE', warehouse: 'MAIN', batch: 'L1', count: 'C' }];
    expect(post('I', 'issue', [glue(3, 'L1')], { date: T(-1) })).toEqual({ ok: true, again });
    expect(model.onHand('GLUE', 'MAIN', 'L1')).toBe('0');
    expect(model.countings().map(({ batch, againSince }) => [batch, againSince !== null])).toEqual([['L1', true], ['L2', false]]);
  });

  it('a mark that is there stays as it is, until goods counted after it are posted', () => {
    countDesks('C1', 100);
    post('I1', 'issue', [desk(1)], { date: T(-1) });
    const [{ againSince }] = model.countings();
    expect(againSince).toBe(model.ledger().at(-1)!.postedAt);
    // Counted at the very moment the mark was set, and so not after it.
    expect(countDesks('C2', 99, { countedAt: againSince! })).toEqual(OK);
    expect(post('I2', 'issue', [desk(1)], { date: T(-1) })).toEqual(names('C2'));
    expect(model.countings()).toMatchObject([{ count: 'C2', againSince }]);
    expect(countDesks('C3', 98)).toEqual(OK);
    expect(last()).toEqual(['C3', false]);
  });

  it('rule 22: goods counted later by a posted count refuse an older counting, and only those goods there', () => {
    for (const code of ['LAMP', 'SOFA']) model.saveItem({ code, unit: 'piece', decimals: 0 });
    const paper = (id: string, items: string[], warehouse = 'MAIN') => {
      model.startCount({ id, warehouse, countedAt: NOON - 3 * DAY });
      for (const item of items) model.enter(id, item, null, item === 'DESK' && warehouse === 'MAIN' ? 100 : 0);
    };
    paper('old', ['LAMP', 'DESK', 'SOFA']);
    // A later count that is still a draft, or of another warehouse, is no reason.
    model.startCount({ id: 'draft', warehouse: 'MAIN' });
    model.enter('draft', 'DESK', null, 100);
    countDesks('shop', 0, { warehouse: 'SHOP' });
    expect(model.workOut('old')).toEqual(OK);
    expect(countDesks('new', 100)).toEqual(OK);
    const again = [{ item: 'DESK', batch: null }];
    expect(model.workOut('old')).toEqual({ ok: true, again });
    expect(model.postCount('old')).toMatchObject({ rule: 22, again });
    paper('others', ['LAMP', 'SOFA']);
    expect(model.postCount('others')).toEqual(OK);
    expect(last()).toEqual(['new', false]);
  });

  it('rule 22a: of two countings of the same moment, the one posted later is the last', () => {
    countDesks('C1', 100, { countedAt: NOON - 2 * DAY });
    expect(countDesks('C2', 100, { countedAt: NOON - 2 * DAY })).toEqual(OK);
    expect(last()).toEqual(['C2', false]);
  });

  it('a refused movement marks nothing', () => {
    countDesks('C', 100);
    expect(post('I', 'issue', [desk(101)], { date: T(-1) })).toEqual(refusedBy(6));
    expect(last()).toEqual(['C', false]);
  });
});

describe('running low', () => {
  it('rule 24: the target is not below the minimum', () => {
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 5, target: 4 })).toEqual(refusedBy(24));
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 5, target: 5 })).toEqual(OK);
  });

  it('rule 24: a batch is usable through the day it expires', () => {
    model.saveLevel({ item: 'GLUE', warehouse: 'MAIN', minimum: 5, target: 9 });
    model.saveBatch({ item: 'GLUE', number: 'L1', expires: T() });
    post('R', 'receipt', [glue(6, 'L1')]);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '6', low: false, suggested: null }]);
    clock = NOON + DAY;
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '0', low: true, suggested: '9' }]);
  });

  it('rule 24: an inactive item or warehouse is never low', () => {
    model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 5, target: 9 });
    const inactive = { code: 'DESK', unit: 'piece', decimals: 0, active: false };
    model.saveItem(inactive);
    expect(model.checkLevels()).toEqual([]);
    model.saveItem({ ...inactive, active: true });
    model.saveWarehouse('MAIN', false);
    expect(model.checkLevels()).toEqual([]);
    expect(model.levels()).toMatchObject([{ usable: null, low: false }]);
    model.saveWarehouse('MAIN');
    expect(model.checkLevels()).toHaveLength(1);
  });

  it('rule 25: a level that was low while its item was active is noticed again once the item is active again', () => {
    model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 20, target: 60 });
    post('R', 'receipt', [desk(5)]);
    expect(model.checkLevels()).toEqual([{ item: 'DESK', warehouse: 'MAIN', usable: '5', suggested: '55' }]);
    const item = { code: 'DESK', unit: 'piece', decimals: 0 };
    model.saveItem({ ...item, active: false });
    expect(model.checkLevels()).toEqual([]);
    expect(model.levels()).toMatchObject([{ usable: null, low: false, suggested: null }]);
    model.saveItem(item);
    expect(model.checkLevels()).toEqual([{ item: 'DESK', warehouse: 'MAIN', usable: '5', suggested: '55' }]);
    expect(model.checkLevels()).toEqual([]);
  });

  it('rule 25: the same for a warehouse, but not when no check ran while it was inactive', () => {
    model.saveLevel({ item: 'DESK', warehouse: 'SHOP', minimum: 20, target: 60 });
    const notice = { item: 'DESK', warehouse: 'SHOP', usable: '0', suggested: '60' };
    expect(model.checkLevels()).toEqual([notice]);
    model.saveWarehouse('SHOP', false);
    model.saveWarehouse('SHOP', true);
    expect(model.checkLevels()).toEqual([]);
    model.saveWarehouse('SHOP', false);
    expect(model.checkLevels()).toEqual([]);
    expect(model.levels()).toMatchObject([{ usable: null, low: false, suggested: null }]);
    model.saveWarehouse('SHOP', true);
    expect(model.checkLevels()).toEqual([notice]);
  });

  it('rule 24: the suggestion is the one of the last check', () => {
    model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 20, target: 60 });
    post('R', 'receipt', [desk(5)]);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '5', suggested: '55' }]);
    model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 20, target: 100 });
    expect(model.levels()).toMatchObject([{ usable: '5', suggested: '55' }]);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '5', suggested: '95' }]);
    post('R2', 'receipt', [desk(15)]);
    model.checkLevels();
    expect(model.levels()).toMatchObject([{ usable: '20', low: false, suggested: null }]);
  });
});

it('fails on purpose, to be taken out again', () => {
  expect(1).toBe(2);
});
