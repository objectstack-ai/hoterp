/** Points of rules 124 to 126 of docs/stages/04/design.md, part 4B, that no worked example reaches, with what they change in the rules before them. */
import { beforeEach, describe, expect, it } from 'vitest';
import { beginAt, bought, change as changeSales, countOf, deliver, free, holds, issue, line, model, move, OK, onDay, onHand, receive, refusedBy, reopen as reopenSales, sell, sendBack, sold, T, takeBack } from './bench';
import { assemble, beginMaking, bringBack, change, check, did, full, issueFor, material, ok, plan, recipe, release, reopen, toMake, undo, without } from './making-bench';
import type { Material } from './model';
import { beginOutside, receiveWork } from './outside-bench';
import { ANA, decide, finish, furnishQuality, INSPECTOR, putAside } from './quality-bench';
import type { PermissionSet } from './roles';

const install = () => model.making.install();
beforeEach(() => {
  beginMaking();
  install();
});

const held = (item: string, order = 'A') => material(item, order).reserved;
/** What the lines of an order have reserved, one after the other. */
const heldBy = (order: string) => model.making.order(order).materials.map(({ reserved }) => reserved);
const byHand = { quantity: 1, how: 'by hand' as const };
const legs: Material[] = [{ item: 'LEG', quantity: 1 }];
/** Of an order without a bill whose one material is so many LEG for each piece, all taken when reported. */
const wantsLegs = (id: string, quantity: number, rest: Parameters<typeof without>[4] = {}) => without(id, 'DESK', quantity, legs, rest);
const materialOf = (order: string, number = 1) => ({ order, line: number, isMaterial: true as const });

describe('Release, Reserve and Free Materials, rule 124', () => {
  it('nothing is reserved without part 4B, and nothing is made for anybody', () => {
    beginMaking();
    full();
    toMake('A', 10);
    expect(model.making.order('A')).not.toHaveProperty('reserve');
    expect(held('LEG')).toBeUndefined();
    expect(free('LEG')).toBe('1000');
    sold('N', [['DESK', 1]]);
    expect(() => plan('B', 'DESK', 1, { for: { order: 'N', line: 1 } })).toThrow('4B');
    expect(() => model.making.reserve('A')).toThrow('4B');
    expect(() => model.making.freeMaterials('A')).toThrow('4B');
  });

  it('an order that was never released when part 4B came reserves when released; one that is finished then does so only by hand', () => {
    beginMaking();
    full();
    toMake('A', 1);
    ok(model.making.finish('A'));
    plan('B', 'DESK', 1);
    install();
    reopen('A');
    release('A');
    release('B');
    expect([held('LEG'), held('LEG', 'B')]).toEqual(['0', '4']);
    expect([model.making.order('A').reserve, model.making.order('B').reserve]).toEqual(['by hand', 'when released']);
  });

  it('reserves line by line what is free and never what is reserved already, and names the rest as short', () => {
    holds([['LEG', 7]]);
    holds([['LEG', 9]], { to: 'SHOP' });
    sold('N', [['LEG', 2]]);
    plan('A', 'DESK', 4, { bill: null, materials: [...legs, ...legs, { ...legs[0], warehouse: 'SHOP' }] });
    expect(model.making.release('A')).toEqual({ ok: true, missing: [{ line: 2, item: 'LEG', warehouse: 'MAIN', quantity: '3' }] });
    expect(heldBy('A')).toEqual(['4', '1', '4']);
    expect([free('LEG'), free('LEG', 'SHOP')]).toEqual(['0', '5']);
    expect(model.making.checkMaterials('A').map(({ there, short }) => [there, short])).toEqual([['4', '0'], ['1', '3'], ['4', '0']]);
    // Pressed again, it takes what has come.
    holds([['LEG', 2]]);
    expect(model.making.checkMaterials('A')[1]).toMatchObject({ there: '3', short: '1' });
    expect(model.making.reserve('A')).toEqual(OK);
    expect(heldBy('A')).toEqual(['4', '3', '4']);
  });

  it('an order that reserves by hand waits for Reserve, and Free Materials sets it so, for ticked lines too', () => {
    full();
    plan('A', 'DESK', 10, { reserve: 'by hand' });
    release('A');
    model.shareOut();
    expect(heldBy('A')).toEqual(['0', '0', '0', '0']);
    expect(model.making.reserve('A')).toEqual(OK);
    expect(heldBy('A')).toEqual(['10', '40', '168', '0.5']);
    expect(model.making.order('A').reserve).toBe('when released');
    expect(model.making.freeMaterials('A', { lines: [2, 4] })).toEqual(OK);
    expect(heldBy('A')).toEqual(['10', '0', '168', '0']);
    expect(model.making.order('A').reserve).toBe('by hand');
    model.shareOut();
    reopen('A');
    release('A');
    expect(heldBy('A')).toEqual(['10', '0', '168', '0']);
    reopen('A');
    expect(model.making.freeMaterials('A')).toEqual(OK);
    expect(heldBy('A')).toEqual(['0', '0', '0', '0']);
  });

  it('Reserve is for a released order, Free Materials for a reopened one too, both for Production and the stock manager', () => {
    full();
    plan('A', 'DESK', 10);
    expect([model.making.reserve('A'), model.making.freeMaterials('A')]).toEqual([refusedBy(124), refusedBy(124)]);
    release('A');
    for (const by of ['employee', 'shop floor', 'fetches materials', 'clerk', 'sales', 'purchasing'] as PermissionSet[]) {
      expect([model.making.reserve('A', [by]), model.making.freeMaterials('A', { by: [by] })]).toEqual([refusedBy('role'), refusedBy('role')]);
    }
    for (const by of ['production', 'manager'] as PermissionSet[]) expect([model.making.freeMaterials('A', { by: [by] }), model.making.reserve('A', [by])]).toEqual([OK, OK]);
    reopen('A');
    expect(model.making.reserve('A')).toEqual(refusedBy(124));
    // Reopened it keeps what it has.
    expect(held('LEG')).toBe('40');
    release('A');
    ok(model.making.finish('A'));
    expect([model.making.reserve('A'), model.making.freeMaterials('A')]).toEqual([refusedBy(124), refusedBy(124)]);
  });

  it('Finish and Cancel free it, and an order that is released again after Finish reserves anew', () => {
    full({ LEG: 40 });
    for (const end of ['finish', 'cancel'] as const) {
      toMake(end, 10);
      expect(free('LEG')).toBe('0');
      ok(model.making[end](end));
      expect([heldBy(end), free('LEG')]).toEqual([['0', '0', '0', '0'], '40']);
    }
    reopen('finish');
    expect(held('LEG', 'finish')).toBe('0');
    release('finish');
    expect(held('LEG', 'finish')).toBe('40');
  });

  it('a deleted material is free at once, one that is added reserves with Release, and one that needs less is cut then', () => {
    full();
    toMake('A', 10);
    reopen('A');
    expect(change('A', ({ materials }) => ({
      materials: [...materials.filter(({ item }) => item !== 'SCREW').map((one) => (one.item === 'LEG' ? { ...one, quantity: 3 } : one)), { item: 'BOARD', quantity: 1 }],
    }))).toEqual(OK);
    holds([['BOARD', 6]]);
    expect([free('SCREW'), held('LEG'), held('BOARD')]).toEqual(['1000', '40', '0']);
    release('A');
    expect([held('LEG'), held('BOARD'), free('LEG')]).toEqual(['30', '6', '970']);
  });

  it('a copy has nothing reserved, reserves when released and is for nobody', () => {
    full();
    sold('N', [['DESK', 1]]);
    toMake('A', 10, 'DESK', { reserve: 'by hand', for: { order: 'N', line: 1 } });
    ok(model.making.copy('A', 'B'));
    expect(model.making.order('B')).toMatchObject({ reserve: 'when released', for: null });
    release('B');
    expect([held('LEG'), held('LEG', 'B')]).toEqual(['0', '40']);
  });
});

