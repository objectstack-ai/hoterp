/** Points of rules 127 and 128 of docs/stages/04/design.md, part 4B, that no worked example reaches, with what they change in rules 47 to 49, 218 and 251. */
import { beforeEach, describe, expect, it } from 'vitest';
import { ask, bought, buy, change as changeSales, confirm, draftDocument, holds, line, model, OK, onDay, receive, refusedBy, reopen as reopenSales, requested, sell, sold, submit, T } from './bench';
import { beginMaking, change, did, full, issueFor, material, ok, plan, recipe, release, reopen, toMake, without } from './making-bench';
import type { Material } from './model';
import { planItem } from './planning-bench';
import { decide, finish, furnishQuality, putAside } from './quality-bench';
import type { PermissionSet } from './roles';

const install = () => model.making.install();
beforeEach(() => {
  beginMaking();
  install();
});

const NOTHING = { ok: true, made: [] };
const DESKS = [{ item: 'DESK', warehouse: 'MAIN' }];
const legs: Material[] = [{ item: 'LEG', quantity: 1 }];
/** A released order for so many DESK without a bill, each of one LEG that is taken by hand. */
const wantsLegs = (id: string, quantity: number, rest: Parameters<typeof without>[4] = {}) => without(id, 'DESK', quantity, [{ ...legs[0], how: 'by hand' }], rest);
const legsOf = (order: string, number = 1) => ({ order, line: number, isMaterial: true as const });
const projected = (item: string, warehouse = 'MAIN') => model.available(item, warehouse).projected;
const setLevel = (item: string, minimum: number | string, target: number | string, warehouse = 'MAIN') => expect(model.saveLevel({ item, warehouse, minimum, target })).toEqual(OK);
/** What a button puts on its drafts, by line, as *item, quantity*. The drafts go again: the next press would take them off. */
const makes = (order: string) => {
  const answer = model.making.makeMissing(order, 'try');
  if (!answer.ok) throw new Error(answer.says);
  return answer.made!.map((id) => {
    const { product, quantity, for: whom } = model.making.order(id);
    ok(model.making.delete(id));
    return [whom!.line, product, quantity];
  });
};
const asks = (order: string) => {
  const answer = model.requestMissing(order, 'try');
  if (!answer.ok) throw new Error(answer.says);
  return answer.made!.flatMap((id) => {
    const { lines } = model.request(id);
    ok(model.deleteRequest(id));
    return lines.map(({ item, quantity, for: whom }) => [whom!.line, item, quantity]);
  });
};
/** Something is missing of LEG, whichever button is pressed. */
const lacks = (order: string, quantity: string | null, number = 1) => {
  const wanted = quantity === null ? [] : [[number, 'LEG', quantity]];
  expect([makes(order), asks(order)]).toEqual([wanted, wanted]);
};
const legsAreMade = () => recipe('LEG 1', 'LEG', [{ item: 'BOARD', quantity: 1 }]);

describe('projected, rule 127', () => {
  it('counts work orders with part 4B only', () => {
    beginMaking();
    full();
    setLevel('DESK', 2, 10);
    toMake('A', 10);
    plan('B', 'DESK', 3);
    expect([projected('DESK'), projected('LEG')]).toEqual(['0', '1000']);
    expect(model.orderLow(DESKS, 'P', { supplier: 'MILL' })).toEqual({ ok: true, made: ['P-1'] });
    expect(line('P-1').quantity).toBe('10');
    expect(() => model.making.makeLow(DESKS, 'W')).toThrow('4B');
    sold('N', [['DESK', 1]]);
    expect(() => model.making.makeMissing('N', 'W')).toThrow('4B');
    install();
    expect([projected('DESK'), projected('LEG')]).toEqual(['9', '960']);
  });

  it('counts what is open into one warehouse and what is still needed from another, each where it is', () => {
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 4, waste: 5, how: 'by hand' }, { item: 'LEG', quantity: 1, warehouse: 'SHOP' }], { to: 'SHOP' });
    const now = () => [projected('DESK'), projected('DESK', 'SHOP'), projected('LEG'), projected('LEG', 'SHOP')];
    expect(now()).toEqual(['0', '10', '-42', '-10']);
    holds([['LEG', 20]]);
    ok(issueFor('A', [['LEG', 12]]));
    // The 12 are gone and no longer needed.
    expect(now()).toEqual(['0', '10', '-22', '-10']);
    holds([['LEG', 4]], { to: 'SHOP' });
    ok(did('A', 10, 4));
    expect(now()).toEqual(['0', '10', '-22', '-6']);
    // One scrapped piece is made again.
    holds([['LEG', 1]], { to: 'SHOP' });
    ok(did('A', 10, 0, 1));
    expect(now()).toEqual(['0', '10', '-27', '-6']);
  });

  it('counts a reopened order as it was released, and one that was never released, is finished or is cancelled not at all', () => {
    wantsLegs('A', 10);
    plan('B', 'DESK', 5, { bill: null, materials: legs });
    const now = () => [projected('DESK'), projected('LEG')];
    expect(now()).toEqual(['10', '-10']);
    reopen('A');
    expect(change('A', () => ({ quantity: 3 }))).toEqual(OK);
    expect(now()).toEqual(['10', '-10']);
    release('A');
    expect(now()).toEqual(['3', '-3']);
    ok(model.making.finish('A'));
    release('B');
    expect(now()).toEqual(['5', '-5']);
    ok(model.making.cancel('B'));
    expect(now()).toEqual(['0', '0']);
  });
});

