/** The worked examples of docs/stages/04/examples.md about orders and production, part 4B, on the model. */
import { beforeEach, describe, expect, it } from 'vitest';
import { ask, bought, change as changeSales, confirm, free, holds, issue, line, model, move, OK, onHand, receive, refusedBy, reopen as reopenSales, requested, sell, sold, T } from './bench';
import { assemble, beginMaking, change, check, did, full, issueFor, material, plan, recipe, release, reopen, setMaterial, toMake, undo, without } from './making-bench';
import { may, type PermissionSet } from './roles';

const install = () => model.making.install();
beforeEach(() => {
  beginMaking();
  install();
});

/** What an order has reserved of a material. */
const held = (item: string, order = 'A') => material(item, order).reserved;
const quantities = (id: string) => model.making.issue(id).lines.map(({ quantity }) => quantity);

describe('part 4B: reserving for a work order', () => {
  it('EX-04-53 held for the job', () => {
    full({ LEG: 50 });
    toMake('A', 10);
    expect([held('LEG'), free('LEG')]).toEqual(['40', '10']);
    expect(issue([['LEG', 11]])).toMatchObject({ ok: false, rule: 42, reservedFor: ['A'] });
    expect(issue([['LEG', 10]])).toEqual(OK);
    expect(assemble(6)).toEqual(OK);
    expect([onHand('LEG'), held('LEG'), free('LEG')]).toEqual(['16', '16', '0']);
  });

  it('EX-04-54 a broken leg when all are held', () => {
    full({ LEG: 40 });
    toMake('A', 10);
    expect(issueFor('A', [['LEG', 1]])).toEqual(OK);
    expect([onHand('LEG'), held('LEG'), material('LEG').stillNeeded]).toEqual(['39', '39', '40']);
    expect(model.making.checkMaterials('A').find(({ item }) => item === 'LEG')).toMatchObject({ there: '39', short: '1' });
    expect(issue([['LEG', 1]])).toEqual(refusedBy(42));
    expect(free('LEG')).toBe('0');
  });

  it('EX-04-55 who gets the legs', () => {
    full({ LEG: 0 });
    toMake('A', 10, 'DESK', { start: T(3) });
    sold('N', [['LEG', 10, { due: T(1) }]]);
    sold('S', [['LEG', 5, { due: T(3) }]], { partner: 'SOUTH' });
    holds([['LEG', 30]]);
    expect(model.shareOut()).toEqual(OK);
    expect([line('N').reserved, held('LEG'), line('S').reserved]).toEqual(['10', '20', '0']);
  });

  it('EX-04-92 a pail for one job', () => {
    full({ GLUE: 3 });
    toMake('A', 10);
    toMake('B', 40);
    const now = () => [onHand('GLUE'), held('GLUE'), held('GLUE', 'B'), free('GLUE')];
    expect(now()).toEqual(['3', '0.5', '2', '0.5']);
    expect(issueFor('A', [['GLUE', '2.5', 'L1']])).toMatchObject({ ok: false, rule: 42, reservedFor: ['B'] });
    expect(issueFor('A', [['GLUE', 1, 'L1']])).toEqual(OK);
    expect(now()).toEqual(['2', '0', '2', '0']);
  });

  it("EX-04-142 a customer's legs, and the order's own", () => {
    full({ LEG: 50 });
    sold('N', [['LEG', 45]]);
    plan('A', 'DESK', 10);
    expect(model.making.release('A')).toMatchObject({ missing: [{ item: 'LEG', quantity: '35' }] });
    expect(held('LEG')).toBe('5');
    expect(assemble(2)).toMatchObject({ ok: false, rule: 116, allows: '1', short: [{ item: 'LEG' }] });
    expect(assemble(1)).toEqual(OK);
    expect([onHand('LEG'), line('N').reserved, held('LEG'), free('LEG')]).toEqual(['46', '45', '1', '0']);
    expect(material('LEG').stillNeeded).toBe('36');
    expect(model.making.checkMaterials('A').find(({ item }) => item === 'LEG')).toMatchObject({ short: '35' });
  });

  it('EX-04-104 two issues, with reservations', () => {
    holds([['GLUE', 6, 'L1']]);
    toMake('A', 100);
    toMake('B', 100);
    expect([held('GLUE'), held('GLUE', 'B')]).toEqual(['5', '1']);
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'] });
    expect(model.making.proposeIssue('B', 'J')).toMatchObject({ made: ['J-1'] });
    expect([quantities('I-1'), quantities('J-1')]).toEqual([['5'], ['1']]);
    model.making.fillBatches('I-1');
    expect(model.making.postIssue('I-1')).toEqual(OK);
    expect(model.making.proposeIssue('B', 'K')).toMatchObject({ made: [], missing: [{ item: 'GLUE', quantity: '4' }], drafts: ['J-1'] });
  });

  it('EX-04-105 a reservation does not move', () => {
    full({ LEG: 40 });
    toMake('A', 10);
    reopen('A');
    expect(setMaterial('A', 'LEG', { warehouse: 'SHOP' })).toEqual(refusedBy(107));
    expect(held('LEG')).toBe('40');
    expect(change('A', () => ({ quantity: 5 }))).toEqual(OK);
    release('A');
    expect([held('LEG'), free('LEG')]).toEqual(['20', '20']);
  });

  it('EX-04-123 a greedy draft', () => {
    holds([['GLUE', 8, 'L1']]);
    toMake('A', 100);
    toMake('B', 60);
    expect([held('GLUE'), held('GLUE', 'B')]).toEqual(['5', '3']);
    expect(model.making.proposeIssue('B', 'J')).toMatchObject({ made: ['J-1'] });
    expect(quantities('J-1')).toEqual(['3']);
    const { warehouse, order, kind, lines } = model.making.issue('J-1');
    expect(model.making.saveIssue({ id: 'J-1', kind: kind as 'issue', order, warehouse, lines: lines.map((one) => ({ line: one.line, material: one.material, quantity: 5 })) })).toEqual(OK);
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'] });
    expect(quantities('I-1')).toEqual(['5']);
  });

  it('EX-04-111 released before orders were connected', () => {
    beginMaking();
    full({ LEG: 30 });
    toMake('A', 10);
    install();
    const after: string[] = [];
    const look = () => void after.push(held('LEG'));
    model.shareOut();
    look();
    expect(issue([['LEG', 5]])).toEqual(OK);
    look();
    reopen('A');
    release('A');
    model.shareOut();
    look();
    expect(model.making.reserve('A')).toEqual(OK);
    look();
    holds([['LEG', 10]]);
    model.shareOut();
    look();
    expect(after).toEqual(['0', '0', '0', '25', '35']);
    expect(free('LEG')).toBe('0');
    expect(model.making.checkMaterials('A').find(({ item }) => item === 'LEG')).toMatchObject({ short: '5' });
  });
});