describe('what issues, returns and reports do with it, rules 42, 44 and 124', () => {
  it('a report and an issue use the own reservation first and then what is free, and never what others have', () => {
    holds([['LEG', 20]]);
    wantsLegs('A', 10);
    wantsLegs('B', 6);
    // 10 and 6 are reserved, 4 are free.
    expect(issueFor('A', [['LEG', 3]])).toEqual(OK);
    expect([held('LEG'), held('LEG', 'B'), free('LEG')]).toEqual(['7', '6', '4']);
    expect(did('A', 10, 8)).toEqual(OK);
    expect([held('LEG'), held('LEG', 'B'), free('LEG')]).toEqual(['0', '6', '3']);
    expect(issueFor('A', [['LEG', 4]])).toMatchObject({ ok: false, rule: 42, reservedFor: ['B'] });
    expect(issueFor('A', [['LEG', 3]])).toEqual(OK);
    expect([onHand('LEG'), held('LEG', 'B')]).toEqual(['6', '6']);
  });

  it('what leaves another warehouse uses none of it, but less is needed then', () => {
    holds([['LEG', 10]]);
    holds([['LEG', 10]], { to: 'SHOP' });
    without('A', 'DESK', 10, [{ item: 'LEG', ...byHand }]);
    expect(issueFor('A', [['LEG', 4]], { warehouse: 'SHOP' })).toEqual(OK);
    expect([held('LEG'), free('LEG'), free('LEG', 'SHOP')]).toEqual(['6', '4', '6']);
    // One taken when reported needs as much as before.
    without('B', 'DESK', 4, legs);
    expect(issueFor('B', [['LEG', 4]], { warehouse: 'SHOP' })).toEqual(OK);
    expect(held('LEG', 'B')).toBe('4');
  });

  it('what comes back or is reversed restores nothing: the job reserves it in its turn', () => {
    holds([['LEG', 10]]);
    without('A', 'DESK', 10, [{ item: 'LEG', ...byHand }]);
    issueFor('A', [['LEG', 6]], { id: 'out' });
    expect(bringBack('A', [['LEG', 2]], { id: 'back' })).toEqual(OK);
    expect([held('LEG'), free('LEG')]).toEqual(['4', '2']);
    model.shareOut();
    expect(held('LEG')).toBe('6');
    // Taking the return back needs the two again, which are its own.
    expect(undo('back')).toEqual(OK);
    expect([held('LEG'), onHand('LEG')]).toEqual(['4', '4']);
    expect(undo('out')).toEqual(OK);
    expect([held('LEG'), free('LEG')]).toEqual(['4', '6']);
  });

  it('scrap makes more needed, and its reversal cuts what was reserved for it on every material', () => {
    full();
    toMake('A', 10);
    expect(assemble(8, 2, { id: 'scrap' })).toEqual(OK);
    expect(material('GLUE').stillNeeded).toBe('0.6');
    model.shareOut();
    expect([held('GLUE'), held('LEG')]).toEqual(['0.6', '8']);
    expect(undo('scrap')).toEqual(OK);
    expect([held('GLUE'), held('LEG'), material('LEG').stillNeeded]).toEqual(['0.5', '8', '40']);
  });

  it('others are refused all of it: movements, deliveries, returns to a supplier and transfers; a count and scrap are not', () => {
    bought('P', [['LEG', 10]]);
    expect(receive([['P', 1, 10]], { id: 'came' })).toEqual(OK);
    wantsLegs('A', 8);
    sold('N', [['LEG', 5]], { reserve: 'by hand' });
    const mine = { ok: false, rule: 42, reservedFor: ['A'] };
    expect(deliver([['N', 1, 3]])).toMatchObject(mine);
    expect(move('transfer', [['LEG', 3]])).toMatchObject(mine);
    expect(sendBack('came', [[1, 3]])).toMatchObject(mine);
    expect(takeBack('came')).toMatchObject(mine);
    expect(issue([['LEG', 3]], 'other')).toMatchObject(mine);
    expect(issue([['LEG', 3]], 'scrap')).toEqual(OK);
    expect(countOf('LEG', 5)).toEqual(OK);
    expect(model.reservedBeyond()).toEqual([{ item: 'LEG', warehouse: 'MAIN', usable: '5', reserved: '8', orders: ['A'] }]);
    expect(model.checkReserved()).toHaveLength(1);
    // Its own report still goes, as far as there is something.
    expect(did('A', 10, 5)).toEqual(OK);
    expect([held('LEG'), onHand('LEG'), model.reservedBeyond()]).toEqual(['3', '0', [{ item: 'LEG', warehouse: 'MAIN', usable: '0', reserved: '3', orders: ['A'] }]]);
  });

  it('who holds what is named in the order of the queue, sales orders and work orders together', () => {
    holds([['LEG', 9]]);
    wantsLegs('A', 1);
    wantsLegs('B', 1, { start: T(2) });
    sold('N', [['LEG', 1, { due: T(2) }]]);
    sold('S', [['LEG', 1, { due: T(1) }]]);
    sold('Z', [['LEG', 1]]);
    expect(issue([['LEG', 5]])).toMatchObject({ rule: 42, reservedFor: ['S', 'B', 'N', 'A', 'Z'] });
  });

  it('Report anyway takes its own reservation and what is free, however little others are left with', () => {
    holds([['LEG', 12]]);
    wantsLegs('A', 5);
    wantsLegs('B', 10);
    expect([held('LEG'), held('LEG', 'B')]).toEqual(['5', '7']);
    expect(did('B', 10, 9)).toMatchObject({ ok: false, rule: 116, allows: '7', short: [{ item: 'LEG', asked: '9', onHand: '7' }] });
    ok(countOf('LEG', 9));
    // Three are missing now, but nobody has to know whose they were: B may use what it has reserved.
    expect(did('B', 10, 9, 0, { anyway: true })).toEqual(OK);
    expect(material('LEG', 'B')).toMatchObject({ taken: '7', owed: '2', reserved: '0' });
    expect([held('LEG'), onHand('LEG'), free('LEG')]).toEqual(['5', '2', '-3']);
    expect(did('A', 10, 5, 0, { anyway: true })).toEqual(OK);
    expect(material('LEG')).toMatchObject({ taken: '2', owed: '3', reserved: '3' });
  });

  /** One order whose two lines of LEG have reserved 10 and 2 of the 12 there are, with as many free besides. */
  const twoLines = (freeToo = 0, rest: Partial<Material> = {}) => {
    holds([['LEG', 12]]);
    without('A', 'DESK', 10, [{ ...legs[0], ...rest }, { ...legs[0], ...rest }]);
    if (freeToo > 0) holds([['LEG', freeToo]]);
    expect([heldBy('A'), free('LEG')]).toEqual([['10', '2'], String(freeToo)]);
  };
  it('two lines of one item use what they have reserved together: each its own first, and then of the other what the report needs', () => {
    twoLines();
    expect(did('A', 10, 7)).toMatchObject({ rule: 116, allows: '6', short: [{ asked: '14', onHand: '12' }] });
    expect(did('A', 10, 3)).toEqual(OK);
    // Line 2 took its own 2 and then 1 of line 1.
    expect([heldBy('A'), free('LEG')]).toEqual([['6', '0'], '0']);
    expect(did('A', 10, 4, 0, { anyway: true })).toEqual(OK);
    expect(model.making.order('A').materials.map(({ taken, owed }) => [taken, owed])).toEqual([['7', '0'], ['5', '2']]);
  });

  it('what is free goes before what another line has reserved', () => {
    twoLines(1);
    expect(did('A', 10, 4)).toEqual(OK);
    expect([heldBy('A'), free('LEG')]).toEqual([['5', '0'], '0']);
  });

  it('an issue does the same, and a line that it does not name keeps what it has', () => {
    twoLines(0, { how: 'by hand' });
    const hand = (id: string, lines: { material: number; quantity: number }[]) => {
      ok(model.making.saveIssue({ id, kind: 'issue', order: 'A', warehouse: 'MAIN', lines }));
      return model.making.postIssue(id);
    };
    expect(hand('I1', [{ material: 2, quantity: 3 }])).toMatchObject({ rule: 42, reservedFor: ['A'] });
    expect(hand('I2', [{ material: 1, quantity: 1 }, { material: 2, quantity: 4 }])).toEqual(OK);
    expect(heldBy('A')).toEqual(['7', '0']);
  });

  it('a report does not use what a line of another operation, or one that is issued by hand, has reserved', () => {
    holds([['LEG', 12]]);
    without('A', 'DESK', 4, [...legs, { ...legs[0], operation: 20 }, { ...legs[0], how: 'by hand' }], { operations: [{ number: 10, reported: true }, { number: 20, reported: true }] });
    ok(countOf('LEG', 5));
    expect(model.making.freeMaterials('A', { lines: [1] })).toEqual(OK);
    expect([heldBy('A'), free('LEG')]).toEqual([['0', '4', '4'], '-3']);
    expect(did('A', 10, 1)).toMatchObject({ rule: 116, allows: '0', short: [{ asked: '1', onHand: '0' }] });
  });

  it('of several lines the first gives first', () => {
    holds([['LEG', 20]]);
    without('A', 'DESK', 10, [...legs, ...legs, ...legs]);
    expect(did('A', 10, 1)).toEqual(OK);
    expect(heldBy('A')).toEqual(['8', '9', '0']);
  });

  it('when there is too little, a line gets what it has reserved itself before the lines above it', () => {
    holds([['LEG', 20]]);
    without('A', 'DESK', 10, [...legs, ...legs]);
    expect(model.making.freeMaterials('A', { lines: [1] })).toEqual(OK);
    expect(issue([['LEG', 10]])).toEqual(OK);
    expect(heldBy('A')).toEqual(['0', '10']);
    expect(did('A', 10, 7, 0, { anyway: true })).toEqual(OK);
    expect(model.making.order('A').materials.map(({ taken }) => taken)).toEqual(['3', '7']);
  });

  it('a line that a report takes nothing for, as it has enough by rounding, gives nothing', () => {
    holds([['LEG', 22]]);
    recipe('DESK 2', 'DESK', [{ item: 'LEG', quantity: 10 }, { item: 'LEG', quantity: 1 }], { makes: 10 });
    toMake('A', 20);
    expect(did('A', 10, 1)).toEqual(OK);
    expect(heldBy('A')).toEqual(['19', '1']);
    expect(model.making.freeMaterials('A', { lines: [1] })).toEqual(OK);
    expect(issue([['LEG', 19]])).toEqual(OK);
    expect(did('A', 10, 1)).toMatchObject({ rule: 116, allows: '0', short: [{ asked: '1', onHand: '0' }] });
  });

  it('two lines of one item that have reserved nothing do not both take the same free goods', () => {
    holds([['LEG', 12]]);
    wantsLegs('B', 5);
    without('A', 'DESK', 10, [...legs, ...legs], { reserve: 'by hand' });
    expect([heldBy('A'), free('LEG')]).toEqual([['0', '0'], '7']);
    expect(did('A', 10, 4)).toMatchObject({ allows: '3', short: [{ asked: '8', onHand: '7' }] });
    expect(did('A', 10, 4, 0, { anyway: true })).toEqual(OK);
    expect(model.making.order('A').materials.map(({ taken }) => taken)).toEqual(['4', '3']);
    expect([held('LEG', 'B'), free('LEG')]).toEqual(['5', '0']);
  });
});