describe('Make on reorder levels, rule 128', () => {
  it('works the suggestion out anew and takes off what every kind of draft asks for there', () => {
    setLevel('DESK', 30, 100);
    plan('B', 'DESK', 1);
    ask('R', [['DESK', 2]]);
    buy('P', [['DESK', 4]]);
    // Not these: into another warehouse, for a request line that is in projected already, and of another item.
    plan('C', 'DESK', 8, { to: 'SHOP' });
    requested('Q', [['DESK', 16]]);
    buy('O', [['DESK', 16, { request: { request: 'Q', line: 1 } }]]);
    plan('D', 'TOP', 32);
    expect(projected('DESK')).toBe('16');
    const answer = model.making.makeLow(DESKS, 'W');
    expect(answer).toEqual({ ok: true, made: ['W-1'], partly: ['P', 'R', 'B'] });
    expect(model.making.order('W-1')).toMatchObject({ quantity: '77', bill: 'DESK 1', for: null, start: null, due: null, status: 'draft' });
    const left = { drafts: ['P', 'R', 'B', 'W-1'].sort(), left: [{ ...DESKS[0], why: 'nothing left to make' }] };
    const again = model.making.makeLow(DESKS, 'X');
    expect({ ...again, drafts: [...(again as { drafts: string[] }).drafts].sort() }).toEqual({ ...NOTHING, ...left });
  });

  it.each(['order', 'request'] as const)('%s on a level leaves to the work orders what they will make', (button) => {
    setLevel('DESK', 5, 20);
    const press = (as: string) => (button === 'order' ? model.orderLow(DESKS, as, { supplier: 'MILL' }) : model.requestLow(DESKS, as));
    toMake('A', 2);
    plan('B', 'DESK', 7, { bill: null, materials: legs });
    plan('C', 'DESK', 20, { to: 'SHOP' });
    const answer = press('P') as { made: string[] };
    expect(answer).toMatchObject({ ok: true, made: [button === 'order' ? 'P-1' : 'P'] });
    expect((button === 'order' ? model.order('P-1') : model.request('P')).lines).toMatchObject([{ item: 'DESK', quantity: '11' }]);
    // What a live order is changed to counts when it is released again.
    reopen('A');
    expect(change('A', () => ({ quantity: 20 }))).toEqual(OK);
    expect(press('Q')).toMatchObject({ made: [], left: [{ why: 'nothing left to order' }] });
    expect((press('Q') as { drafts: string[] }).drafts.sort()).toEqual(['B', ...answer.made].sort());
    ok(model.making.cancel('B'));
    expect(press('Q')).toMatchObject({ made: [button === 'order' ? 'Q-1' : 'Q'] });
  });

  it('names no draft for a level that is not low, whichever button is pressed', () => {
    setLevel('DESK', 5, 20);
    plan('B', 'DESK', 3);
    ask('R', [['DESK', 2]]);
    const press = () => [model.making.makeLow(DESKS, 'W'), model.orderLow(DESKS, 'P', { supplier: 'MILL' }), model.requestLow(DESKS, 'Q')];
    const said = (why: string, more: object = {}) => ({ ...NOTHING, ...more, left: [{ ...DESKS[0], why }] });
    holds([['DESK', 5]]);
    expect(press()).toEqual([said('nothing left to make'), said('nothing left to order'), said('nothing left to order')]);
    // Low, and the two drafts already ask for all of it.
    expect(model.saveLevel({ ...DESKS[0], minimum: 6, target: 10 })).toEqual(OK);
    const drafts = { drafts: ['R', 'B'] };
    expect(press()).toEqual([said('nothing left to make', drafts), said('nothing left to order', drafts), said('nothing left to order', drafts)]);
  });

  it('rounds up what the drafts leave over, whichever button is pressed', () => {
    recipe('OIL 1', 'OIL', [{ item: 'BOARD', quantity: 1 }]);
    setLevel('DESK', 1, 10);
    setLevel('OIL', 1, '2.0005');
    plan('A', 'DESK', '2.5');
    plan('B', 'OIL', '0.0005');
    const ticked = [...DESKS, { item: 'OIL', warehouse: 'MAIN' }];
    const WANTED = [['DESK', '8'], ['OIL', '2']];
    // Each press is looked at, and its drafts are deleted before the next.
    expect(model.orderLow(ticked, 'P', { supplier: 'MILL' })).toEqual({ ok: true, made: ['P-1'], partly: ['A', 'B'] });
    expect(model.order('P-1').lines.map(({ item, quantity }) => [item, quantity])).toEqual(WANTED);
    expect(model.deleteOrder('P-1')).toEqual(OK);
    expect(model.requestLow(ticked, 'Q')).toEqual({ ok: true, made: ['Q'], partly: ['A', 'B'] });
    expect(model.request('Q').lines.map(({ item, quantity }) => [item, quantity])).toEqual(WANTED);
    expect(model.deleteRequest('Q')).toEqual(OK);
    expect(model.making.makeLow(ticked, 'W')).toEqual({ ok: true, made: ['W-1', 'W-2'], partly: ['A', 'B'] });
    expect(['W-1', 'W-2'].map((id) => model.making.order(id)).map(({ product, quantity }) => [product, quantity])).toEqual(WANTED);
  });

  it('Make names the drafts also where the item has no active bill', () => {
    setLevel('BOARD', 5, 10);
    ask('R', [['BOARD', 4]]);
    const boards = { item: 'BOARD', warehouse: 'MAIN' };
    expect(model.making.makeLow([boards], 'W')).toEqual({ ok: true, made: [], partly: ['R'], left: [{ ...boards, why: 'no active bill' }] });
    sold('N', [['BOARD', 10]]);
    ask('S', [['BOARD', 3, { for: { order: 'N', line: 1 } }]]);
    expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: [], partly: ['S'], left: [{ ...boards, line: 1, why: 'no active bill' }] });
  });

  it('makes one order for each level, up to the decimals of the item, and names those that it leaves alone', () => {
    recipe('OIL 1', 'OIL', [{ item: 'BOARD', quantity: 1 }]);
    recipe('LEG 1', 'LEG', [{ item: 'BOARD', quantity: 1 }]);
    recipe('LEG 2', 'LEG', [{ item: 'BOARD', quantity: 2 }]);
    expect(model.making.saveBill({ id: 'TOP 1', item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2 }] })).toEqual(OK);
    setLevel('OIL', 1, '2.0005');
    setLevel('LEG', 1, 6, 'SHOP');
    setLevel('LEG', 0, 6);
    setLevel('TOP', 1, 3);
    setLevel('DESK', 1, 3, 'SHOP');
    const ticked = [['DESK', 'SHOP'], ['LEG', 'MAIN'], ['OIL', 'MAIN'], ['TOP', 'MAIN'], ['LEG', 'SHOP']].map(([item, warehouse]) => ({ item, warehouse }));
    expect(model.making.makeLow(ticked, 'W')).toEqual({
      ok: true, made: ['W-1', 'W-2', 'W-3'],
      left: [{ item: 'LEG', warehouse: 'MAIN', why: 'nothing left to make' }, { item: 'TOP', warehouse: 'MAIN', why: 'no active bill' }],
    });
    expect(['W-1', 'W-2', 'W-3'].map((id) => model.making.order(id)).map(({ product, quantity, bill, from, to }) => [product, quantity, bill, from, to])).toEqual([
      ['DESK', '3', 'DESK 1', 'SHOP', 'SHOP'], ['OIL', '2.001', 'OIL 1', 'MAIN', 'MAIN'], ['LEG', '6', 'LEG 2', 'SHOP', 'SHOP'],
    ]);
  });
});

