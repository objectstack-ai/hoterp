/** Every worked example of docs/stages/04/examples.md that names no part, on the model. The items, bill and full warehouse are those of `making-bench.ts`. */
import { beforeEach, describe, expect, it } from 'vitest';
import { countOf, holds, issue, model, move, OK, refusedBy, sold, T, using } from './bench';
import {
  assemble, ASSEMBLE, beginMaking, bringBack, change, check, CHECK, DESK_LINES, DESK_STEPS, did, each, full, issueFor, material, ok, plan, recipe,
  release, reopen, setMaterial, step, stock, toMake, undo, without,
} from './making-bench';
import type { Answer, BillLine } from './model';
import { allowedOutcomes, type Deed } from './orders';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';

beforeEach(() => beginMaking());

/** What may come out when these deeds are done at once, each by somebody else. The same function several times is one kind of deed. */
const race = <R>(prepare: () => void, deeds: ((person: number) => void)[], read: () => R) => {
  const kinds = new Map(deeds.map((deed) => [deed, ((on, person) => using(on, () => deed(person))) satisfies Deed]));
  const start = () => {
    beginMaking();
    prepare();
    return model;
  };
  return allowedOutcomes(start, deeds.map((deed) => kinds.get(deed)!), (on) => using(on, read));
};

describe('from issue to stock', () => {
  it('EX-04-01 the whole way', () => {
    holds([['TOP', 12], ['LEG', 50], ['SCREW', 200], ['GLUE', 2, 'L1']]);
    const received = model.ledger().length;
    const look = () => [...stock('DESK', 'TOP', 'LEG', 'SCREW', 'GLUE'), model.making.order('A').made, model.making.order('A').open];
    toMake('A', 10);
    expect(each('required', ['TOP', 'LEG', 'SCREW', 'GLUE'])).toEqual(['10', '40', '168', '0.5']);
    expect(look()).toEqual(['0', '12', '50', '200', '2', '0', '10']);
    expect(issueFor('A', [['GLUE', '0.5', 'L1']])).toEqual(OK);
    expect(look()).toEqual(['0', '12', '50', '200', '1.5', '0', '10']);
    expect(assemble(6)).toEqual(OK);
    expect(look()).toEqual(['0', '6', '26', '99', '1.5', '0', '10']);
    expect(assemble(4)).toEqual(OK);
    expect(look()).toEqual(['0', '2', '10', '32', '1.5', '0', '10']);
    expect(check(10)).toEqual(OK);
    expect(look()).toEqual(['10', '2', '10', '32', '1.5', '10', '0']);
    const rows = model.ledger().slice(received);
    expect(rows.map(({ item, quantity }) => [item, quantity])).toEqual([
      ['GLUE', '-0.5'], ['TOP', '-6'], ['LEG', '-24'], ['SCREW', '-101'], ['TOP', '-4'], ['LEG', '-16'], ['SCREW', '-67'], ['DESK', '10'],
    ]);
    expect([step(ASSEMBLE).planned, step(CHECK).planned]).toEqual([125, 30]);
    expect(model.making.finish('A')).toEqual(OK);
  });

  it('EX-04-02 finished in parts', () => {
    full();
    toMake('A', 10);
    assemble(10);
    const look = () => [...stock('DESK'), model.making.order('A').made, model.making.order('A').open, step(CHECK).ready];
    check(3);
    expect(look()).toEqual(['3', '3', '7', '7']);
    check(5);
    expect(look()).toEqual(['8', '8', '2', '2']);
  });

  it('EX-04-03 one operation is enough', () => {
    recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }]);
    holds([['BOARD', 20]]);
    toMake('A', 8, 'TOP');
    expect(model.making.order('A').operations).toMatchObject([{ number: 10, name: 'Make', reported: true }]);
    expect(did('A', 10, 8)).toEqual(OK);
    expect(stock('TOP', 'BOARD')).toEqual(['8', '4']);
  });

  it('EX-04-04 without a bill', () => {
    without('A', 'DESK', 2, [{ item: 'BOARD', quantity: 3, how: 'by hand' }, { item: 'LEG', quantity: 4 }]);
    expect(each('planned', ['BOARD', 'LEG'])).toEqual(['6', '8']);
    expect(each('required', ['BOARD', 'LEG'])).toEqual(['6', '8']);
    expect(each('how', ['BOARD', 'LEG'])).toEqual(['by hand', 'when reported']);
  });
});

describe('what is planned', () => {
  it('EX-04-05 waste and whole pieces', () => {
    toMake('A', 7);
    expect(each('required', ['SCREW', 'LEG', 'GLUE'])).toEqual(['118', '28', '0.35']);
  });

  it('EX-04-06 a bill that makes many', () => {
    recipe('LEG 1', 'LEG', [{ item: 'SCREW', quantity: 1, unit: 'box' }], { makes: 48 });
    recipe('TOP 1', 'TOP', [{ item: 'OIL', quantity: '1.25' }], { makes: 40 });
    toMake('A', 130, 'LEG');
    toMake('B', 7, 'TOP');
    expect([material('SCREW').required, material('OIL', 'B').required]).toEqual(['542', '0.219']);
  });

  it('EX-04-07 not one thousandth too much', () => {
    recipe('TOP 1', 'TOP', [{ item: 'OIL', quantity: '0.07' }]);
    toMake('A', 100, 'TOP');
    expect(material('OIL').required).toBe('7');
  });

  it('EX-04-08 a box that changes, and EX-04-74 an old version again', () => {
    recipe('LEG 1', 'LEG', [{ item: 'SCREW', quantity: 1, unit: 'box' }], { makes: 48 });
    model.saveUnit('SCREW', 'box', 250);
    toMake('A', 48, 'LEG');
    expect(material('SCREW').required).toBe('200');
    expect(model.making.newVersion('LEG 1', 'LEG 2')).toEqual(OK);
    expect(model.making.activate('LEG 2')).toEqual(OK);
    toMake('B', 48, 'LEG');
    expect(material('SCREW', 'B').required).toBe('250');
    expect(model.making.activate('LEG 1')).toEqual(OK);
    toMake('C', 48, 'LEG');
    expect(material('SCREW', 'C').required).toBe('200');
  });
});

/** Version 2 of the bill of DESK, with 5 LEG. */
const fifthLeg = () => {
  expect(model.making.newVersion('DESK 1', 'DESK 2')).toEqual(OK);
  const { lines, operations } = model.making.bill('DESK 2');
  const kept = lines.map(({ line, item, quantity, waste, how }) => ({ line, item, waste, how, quantity: item === 'LEG' ? 5 : quantity }));
  expect(model.making.saveBill({ id: 'DESK 2', item: 'DESK', makes: 1, lines: kept, operations: operations.map((one) => ({ ...one, workCenter: undefined })) })).toEqual(OK);
  expect(model.making.activate('DESK 2')).toEqual(OK);
};
const states = () => model.making.bills().map((id) => [id, model.making.bill(id).status]);

describe('bills', () => {
  it('EX-04-09 a new version', () => {
    toMake('A', 10);
    fifthLeg();
    toMake('B', 10);
    toMake('C', 10, 'DESK', { bill: 'DESK 1' });
    expect(states()).toEqual([['DESK 1', 'retired'], ['DESK 2', 'active']]);
    expect(model.making.bill('DESK 2').version).toBe(2);
    expect(['A', 'B', 'C'].map((id) => material('LEG', id).required)).toEqual(['40', '50', '40']);
  });

  it('EX-04-10 made from itself', () => {
    recipe('TOP 1', 'TOP', [{ item: 'PANEL', quantity: 1 }]);
    expect(model.making.saveBill({ id: 'PANEL 1', item: 'PANEL', makes: 1, lines: [{ item: 'TOP', quantity: 1 }] })).toEqual(OK);
    expect(model.making.activate('PANEL 1')).toEqual(refusedBy(102));
    expect(model.making.saveBill({ id: 'PANEL 2', item: 'PANEL', makes: 1, lines: [{ item: 'PANEL', quantity: 1 }] })).toEqual(refusedBy(101));
  });

  it('EX-04-11 five versions at once', () => {
    const versions = Array.from({ length: 5 }, (_, i) => `TOP ${i + 1}`);
    const outcomes = race(
      () => { for (const id of versions) ok(model.making.saveBill({ id, item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2 }] })); },
      versions.map((id) => () => ok(model.making.activate(id))),
      () => states().slice(1).map(([, status]) => status),
    );
    expect(outcomes).toHaveLength(5);
    for (const outcome of outcomes) expect([...outcome].sort()).toEqual(['active', 'retired', 'retired', 'retired', 'retired']);
  });

  it('EX-04-12 a batch is not guessed', () => {
    expect(model.making.saveBill({ id: 'DESK 2', item: 'DESK', makes: 1, lines: [{ item: 'GLUE', quantity: 1, how: 'when reported' }] })).toEqual(OK);
    expect(model.making.activate('DESK 2')).toEqual(refusedBy(102));
  });
});