describe('Issue, rule 112 with reservations', () => {
  const linesOf = (id: string) => model.making.issue(id).lines.map((one) => [one.material, one.quantity]);
  const draft = (id: string, order: string, line: { material?: number; item?: string; quantity: number }, warehouse = 'MAIN') =>
    ok(model.making.saveIssue({ id, kind: 'issue', order, warehouse, lines: [line] }));

  it('of drafts for others only what goes beyond their reservation there is taken off', () => {
    holds([['LEG', 20]]);
    holds([['LEG', 9]], { to: 'SHOP' });
    const leg = { item: 'LEG', ...byHand };
    without('B', 'DESK', 6, [leg]);
    without('S', 'DESK', 5, [{ ...leg, warehouse: 'SHOP' }]);
    without('A', 'DESK', 30, [leg], { reserve: 'by hand' });
    const proposed = () => {
      const answer = model.making.proposeIssue('A', 'X');
      const quantity = answer.ok && answer.made!.length > 0 ? linesOf('X-1')[0][1] : '0';
      for (const id of answer.ok ? answer.made ?? [] : []) ok(model.making.deleteIssue(id));
      return quantity;
    };
    // 6 of the 20 are B's.
    expect(proposed()).toBe('14');
    draft('I', 'B', { material: 1, quantity: 4 });
    expect(proposed()).toBe('14');
    draft('J', 'B', { material: 1, quantity: 5 });
    expect(proposed()).toBe('11');
    // Without a material it counts in full, and so does what is reserved elsewhere.
    draft('J', 'B', { item: 'LEG', quantity: 5 });
    expect(proposed()).toBe('9');
    draft('K', 'S', { material: 1, quantity: 2 });
    expect(proposed()).toBe('7');
    // The own reservation comes on top.
    expect(model.making.reserve('A')).toEqual(OK);
    expect([held('LEG'), proposed()]).toEqual(['14', '14']);
  });

  it('two materials of one order: the first does not take what the second has reserved', () => {
    holds([['LEG', 10]]);
    without('A', 'DESK', 4, [{ item: 'LEG', ...byHand }, { item: 'LEG', ...byHand }]);
    ok(model.making.freeMaterials('A', { lines: [1] }));
    ok(countOf('LEG', 6));
    expect(heldBy('A')).toEqual(['0', '4']);
    expect(model.making.proposeIssue('A', 'I')).toEqual({ ok: true, made: ['I-1'], missing: [{ line: 1, item: 'LEG', warehouse: 'MAIN', quantity: '2' }] });
    expect(linesOf('I-1')).toEqual([[1, '2'], [2, '4']]);
  });

  it('after a count more may be reserved than is there, and it is offered all the same, but not while something is held', () => {
    furnishQuality(model);
    holds([['LEG', 10]], { reason: 'opening stock' });
    without('A', 'DESK', 8, [{ item: 'LEG', ...byHand }]);
    ok(countOf('LEG', 5));
    ok(model.making.proposeIssue('A', 'I'));
    expect(linesOf('I-1')).toEqual([[1, '8']]);
    ok(model.making.deleteIssue('I-1'));
    ok(putAside('LEG', 2));
    // Rule 218: 3 are usable.
    expect(model.making.proposeIssue('A', 'J')).toMatchObject({ made: ['J-1'], missing: [{ quantity: '5' }], keptBy: [expect.any(String)] });
    expect(linesOf('J-1')).toEqual([[1, '3']]);
  });

  it('while something is held, what a draft or the same press gives already is taken off what is usable (rule 218)', () => {
    furnishQuality(model);
    holds([['LEG', 10]], { reason: 'opening stock' });
    without('A', 'DESK', 8, [{ item: 'LEG', ...byHand }]);
    ok(putAside('LEG', 5));
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'], missing: [{ quantity: '3' }] });
    expect(linesOf('I-1')).toEqual([[1, '5']]);
    expect(model.making.proposeIssue('A', 'J')).toMatchObject({ made: [], missing: [{ quantity: '3' }], drafts: ['I-1'] });
  });
  it('while something is held, a draft for another order takes nothing of what is reserved, however much is on it (#962)', () => {
    furnishQuality(model);
    holds([['LEG', 10]], { reason: 'opening stock' });
    ok(putAside('LEG', 6));
    without('A', 'DESK', 6, [{ item: 'LEG', ...byHand }]);
    without('B', 'DESK', 7, [{ item: 'LEG', ...byHand }], { reserve: 'by hand' });
    ok(model.making.saveIssue({ id: 'X', kind: 'issue', order: 'B', warehouse: 'MAIN', lines: [{ material: 1, quantity: 7 }] }));
    // 4 are usable and all reserved for A, so none is free: the 7 of B cannot make that less, and A has its own 4.
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'], missing: [{ quantity: '2' }] });
    expect(linesOf('I-1')).toEqual([[1, '4']]);
    // What a draft for A itself holds is taken off.
    expect(model.making.proposeIssue('A', 'J')).toMatchObject({ made: [], missing: [{ quantity: '2' }], drafts: ['I-1', 'X'] });
  });
  it('while something is held, two materials of one order share what is usable (rule 218)', () => {
    furnishQuality(model);
    holds([['LEG', 10]], { reason: 'opening stock' });
    without('A', 'DESK', 1, [{ item: 'LEG', ...byHand, quantity: 4 }, { item: 'LEG', ...byHand, quantity: 5 }]);
    ok(putAside('LEG', 5));
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'], missing: [{ line: 2, quantity: '4' }] });
    expect(linesOf('I-1')).toEqual([[1, '4'], [2, '1']]);
  });
});