describe('part 4B: one posting that takes an item for several materials', () => {
  const each = (what: 'reserved' | 'stillNeeded' | 'owed') => model.making.order('A').materials.map((one) => one[what]);

  it('EX-04-126 a broken leg and two lines of legs', () => {
    holds([['LEG', 10]]);
    without('A', 'DESK', 2, [{ item: 'LEG', quantity: 4 }, { item: 'LEG', quantity: 1 }]);
    expect(each('reserved')).toEqual(['8', '2']);
    expect(issueFor('A', [['LEG', 1]])).toEqual(OK);
    expect([onHand('LEG'), each('reserved'), each('stillNeeded')]).toEqual(['9', ['7', '2'], ['8', '2']]);
    expect(did('A', 10, 2)).toMatchObject({ ok: false, rule: 116, allows: '1', short: [{ item: 'LEG' }] });
    expect(did('A', 10, 2, 0, { anyway: true })).toEqual(OK);
    expect([onHand('LEG'), each('owed'), each('reserved')]).toEqual(['0', ['1', '0'], ['0', '0']]);
    holds([['LEG', 1]]);
    expect(did('A', 10, 0, 0, { minutes: 5 })).toEqual(OK);
    expect([onHand('LEG'), each('owed')]).toEqual(['0', ['0', '0']]);
  });

  it('EX-04-127 the glue of the other line', () => {
    holds([['GLUE', 5, 'L1']]);
    without('A', 'TOP', 10, [{ item: 'GLUE', quantity: '0.3', how: 'by hand' }, { item: 'GLUE', quantity: '0.4', how: 'by hand' }]);
    expect(each('reserved')).toEqual(['3', '2']);
    holds([['GLUE', 1, 'L1']]);
    expect(free('GLUE')).toBe('1');
    const glue = (id: string, lines: [material: number, quantity: number][]) => {
      expect(model.making.saveIssue({ id, kind: 'issue', order: 'A', warehouse: 'MAIN', lines: lines.map(([number, quantity]) => ({ material: number, item: 'GLUE', quantity, batch: 'L1' })) })).toEqual(OK);
      return model.making.postIssue(id);
    };
    expect(glue('I', [[2, 4]])).toMatchObject({ ok: false, rule: 42, reservedFor: ['A'] });
    expect(glue('J', [[1, 1], [2, 4]])).toEqual(OK);
    expect([onHand('GLUE'), each('reserved'), free('GLUE'), each('stillNeeded')]).toEqual(['1', ['1', '0'], '0', ['2', '0']]);
  });
});