describe('changing, finishing, cancelling', () => {
  beforeEach(() => full());

  it('EX-04-13 two more', () => {
    toMake('A', 10);
    assemble(6);
    expect(each('taken', ['LEG', 'SCREW'])).toEqual(['24', '101']);
    reopen('A');
    expect(change('A', () => ({ quantity: 12 }))).toEqual(OK);
    release('A');
    expect(each('required', ['LEG', 'SCREW'])).toEqual(['48', '202']);
    expect(assemble(6)).toEqual(OK);
    expect(each('taken', ['LEG', 'SCREW'])).toEqual(['48', '202']);
    expect(model.making.order('A').revision).toBe(2);
  });

  it('EX-04-14 fewer than were assembled', () => {
    toMake('A', 10);
    assemble(6);
    reopen('A');
    change('A', () => ({ quantity: 5 }));
    expect(model.making.release('A')).toEqual(refusedBy(115));
    change('A', () => ({ quantity: 6 }));
    release('A');
    expect([step(ASSEMBLE).leftToDo, step(CHECK).leftToDo]).toEqual(['0', '6']);
  });

  it('EX-04-15 nothing while it is reopened', () => {
    toMake('A', 10);
    assemble(6, 0, { id: 'first' });
    reopen('A');
    expect(assemble(1)).toEqual(refusedBy(107));
    expect(issueFor('A', [['GLUE', '0.1', 'L1']])).toEqual(refusedBy(107));
    expect(undo('first')).toEqual(refusedBy(107));
    release('A');
    expect(assemble(1)).toEqual(OK);
  });

  it('EX-04-16 seven will do', () => {
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    assemble(7);
    check(7);
    expect(model.making.finish('A')).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ made: '7', open: '0', finishedOn: T() });
    expect(material('LEG').stillNeeded).toBe('0');
    expect(check(1)).toEqual(refusedBy(107));
    reopen('A');
    release('A');
    expect([model.making.order('A').open, material('LEG').stillNeeded]).toEqual(['3', '12']);
  });

  it('EX-04-17 the glue was forgotten', () => {
    toMake('A', 10);
    assemble(10);
    check(10);
    expect(model.making.finish('A')).toMatchObject({ ok: false, rule: 108, unsettled: [{ item: 'GLUE' }] });
    expect(model.making.finish('A', { anyway: true })).toEqual(OK);
  });

  it('EX-04-18 cancel', () => {
    toMake('A', 10);
    assemble(1, 0, { id: 'first' });
    expect(model.making.cancel('A')).toEqual(refusedBy(108));
    expect(undo('first')).toEqual(OK);
    expect(model.making.cancel('A')).toEqual(OK);
    expect(stock('LEG')).toEqual(['1000']);
  });
});

describe('issuing and bringing back', () => {
  it('EX-04-19 what can be handed out', () => {
    model.saveBatch({ item: 'GLUE', number: 'L1', expires: T(5) });
    model.saveBatch({ item: 'GLUE', number: 'L2', expires: T(30) });
    holds([['GLUE', 2, 'L1'], ['GLUE', 2, 'L2'], ['GLUE', 3, 'L0']]);
    toMake('A', 100);
    expect(material('GLUE').required).toBe('5');
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'] });
    const lines = () => model.making.issue('I-1').lines.map(({ batch, quantity }) => [batch, quantity]);
    expect(lines()).toEqual([[undefined, '4']]);
    expect(model.making.fillBatches('I-1')).toEqual(OK);
    expect(lines()).toEqual([['L1', '2'], ['L2', '2']]);
    expect(model.making.postIssue('I-1')).toEqual(OK);
    expect(material('GLUE').stillNeeded).toBe('1');
    expect(model.making.proposeIssue('A', 'J')).toMatchObject({ made: [], missing: [{ item: 'GLUE', quantity: '1' }] });
  });

  it('EX-04-20 two people press Issue', () => {
    const answers: Answer[] = [];
    const press = (person: number) => void answers.push(model.making.proposeIssue('A', `I${person}`));
    const outcomes = race(() => {
      holds([['GLUE', 10, 'L1']]);
      toMake('A', 100);
    }, [press, press], () => model.making.issues().map((id) => model.making.issue(id).lines.map(({ quantity }) => quantity)));
    expect(outcomes).toEqual([[['5']]]);
    expect(answers).toEqual([{ ok: true, made: ['I0-1'] }, { ok: true, made: [], drafts: ['I0-1'] }]);
  });

  it('EX-04-21 a pail is more than needed', () => {
    holds([['GLUE', 10, 'L1']]);
    toMake('A', 10);
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'GLUE', quantity: 1, unit: 'pail', batch: 'L1' }] }));
    expect(model.making.postIssue('I')).toEqual(OK);
    expect(material('GLUE')).toMatchObject({ used: '2.5', stillNeeded: '0' });
    expect(bringBack('A', [['GLUE', '1.9', 'L1']])).toEqual(OK);
    expect(material('GLUE')).toMatchObject({ used: '0.6', moreThanPlanned: '0.1' });
    expect(stock('GLUE')).toEqual(['9.4']);
    expect(bringBack('A', [['GLUE', '0.7', 'L1']])).toEqual(refusedBy(113));
  });

  it('EX-04-22 the batch that was not used', () => {
    model.saveBatch({ item: 'GLUE', number: 'L2' });
    holds([['GLUE', 5, 'L1'], ['GLUE', 5, 'L2']]);
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    expect(bringBack('A', [['GLUE', '0.1', 'L2']])).toEqual(refusedBy(113));
  });

  it('EX-04-23 something nobody planned', () => {
    full();
    holds([['OIL', 5]]);
    toMake('A', 10);
    expect(issueFor('A', [['OIL', '0.2']])).toEqual(OK);
    expect(model.making.order('A').materials[4]).toMatchObject({ item: 'OIL', required: '0', issued: '0.2', how: 'by hand', warehouse: 'MAIN' });
    expect(stock('OIL')).toEqual(['4.8']);
  });

  it('EX-04-24 two broken legs', () => {
    full();
    toMake('A', 10);
    issueFor('A', [['LEG', 2]]);
    assemble(10);
    expect(material('LEG')).toMatchObject({ taken: '40', issued: '2', used: '42' });
    expect(stock('LEG')).toEqual(['958']);
    expect(bringBack('A', [['LEG', 1]])).toEqual(OK);
    expect(material('LEG')).toMatchObject({ used: '41', stillNeeded: '0' });
    expect(stock('LEG')).toEqual(['959']);
  });

  it('EX-04-25 not enough legs', () => {
    holds([['TOP', 10], ['LEG', 20], ['SCREW', 1000]]);
    plan('A', 'DESK', 10);
    expect(model.making.release('A')).toMatchObject({ ok: true, missing: [{ item: 'LEG', quantity: '20' }, { item: 'GLUE', quantity: '0.5' }] });
    expect(assemble(6)).toMatchObject({ ok: false, rule: 116, allows: '5', short: [{ item: 'LEG', asked: '24', onHand: '20' }] });
    expect(stock('LEG', 'TOP', 'SCREW')).toEqual(['20', '10', '1000']);
    expect(assemble(5)).toEqual(OK);
    expect(stock('LEG', 'TOP', 'SCREW')).toEqual(['0', '5', '916']);
  });

  /** EX-04-26: the legs came a day after the rest. */
  const legsLater = () => {
    holds([['TOP', 10], ['SCREW', 200]], { date: T(-3) });
    holds([['LEG', 40]], { date: T(-1) });
    toMake('A', 10);
  };
  it('EX-04-26 dated before the legs came', () => {
    legsLater();
    expect(assemble(10, 0, { date: T(-2) })).toEqual(refusedBy(116));
    expect(assemble(10, 0, { date: T(-1) })).toEqual(OK);
  });
  it('EX-04-102 the legs came a day later', () => {
    legsLater();
    expect(assemble(10, 0, { date: T(-2), anyway: true })).toEqual(OK);
    expect(each('taken', ['TOP', 'SCREW', 'LEG'])).toEqual(['10', '168', '0']);
    expect(material('LEG').owed).toBe('40');
    expect(assemble(0, 0, { minutes: 10 })).toEqual(OK);
    expect(material('LEG')).toMatchObject({ taken: '40', owed: '0' });
    expect(stock('LEG')).toEqual(['0']);
  });

  it('EX-04-27 old glue', () => {
    holds([['GLUE', 1, 'L0']]);
    toMake('A', 10);
    expect(issueFor('A', [['GLUE', '0.5', 'L0']])).toEqual(refusedBy(16));
  });
});