describe('the queue, rule 125', () => {
  it('goes by date, then by the first Confirm or Release, and sales orders go first where both are the same', () => {
    const moment = Date.parse(`${T()}T12:00:00Z`);
    beginMaking(() => moment);
    install();
    const rest = { start: T(1) };
    wantsLegs('A', 1, rest);
    without('B', 'DESK', 1, [...legs, ...legs], rest);
    sold('N', [['LEG', 1, { due: T(1) }]]);
    wantsLegs('C', 1);
    sold('S', [['LEG', 1]]);
    wantsLegs('D', 1, { start: T() });
    const turn: string[] = [];
    const now = () => [['N', line('N').reserved], ['S', line('S').reserved], ...['A', 'B', 'C', 'D'].flatMap((id) => heldBy(id).map((reserved, index) => [`${id}${index + 1}`, reserved]))];
    for (let left = 7; left > 0; left--) {
      const before = now();
      holds([['LEG', 1]]);
      model.shareOut();
      turn.push(...now().filter(([, reserved], index) => reserved !== before[index][1]).map(([name]) => name));
    }
    expect(turn).toEqual(['D1', 'N', 'A1', 'B1', 'B2', 'S', 'C1']);
  });

  it('the first Release counts, also after a later one; and Change Dates moves the order in the queue', () => {
    wantsLegs('A', 1);
    wantsLegs('B', 1);
    reopen('A');
    release('A');
    holds([['LEG', 1]]);
    model.shareOut();
    expect([held('LEG'), held('LEG', 'B')]).toEqual(['1', '0']);
    ok(model.making.freeMaterials('A'));
    ok(model.making.reserve('A'));
    wantsLegs('C', 1, { start: T(5) });
    ok(model.making.changeDates('B', { start: T(6) }));
    holds([['LEG', 1]]);
    model.shareOut();
    expect([held('LEG', 'B'), held('LEG', 'C')]).toEqual(['0', '1']);
  });

  it('a reopened order waits outside it, and one that starts too far ahead is passed over (rule 266)', () => {
    wantsLegs('A', 1);
    reopen('A');
    holds([['LEG', 9]]);
    model.shareOut();
    expect(held('LEG')).toBe('0');
    model.planning.saveSettings({ reserveAhead: 3 });
    ok(model.planning.saveItem({ item: 'DESK', by: 'making', days: 2 }));
    wantsLegs('B', 1, { start: T(4) });
    wantsLegs('C', 1, { start: T(3) });
    // Without a start its day is the due date less the days of the product.
    wantsLegs('D', 1, { due: T(6) });
    wantsLegs('E', 1, { due: T(5) });
    model.shareOut();
    expect(['B', 'C', 'D', 'E'].map((id) => held('LEG', id))).toEqual(['0', '1', '0', '1']);
    onDay(1, () => model.shareOut());
    expect(['B', 'D'].map((id) => held('LEG', id))).toEqual(['1', '1']);
    wantsLegs('F', 1, { start: T(9) });
    expect(model.making.reserve('F')).toEqual(OK);
    expect(held('LEG', 'F')).toBe('1');
  });
});