describe('part 4B: made for somebody', () => {
  const north = { order: 'N', line: 1 };

  it('EX-04-56 made for a customer', () => {
    sold('N', [['DESK', 5]]);
    full();
    toMake('A', 8, 'DESK', { for: north });
    expect([assemble(8), check(8)]).toEqual([OK, OK]);
    expect([onHand(), line('N').reserved, free()]).toEqual(['8', '5', '3']);
  });

  it.each(['SHOP', 'reopened', 'MAIN'])('EX-04-93 made for a customer, elsewhere: %s', (way) => {
    full();
    sold('N', [['DESK', 6]], { partner: 'SOUTH' });
    toMake('A', 8, 'DESK', { for: north, to: way === 'SHOP' ? 'SHOP' : 'MAIN' });
    if (way === 'reopened') reopenSales('N');
    expect([assemble(8), check(8, 0, { id: 'check' })]).toEqual([OK, OK]);
    expect(line('N').reserved).toBe(way === 'MAIN' ? '6' : '0');
    if (way !== 'MAIN') return;
    expect(free()).toBe('2');
    expect(undo('check')).toEqual(OK);
    expect([onHand(), line('N').reserved]).toEqual(['0', '0']);
  });

  it('EX-04-93 the reversal when a desk has been sold to somebody else', () => {
    full();
    sold('N', [['DESK', 6]], { partner: 'SOUTH' });
    toMake('A', 8, 'DESK', { for: north });
    expect([assemble(8), check(8, 0, { id: 'check' })]).toEqual([OK, OK]);
    expect(move('issue', [['DESK', 1]])).toEqual(OK);
    expect(undo('check')).toEqual(refusedBy(6));
    expect([onHand(), line('N').reserved]).toEqual(['7', '6']);
  });

  it('EX-04-112 each for the other', () => {
    const top = { order: 'A', line: 1, isMaterial: true } as const;
    const desk = { order: 'B', line: 1, isMaterial: true } as const;
    without('A', 'DESK', 2, [{ item: 'TOP', quantity: 1 }]);
    without('B', 'TOP', 2, [{ item: 'DESK', quantity: 1 }], { for: top });
    reopen('A');
    expect(change('A', () => ({ for: desk }))).toEqual(refusedBy(126));
    expect(model.making.order('A').for).toBe(null);
    plan('C', 'DESK', 2, { bill: null, materials: [{ item: 'LEG', quantity: 4 }], for: desk });
    expect(model.making.order('C').for).toEqual(desk);
  });

  // Written before part 4B, and it holds with it as well.
  it('EX-04-100 two lines of one item', () => {
    holds([['LEG', 30]]);
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 4 }, { item: 'LEG', quantity: 1 }]);
    expect(model.making.order('A').materials.map(({ reserved }) => reserved)).toEqual(['30', '0']);
    expect(did('A', 10, 10)).toMatchObject({ ok: false, rule: 116, allows: '6', short: [{ item: 'LEG', asked: '50', onHand: '30' }] });
    expect(did('A', 10, 10, 0, { anyway: true })).toEqual(OK);
    expect(model.making.order('A').materials.map(({ taken, owed }) => [taken, owed])).toEqual([['30', '10'], ['0', '10']]);
  });
});