describe('reporting', () => {
  it('EX-04-28 no more than it was given', () => {
    full();
    toMake('A', 10);
    assemble(5);
    expect(check(6)).toEqual(refusedBy(115));
    expect(check(4, 1)).toEqual(OK);
    expect(check(1)).toEqual(refusedBy(115));
    expect(stock('DESK')).toEqual(['4']);
  });

  it('EX-04-29 scrap is made again', () => {
    full();
    toMake('A', 10);
    assemble(10);
    check(9, 1);
    expect([step(ASSEMBLE), step(CHECK)]).toMatchObject([{ leftToDo: '1', ready: '1' }, { leftToDo: '1', ready: '0' }]);
    expect(assemble(2)).toEqual(refusedBy(115));
    expect(assemble(1)).toEqual(OK);
    expect(check(1)).toEqual(OK);
    expect(stock('DESK')).toEqual(['10']);
    expect(each('taken', ['TOP', 'LEG', 'SCREW'])).toEqual(['11', '44', '185']);
  });

  it('EX-04-30 scrapped at once', () => {
    full();
    toMake('A', 10);
    assemble(5, 1);
    expect(each('taken', ['TOP', 'LEG', 'SCREW'])).toEqual(['6', '24', '101']);
    expect([step(CHECK).ready, step(ASSEMBLE).leftToDo]).toEqual(['5', '5']);
    expect(each('stillNeeded', ['TOP', 'LEG', 'SCREW'])).toEqual(['5', '20', '84']);
  });

  it('EX-04-31 a few more', () => {
    recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }], { mayExceed: 5 });
    holds([['BOARD', 100]]);
    toMake('A', 30, 'TOP');
    expect(did('A', 10, 32)).toEqual(refusedBy(115));
    expect(did('A', 10, 31)).toEqual(OK);
    expect([...stock('TOP', 'BOARD'), model.making.order('A').open]).toEqual(['31', '38', '0']);
  });

  it('EX-04-32 forty reports at once', () => {
    const outcomes = race(() => {
      recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }]);
      holds([['BOARD', 200]]);
      toMake('A', 50, 'TOP');
    }, Array(40).fill(() => void did('A', 10, 3)), () => {
      const posted = model.making.reports().filter((id) => model.making.reportOf(id).status === 'posted').length;
      return [posted, ...stock('TOP', 'BOARD'), model.making.order('A').open];
    });
    expect(outcomes).toEqual([[16, '48', '104', '2']]);
  });

  it('EX-04-33 two orders, the same materials', () => {
    holds([['LEG', 100], ['BOARD', 100]]);
    const goods = [{ item: 'LEG', quantity: 1 }, { item: 'BOARD', quantity: 1 }];
    for (let i = 0; i < 40; i++) without(`W${i}`, 'TOP', 3, i % 2 ? [...goods].reverse() : goods);
    // The orders are alike but for the order of their lines, which changes nothing here: one sequence stands for all.
    const answers = Array.from({ length: 40 }, (_, i) => did(`W${i}`, 10, 3));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(33);
    expect(stock('TOP', 'LEG', 'BOARD')).toEqual(['99', '1', '1']);
  });

  it('EX-04-34 steps nobody reports', () => {
    recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }], { operations: [{ number: 10, name: 'Read the drawing' }, { number: 20, name: 'Saw' }] });
    holds([['BOARD', 10]]);
    toMake('A', 5, 'TOP');
    expect(did('A', 10, 5)).toEqual(refusedBy(114));
    expect(did('A', 20, 5)).toEqual(OK);
    expect(stock('TOP', 'BOARD')).toEqual(['5', '0']);
  });

  it('EX-04-35 oil comes last', () => {
    expect(model.making.saveBill({ id: 'DESK 2', item: 'DESK', makes: 1, lines: [...DESK_LINES, { item: 'OIL', quantity: '0.1', operation: CHECK }], operations: DESK_STEPS })).toEqual(OK);
    expect(model.making.activate('DESK 2')).toEqual(OK);
    full();
    holds([['OIL', 5]]);
    toMake('A', 10);
    assemble(10);
    expect(stock('OIL')).toEqual(['5']);
    check(4, 1);
    expect([material('OIL').taken, ...stock('OIL')]).toEqual(['0.5', '4.5']);
  });

  it('EX-04-36 the clock', () => {
    let clock = Date.parse(`${T()}T07:00:00Z`);
    beginMaking(() => clock);
    full();
    toMake('A', 10);
    const at = (time: string) => (clock = Date.parse(`${T()}T${time}Z`));
    const work = { order: 'A', operation: ASSEMBLE };
    at('08:00:00');
    expect(model.making.start('A', ASSEMBLE, 'Ann', 'ann')).toEqual({ ok: true, made: ['ann'] });
    expect(model.making.start('A', ASSEMBLE, 'Cid', 'cid')).toEqual({ ok: true, made: ['cid'] });
    at('09:34:40');
    expect(model.making.report({ ...work, good: 5 }, 'Ann', 'unused')).toEqual({ ok: true, made: ['ann'] });
    expect(model.making.reportOf('ann')).toMatchObject({ status: 'posted', minutes: 95, date: T() });
    expect(model.making.report({ ...work, good: 2, minutes: 40 }, 'Ben', 'ben')).toMatchObject(OK);
    at('21:00:00');
    expect(model.making.report({ ...work, good: 1 }, 'Cid', 'unused')).toEqual(refusedBy(119));
    expect(model.making.reportOf('cid')).toMatchObject({ status: 'draft', good: '0' });
    expect(model.making.report({ ...work, minutes: 30 }, 'Dee', 'dee')).toMatchObject(OK);
    expect(model.making.report(work, 'Eve', 'eve')).toEqual(refusedBy(114));
    expect(model.making.reports()).not.toContain('eve');
    expect(step(ASSEMBLE)).toMatchObject({ good: '7', minutesReported: 165 });
  });

  it('EX-04-37 scrap needs a reason', () => {
    full();
    toMake('A', 10);
    expect(assemble(3, 1, { reason: undefined })).toEqual(refusedBy(114));
  });
});

