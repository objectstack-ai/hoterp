/** The worked examples of docs/stages/04/examples.md about reserving for a work order and making for somebody, part 4B, on the model. */
import { beforeEach, describe, expect, it } from 'vitest';
import { free, holds, issue, line, model, move, OK, onHand, refusedBy, reopen as reopenSales, sold, T } from './bench';
import { assemble, beginMaking, change, check, did, full, issueFor, material, plan, release, reopen, setMaterial, toMake, undo, without } from './making-bench';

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