describe('Make What Is Missing and Request What Is Missing, rules 49 and 128', () => {
  beforeEach(legsAreMade);

  it('look at each line of an order: services and lines that have enough are left out', () => {
    holds([['LEG', 12], ['BOARD', 1]]);
    // 5 of the 12 go to the first line, 7 to the second.
    sold('N', [['LEG', 5], ['LEG', 9, { due: T(4) }], ['ASSEMBLY', 3], ['BOARD', 3], ['LEG', 2, { warehouse: 'SHOP' }]], { reserve: 'by hand' });
    const answer = model.making.makeMissing('N', 'W');
    expect(answer).toEqual({ ok: true, made: ['W-1', 'W-2'], left: [{ line: 4, item: 'BOARD', warehouse: 'MAIN', why: 'no active bill' }] });
    expect(['W-1', 'W-2'].map((id) => model.making.order(id)).map(({ quantity, from, to, due, for: whom }) => ({ quantity, from, to, due, whom }))).toEqual([
      { quantity: '2', from: 'MAIN', to: 'MAIN', due: T(4), whom: { order: 'N', line: 2 } }, { quantity: '2', from: 'SHOP', to: 'SHOP', due: null, whom: { order: 'N', line: 5 } },
    ]);
    // Now only the boards are left to buy.
    expect(asks('N')).toEqual([[4, 'BOARD', '2']]);
    // An item that has enough is not named, with a bill or without.
    holds([['BOARD', 2]]);
    expect(model.making.makeMissing('N', 'X')).toEqual({ ...NOTHING, drafts: ['W-1', 'W-2'] });
  });

  it('round up to the decimals of the item, beside a draft with a part of a piece', () => {
    recipe('OIL 1', 'OIL', [{ item: 'BOARD', quantity: 1 }]);
    sold('N', [['DESK', 10], ['DESK', 3], ['OIL', '1.234']], { reserve: 'by hand' });
    plan('A', 'DESK', '2.5', { for: { order: 'N', line: 1 } });
    plan('B', 'DESK', '2.5', { for: { order: 'N', line: 2 } });
    const wanted = [[1, 'DESK', '8'], [2, 'DESK', '1'], [3, 'OIL', '1.234']];
    expect([makes('N'), asks('N')]).toEqual([wanted, wanted]);
    // What is made can be released, and then nothing is missing.
    expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: ['W-1', 'W-2', 'W-3'], partly: ['A', 'B'] });
    release('W-1');
    expect([makes('N'), asks('N')]).toEqual([[], []]);
    // The same for a material.
    wantsLegs('C', 10);
    plan('D', 'LEG', '2.5', { for: legsOf('C') });
    lacks('C', '8');
  });

  it('on a work order take what is still needed, and Request asks for what could be made as well', () => {
    full({ LEG: 30, TOP: 7, SCREW: 100 });
    toMake('A', 10, 'DESK', { start: T(3), due: T(8) });
    ok(did('A', 10, 2));
    expect(makes('A')).toEqual([[2, 'LEG', '10']]);
    const answer = model.requestMissing('A', 'R', { who: 'Rosa' });
    // What it asked for that could be made is named: LEG has a bill here, and TOP and SCREW have none.
    expect(answer).toEqual({ ok: true, made: ['R'], canBeMade: [{ line: 2, item: 'LEG', warehouse: 'MAIN' }] });
    expect(model.request('R')).toMatchObject({ writer: 'Rosa', status: 'draft' });
    expect(model.request('R').lines.map(({ item, quantity, warehouse, neededBy, for: whom }) => [item, quantity, warehouse, neededBy, whom])).toEqual([
      ['TOP', '3', 'MAIN', T(3), legsOf('A', 1)], ['LEG', '10', 'MAIN', T(3), legsOf('A', 2)], ['SCREW', '68', 'MAIN', T(3), legsOf('A', 3)],
    ]);
    expect([makes('A'), asks('A')]).toEqual([[], []]);
    // Without a start there is no day to have it by.
    wantsLegs('B', 1);
    expect(model.making.makeMissing('B', 'W')).toMatchObject({ made: ['W-1'] });
    expect(model.making.order('W-1').due).toBe(null);
    ok(model.making.delete('W-1'));
    expect(model.requestMissing('B', 'Q')).toMatchObject({ made: ['Q'] });
    expect(model.request('Q').lines[0].neededBy).toBe(null);
  });

  it('take off what is reserved for the line and what is free, and nothing that others have reserved', () => {
    holds([['LEG', 10]]);
    wantsLegs('B', 4);
    wantsLegs('A', 9, { reserve: 'by hand' });
    lacks('A', '3');
    ok(model.making.reserve('A'));
    lacks('A', '3');
    // Scrap leaves less than is reserved, and free then counts as nothing.
    const stolen = { id: 'S', type: 'issue' as const, reason: 'scrap', note: 'Broken', from: 'MAIN', lines: [{ item: 'LEG', quantity: 2 }] };
    expect(model.save(stolen)).toEqual(OK);
    ok(model.post('S'));
    expect(model.available('LEG', 'MAIN').free).toBe('-2');
    lacks('A', '3');
  });

  it('leave what is free to the drafts of others beyond what these have reserved: draft deliveries and draft issues, for both kinds of order', () => {
    holds([['LEG', 10]]);
    sold('N', [['LEG', 3]], { reserve: 'by hand' });
    wantsLegs('B', 4, { reserve: 'by hand' });
    wantsLegs('A', 10, { reserve: 'by hand' });
    sold('S', [['LEG', 10]], { reserve: 'by hand' });
    lacks('A', null);
    lacks('S', null);
    draftDocument('delivery', [['N', 1, 3]]);
    lacks('A', '3');
    lacks('S', '3');
    const draft = (id: string, order: string, quantity: number) =>
      expect(model.making.saveIssue({ id, kind: 'issue', order, warehouse: 'MAIN', lines: [{ material: 1, item: 'LEG', quantity }] })).toEqual(OK);
    draft('I', 'B', 4);
    lacks('A', '7');
    lacks('S', '7');
    // What the others have reserved is not free already, and their drafts take it first.
    ok(model.making.reserve('B'));
    expect(model.reserve('N')).toEqual(OK);
    lacks('A', '7');
    lacks('S', '7');
    // Its own draft holds nothing against it.
    draft('J', 'A', 3);
    lacks('A', '7');
    lacks('S', '10');
  });

  it('a draft issue for rework takes what is held, and nothing that is free', () => {
    holds([['LEG', 10]]);
    const { hold } = putAside('LEG', 3) as { hold: string };
    wantsLegs('B', 3, { reserve: 'by hand' });
    wantsLegs('A', 10, { reserve: 'by hand' });
    lacks('A', '3');
    ok(decide(hold, 'Rework', undefined, { order: 'B' }));
    expect(model.making.issues()).toHaveLength(1);
    lacks('A', '3');
  });

  it('a line on a draft issue that names no material holds all of it for another order, and on the own order goes to the material it would be posted on', () => {
    holds([['LEG', 10]]);
    wantsLegs('B', 4);
    wantsLegs('A', 10, { reserve: 'by hand' });
    lacks('A', '4');
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'B', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity: 3 }] })).toEqual(OK);
    lacks('A', '7');
    expect(model.making.saveIssue({ id: 'J', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity: 3 }] })).toEqual(OK);
    lacks('A', '7');
  });

  it.each([['less', 3], ['more', 7]] as const)('a line keeps from the next one what it was given here or what its own drafts hold, whichever is more: %s', (_, drafted) => {
    holds([['LEG', 10]]);
    sold('N', [['LEG', 5], ['LEG', 9]], { reserve: 'by hand' });
    draftDocument('delivery', [['N', 1, drafted]]);
    // 5 of the 10 are for the first line, or 7 by its draft.
    lacks('N', drafted === 3 ? '4' : '6', 2);
    without('A', 'DESK', 1, [{ item: 'LEG', quantity: 5, how: 'by hand' }, { item: 'LEG', quantity: 9, how: 'by hand' }], { reserve: 'by hand' });
    expect(model.deleteDocument(model.documents().at(-1)!)).toEqual(OK);
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 1, item: 'LEG', quantity: drafted }] })).toEqual(OK);
    lacks('A', drafted === 3 ? '4' : '6', 2);
  });

  it('drafts from another warehouse, of returns and of finished orders hold nothing', () => {
    holds([['LEG', 10]]);
    holds([['LEG', 10]], { to: 'SHOP' });
    sold('N', [['LEG', 3]], { reserve: 'by hand' });
    draftDocument('delivery', [['N', 1, 3]], { warehouse: 'SHOP' });
    wantsLegs('B', 4, { reserve: 'by hand' });
    ok(issueFor('B', [['LEG', 2]]));
    expect(model.making.saveIssue({ id: 'back', kind: 'return', order: 'B', warehouse: 'MAIN', lines: [{ material: 1, item: 'LEG', quantity: 1 }] })).toEqual(OK);
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'B', warehouse: 'MAIN', lines: [{ material: 1, item: 'LEG', quantity: 2 }] })).toEqual(OK);
    wantsLegs('A', 8, { reserve: 'by hand' });
    lacks('A', '2');
    ok(model.making.finish('B', { anyway: true }));
    lacks('A', null);
  });

  it.each(['sales order', 'work order'])('take off what documents for the line of a %s will bring, each once', (kind) => {
    const isSales = kind === 'sales order';
    if (isSales) sold('A', [['LEG', 100], ['LEG', 1]]);
    else {
      recipe('DESK 2', 'DESK', [{ item: 'LEG', quantity: 100 }, { item: 'LEG', quantity: 1 }], { makes: 100 });
      toMake('A', 100);
    }
    const whom = isSales ? { order: 'A', line: 1 } : legsOf('A');
    const second = isSales ? { order: 'A', line: 2 } : legsOf('A', 2);
    const left = (quantity: string) => {
      const both = [[1, 'LEG', quantity], [2, 'LEG', '1']];
      expect([makes('A'), asks('A')]).toEqual([both, both]);
    };
    left('100');
    const more = { for: whom };
    buy('P', [['LEG', 1, more], ['LEG', 50]]);
    left('99');
    confirm('P');
    left('99');
    ask('R', [['LEG', 2, more]]);
    left('97');
    submit('R');
    left('97');
    // A purchase order for the request line: the request has it already, until it is confirmed and has it itself.
    buy('Q', [['LEG', 2, { ...more, request: { request: 'R', line: 1 } }]]);
    left('97');
    confirm('Q');
    left('97');
    plan('W', 'LEG', 4, { for: whom });
    left('93');
    release('W');
    left('93');
    reopen('W');
    expect(change('W', () => ({ quantity: 40 }))).toEqual(OK);
    left('93');
    release('W');
    left('57');
    // Into another warehouse it is for the line all the same. For another line or for nobody it is not.
    plan('X', 'LEG', 8, { for: whom, to: 'SHOP' });
    plan('Y', 'LEG', 8);
    left('49');
    ok(model.making.cancel('X'));
    left('57');
    ok(model.cancel('P'));
    left('58');
    ok(model.making.finish('W'));
    left('98');
    expect(model.closeRequest('R')).toEqual(OK);
    left('98');
    plan('Z', 'LEG', 1, { for: second });
    expect(makes('A')).toEqual([[1, 'LEG', '98']]);
  });

  it('a material is not the sales order line with the same number', () => {
    wantsLegs('A', 5);
    sold('A', [['LEG', 5]]);
    plan('W', 'LEG', 2, { for: legsOf('A') });
    buy('P', [['LEG', 2, { for: legsOf('A') }]]);
    // The name stands for the sales order here.
    lacks('A', '5');
  });

  it('Make and Request name the drafts that already cover a line, of each kind, and apart from them those of a line that lacks more', () => {
    sold('N', [['LEG', 6], ['BOARD', 2], ['LEG', 5]]);
    const line = (number: number) => ({ for: { order: 'N', line: number } });
    plan('W', 'LEG', 2, line(1));
    ask('R', [['LEG', 3, line(1)]]);
    buy('P', [['LEG', 1, line(1)], ['BOARD', 2, line(2)]]);
    plan('X', 'LEG', 4, line(3));
    const press = () => {
      const answer = model.making.makeMissing('N', 'try') as { made: string[]; drafts?: string[]; partly?: string[] };
      for (const id of answer.made) ok(model.making.delete(id));
      return [answer.made.length, [...answer.drafts ?? []].sort(), ...(answer.partly ? [answer.partly] : [])];
    };
    expect(press()).toEqual([1, ['P', 'R', 'W'], ['X']]);
    expect(model.requestMissing('N', 'S')).toEqual({ ok: true, made: ['S'], drafts: ['P', 'R', 'W'], partly: ['X'] });
    // What is confirmed, submitted or released is no draft any more.
    confirm('P');
    submit('R');
    expect(press()).toEqual([0, ['S', 'W', 'X']]);
    release('W');
    expect(press()).toEqual([0, ['S', 'X']]);
    // The request asks for them already, and the draft order for that request for no more.
    buy('Q', [['LEG', 3, { ...line(1), request: { request: 'R', line: 1 } }]]);
    expect(press()).toEqual([0, ['S', 'X']]);
    holds([['LEG', 11], ['BOARD', 2]]);
    expect(press()).toEqual([0, []]);
  });

  it.each([false, true])('a work order counts for its line while that is of its product, changed back: %s', (isBack) => {
    sell('N', [['LEG', 6]]);
    plan('W', 'LEG', 6, { for: { order: 'N', line: 1 } });
    release('W');
    for (const item of isBack ? ['TOP', 'LEG'] : ['TOP']) expect(changeSales('N', ([only]) => [{ ...only, item, price: 1 }])).toEqual(OK);
    confirm('N');
    expect(asks('N')).toEqual(isBack ? [] : [[1, 'TOP', '6']]);
  });

  it.each([false, true])('what is bought or requested for a line counts while that is of the item, changed back: %s', (isBack) => {
    furnishQuality(model);
    const MILL = { partner: 'BOARD MILL' };
    const whom = { for: { order: 'N', line: 1 } };
    sell('N', [['PANEL', 40]]);
    bought('P', [['PANEL', 1, whom], ['PANEL', 2, whom], ['PANEL', 4, whom]], MILL);
    const [usable] = (receive([['P', 1, 1]], MILL) as { inspections: string[] }).inspections;
    ok(receive([['P', 2, 2]], MILL));
    buy('O', [['PANEL', 8, whom]]);
    requested('R', [['PANEL', 16, whom]]);
    for (const item of isBack ? ['TOP', 'PANEL'] : ['TOP']) expect(changeSales('N', ([only]) => [{ ...only, item, price: 1 }])).toEqual(OK);
    confirm('N');
    // 1 and 2 wait for inspection, 4 are open, 8 on a draft and 16 requested.
    expect(asks('N')).toEqual([[1, isBack ? 'PANEL' : 'TOP', isBack ? '9' : '40']]);
    // What passes is reserved for the line only if it is what the line asks for now.
    ok(finish(usable));
    expect(line('N').reserved).toBe(isBack ? '1' : '0');
    expect(asks('N')).toEqual([[1, isBack ? 'PANEL' : 'TOP', isBack ? '9' : '40']]);
  });

  it('what a work order has brought is reserved and no longer comes', () => {
    wantsLegs('A', 10);
    holds([['BOARD', 10]]);
    toMake('W', 10, 'LEG', { for: legsOf('A') });
    ok(did('W', 10, 6));
    expect(material('LEG').reserved).toBe('6');
    lacks('A', null);
    ok(model.making.finish('W'));
    lacks('A', '4');
  });

  it('go on for an order that was reopened, and are refused on an order that is not live', () => {
    sold('N', [['LEG', 5]]);
    reopenSales('N');
    lacks('N', '5');
    sell('S', [['LEG', 5]]);
    const press = (id: string) => [model.making.makeMissing(id, 'W'), model.requestMissing(id, 'R')];
    const refused = (says: string) => [128, 49].map((rule) => ({ ok: false, rule, says }));
    expect(press('S')).toEqual(refused('S is not confirmed'));
    ok(model.cancel('S'));
    expect(press('S')).toEqual(refused('S is cancelled'));
    ok(model.closeOrder('N'));
    expect(press('N')).toEqual(refused('N is closed'));
    wantsLegs('A', 5);
    reopen('A');
    lacks('A', '5');
    plan('B', 'DESK', 5, { bill: null, materials: legs });
    expect(press('B')).toEqual([refusedBy(128), refusedBy(128)]);
    release('A');
    ok(model.making.finish('A'));
    expect(press('A')).toEqual([refusedBy(128), refusedBy(128)]);
    ok(model.making.cancel('B'));
    expect(press('B')).toEqual([refusedBy(128), refusedBy(128)]);
    bought('P', [['LEG', 1]]);
    expect(() => press('P')).toThrow('sales order');
  });

  it('take off what waits for inspection of receipts for the line, rule 218', () => {
    furnishQuality(model);
    recipe('PANEL 1', 'PANEL', [{ item: 'BOARD', quantity: 1 }]);
    without('A', 'DESK', 10, [{ item: 'PANEL', quantity: 1, how: 'by hand' }]);
    bought('P', [['PANEL', 6, { for: legsOf('A') }]], { partner: 'BOARD MILL' });
    const answer = receive([['P', 1, 6]], { partner: 'BOARD MILL' }) as { ok: true; inspections: string[] };
    expect(answer).toMatchObject({ ok: true, inspections: [expect.anything()] });
    const left = (quantity: string) => expect([makes('A'), asks('A')]).toEqual([[[1, 'PANEL', quantity]], [[1, 'PANEL', quantity]]]);
    left('4');
    ok(finish(answer.inspections[0], 1));
    expect(material('PANEL').reserved).toBe('5');
    left('5');
  });

  it('all pass over what is planned by need and say so, also where nothing of it is missing', () => {
    planItem({ item: 'LEG', by: 'making' });
    setLevel('LEG', 5, 10);
    setLevel('DESK', 6, 10);
    sold('N', [['LEG', 5], ['BOARD', 1]]);
    wantsLegs('A', 5);
    const legs = { item: 'LEG', warehouse: 'MAIN', why: 'planned by need' };
    expect(model.making.makeMissing('N', 'W')).toEqual({ ...NOTHING, left: [{ line: 1, ...legs }, { line: 2, item: 'BOARD', warehouse: 'MAIN', why: 'no active bill' }] });
    expect(model.requestMissing('N', 'R')).toEqual({ ok: true, made: ['R'], left: [{ line: 1, ...legs }] });
    expect(model.making.makeMissing('A', 'W')).toEqual({ ...NOTHING, left: [{ line: 1, ...legs }] });
    const both = [{ item: 'LEG', warehouse: 'MAIN' }, ...DESKS];
    expect(model.making.makeLow(both, 'L')).toEqual({ ok: true, made: ['L-1'], left: [legs] });
    ok(model.making.delete('L-1'));
    expect(model.requestLow(both, 'Q')).toEqual({ ok: true, made: ['Q'], left: [legs] });
    holds([['LEG', 20]]);
    ok(model.making.reserve('A'));
    expect(model.making.makeMissing('A', 'W')).toEqual({ ...NOTHING, left: [{ line: 1, ...legs }] });
  });
});