describe('batches of what we make', () => {
  const paint = () => {
    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: 60 }], { makes: 100 });
    holds([['OIL', 100]], { date: T(-1) });
  };
  const batchesOfPaint = () => model.balances().filter(({ item }) => item === 'PAINT').map(({ batch, onHand }) => [batch, onHand]);

  it('EX-04-38 a batch of paint', () => {
    paint();
    toMake('A', 100, 'PAINT', { number: 12 });
    expect(did('A', 10, 40, 0, { date: T(-1) })).toEqual(OK);
    expect(did('A', 10, 60)).toEqual(OK);
    expect(batchesOfPaint()).toEqual([['000012', '100']]);
    expect(model.making.batch('PAINT', '000012')).toMatchObject({ made: T(-1), expires: T(89) });
    expect(stock('OIL')).toEqual(['40']);
  });

  it('EX-04-39 two batches from one order', () => {
    paint();
    toMake('A', 100, 'PAINT');
    did('A', 10, 40, 0, { date: T(-1) });
    did('A', 10, 60, 0, { batch: 'P-7' });
    expect(batchesOfPaint()).toEqual([['000001', '40'], ['P-7', '60']]);
    expect(model.making.batch('PAINT', 'P-7')).toMatchObject({ made: T(), expires: T(90) });
  });

  it('EX-04-40 ten first reports at once', () => {
    const outcomes = race(() => {
      paint();
      toMake('A', 100, 'PAINT');
    }, Array(10).fill(() => expect(did('A', 10, 3)).toEqual(OK)), batchesOfPaint);
    expect(outcomes).toEqual([[['000001', '30']]]);
  });

  /** EX-04-41 up to the sales. */
  const glueTrail = () => {
    model.saveBatch({ item: 'GLUE', number: 'L2' });
    holds([['GLUE', 10, 'L1'], ['GLUE', 10, 'L2'], ['BOARD', 100], ['LEG', 100]], { id: 'receipt' });
    const parts = [{ item: 'BOARD', quantity: 1, how: 'by hand' as const }, { item: 'GLUE', quantity: '0.1' }];
    without('1', 'PANEL', 10, parts);
    ok(issueFor('1', [['BOARD', 10], ['GLUE', 1, 'L1']]));
    ok(did('1', 10, 10, 0, { batch: 'A' }));
    without('2', 'PANEL', 10, parts);
    ok(issueFor('2', [['BOARD', 10], ['GLUE', '0.4', 'L1'], ['GLUE', '0.6', 'L2']]));
    ok(did('2', 10, 10, 0, { batch: 'B' }));
    without('3', 'DESK', 4, [{ item: 'PANEL', quantity: 2 }, { item: 'LEG', quantity: 4, how: 'by hand' }]);
    ok(issueFor('3', [['PANEL', 5, 'A'], ['PANEL', 3, 'B'], ['LEG', 16]]));
    ok(did('3', 10, 4));
    expect(move('issue', [['DESK', 3]], { id: 'NORTH' })).toEqual(OK);
    expect(move('issue', [['PANEL', 1, 'B']], { id: 'SOUTH' })).toEqual(OK);
  };
  const of = (item: string, batch: string | null, quantity: string) => ({ item, batch, quantity });
  const orderOne = { level: 1, order: '1', used: [of('GLUE', 'L1', '1')], made: [of('PANEL', 'A', '10')] };
  const toSouth = { document: 'SOUTH', reason: 'sale', date: T(), item: 'PANEL', batch: 'B', quantity: '1' };

  it('EX-04-41 where did the glue go', () => {
    glueTrail();
    expect(model.making.whereDidItGo('GLUE', 'L1')).toEqual({
      orders: [
        orderOne,
        { level: 1, order: '2', used: [of('GLUE', 'L1', '0.4')], made: [of('PANEL', 'B', '10')] },
        { level: 2, order: '3', used: [of('PANEL', 'A', '5'), of('PANEL', 'B', '3')], made: [of('DESK', null, '4')] },
      ],
      movements: [toSouth],
    });
    expect(model.making.whereDidItGo('GLUE', 'L2')).toEqual({
      orders: [
        { level: 1, order: '2', used: [of('GLUE', 'L2', '0.6')], made: [of('PANEL', 'B', '10')] },
        { level: 2, order: '3', used: [of('PANEL', 'B', '3')], made: [of('DESK', null, '4')] },
      ],
      movements: [toSouth],
    });
  });

  it('EX-04-42 what is in this panel', () => {
    glueTrail();
    const { orders, movements } = model.making.whatIsInIt('PANEL', 'B');
    expect(orders).toEqual([{
      level: 1, order: '2', used: [of('BOARD', null, '10'), of('GLUE', 'L1', '0.4'), of('GLUE', 'L2', '0.6')], made: [of('PANEL', 'B', '10')],
    }]);
    expect(movements.map(({ document, batch, quantity }) => [document, batch, quantity])).toEqual([['receipt', 'L1', '10'], ['receipt', 'L2', '10']]);
  });

  it('EX-04-43 glue that came back', () => {
    glueTrail();
    expect(bringBack('2', [['GLUE', '0.4', 'L1']])).toEqual(OK);
    expect(model.making.whereDidItGo('GLUE', 'L1')).toEqual({
      orders: [orderOne, { level: 2, order: '3', used: [of('PANEL', 'A', '5')], made: [of('DESK', null, '4')] }], movements: [],
    });
  });

  it('EX-04-80 one batch from two orders', () => {
    paint();
    toMake('A', 40, 'PAINT');
    toMake('B', 10, 'PAINT');
    did('A', 10, 40, 0, { date: T(-1) });
    did('B', 10, 10, 0, { batch: '000001' });
    expect(batchesOfPaint()).toEqual([['000001', '50']]);
    expect(model.making.batch('PAINT', '000001')).toMatchObject({ made: T(-1), expires: T(89) });
    expect(model.making.whatIsInIt('PAINT', '000001').orders.map(({ order, used }) => [order, used])).toEqual([['A', [of('OIL', null, '24')]], ['B', [of('OIL', null, '6')]]]);
  });

  it.each([false, true])('EX-04-81 a date mistyped; the refused report left an empty batch: %s', (left) => {
    paint();
    toMake('A', 100, 'PAINT');
    expect(did('A', 10, 40, 0, { date: T(-100) })).toEqual(refusedBy(116));
    if (left) model.saveBatch({ item: 'PAINT', number: '000001', made: T(-100), expires: T(-10) });
    ok(did('A', 10, 40));
    expect(model.making.batch('PAINT', '000001')).toMatchObject({ made: T(), expires: T(90) });
    expect(stock('PAINT', 'OIL')).toEqual(['40', '76']);
  });

  it('EX-04-87 repainted', () => {
    model.saveBatch({ item: 'PAINT', number: 'X' });
    holds([['PAINT', 10, 'X']]);
    without('A', 'PAINT', 10, [{ item: 'PAINT', quantity: 1 }]);
    issueFor('A', [['PAINT', 10, 'X']]);
    did('A', 10, 10, 0, { batch: 'X' });
    expect(model.making.whereDidItGo('PAINT', 'X')).toEqual({ orders: [{ level: 1, order: 'A', used: [of('PAINT', 'X', '10')], made: [of('PAINT', 'X', '10')] }], movements: [] });
  });
});

describe('reversing', () => {
  beforeEach(() => full());

  it('EX-04-44 the wrong order round', () => {
    toMake('A', 10);
    assemble(6);
    assemble(4, 0, { id: 'second' });
    check(10, 0, { id: 'check' });
    expect(undo('second')).toEqual(refusedBy(115));
    expect(undo('check')).toEqual(OK);
    expect(undo('second')).toEqual(OK);
    expect(stock('DESK', 'LEG', 'SCREW', 'TOP')).toEqual(['0', '976', '899', '994']);
    expect([step(ASSEMBLE).good, step(CHECK).good, model.making.order('A').open]).toEqual(['6', '0', '10']);
  });

  const screwsOf = (id: string) => model.ledger().find((row) => row.document === id && row.item === 'SCREW')?.quantity.slice(1);
  /** EX-04-45 up to the reversal. */
  const threeAndBack = () => {
    toMake('A', 10);
    assemble(3, 0, { id: 'one' });
    assemble(3, 0, { id: 'two' });
    assemble(4, 0, { id: 'three' });
    expect(['one', 'two', 'three'].map(screwsOf)).toEqual(['51', '50', '67']);
    expect(undo('one')).toEqual(OK);
    expect(material('SCREW').taken).toBe('117');
  };
  it('EX-04-45 the rounding evens out', () => {
    threeAndBack();
    assemble(1, 0, { id: 'four' });
    assemble(2, 0, { id: 'five' });
    expect(['four', 'five'].map(screwsOf)).toEqual(['18', '33']);
    expect(material('SCREW').taken).toBe('168');
  });
  it('EX-04-72 only minutes, after a reversal', () => {
    threeAndBack();
    expect(material('SCREW').owed).toBe('1');
    expect(assemble(0, 0, { id: 'minutes', minutes: 30 })).toEqual(OK);
    assemble(1, 0, { id: 'four' });
    assemble(2, 0, { id: 'five' });
    expect(['minutes', 'four', 'five'].map(screwsOf)).toEqual(['1', '17', '33']);
    expect(material('SCREW').taken).toBe('168');
  });

  it('EX-04-46 already sold', () => {
    toMake('A', 10);
    assemble(10);
    check(10, 0, { id: 'check' });
    issue([['DESK', 5]]);
    expect(undo('check')).toEqual(refusedBy(6));
    expect(stock('DESK')).toEqual(['5']);
  });

  it('EX-04-47 the glue has come back', () => {
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']], { id: 'out' });
    bringBack('A', [['GLUE', '0.2', 'L1']], { id: 'back' });
    expect(undo('out')).toEqual(refusedBy(113));
    expect(undo('back')).toEqual(OK);
    expect(undo('out')).toEqual(OK);
    expect(stock('GLUE')).toEqual(['100']);
  });

  it('EX-04-48 a count and a reversed report', () => {
    toMake('A', 10);
    toMake('B', 10);
    const count = (between: () => Answer) => {
      model.startCount({ id: 'C', warehouse: 'MAIN' });
      model.enter('C', 'LEG', null, 960);
      expect(between()).toEqual(expect.objectContaining(OK));
      return model.postCount('C');
    };
    assemble(10, 0, { id: 'report' });
    expect(count(() => undo('report', ['production']))).toMatchObject({ ok: false, rule: 22, again: [{ item: 'LEG' }] });
    beginMaking();
    full();
    toMake('A', 10);
    toMake('B', 10);
    assemble(10);
    expect(count(() => did('B', ASSEMBLE, 1))).toEqual(OK);
    expect(stock('LEG')).toEqual(['956']);
  });

  it('EX-04-49 reopen and report at the same moment', () => {
    const outcomes = race(() => {
      full();
      toMake('A', 3);
    }, [() => void reopen('A'), () => void assemble(3)], () => [model.making.order('A').status, step(ASSEMBLE).good]);
    expect([...outcomes].sort()).toEqual([['draft', '0'], ['draft', '3']]);
  });

  it('EX-04-50 reversed while the next one reports', () => {
    const outcomes = race(() => {
      full();
      toMake('A', 5);
      assemble(5, 0, { id: 'first' });
    }, [() => void undo('first'), () => void check(5)], () => [step(ASSEMBLE).good, step(CHECK).good]);
    expect([...outcomes].sort()).toEqual([['0', '0'], ['5', '5']]);
  });

  it('EX-04-77 the scrap that was none, and EX-04-103 released again without a change', () => {
    toMake('A', 10);
    assemble(10);
    check(9, 1, { id: 'scrap' });
    assemble(1);
    expect(undo('scrap')).toEqual(OK);

    reopen('A');
    release('A');
    expect(check(11)).toEqual(refusedBy(115));
    expect(check(10, 0, { id: 'ten' })).toEqual(OK);
    expect(stock('DESK')).toEqual(['10']);
    expect(step(CHECK)).toMatchObject({ ready: '1', leftToDo: '0' });

    expect(undo('ten')).toEqual(OK);
    reopen('A');
    change('A', () => ({ quantity: 9 }));
    expect(model.making.release('A')).toEqual(refusedBy(115));
  });

  it('EX-04-89 return before reverse', () => {
    toMake('A', 10);
    assemble(10, 0, { id: 'report' });
    bringBack('A', [['LEG', 5]], { id: 'back' });
    expect(undo('report')).toEqual(refusedBy(113));
    expect(undo('back')).toEqual(OK);
    expect(undo('report')).toEqual(OK);
    expect(stock('LEG')).toEqual(['1000']);
  });
});