describe('part 4B: running low and making what is missing', () => {
  const DESK_IN_MAIN = [{ item: 'DESK', warehouse: 'MAIN' }];
  const setLevel = (item: string, minimum: number, target: number) => expect(model.saveLevel({ item, warehouse: 'MAIN', minimum, target })).toEqual(OK);
  /** The hourly check, and what the level of an item then shows. */
  const checked = (item: string) => {
    model.checkLevels();
    const { usable, projected, low, suggested } = model.levels().find((one) => one.item === item)!;
    return { usable, projected, low, suggested };
  };
  const made = (id: string) => {
    const { product, quantity, from, to, start, due, status, for: whom } = model.making.order(id);
    return { product, quantity, from, to, start, due, status, for: whom };
  };
  /** NORTH orders 10 DESK where 3 are on hand. */
  const seven = (rest = {}) => {
    holds([['DESK', 3]]);
    sold('N', [['DESK', 10, rest]]);
  };

  it('EX-04-57 running low', () => {
    full({ LEG: 50 });
    setLevel('LEG', 20, 100);
    setLevel('DESK', 2, 10);
    toMake('A', 10);
    expect(checked('LEG')).toMatchObject({ projected: '10', low: true, suggested: '90' });
    expect(checked('DESK')).toMatchObject({ projected: '10', low: false, suggested: null });
    expect([assemble(10), check(4)]).toEqual([OK, OK]);
    expect(checked('LEG')).toMatchObject({ projected: '10', low: true });
    expect(checked('DESK')).toMatchObject({ usable: '4', projected: '10', low: false });
    expect(model.making.order('A').open).toBe('6');
  });

  it('EX-04-58 make what is missing', () => {
    seven({ due: T(9) });
    expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: ['W-1'] });
    expect(made('W-1')).toEqual({ product: 'DESK', quantity: '7', from: 'MAIN', to: 'MAIN', start: null, due: T(9), status: 'draft', for: { order: 'N', line: 1 } });
    expect(model.making.makeMissing('N', 'X')).toEqual({ ok: true, made: [], drafts: ['W-1'] });
    release('W-1');
    expect(model.making.makeMissing('N', 'Y')).toEqual({ ok: true, made: [] });
  });

  it('EX-04-59 one level down', () => {
    full({ TOP: 4 });
    holds([['BOARD', 12]]);
    recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }]);
    toMake('A', 10, 'DESK', { start: T(5) });
    expect(model.making.makeMissing('A', 'W')).toMatchObject({ ok: true, made: ['W-1'] });
    expect(made('W-1')).toMatchObject({ product: 'TOP', quantity: '6', start: null, due: T(5), for: { order: 'A', line: 1, isMaterial: true } });
    release('W-1');
    expect(did('W-1', 10, 6)).toEqual(OK);
    expect([onHand('TOP'), held('TOP'), onHand('BOARD')]).toEqual(['10', '10', '0']);
  });

  it.each([false, true])('EX-04-128 made for a line that changed, reported before that: %s', (isReported) => {
    recipe('LEG 1', 'LEG', [{ item: 'BOARD', quantity: 1 }]);
    sell('N', [['DESK', 8]]);
    without('A', 'DESK', 8, [], { for: { order: 'N', line: 1 } });
    expect(changeSales('N', ([only]) => [{ ...only, item: 'LEG', quantity: 10, price: 1 }])).toEqual(OK);
    confirm('N');
    if (isReported) expect(did('A', 10, 8)).toEqual(OK);
    expect([onHand('DESK'), line('N').reserved]).toEqual([isReported ? '8' : '0', '0']);
    expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: ['W-1'] });
    expect(made('W-1')).toMatchObject({ product: 'LEG', quantity: '10', for: { order: 'N', line: 1 } });
  });

  it.each(['ordered', 'requested'])('EX-04-129 bought for a line that changed: %s', (how) => {
    sell('N', [['DESK', 8]]);
    const whom = { for: { order: 'N', line: 1 } };
    if (how === 'ordered') bought('P', [['DESK', 8, whom]]);
    else requested('Q', [['DESK', 8, whom]]);
    expect(changeSales('N', ([only]) => [{ ...only, item: 'LEG', quantity: 10, price: 1 }])).toEqual(OK);
    confirm('N');
    expect(model.requestMissing('N', 'R')).toEqual({ ok: true, made: ['R'] });
    expect(model.request('R')).toMatchObject({ status: 'draft', lines: [{ item: 'LEG', quantity: '10', for: { order: 'N', line: 1 } }] });
    if (how === 'requested') return;
    expect(receive([['P', 1, 8]])).toMatchObject(OK);
    expect([onHand('DESK'), free('DESK'), line('N').reserved]).toEqual(['8', '8', '0']);
  });

  it('EX-04-94 made or bought, not both', () => {
    seven();
    expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: ['W-1'] });
    expect(made('W-1')).toMatchObject({ product: 'DESK', quantity: '7' });
    expect(model.requestMissing('N', 'R')).toEqual({ ok: true, made: [], drafts: ['W-1'] });
  });

  it('EX-04-95 from running low to projected', () => {
    setLevel('DESK', 2, 10);
    expect(checked('DESK')).toMatchObject({ low: true, suggested: '10' });
    expect(model.making.makeLow(DESK_IN_MAIN, 'W')).toEqual({ ok: true, made: ['W-1'] });
    expect(made('W-1')).toEqual({ product: 'DESK', quantity: '10', from: 'MAIN', to: 'MAIN', start: null, due: null, status: 'draft', for: null });
    expect(model.making.makeLow(DESK_IN_MAIN, 'X')).toMatchObject({ ok: true, made: [], drafts: ['W-1'] });
    expect(model.orderLow(DESK_IN_MAIN, 'P', { supplier: 'MILL' })).toMatchObject({ ok: true, made: [], drafts: ['W-1'] });
    release('W-1');
    expect(checked('DESK')).toMatchObject({ projected: '10', low: false });
  });

  it('EX-04-96 who may, with orders', () => {
    full();
    sold('N', [['DESK', 10]]);
    toMake('A', 1);
    const [production, sales, floor, manager] = (['production', 'sales', 'shop floor', 'manager'] as PermissionSet[]).map((one) => [one]);
    expect([may(production, 'read a sales order'), may(floor, 'read a sales order')]).toEqual([true, false]);
    expect(model.order('N', production).lines[0]).not.toHaveProperty('price');
    expect(model.order('N', sales).lines[0]).toHaveProperty('price');
    expect(model.making.makeMissing('N', 'W', sales)).toEqual(refusedBy('role'));
    expect(model.making.makeMissing('N', 'W', production)).toEqual({ ok: true, made: ['W-1'] });
    expect(model.making.reserve('A', floor)).toEqual(refusedBy('role'));
    expect(model.making.freeMaterials('A', { by: manager })).toEqual(OK);
  });

  it.each(['Make', 'Request'])('EX-04-130 half a desk by hand: %s What Is Missing', (button) => {
    sold('N', [['DESK', 10]]);
    plan('A', 'DESK', 2.5, { for: { order: 'N', line: 1 } });
    if (button === 'Make') {
      expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: ['W-1'], partly: ['A'] });
      expect(model.making.order('W-1')).toMatchObject({ product: 'DESK', quantity: '8', status: 'draft' });
    } else {
      expect(model.requestMissing('N', 'R')).toMatchObject({ ok: true, made: ['R'] });
      expect(model.request('R').lines).toMatchObject([{ item: 'DESK', quantity: '8' }]);
    }
  });

  it('EX-04-132 half a desk on a request', () => {
    sold('N', [['DESK', 10]]);
    ask('R', [['DESK', 2.5, { for: { order: 'N', line: 1 } }]]);
    expect(model.making.makeMissing('N', 'W')).toEqual({ ok: true, made: ['W-1'], partly: ['R'] });
    expect(model.making.order('W-1')).toMatchObject({ product: 'DESK', quantity: '8', status: 'draft' });
  });

  it('EX-04-143 no bill any more, and a draft already', () => {
    expect(model.saveItem({ code: 'TABLE', unit: 'piece', decimals: 0 })).toEqual(OK);
    sold('N', [['TABLE', 10]]);
    // In the model a bill stops being active only when another version takes its place, so TABLE has none from the beginning.
    plan('W', 'TABLE', 4, { bill: null, materials: [{ item: 'BOARD', quantity: 1 }], for: { order: 'N', line: 1 } });
    expect(model.making.makeMissing('N', 'X')).toEqual({ ok: true, made: [], partly: ['W'], left: [{ line: 1, item: 'TABLE', warehouse: 'MAIN', why: 'no active bill' }] });
    expect(model.requestMissing('N', 'R')).toEqual({ ok: true, made: ['R'], partly: ['W'] });
    expect(model.request('R').lines).toMatchObject([{ item: 'TABLE', quantity: '6', for: { order: 'N', line: 1 } }]);
  });

  it('EX-04-144 drafts that cannot be posted as they are', () => {
    const byHand = (item: string, quantity: number) => ({ item, quantity, how: 'by hand' as const });
    const save = (id: string, kind: 'issue' | 'return', order: string, item: string, quantity: number, named?: number) =>
      expect(model.making.saveIssue({ id, kind, order, warehouse: 'MAIN', lines: [{ material: named, item, quantity }] })).toEqual(OK);
    holds([['LEG', 16]]);
    without('A', 'DESK', 1, [byHand('LEG', 10), byHand('LEG', 6)]);
    expect(model.making.proposeIssue('A', 'I')).toEqual({ ok: true, made: ['I-1'] });
    expect(model.making.postIssue('I-1')).toEqual(OK);
    expect(model.making.order('A').materials.map(({ used }) => used)).toEqual(['10', '6']);
    save('D', 'return', 'A', 'LEG', 12);
    expect(model.making.proposeReturn('A', 'B')).toEqual({ ok: true, made: ['B'] });
    expect(quantities('B')).toEqual(['10', '6']);
    expect(model.making.postIssue('D')).toEqual(refusedBy(110));
    expect(model.making.deleteIssue('B')).toEqual(OK);
    save('D', 'return', 'A', 'LEG', 6);
    expect(model.making.proposeReturn('A', 'B')).toEqual({ ok: true, made: ['B'] });
    expect(quantities('B')).toEqual(['4', '6']);

    expect(model.saveItem({ code: 'PLATE', unit: 'piece', decimals: 0 })).toEqual(OK);
    holds([['PLATE', 10]]);
    without('C', 'DESK', 1, [byHand('PLATE', 10)]);
    expect(held('PLATE', 'C')).toBe('10');
    save('E', 'issue', 'C', 'PLATE', 12, 1);
    expect(model.making.proposeIssue('C', 'J')).toEqual({ ok: true, made: [], drafts: ['E'] });
    expect(model.making.postIssue('E')).toEqual(refusedBy(6));
  });

  it('EX-04-106 making six, wanting ten', () => {
    setLevel('DESK', 8, 10);
    toMake('A', 6);
    expect(checked('DESK')).toMatchObject({ projected: '6', low: true, suggested: '4' });
    expect(model.making.makeLow(DESK_IN_MAIN, 'W')).toEqual({ ok: true, made: ['W-1'] });
    expect(made('W-1')).toMatchObject({ product: 'DESK', quantity: '4' });
    expect(model.making.delete('W-1')).toEqual(OK);
    expect(model.saveItem({ code: 'DESK', unit: 'piece', decimals: 0, supplier: 'MILL' })).toEqual(OK);
    expect(model.orderLow(DESK_IN_MAIN, 'P')).toEqual({ ok: true, made: ['P-1'] });
    expect(model.order('P-1')).toMatchObject({ partner: 'MILL', status: 'draft', lines: [{ item: 'DESK', quantity: '4', warehouse: 'MAIN' }] });
  });
});