describe('made for somebody, rule 126', () => {
  const north = { order: 'N', line: 1 };
  const makes = (id: string, quantity: number, rest: Parameters<typeof without>[4]) => without(id, 'DESK', quantity, [], rest);

  it('a link is to the same item, on a draft or reopened order, and Release looks again', () => {
    sold('N', [['LEG', 5], ['DESK', 5]]);
    sell('D', [['DESK', 5]]);
    expect(model.making.save({ id: 'A', product: 'DESK', quantity: 1, bill: null, from: 'MAIN', to: 'MAIN', for: north })).toEqual(refusedBy(126));
    expect(model.making.orders()).toEqual([]);
    without('W', 'TOP', 1, [{ item: 'DESK', quantity: 1 }]);
    expect(model.making.save({ id: 'A', product: 'LEG', quantity: 1, bill: null, from: 'MAIN', to: 'MAIN', for: materialOf('W') })).toEqual(refusedBy(126));
    makes('A', 1, { for: { order: 'N', line: 2 } });
    expect(change('A', () => ({ for: materialOf('W') }))).toEqual(refusedBy(107));
    reopen('A');
    expect(change('A', () => ({ for: materialOf('W') }))).toEqual(OK);
    expect(model.making.order('A').for).toEqual(materialOf('W'));
    expect(change('A', () => ({ for: null }))).toEqual(OK);
    expect(change('A', () => ({ for: { order: 'D', line: 1 } }))).toEqual(OK);
    expect(changeSales('D', (lines) => lines.map((one) => ({ ...one, item: 'LEG' })))).toEqual(OK);
    expect(model.making.release('A')).toEqual(refusedBy(126));
  });

  it('a ring over three orders is refused, and an order is not made for a material of its own', () => {
    const make = (id: string, product: string, item: string, rest = {}) => plan(id, product, 1, { bill: null, materials: [{ item, quantity: 1 }], ...rest });
    make('A', 'DESK', 'TOP');
    make('B', 'TOP', 'LEG', { for: materialOf('A') });
    make('C', 'LEG', 'DESK', { for: materialOf('B') });
    expect(change('A', () => ({ for: materialOf('C') }))).toEqual(refusedBy(126));
    make('D', 'DESK', 'DESK');
    expect(change('D', () => ({ for: materialOf('D') }))).toEqual(refusedBy(126));
    expect(change('D', () => ({ for: materialOf('C') }))).toEqual(OK);
  });

  it('who deletes the line empties the link, whatever state the work order is in; so do Load Bill and deleting an order', () => {
    sell('N', [['DESK', 1], ['DESK', 2]]);
    makes('A', 1, { for: north });
    makes('B', 1, { for: { order: 'N', line: 2 } });
    expect(changeSales('N', (lines) => lines.slice(1))).toEqual(OK);
    expect([model.making.order('A').for, model.making.order('B').for]).toEqual([null, { order: 'N', line: 2 }]);
    expect(model.deleteOrder('N')).toEqual(OK);
    expect(model.making.order('B').for).toBe(null);

    plan('W', 'DESK', 1);
    const wanted = (id: string, number: number) => without(id, 'TOP', 1, [], { for: materialOf('W', number) });
    wanted('C', 1);
    bought('P', [['LEG', 4, { for: materialOf('W', 2) }]]);
    ok(model.saveRequest({ id: 'R', lines: [{ item: 'SCREW', quantity: 9, warehouse: 'MAIN', for: materialOf('W', 3) }] }));
    ok(change('W', ({ materials }) => ({ materials: materials.filter(({ item }) => item !== 'LEG') })));
    expect([model.making.order('C').for, line('P').for, model.request('R').lines[0].for]).toEqual([materialOf('W', 1), null, materialOf('W', 3)]);
    ok(model.making.loadBill('W'));
    expect([model.making.order('C').for, model.request('R').lines[0].for]).toEqual([null, null]);
    reopen('C');
    ok(change('C', () => ({ for: materialOf('W', 1) })));
    ok(model.making.delete('W'));
    expect(model.making.order('C').for).toBe(null);
  });

  it('a report reserves up to what is open and not yet reserved, whichever way the order reserves, and the rest is free', () => {
    holds([['DESK', 2]]);
    sold('N', [['DESK', 6]], { reserve: 'by hand' });
    ok(model.release('N'));
    makes('A', 10, { for: north });
    expect(did('A', 10, 4, 0, { id: 'four' })).toEqual(OK);
    expect([line('N').reserved, free()]).toEqual(['4', '2']);
    expect(did('A', 10, 5, 0, { id: 'five' })).toEqual(OK);
    expect([line('N').reserved, free()]).toEqual(['6', '5']);
    // The reversal frees no more than it needs.
    expect(undo('five')).toEqual(OK);
    expect([line('N').reserved, free()]).toEqual(['6', '0']);
    expect(undo('four')).toEqual(OK);
    expect([line('N').reserved, free()]).toEqual(['2', '0']);
  });

  it('the reversal frees no more than the report brought, and is refused for what others have reserved', () => {
    sold('N', [['DESK', 9]]);
    makes('A', 9, { for: north });
    expect(did('A', 10, 5)).toEqual(OK);
    expect(did('A', 10, 4, 0, { id: 'four' })).toEqual(OK);
    ok(issue([['DESK', 7]], 'scrap'));
    holds([['DESK', 4]]);
    // 6 are there and 9 reserved. The 4 go, and the other 5 stay reserved, though only 2 are left.
    expect(undo('four')).toEqual(OK);
    expect([line('N').reserved, onHand()]).toEqual(['5', '2']);

    sold('S', [['DESK', 3]], { partner: 'SOUTH' });
    sold('V', [['DESK', 1]]);
    makes('B', 6, { for: { order: 'V', line: 1 } });
    expect(did('B', 10, 6, 0, { id: 'six' })).toEqual(OK);
    model.shareOut();
    expect([line('V').reserved, line('S').reserved, line('N').reserved, onHand()]).toEqual(['1', '0', '7', '8']);
    expect(undo('six')).toMatchObject({ ok: false, rule: 42, reservedFor: ['N'] });
    expect(line('V').reserved).toBe('1');
  });

  it('nothing is reserved for a line of a draft, closed or cancelled order, of another warehouse or by a batch that has expired', () => {
    sold('N', [['DESK', 1]]);
    sell('D', [['DESK', 1]]);
    sold('S', [['DESK', 1, { warehouse: 'SHOP' }]]);
    ok(model.closeOrder('N'));
    for (const [id, order] of [['A', 'N'], ['B', 'D'], ['C', 'S']]) {
      makes(id, 1, { for: { order, line: 1 } });
      expect(did(id, 10, 1)).toEqual(OK);
    }
    expect([...['N', 'D', 'S'].map((id) => line(id).reserved), free()]).toEqual(['0', '0', '0', '3']);
    // Posted and reversed whatever state the sales order is in (rule 30).
    sold('V', [['PAINT', 9]]);
    without('P', 'PAINT', 9, [], { for: { order: 'V', line: 1 } });
    expect(did('P', 10, 4, 0, { date: T(-91), id: 'old' })).toEqual(OK);
    expect([line('V').reserved, onHand('PAINT')]).toEqual(['0', '4']);
    expect(did('P', 10, 4, 0, { batch: 'NEW' })).toEqual(OK);
    expect(line('V').reserved).toBe('4');
    reopenSales('V');
    expect(undo('old')).toEqual(OK);
    expect(line('V').reserved).toBe('4');
  });

  it('what is made or bought for a material is reserved for it while its order is released, and goes back with the reversal', () => {
    without('W', 'DESK', 10, [{ item: 'TOP', quantity: 1 }], { reserve: 'by hand' });
    without('A', 'TOP', 6, [], { for: materialOf('W') });
    expect(did('A', 10, 4, 0, { id: 'made' })).toEqual(OK);
    expect([held('TOP', 'W'), free('TOP')]).toEqual(['4', '0']);
    bought('P', [['TOP', 20, { for: materialOf('W') }]]);
    expect(receive([['P', 1, 3]], { id: 'came' })).toEqual(OK);
    expect(held('TOP', 'W')).toBe('7');
    reopen('W');
    expect(receive([['P', 1, 1]])).toEqual(OK);
    expect([held('TOP', 'W'), free('TOP')]).toEqual(['7', '1']);
    expect(takeBack('came')).toEqual(OK);
    expect([held('TOP', 'W'), free('TOP')]).toEqual(['5', '0']);
    release('W');
    expect(undo('made')).toEqual(OK);
    expect([held('TOP', 'W'), onHand('TOP')]).toEqual(['1', '1']);
    expect(receive([['P', 1, 15]])).toEqual(OK);
    expect([held('TOP', 'W'), free('TOP')]).toEqual(['10', '6']);
    // Confirm looks at the item, as for a sales order line.
    model.saveOrder({ id: 'Q', kind: 'purchase', partner: 'MILL', lines: [{ item: 'LEG', quantity: 1, price: 1, warehouse: 'MAIN', for: materialOf('W') }] });
    expect(model.confirm('Q')).toEqual(refusedBy(29));
  });

  it('what is received from work done outside is reserved where it was received (rule 276)', () => {
    beginOutside(() => beginAt());
    install();
    holds([['BOARD', 9]]);
    sold('N', [['DRAWER', 5, { warehouse: 'SHOP' }]]);
    toMake('W', 9, 'DRAWER', { for: north });
    bought('P', [['DRAWER WORK', 9, { warehouse: undefined, price: undefined, operation: { order: 'W', number: 10 } }]], { partner: 'OAK WORKS' });
    expect(receiveWork('P', 3)).toEqual(OK);
    expect(line('N').reserved).toBe('0');
    expect(receiveWork('P', 6, 0, { warehouse: 'SHOP', id: 'shop' })).toEqual(OK);
    expect(line('N').reserved).toBe('5');
    expect(takeBack('shop')).toEqual(OK);
    expect(line('N').reserved).toBe('0');
  });
});