describe('rework and limits', () => {
  it('EX-04-51 painted again', () => {
    holds([['DESK', 3], ['OIL', 5]]);
    without('A', 'DESK', 2, [{ item: 'DESK', quantity: 1, how: 'by hand' }, { item: 'OIL', quantity: '0.2' }]);
    issueFor('A', [['DESK', 2]]);
    did('A', 10, 2);
    expect(stock('DESK', 'OIL')).toEqual(['3', '4.6']);
    plan('B', 'DESK', 2, { bill: null, materials: [{ item: 'DESK', quantity: 1 }] });
    expect(model.making.release('B')).toEqual(refusedBy(106));
  });

  it('EX-04-52 two hundred materials', () => {
    const legs = (count: number) => Array.from({ length: count }, () => ({ item: 'LEG', quantity: 1 }));
    without('A', 'DESK', 1, legs(200));
    plan('B', 'DESK', 1, { bill: null, materials: legs(201) });
    expect(model.making.release('B')).toEqual(refusedBy(106));
  });
});

describe('who may do what', () => {
  it('EX-04-66 the role table', () => {
    full();
    model.making.saveWorkCenter({ code: 'SAW', hourlyRate: 36 });
    toMake('A', 10);
    toMake('B', 1);
    const [floor, fetch, production, clerk, manager]: PermissionSet[][] = [['shop floor'], ['fetches materials'], ['production'], ['clerk'], ['manager']];

    expect(may(['employee'], 'read a work order')).toBe(false);
    expect([may(floor, 'read a work order'), may(floor, 'read a bill')]).toEqual([true, false]);
    expect(did('A', ASSEMBLE, 2, 0, { id: 'report' }, floor)).toEqual(OK);
    expect(undo('report', floor)).toEqual(refusedBy('role'));
    plan('C', 'DESK', 1);
    expect(model.making.release('C', floor)).toEqual(refusedBy('role'));
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'GLUE', quantity: '0.5', batch: 'L1' }] }, fetch));
    expect(model.making.postIssue('I', floor)).toEqual(refusedBy('role'));
    expect(model.making.workCenter('SAW', floor)).toEqual({ code: 'SAW' });
    expect(model.making.workCenter('SAW', ['sees costs']).hourlyRate).toBe(36);
    expect(model.making.start('A', ASSEMBLE, 'Ann', 'S', floor)).toMatchObject(OK);
    expect(model.making.stop('A', ASSEMBLE, 'Ann', { by: floor })).toEqual(OK);
    expect(model.making.deleteReport('report', floor)).toEqual(refusedBy(8));

    expect(model.making.postIssue('I', fetch)).toEqual(OK);
    expect(bringBack('A', [['GLUE', '0.5', 'L1']], { id: 'back' }, fetch)).toEqual(OK);
    expect(may(fetch, 'post a movement')).toBe(false);
    expect(undo('I', fetch)).toEqual(refusedBy('role'));

    expect(model.making.save({ id: 'P', product: 'DESK', quantity: 1, from: 'MAIN', to: 'MAIN' }, production)).toEqual(OK);
    expect(model.making.release('P', production)).toMatchObject(OK);
    expect(undo('report', production)).toEqual(OK);
    ok(model.making.saveIssue({ id: 'J', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'GLUE', quantity: '0.5', batch: 'L1' }] }, production));
    expect(model.making.postIssue('J', production)).toEqual(refusedBy('role'));

    expect(model.making.postIssue('J', clerk)).toEqual(OK);
    expect(undo('J', clerk)).toEqual(refusedBy('role'));
    expect(model.making.activate('DESK 1', clerk)).toEqual(refusedBy('role'));
    expect(undo('J', manager)).toEqual(OK);
    ok(model.making.saveReport({ id: 'R', order: 'A', operation: ASSEMBLE, good: 1 }));
    expect(model.making.postReport('R', manager)).toEqual(refusedBy('role'));
    expect(may(ADMINISTRATOR, "set a work order's made or good quantity")).toBe(false);
    expect(stock('LEG', 'GLUE')).toEqual(['1000', '100']);
  });

  it('EX-04-110 old glue, dated back', () => {
    holds([['GLUE', 1, 'L0']], { date: T(-3) });
    toMake('A', 10);
    ok(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', date: T(-2), lines: [{ item: 'GLUE', quantity: '0.5', batch: 'L0' }] }));
    expect(model.making.postIssue('I', ['fetches materials'])).toEqual(refusedBy('role'));
    expect(model.making.postIssue('I', ['clerk'])).toEqual(refusedBy('role'));
    expect(model.making.postIssue('I', ['manager'])).toEqual(OK);
    expect(model.onHand('GLUE', 'MAIN', 'L0')).toBe('0.5');
  });
});