describe('who may, with orders', () => {
  const who = (one: PermissionSet) => ({ by: [one], who: `the one with ${one}` });

  it('Production makes and asks for its own orders, and its request is its own', () => {
    wantsLegs('A', 5);
    sold('N', [['DESK', 5]]);
    setLevel('DESK', 10, 20);
    for (const one of ['sales', 'purchasing', 'manager', 'shop floor', 'clerk'] as const) {
      expect([model.making.makeLow(DESKS, 'W', [one]), model.making.makeMissing('A', 'W', [one]), model.requestMissing('A', 'R', who(one))]).toEqual([refusedBy('role'), refusedBy('role'), refusedBy('role')]);
    }
    expect(model.making.makeLow(DESKS, 'W', ['production'])).toEqual({ ok: true, made: ['W-1'] });
    expect(model.requestMissing('N', 'R', who('production'))).toEqual(refusedBy('role'));
    const planner = who('production');
    expect(model.requestMissing('A', 'R', planner)).toMatchObject({ ok: true, made: ['R'] });
    const { lines } = model.request('R');
    expect(model.saveRequest({ id: 'R', lines: lines.map(({ line: number, item, warehouse }) => ({ line: number, item: item!, quantity: 7, warehouse: warehouse!, for: legsOf('A') })) }, planner)).toEqual(OK);
    expect(model.submit('R', { ...planner, who: 'somebody else' })).toEqual(refusedBy('role'));
    expect([model.submit('R', planner), model.withdraw('R', planner), model.submit('R', planner)]).toEqual([OK, OK, OK]);
    // Everybody's requests, read only.
    ask('Q', [['LEG', 1]]);
    expect(model.mayReadRequest('Q', planner)).toBe(true);
    submit('Q');
    expect(model.closeRequest('Q', ['production'])).toEqual(refusedBy('role'));
  });

  it('a level is low by the day it is looked at', () => {
    holds([['GLUE', 5, 'L1']]);
    setLevel('GLUE', 3, 8);
    recipe('GLUE 1', 'GLUE', [{ item: 'BOARD', quantity: 1 }]);
    const glue = [{ item: 'GLUE', warehouse: 'MAIN' }];
    expect(model.making.makeLow(glue, 'W')).toMatchObject(NOTHING);
    expect(onDay(31, () => model.making.makeLow(glue, 'W'))).toEqual({ ok: true, made: ['W-1'] });
    expect(model.making.order('W-1').quantity).toBe('8');
  });
});