describe('pieces that are inspected, rules 211 and 213', () => {
  beforeEach(() => {
    furnishQuality(model);
    expect(model.quality.setItemPlans('GLUE', {})).toEqual(OK);
    expect(model.quality.setItemPlans('DESK', { made: 'LOOK' })).toEqual(OK);
  });

  it('are reserved when they come into stock, and go back with their report', () => {
    full();
    sold('N', [['DESK', 5]]);
    toMake('A', 8, 'DESK', { for: { order: 'N', line: 1 } });
    ok(assemble(8));
    const answer = check(8, 0, { id: 'check' });
    expect(line('N').reserved).toBe('0');
    const done = finish(answer.ok ? answer.inspections![0] : '', 4);
    ok(done);
    expect(line('N').reserved).toBe('4');
    expect(decide(done.ok ? done.hold! : '', 'Good after All', 4)).toMatchObject({ ok: true });
    expect([line('N').reserved, free()]).toEqual(['5', '3']);
    expect(undo('check')).toEqual(OK);
    expect([line('N').reserved, onHand()]).toEqual(['0', '0']);
  });

  it('Take Back of scrapped ones needs less again and cuts what was reserved for more', () => {
    full();
    toMake('A', 10);
    ok(assemble(10));
    const answer = check(10);
    const done = finish(answer.ok ? answer.inspections![0] : '', 2, INSPECTOR);
    const hold = done.ok ? done.hold! : '';
    ok(decide(hold, 'Scrap', 2));
    model.shareOut();
    expect([held('GLUE'), held('LEG')]).toEqual(['0.6', '8']);
    expect(model.quality.takeBack(hold, 1, ANA)).toEqual(OK);
    expect([held('GLUE'), held('LEG')]).toEqual(['0.5', '0']);
  });
});