describe('more cases', () => {
  it('EX-04-67 the last operation stays', () => {
    full();
    toMake('A', 10);
    assemble(10);
    check(4);
    reopen('A');
    expect(change('A', ({ operations }) => ({ operations: [...operations, { number: 30, name: 'Pack' }] }))).toEqual(refusedBy(107));
    expect(stock('DESK')).toEqual(['4']);

    beginMaking();
    full();
    toMake('A', 10);
    assemble(10);
    reopen('A');
    expect(change('A', ({ operations }) => ({ operations: operations.slice(0, 1) }))).toEqual(refusedBy(107));
    expect(stock('DESK')).toEqual(['0']);
  });

  it('EX-04-68 how a material is taken', () => {
    full();
    plan('B', 'DESK', 10);
    setMaterial('B', 'GLUE', { how: 'when reported' });
    expect(model.making.release('B')).toEqual(refusedBy(106));
    toMake('A', 10);
    assemble(6);
    reopen('A');
    expect(setMaterial('A', 'LEG', { how: 'by hand' })).toEqual(refusedBy(107));
  });

  it('EX-04-69 a line that documents name', () => {
    full();
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    bringBack('A', [['GLUE', '0.5', 'L1']]);
    reopen('A');
    expect(change('A', ({ materials }) => ({ materials: materials.filter(({ item }) => item !== 'GLUE') }))).toEqual(refusedBy(107));
    toMake('B', 10);
    model.making.start('B', ASSEMBLE, 'Ann', 'S');
    reopen('B');
    expect(change('B', ({ operations }) => ({ operations: operations.slice(1) }))).toEqual(refusedBy(107));
  });

  /** EX-04-70, to its end. */
  const reportAnyway = () => {
    holds([['TOP', 10], ['LEG', 20], ['SCREW', 1000]]);
    toMake('A', 10);
    expect(assemble(6, 0, { id: 'first', anyway: true })).toEqual(OK);
    expect(stock('TOP', 'SCREW', 'LEG')).toEqual(['4', '899', '0']);
    expect(material('LEG')).toMatchObject({ taken: '20', owed: '4' });
    holds([['LEG', 40]]);
    expect(assemble(4)).toEqual(OK);
  };
  const owed = () => each('owed', ['TOP', 'LEG', 'SCREW', 'GLUE']);
  it('EX-04-70 report anyway', () => {
    reportAnyway();
    expect(stock('TOP', 'LEG', 'SCREW')).toEqual(['0', '20', '832']);
    expect(owed()).toEqual(['0', '0', '0', '0']);
  });
  it('EX-04-101 more came back than was needed', () => {
    reportAnyway();
    expect(undo('first')).toEqual(OK);
    expect(stock('LEG')).toEqual(['40']);
    expect(material('LEG')).toMatchObject({ taken: '20', beyond: '4', moreThanPlanned: '4' });
    expect(material('SCREW')).toMatchObject({ taken: '67', owed: '1' });
    expect(assemble(6, 0, { id: 'again' })).toEqual(OK);
    expect(model.making.reportOf('again')).toMatchObject({ takes: [{ quantity: '6' }, { quantity: '20' }, { quantity: '101' }] });
    expect(stock('TOP', 'LEG', 'SCREW')).toEqual(['0', '20', '832']);
    expect(owed()).toEqual(['0', '0', '0', '0']);
  });

  it('EX-04-71 owed at the end', () => {
    full({ LEG: 36 });
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    assemble(10, 0, { anyway: true });
    check(10);
    expect(model.making.finish('A')).toMatchObject({ ok: false, rule: 108, unsettled: [{ item: 'LEG', owed: '4', operation: ASSEMBLE }] });
    holds([['LEG', 3]]);
    expect(assemble(0, 0, { minutes: 15 })).toEqual(OK);
    expect(material('LEG').owed).toBe('1');
    expect(model.making.finish('A')).toEqual(refusedBy(108));
    expect(model.making.finish('A', { anyway: true })).toEqual(OK);
    expect(material('LEG')).toMatchObject({ owed: '0', used: '39' });
    expect(stock('LEG')).toEqual(['0']);
  });

  it('EX-04-73 a fifth leg', () => {
    full();
    toMake('A', 10);
    assemble(6);
    reopen('A');
    expect(setMaterial('A', 'LEG', { quantity: 5 })).toEqual(OK);
    release('A');
    expect(material('LEG')).toMatchObject({ required: '50', owed: '6' });
    expect(assemble(1)).toEqual(OK);
    expect(material('LEG').taken).toBe('35');
  });

  it('EX-04-75 glue on two lines', () => {
    holds([['GLUE', 10, 'L1']]);
    without('A', 'DESK', 10, [{ item: 'GLUE', quantity: '0.03' }, { item: 'GLUE', quantity: '0.02' }]);
    const unnamed = (kind: 'issue' | 'return', quantity: string) => {
      const id = `${kind} of ${quantity}, ${model.making.issues().length}`;
      ok(model.making.saveIssue({ id, kind, order: 'A', warehouse: 'MAIN', lines: [{ item: 'GLUE', quantity, batch: 'L1' }] }));
      expect(model.making.postIssue(id)).toEqual(OK);
      return model.making.issue(id).lines[0].material;
    };
    expect(['0.4', '0.1', '0.3', '0.1'].map((quantity) => unnamed('issue', quantity))).toEqual([1, 2, 2, 1]);
    expect(model.making.order('A').materials.map(({ issued }) => issued)).toEqual(['0.5', '0.4']);
    expect(unnamed('return', '0.45')).toBe(1);
  });

  it('EX-04-76 three operations', () => {
    expect(model.making.saveBill({ id: 'DESK 2', item: 'DESK', makes: 1, lines: DESK_LINES, operations: [...DESK_STEPS, { number: 5, name: 'Cut', reported: true }] })).toEqual(OK);
    expect(model.making.activate('DESK 2')).toEqual(OK);
    full();
    toMake('A', 10);
    ok(did('A', 5, 10));
    ok(assemble(9, 1));
    expect(model.making.order('A').operations.map(({ leftToDo, ready }) => [leftToDo, ready])).toEqual([['1', '1'], ['1', '0'], ['10', '9']]);
    expect(did('A', 5, 2)).toEqual(refusedBy(115));
    expect([did('A', 5, 1), assemble(1), check(10)]).toEqual([OK, OK, OK]);
    expect([...stock('DESK'), material('LEG').used]).toEqual(['10', '44']);
  });

  it('EX-04-78 two orders want the same glue', () => {
    holds([['GLUE', 6, 'L1']]);
    toMake('A', 100);
    toMake('B', 100);
    const quantities = (id: string) => model.making.issue(id).lines.map(({ quantity }) => quantity);
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ made: ['I-1'] });
    expect(model.making.proposeIssue('B', 'J')).toMatchObject({ made: ['J-1'] });
    expect([quantities('I-1'), quantities('J-1')]).toEqual([['5'], ['1']]);
    model.making.fillBatches('I-1');
    expect(model.making.postIssue('I-1')).toEqual(OK);
    expect(model.making.proposeIssue('B', 'K')).toMatchObject({ made: [], missing: [{ item: 'GLUE', quantity: '4' }], drafts: ['J-1'] });
  });

  it('EX-04-79 half a minute', () => {
    let clock = Date.parse(`${T()}T08:00:00Z`);
    beginMaking(() => clock);
    full();
    toMake('A', 10);
    for (const [person, seconds, minutes] of [['Ann', 629, 10], ['Ben', 630, 11]] as const) {
      ok(model.making.start('A', ASSEMBLE, person, person));
      clock += seconds * 1000;
      ok(model.making.report({ order: 'A', operation: ASSEMBLE, good: 1 }, person, 'unused'));
      expect(model.making.reportOf(person).minutes).toBe(minutes);
    }
    expect(model.making.start('A', ASSEMBLE, 'Cid', 'one')).toEqual({ ok: true, made: ['one'] });
    expect(model.making.start('A', ASSEMBLE, 'Cid', 'two')).toEqual({ ok: true, made: [], drafts: ['one'] });
    expect(model.making.reports()).toEqual(['Ann', 'Ben', 'one']);
    expect(model.making.stop('A', ASSEMBLE, 'Cid')).toEqual(OK);
    expect(model.making.reports()).toEqual(['Ann', 'Ben']);
  });

  it('EX-04-82 loading the bill again', () => {
    plan('A', 'DESK', 10);
    change('A', ({ materials }) => ({ materials: [...materials.filter(({ item }) => item !== 'SCREW'), { item: 'OIL', quantity: '0.1' }] }));
    fifthLeg();
    const planned = () => model.making.order('A').materials.map(({ item, planned: quantity }) => [item, quantity]);
    expect(model.making.loadBill('A')).toEqual(OK);
    expect(planned()).toEqual([['TOP', '10'], ['LEG', '40'], ['SCREW', '168'], ['GLUE', '0.5']]);
    expect(change('A', () => ({ bill: 'DESK 2' }))).toEqual(OK);
    expect(material('LEG').planned).toBe('40');
    expect(model.making.loadBill('A')).toEqual(OK);
    expect(material('LEG').planned).toBe('50');
    release('A');
    reopen('A');
    expect(model.making.loadBill('A')).toEqual(refusedBy(104));
  });

  it('EX-04-83 finished without a question', () => {
    full();
    holds([['OIL', 5]]);
    toMake('A', 10);
    expect(model.making.finish('A')).toEqual(OK);
    beginMaking();
    full();
    holds([['OIL', 5]]);
    toMake('A', 10);
    issueFor('A', [['OIL', '0.2']], { id: 'oil' });
    expect(undo('oil')).toEqual(OK);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    assemble(10);
    check(10);
    expect(model.making.finish('A')).toEqual(OK);
  });

  it('EX-04-84 another day', () => {
    full();
    toMake('A', 10, 'DESK', { start: T(), due: T(5) });
    assemble(4);
    expect(model.making.changeDates('A', { due: T(9) })).toEqual(OK);
    expect(model.making.changeDates('A', { due: T(-1) })).toEqual(refusedBy(107));
    expect(assemble(6)).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ due: T(9), start: T(), revision: 1 });
  });

  it('EX-04-85 made inactive meanwhile', () => {
    full();
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    const switchOff = (code: string) => expect(model.saveItem({ ...model.item(code), active: false })).toEqual(OK);
    switchOff('DESK');
    switchOff('GLUE');
    expect([assemble(10), check(10), bringBack('A', [['GLUE', '0.1', 'L1']])]).toEqual([OK, OK, OK]);

    beginMaking();
    toMake('A', 10);
    switchOff('GLUE');
    reopen('A');
    release('A');
    plan('B', 'DESK', 10);
    expect(model.making.release('B')).toMatchObject({ ok: false, rule: 106, says: 'GLUE is inactive' });
  });

  it('EX-04-86 what Release refuses', () => {
    model.making.saveWorkCenter({ code: 'SAW', active: false });
    plan('A', 'DESK', 1, { start: T(), due: T(-1) });
    plan('B', 'DESK', 1, { bill: null, operations: [{ number: 10, workCenter: 'SAW' }] });
    plan('C', 'DESK', 1, { bill: null, materials: [{ item: 'LEG', quantity: 1, operation: 10 }], operations: [{ number: 10 }, { number: 20 }] });
    plan('D', 'DESK', '2.5');
    plan('E', 'DESK', 1, { bill: null, materials: [{ item: 'ASSEMBLY', quantity: 1 }] });
    const says = ['A', 'B', 'C', 'D', 'E'].map((id) => model.making.release(id));
    for (const answer of says) expect(answer).toEqual(refusedBy(106));
    expect(says.map((answer) => (answer.ok ? '' : answer.says))).toEqual([
      expect.stringContaining('Due'), 'Work center SAW is inactive', 'The operation of LEG is not a reported one', 'Not a quantity of DESK: 2.5', 'ASSEMBLY is a service',
    ]);
  });

  it('EX-04-88 parts of a box', () => {
    const boxes = (quantity: string, makes: string | number = 1) =>
      model.making.saveBill({ id: 'DESK 2', item: 'DESK', makes, lines: [{ item: 'SCREW', quantity, unit: 'box' }] });
    expect(boxes('0.335')).toEqual(OK);
    expect(model.making.activate('DESK 2')).toEqual(OK);
    expect(model.making.bill('DESK 2').lines[0].baseQuantity).toBe('67');
    model.making.newVersion('DESK 2', 'DESK 3');
    beginMaking();
    expect(boxes('0.3333')).toEqual(refusedBy(2));
    expect(boxes('0.001')).toEqual(refusedBy(2));
    expect(boxes('1', '0.5')).toEqual(refusedBy(101));
  });

  it('EX-04-90 a closed month', () => {
    toMake('A', 10);
    model.close(T(-5));
    expect(assemble(0, 0, { minutes: 30, date: T(-6) })).toEqual(refusedBy(13));
    expect(assemble(0, 0, { minutes: 30, date: T(1) })).toEqual(refusedBy(12));
  });

  it("EX-04-91 a customer's legs", () => {
    full({ LEG: 50 });
    sold('N', [['LEG', 45]]);
    plan('A', 'DESK', 10);
    expect(model.making.release('A')).toMatchObject({ missing: [{ item: 'LEG', quantity: '35' }] });
    expect(assemble(2)).toMatchObject({ ok: false, rule: 116, allows: '1', short: [{ item: 'LEG', onHand: '5' }] });
    expect(assemble(1)).toEqual(OK);
    expect([...stock('LEG'), model.available('LEG', 'MAIN').reserved, model.available('LEG', 'MAIN').free]).toEqual(['46', '45', '1']);
  });

  it('EX-04-100 two lines of one item', () => {
    holds([['LEG', 30]]);
    without('A', 'DESK', 10, [{ item: 'LEG', quantity: 4 }, { item: 'LEG', quantity: 1 }]);
    expect(did('A', 10, 10)).toMatchObject({ ok: false, rule: 116, allows: '6', short: [{ item: 'LEG', asked: '50', onHand: '30' }] });
    expect(did('A', 10, 10, 0, { anyway: true })).toEqual(OK);
    expect(model.making.order('A').materials.map(({ taken, owed: rest }) => [taken, rest])).toEqual([['30', '10'], ['0', '10']]);
  });
});

describe('what the second calculation asked', () => {
  const issues = (made: string[] = []) => made.map((id) => [model.making.issue(id).warehouse, ...model.making.issue(id).lines.map(({ quantity }) => quantity)]);

  it.each([false, true])('EX-04-113 a step added behind; the mark of Saw is taken off: %s', (off) => {
    recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 2 }], { operations: [{ number: 10, name: 'Read the drawing' }, { number: 20, name: 'Saw' }] });
    holds([['BOARD', 20]]);
    toMake('A', 5, 'TOP');
    reopen('A');
    expect(change('A', ({ operations: [read, saw] }) => ({ operations: [read, { ...saw, reported: !off }, { number: 30, name: 'Sand' }] }))).toEqual(OK);
    release('A');
    expect(model.making.order('A').operations.map(({ reported }) => reported)).toEqual([false, !off, true]);
    if (!off) {
      expect(did('A', 30, 5)).toEqual(refusedBy(115));
      expect(did('A', 20, 5)).toEqual(OK);
    }
    expect(did('A', 30, 5)).toEqual(OK);
    expect(stock('TOP', 'BOARD')).toEqual(['5', '10']);
  });

  it('EX-04-114 one glue, two lines', () => {
    holds([['GLUE', 5, 'L1']]);
    without('A', 'TOP', 10, [{ item: 'GLUE', quantity: '0.3' }, { item: 'GLUE', quantity: '0.4' }]);
    const answer = model.making.proposeIssue('A', 'I');
    expect(answer).toMatchObject({ ok: true, made: ['I-1'] });
    expect(issues(answer.ok ? answer.made : [])).toEqual([['MAIN', '3', '2']]);

    beginMaking();
    holds([['GLUE', 3, 'L1']]);
    holds([['GLUE', 2, 'L1']], { to: 'SHOP' });
    without('A', 'TOP', 10, [{ item: 'GLUE', quantity: '0.5' }]);
    ok(model.making.saveIssue({ id: 'D', kind: 'issue', order: 'A', warehouse: 'SHOP', lines: [{ item: 'GLUE', quantity: 2 }] }));
    expect(model.making.proposeIssue('A', 'I')).toEqual({ ok: true, made: ['I-1'] });
    expect(issues(['I-1'])).toEqual([['MAIN', '3']]);
  });

  it('EX-04-115 Return pressed twice', () => {
    full();
    toMake('A', 10);
    issueFor('A', [['GLUE', '0.5', 'L1']]);
    expect(model.making.proposeReturn('A', 'one')).toEqual({ ok: true, made: ['one'] });
    expect(issues(['one'])).toEqual([['MAIN', '0.5']]);
    expect(model.making.proposeReturn('A', 'two')).toEqual({ ok: true, made: [], drafts: ['one'] });
    ok(model.making.saveIssue({ id: 'one', kind: 'return', order: 'A', warehouse: 'MAIN', lines: [{ material: 4, quantity: '0.2', batch: 'L1' }] }));
    expect(model.making.proposeReturn('A', 'two')).toEqual({ ok: true, made: ['two'] });
    expect(issues(['two'])).toEqual([['MAIN', '0.3']]);
    for (const id of ['one', 'two']) expect(model.making.postIssue(id)).toEqual(OK);
    expect(material('GLUE').used).toBe('0');
    expect(stock('GLUE')).toEqual(['100']);
    expect(model.making.proposeReturn('A', 'three')).toEqual({ ok: true, made: [] });
  });

  it('EX-04-116 a unit that is gone', () => {
    const box = { line: 1, item: 'SCREW', quantity: 1, unit: 'box' };
    const save = (...lines: BillLine[]) => model.making.saveBill({ id: 'LEG 1', item: 'LEG', makes: 48, lines });
    ok(save(box));
    model.deleteUnit('SCREW', 'box');
    // The model has no notes: the bill is saved as it is.
    expect(save(box)).toEqual(OK);
    expect(save({ ...box, waste: 5 })).toEqual(OK);
    expect(model.making.activate('LEG 1')).toEqual(refusedBy(102));
    expect(save({ ...box, waste: 5 }, { item: 'SCREW', quantity: 2, unit: 'box' })).toEqual(refusedBy(2));
    expect(save({ line: 1, item: 'SCREW', quantity: 200, waste: 5 })).toEqual(OK);
    expect(model.making.activate('LEG 1')).toEqual(OK);
    expect(model.making.bill('LEG 1').status).toBe('active');
  });

  it('EX-04-117 the expiry somebody typed', () => {
    const typed = { made: T(-9), expires: T(60) };
    model.saveBatch({ item: 'PANEL', number: 'P-1', ...typed });
    model.saveBatch({ item: 'PAINT', number: 'P-2', ...typed });
    without('A', 'PANEL', 10, []);
    without('B', 'PAINT', 10, []);
    expect(did('A', 10, 10, 0, { batch: 'P-1' })).toEqual(OK);
    expect(did('B', 10, 10, 0, { batch: 'P-2' })).toEqual({ ok: true, replacedExpiry: T(60) });
    expect(model.making.batch('PANEL', 'P-1')).toMatchObject({ made: T(), expires: T(60) });
    expect(model.making.batch('PAINT', 'P-2')).toMatchObject({ made: T(), expires: T(90) });
  });

  it('EX-04-118 a batch number in the wrong place', () => {
    full();
    toMake('A', 10);
    expect(assemble(5, 0, { batch: 'D-1' }).ok).toBe(false);
    expect(assemble(5)).toEqual(OK);
    expect(check(5, 0, { batch: 'D-1' })).toEqual(refusedBy(15));
    expect(check(5)).toEqual(OK);

    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: '0.6' }], { operations: [{ number: 10, name: 'Mix', reported: true }, { number: 20, name: 'Fill' }] });
    holds([['OIL', 100]]);
    toMake('B', 10, 'PAINT');
    expect(did('B', 10, 10, 0, { batch: 'P-9' })).toEqual(refusedBy(118));
    expect(did('B', 10, 10)).toEqual(OK);
    expect(did('B', 20, 0, 1, { batch: 'P-9' })).toEqual(OK);
    expect(() => model.making.batch('PAINT', 'P-9')).toThrow();
  });

  it('EX-04-119 the wrong product', () => {
    recipe('TOP 1', 'TOP', [{ item: 'BOARD', quantity: 1 }]);
    plan('A', 'DESK', 10);
    const { materials, operations } = model.making.order('A');
    const save = (product: string, bill: string | null) => model.making.save({ id: 'A', product, quantity: 10, from: 'MAIN', to: 'MAIN', bill });
    expect(save('TOP', 'TOP 1')).toEqual(refusedBy(104));
    expect(save('DESK', null)).toEqual(OK);
    expect(model.making.order('A')).toMatchObject({ product: 'DESK', bill: null, materials, operations });
    expect(model.making.loadBill('A')).toEqual(refusedBy(104));
    expect(model.making.delete('A')).toEqual(OK);
    expect(model.making.orders()).toEqual([]);
  });

  it('EX-04-120 entered while it is inactive', () => {
    full();
    ok(model.making.saveWorkCenter({ code: 'BENCH' }));
    recipe('DESK 2', 'DESK', DESK_LINES, { operations: [DESK_STEPS[0], { ...DESK_STEPS[1], workCenter: 'BENCH' }] });
    toMake('A', 10);
    reopen('A');
    ok(model.making.saveWorkCenter({ code: 'BENCH', active: false }));
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    expect(change('A', () => ({ to: 'SHOP' }))).toEqual(refusedBy(106));
    expect(change('A', ({ operations: [first, ...rest] }) => ({ operations: [{ ...first, workCenter: 'BENCH' }, ...rest] }))).toEqual(refusedBy(106));
    expect(model.making.release('A')).toEqual(OK);
    expect(step(CHECK).workCenter).toBe('BENCH');
  });

  it('EX-04-121 too early for a report', () => {
    const issue = { id: 'I', kind: 'issue' as const, order: 'A', warehouse: 'MAIN', lines: [{ item: 'GLUE', quantity: 1 }] };
    plan('A', 'DESK', 10);
    expect(model.making.saveIssue(issue)).toEqual(refusedBy(110));
    expect(model.making.saveReport({ id: 'R', order: 'A', operation: ASSEMBLE, good: 1 })).toEqual(refusedBy(110));
    expect(model.making.delete('A')).toEqual(OK);
    toMake('A', 10);
    reopen('A');
    expect(model.making.saveIssue(issue)).toEqual(OK);
    expect(model.making.delete('A')).toEqual(refusedBy(107));
  });

  it('EX-04-122 a date mistyped, and posted', () => {
    recipe('PAINT 1', 'PAINT', [{ item: 'OIL', quantity: '0.6' }]);
    holds([['OIL', 100]], { date: T(-200) });
    toMake('A', 100, 'PAINT');
    expect(did('A', 10, 40, 0, { id: 'first', date: T(-100) })).toEqual(OK);
    expect(model.making.batch('PAINT', '000001')).toMatchObject({ made: T(-100), expires: T(-10) });
    expect(undo('first')).toEqual(OK);
    expect(did('A', 10, 40)).toEqual({ ok: true, replacedExpiry: T(-10) });
    expect(model.making.batch('PAINT', '000001')).toMatchObject({ made: T(), expires: T(90) });
    expect(stock('PAINT', 'OIL')).toEqual(['40', '76']);
  });

  it.each([false, true])('EX-04-124 by hand from now on; the draft is saved first: %s', (first) => {
    full();
    toMake('A', 10);
    reopen('A');
    const byHand = () => setMaterial('A', 'LEG', { how: 'by hand' });
    if (!first) expect(byHand()).toEqual(OK);
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: material('LEG').line, quantity: 40 }] })).toEqual(OK);
    if (first) expect(byHand()).toEqual(refusedBy(107));
    expect(material('LEG').how).toBe(first ? 'when reported' : 'by hand');
    release('A');
    if (!first) expect(model.making.postIssue('I')).toEqual(OK);
    expect(assemble(10)).toEqual(OK);
    expect(each('taken', ['TOP', 'SCREW', 'LEG'])).toEqual(['10', '168', first ? '40' : '0']);
    expect([...stock('LEG'), material('LEG').stillNeeded]).toEqual(['960', '0']);
  });

  it.each([null, 'MAIN'])('EX-04-125 a return, the warehouse on the order being %s', (from) => {
    full();
    holds([['LEG', 100]], { to: 'SHOP' });
    plan('A', 'DESK', 10, { from });
    expect(change('A', ({ materials }) => ({ materials: materials.map((one) => ({ ...one, warehouse: one.item === 'LEG' ? 'SHOP' : 'MAIN' })) }))).toEqual(OK);
    release('A');
    const linesOf = (id: string) => model.making.issue(id).lines.map(({ item, quantity, batch }) => [item, quantity, batch]);
    expect(model.making.proposeIssue('A', 'I')).toMatchObject({ ok: true, made: ['I-1'] });
    expect(model.making.issue('I-1').warehouse).toBe('MAIN');
    expect(model.making.fillBatches('I-1')).toEqual(OK);
    expect(linesOf('I-1')).toEqual([['GLUE', '0.5', 'L1']]);
    expect(model.making.postIssue('I-1')).toEqual(OK);
    expect(issueFor('A', [['LEG', 5]], { warehouse: 'SHOP' })).toEqual(OK);
    expect(model.onHand('LEG', 'SHOP')).toBe('95');

    const names = from === null ? ['R-1', 'R-2'] : ['R'];
    expect(model.making.proposeReturn('A', 'R')).toEqual({ ok: true, made: names });
    const [glue, legs] = [['GLUE', '0.5', 'L1'], ['LEG', '5', undefined]];
    // LEG is the second material and GLUE the fourth.
    expect(names.map((id) => [model.making.issue(id).warehouse, linesOf(id)])).toEqual(from === null ? [['SHOP', [legs]], ['MAIN', [glue]]] : [['MAIN', [legs, glue]]]);
  });
});
