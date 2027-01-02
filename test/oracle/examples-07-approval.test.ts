import { beforeEach, describe, expect, it } from 'vitest';
import { ask, batch, begin, beginOn, buy, change, countOf, deliver, holds, line, model, next, OK, onHand, receive, refusedBy, reopen, sell, setLine, start, T, type Goods, type Rest } from './bench';
import { covers, type Version } from './document-approvals';
import { may, type PermissionSet } from './roles';
import type { Answer, ApprovalRule, Colleague } from './model';

// The model against EX-07-61 to 100, 241 to 245 and 284 to 286 of docs/stages/07/examples.md, part 7C; 96 and 242 are withdrawn. Each number below is the example's.

const SETS: Record<string, PermissionSet[]> = { ANNA: ['purchasing'], BEN: ['purchasing'], CARA: ['purchasing'], SAM: ['sales'], CARL: ['clerk'], EVE: ['employee'], BOSS: ['purchasing'], CHIEF: [] };
const as = <R>(who: string, work: () => R) => model.approval.as(who, work);
const colleague = (who: string, more: Omit<Colleague, 'who'> = { approver: true }) => model.approval.saveColleague({ who, ...more });
const tryRow = (id: string, kind: ApprovalRule['kind'], above: number | string, approvers: string[], more: Partial<ApprovalRule> = {}) => model.approval.saveRule({ id, kind, above, approvers, ...more });
const row = (...given: Parameters<typeof tryRow>) => expect(tryRow(...given)).toEqual(OK);
const SMALL = (approvers = ['BOSS'], more: Partial<ApprovalRule> = {}) => row('P1', 'purchase order', 1000, approvers, more);
/** The switch in Settings. */
const ownToo = (isOn: boolean) => expect(model.approval.saveSettings({ ownToo: isOn })).toEqual(OK);
const stops = (who: string, id = 'P') => model.approval.stopAsking(id, who, SETS[who] ?? []);

/** Drafts, and what Confirm answers. */
const buys = (who: string, id: string, lines: Goods[], rest?: Rest) => as(who, () => buy(id, lines, rest));
const sells = (id: string, lines: Goods[], rest?: Rest) => as('SAM', () => sell(id, lines, rest));
const press = (who: string, id: string) => as(who, () => model.confirm(id, SETS[who]));
const edits = (who: string, id: string, patch: Parameters<typeof setLine>[2], number = 1) => expect(as(who, () => setLine(id, number, patch))).toEqual(OK);
const asks = (...people: string[]) => ({ ok: true, asked: people });
/** An approver has approved it by pressing: an order of so much, or a document of so many lines. */
const pressed = (who: string, total: string) => ({ ...OK, byPressing: { who, total, currency: 'USD' } });
const approve = (id: string, who = 'BOSS') => expect(model.approval.approve(id, who)).toEqual(OK);
const state = (id: string) => model.approval.of(id);
const isWaiting = (id: string, ...people: string[]) => expect([model.order(id).status, state(id).approval, state(id).askedOf]).toEqual(['draft', 'pending', people]);
const DESKS = (quantity: number, price: number | string = 100): Goods[] => [['DESK', quantity, { price }]];
/** An order of ANNA's that BOSS, or CHIEF, has approved. */
const approved = (id: string, lines: Goods[], by = 'BOSS', rest?: Rest) => {
  buys('ANNA', id, lines, rest);
  expect(press('ANNA', id)).toEqual(asks(by));
  approve(id, by);
};
const drop = (id: string, number: number) => expect(as('ANNA', () => change(id, (lines) => lines.filter((one) => one.line !== number)))).toEqual(OK);
const tax = (percent = 20) => expect(model.money.saveTaxRate({ code: 'VAT', percent })).toEqual(OK);

const draftIssue = (id: string, lines: [item: string, quantity: number, batch?: string][], reason = 'sample', rest = {}) => as('CARL', () => expect(model.save({
  id, type: 'issue', reason, from: 'MAIN', ...rest, lines: lines.map(([item, quantity, batch], index) => ({ line: index + 1, item, quantity, batch })),
})).toEqual(OK));
const posts = (id: string, who = 'CARL') => as(who, () => model.post(id));
const ISSUES = () => row('I', 'issue', 0, ['BOSS']);

beforeEach(() => {
  begin();
  model.money.install();
  colleague('BOSS');
  colleague('CHIEF');
  SMALL();
  row('P2', 'purchase order', 10_000, ['CHIEF']);
  row('S1', 'sales order', 5000, ['BOSS']);
});

describe('part 7C', () => {
  it('EX-07-61 which row counts', () => {
    const answers = ([[10, 100], [10, '100.01'], [100, 100], [101, 100]] as const).map(([quantity, price], index) => {
      buys('ANNA', `P${index}`, DESKS(quantity, price));
      return press('ANNA', `P${index}`);
    });
    expect(answers).toEqual([OK, asks('BOSS'), asks('BOSS'), asks('CHIEF')]);
    expect(model.order('P0').status).toBe('confirmed');
    isWaiting('P1', 'BOSS');
  });

  it('EX-07-62 approved, then confirmed', () => {
    buys('ANNA', 'P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
    isWaiting('P', 'BOSS');
    approve('P');
    expect(model.order('P')).toMatchObject({ status: 'draft', revision: 0 });
    expect(press('ANNA', 'P')).toEqual(OK);
    expect([model.order('P').status, model.order('P').revision, line('P').open]).toEqual(['confirmed', 1, '20']);
  });

  it('EX-07-63 while it waits', () => {
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    expect(as('ANNA', () => setLine('P', 1, { quantity: 5 }))).toEqual(refusedBy(344));
    expect(press('ANNA', 'P')).toEqual(expect.objectContaining({ ok: false, rule: 344, askedOf: ['BOSS'] }));
    expect(as('ANNA', () => model.cancel('P'))).toEqual(refusedBy(344));
    expect(press('BEN', 'P')).toEqual(refusedBy(344));
    expect(state('P').requests).toHaveLength(1);
    expect(stops('ANNA')).toEqual(OK);
    expect(state('P').approval).toBe('withdrawn');
    edits('ANNA', 'P', { quantity: 5 });
    expect(press('ANNA', 'P')).toEqual(OK);
    expect(model.order('P').total).toBe('500');
  });

  it('EX-07-64 rejected', () => {
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    expect(model.approval.reject('P', 'BOSS', ' ')).toEqual(refusedBy(345));
    expect(model.approval.reject('P', 'BOSS', 'too dear')).toEqual(OK);
    edits('ANNA', 'P', { price: 90 });
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
    expect(state('P').requests.map(({ outcome, words }) => [outcome, words])).toEqual([['rejected', 'too dear'], ['pending', null]]);
  });

  it.each<[string, boolean, () => void]>([
    ['a: fewer', true, () => edits('ANNA', 'P', { quantity: 15 })],
    ['b: more', false, () => edits('ANNA', 'P', { quantity: 21 })],
    ['c: cheaper', true, () => edits('ANNA', 'P', { price: 99 })],
    ['d: dearer', false, () => edits('ANNA', 'P', { price: 101 })],
    ['e: a line less', true, () => drop('P', 2)],
    ['f: another line', false, () => {
      edits('ANNA', 'P', { quantity: 15 });
      expect(as('ANNA', () => change('P', (lines) => [...lines, { item: 'SCREW', quantity: 1, price: '0.5', warehouse: 'MAIN' }]))).toEqual(OK);
    }],
    ['g: in boxes', true, () => {
      edits('ANNA', 'P', { quantity: 10, price: 100 });
      edits('ANNA', 'P', { quantity: 5, unit: 'box', price: 100 }, 2);
    }],
    ['h: another day and warehouse', true, () => edits('ANNA', 'P', { due: T(9), warehouse: 'SHOP' })],
  ])('EX-07-65 less than approved, and more: %s', (_, isCovered, edit) => {
    approved('P', [...DESKS(20), ['SCREW', 1000, { price: '0.5' }]]);
    expect(model.order('P').total).toBe('2500');
    edit();
    expect(press('ANNA', 'P')).toEqual(isCovered ? OK : asks('BOSS'));
  });

  it('EX-07-66 a sales order that becomes cheaper', () => {
    for (const id of ['A', 'C']) {
      sells(id, DESKS(100, 120));
      expect(press('SAM', id)).toEqual(asks('BOSS'));
      approve(id);
    }
    edits('SAM', 'A', { discount: 10 });
    expect(model.order('A').total).toBe('10800');
    expect(press('SAM', 'A')).toEqual(asks('BOSS'));
    expect(model.approval.reject('A', 'BOSS', 'no')).toEqual(OK);
    edits('SAM', 'A', { discount: 0 });
    expect(press('SAM', 'A')).toEqual(OK);
    edits('SAM', 'C', { price: 125 });
    expect(press('SAM', 'C')).toEqual(OK);
  });

  it('EX-07-67 taken back', () => {
    approved('P', [...DESKS(20), ['SCREW', 1000, { price: '0.5' }]]);
    edits('ANNA', 'P', { quantity: 21 });
    edits('ANNA', 'P', { quantity: 20 });
    expect(press('ANNA', 'P')).toEqual(OK);
  });

  it('EX-07-68 reopened', () => {
    approved('P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(OK);
    const answers = [12, 20, 22].map((quantity) => {
      reopen('P');
      edits('ANNA', 'P', { quantity });
      return press('ANNA', 'P');
    });
    expect(answers).toEqual([OK, OK, asks('BOSS')]);
    expect(model.order('P').total).toBe('2200');
  });

  it.each([true, false])('EX-07-69 confirmed before it was switched on, installed: %s', (documentApprovals) => {
    beginOn(start({ billing: true, documentApprovals }));
    buys('ANNA', 'P', DESKS(30));
    expect(press('ANNA', 'P')).toEqual(OK);
    model.approval.install();
    colleague('BOSS');
    SMALL();
    reopen('P');
    edits('ANNA', 'P', { due: T(9) });
    expect(press('ANNA', 'P')).toEqual(OK);
    reopen('P');
    expect(as('ANNA', () => change('P', (lines) => [...lines, { item: 'DESK', quantity: 1, price: 100, warehouse: 'MAIN' }]))).toEqual(OK);
    expect(model.order('P').total).toBe('3100');
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
  });

  it('EX-07-70 below the amount, then above', () => {
    buys('ANNA', 'P', DESKS(9));
    expect(press('ANNA', 'P')).toEqual(OK);
    reopen('P');
    edits('ANNA', 'P', { quantity: 11 });
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
  });

  it("EX-07-71 one's own", () => {
    buys('BOSS', 'P', DESKS(20));
    expect(press('BOSS', 'P')).toEqual(refusedBy(345));
    buys('ANNA', 'Q', DESKS(20));
    expect(press('BOSS', 'Q')).toEqual(pressed('BOSS', '2000'));
    ownToo(true);
    expect(press('BOSS', 'P')).toMatchObject({ ...OK, byPressing: { who: 'BOSS' } });
    for (const id of ['P', 'Q']) expect([model.order(id).status, state(id).approvedBy, state(id).requests]).toEqual(['confirmed', 'BOSS', []]);
  });

  it('EX-07-72 two approvers, one writes', () => {
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    buys('ANNA', 'A', DESKS(20));
    expect(press('ANNA', 'A')).toEqual(asks('BOSS'));
    buys('BEN', 'B', DESKS(20));
    expect(press('BEN', 'B')).toEqual(asks('BOSS', 'ANNA'));
    approve('B', 'ANNA');
    expect([state('B').approval, state('B').askedOf]).toEqual(['approved', []]);
    expect(model.approval.approve('B', 'BOSS')).toEqual(refusedBy(344));
  });

  it('EX-07-73 another currency', () => {
    const rest = { partner: 'PAINTCO', currency: 'EUR' };
    buys('ANNA', 'BEFORE', DESKS(1, 1), rest);
    expect(press('ANNA', 'BEFORE')).toEqual(asks('CHIEF'));
    expect(model.money.saveExchangeRate({ currency: 'EUR', from: T(-10), buys: '0.8' })).toEqual(OK);
    buys('ANNA', 'A', DESKS(1, 820), rest);
    buys('ANNA', 'B', DESKS(1, 800), rest);
    expect([press('ANNA', 'A'), press('ANNA', 'B')]).toEqual([asks('BOSS'), OK]);
  });

  it('EX-07-74 with tax', () => {
    tax();
    buys('ANNA', 'P', [['DESK', 9, { price: 100, taxRate: 'VAT' }]]);
    expect(model.money.orderTotals('P').total).toBe('1080');
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
  });

  it('EX-07-75 a line without a price', () => {
    approved('P', [['DESK', 1, { price: 100 }], ['SCREW', 10, { price: null }]], 'CHIEF');
    edits('ANNA', 'P', { price: '0.5' }, 2);
    expect(model.order('P').total).toBe('105');
    expect(press('ANNA', 'P')).toEqual(OK);
  });

  it('EX-07-76 credit first', () => {
    expect(model.money.setCredit('NORTH', { limit: 4000 })).toEqual(OK);
    sells('A', DESKS(60));
    expect(press('SAM', 'A')).toEqual(refusedBy(85));
    expect(state('A').requests).toEqual([]);
    expect(model.money.approveCredit('A')).toEqual(OK);
    expect(press('SAM', 'A')).toEqual(asks('BOSS'));
    approve('A');
    expect(press('SAM', 'A')).toEqual(OK);
  });

  it('EX-07-77 something changed meanwhile', () => {
    sells('A', DESKS(60));
    expect(press('SAM', 'A')).toEqual(asks('BOSS'));
    approve('A');
    expect(model.money.setCredit('NORTH', { onHold: true })).toEqual(OK);
    expect(press('SAM', 'A')).toEqual(refusedBy(85));
    expect(model.money.setCredit('NORTH', {})).toEqual(OK);
    expect(press('SAM', 'A')).toEqual(OK);
    expect(state('A').requests).toHaveLength(1);
  });

  const requests = () => row('R', 'purchase request', 0, ['BOSS']);
  const eve = { who: 'EVE', by: ['employee'] as PermissionSet[] };
  const submits = (id: string) => as('EVE', () => model.submit(id, eve));
  const asksFor = (id: string, lines: Parameters<typeof ask>[1]) => ask(id, lines, eve);

  it('EX-07-78 a purchase request', () => {
    requests();
    const lamp = (quantity: number) => asksFor('R', [['DESK', 1, { line: 1 }], [null, quantity, { line: 2, description: 'a lamp for the desk' }]]);
    lamp(2);
    expect(submits('R')).toEqual(asks('BOSS'));
    expect(model.request('R').status).toBe('draft');
    approve('R');
    lamp(1);
    expect(submits('R')).toEqual(OK);
    expect(state('R').requests).toHaveLength(1);
    const made = as('ANNA', () => model.orderRequested([{ request: 'R', line: 1 }], 'O', { supplier: 'MILL' }));
    expect(made).toMatchObject({ ok: true, made: ['O-1'] });
    edits('ANNA', 'O-1', { price: 1500 });
    expect(press('ANNA', 'O-1')).toEqual(asks('BOSS'));
  });

  it('EX-07-79 an issue and a transfer', () => {
    ISSUES();
    holds([['DESK', 10]]);
    draftIssue('A', [['DESK', 2]]);
    draftIssue('B', [['DESK', 1]], 'sale');
    draftIssue('C', [['DESK', 3]], undefined, { type: 'transfer', reason: undefined, to: 'SHOP' });
    expect(['A', 'B', 'C'].map((id) => posts(id))).toEqual([asks('BOSS'), asks('BOSS'), OK]);
    expect([onHand(), onHand('DESK', 'SHOP')]).toEqual(['7', '3']);
    approve('A');
    expect(posts('A')).toEqual(OK);
    expect([onHand(), model.movement('B').status, state('B').approval]).toEqual(['5', 'draft', 'pending']);
  });

  it('EX-07-80 the stock is gone when it is approved', () => {
    ISSUES();
    holds([['DESK', 10]]);
    draftIssue('A', [['DESK', 8]]);
    expect(posts('A')).toEqual(asks('BOSS'));
    sells('O', DESKS(5, 1));
    expect(press('SAM', 'O')).toEqual(OK);
    expect(deliver([['O', 1, 5]])).toEqual(OK);
    approve('A');
    expect(posts('A')).toEqual(expect.objectContaining({ ok: false, rule: 6, short: [expect.objectContaining({ onHand: '5' })] }));
    draftIssue('A', [['DESK', 5]]);
    expect(posts('A')).toEqual(OK);
  });

  const glue = () => {
    ISSUES();
    batch('B1');
    batch('B2');
    holds([['GLUE', 3, 'B1'], ['GLUE', 5, 'B2']]);
    draftIssue('A', [['GLUE', 3, 'B1'], ['GLUE', 3, 'B2']], 'own use');
    expect(posts('A')).toEqual(asks('BOSS'));
    approve('A');
  };
  it('EX-07-81 other batches after the approval', () => {
    glue();
    draftIssue('A', [['GLUE', 1, 'B1'], ['GLUE', 5, 'B2']], 'own use');
    expect(posts('A')).toEqual(OK);
    expect([model.onHand('GLUE', 'MAIN', 'B1'), model.onHand('GLUE', 'MAIN', 'B2')]).toEqual(['2', '0']);
  });

  it('EX-07-92 the reason is changed', () => {
    glue();
    draftIssue('A', [['GLUE', 3, 'B1'], ['GLUE', 3, 'B2']], 'sample');
    expect(posts('A')).toEqual(asks('BOSS'));
  });

  it('EX-07-82 several at once', () => {
    for (const [id, quantity] of [['A', 5], ['B', 20], ['C', 200]] as const) buys('ANNA', id, DESKS(quantity));
    expect(model.approval.confirmTicked(['A', 'B', 'C'], (id) => press('ANNA', id))).toEqual([{ id: 'A', ...OK }, { id: 'B', ...asks('BOSS') }, { id: 'C', ...asks('CHIEF') }]);
  });

  it('EX-07-83 the settings change while it waits', () => {
    buys('ANNA', 'A', DESKS(20));
    press('ANNA', 'A');
    SMALL(['CHIEF']);
    approve('A');
    expect(press('ANNA', 'A')).toEqual(OK);
    buys('ANNA', 'B', DESKS(20));
    expect(press('ANNA', 'B')).toEqual(asks('CHIEF'));
    SMALL(['CHIEF'], { active: false });
    isWaiting('B', 'CHIEF');
    expect(stops('ANNA', 'B')).toEqual(OK);
    expect(press('ANNA', 'B')).toEqual(OK);
  });

  it('EX-07-84 who can be an approver', () => {
    colleague('CARL', {});
    expect([
      tryRow('X', 'purchase order', 5000, ['CARL']), tryRow('X', 'purchase order', 5000, []), tryRow('X', 'purchase order', 1000, ['CHIEF']), tryRow('X', 'issue', 100, ['BOSS']),
    ]).toEqual(Array(4).fill(refusedBy(341)));
  });

  it('EX-07-85 what an approver sees', () => {
    const by: PermissionSet[] = ['approver'];
    buys('ANNA', 'P', DESKS(1));
    sells('S', DESKS(1, 120));
    expect([model.order('P', by).total, model.order('S', by).total]).toEqual(['100', '120']);
    const acts = ['read a purchase order', 'read a sales order', 'read a movement', 'read margins', 'read what goods cost', 'read receivables', 'read payables'] as const;
    expect(acts.map((act) => may(by, act))).toEqual([true, true, true, false, false, false, false]);
  });

  it('EX-07-86 a copy', () => {
    approved('P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(OK);
    expect(as('ANNA', () => model.copyOrder('P', 'Q'))).toEqual(OK);
    expect(press('ANNA', 'Q')).toEqual(asks('BOSS'));
  });

  it('EX-07-87 two people press', () => {
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    expect(press('BEN', 'P')).toEqual(expect.objectContaining({ ok: false, askedOf: ['BOSS'] }));
    expect(state('P').requests).toHaveLength(1);
    approve('P');
    expect([press('ANNA', 'P'), press('BEN', 'P')]).toEqual([OK, refusedBy(30)]);
    expect(model.order('P').revision).toBe(1);
  });

  it('EX-07-88 written by one, asked by another', () => {
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    for (const id of ['A', 'B']) buys('BEN', id, DESKS(20));
    expect(press('ANNA', 'A')).toEqual(pressed('ANNA', '2000'));
    expect(state('A')).toMatchObject({ approvedBy: 'ANNA', byPressing: true });
    expect(press('CARA', 'B')).toEqual(asks('BOSS', 'ANNA'));
    expect(model.approval.handOn('B', 'BOSS', 'BEN')).toEqual(OK);
    approve('B', 'BEN');
    expect(press('CARA', 'B')).toEqual({ ...asks('BOSS', 'ANNA'), notCounted: { who: 'BEN', why: 'wrote it' } });
  });

  it('EX-07-89 two small ones', () => {
    for (const id of ['A', 'B']) {
      buys('ANNA', id, DESKS(9));
      expect(press('ANNA', id)).toEqual(OK);
    }
  });

  it('EX-07-90 the tax makes it larger', () => {
    tax();
    approved('P', DESKS(95));
    edits('ANNA', 'P', { taxRate: 'VAT' });
    expect(model.money.orderTotals('P').total).toBe('11400');
    expect(press('ANNA', 'P')).toEqual(asks('CHIEF'));
  });

  it('EX-07-91 a price is taken away', () => {
    approved('P', DESKS(20));
    edits('ANNA', 'P', { price: null });
    expect(press('ANNA', 'P')).toEqual(asks('CHIEF'));
  });

  it('EX-07-93 a price that does not come out', () => {
    for (const [id, price, answer] of [['A', '1.00005', OK], ['B', '1.00006', asks('BOSS')]] as const) {
      approved(id, [['SCREW', 7, { unit: 'box', price: '200.01' }]]);
      edits('ANNA', id, { quantity: 1400, unit: 'piece', price });
      expect(press('ANNA', id)).toEqual(answer);
    }
    expect(model.order('A').total).toBe('1400.07');
  });

  it.each([true, false])('EX-07-94 reopened, and goods are on the way. CHIEF approves: %s', (approves) => {
    approved('P', DESKS(100));
    expect(press('ANNA', 'P')).toEqual(OK);
    expect(receive([['P', 1, 40]])).toEqual(OK);
    reopen('P');
    expect(as('ANNA', () => change('P', (lines) => [...lines, { item: 'SCREW', quantity: 5, price: '0.5', warehouse: 'MAIN' }]))).toEqual(OK);
    expect(model.order('P').total).toBe('10002.5');
    expect(press('ANNA', 'P')).toEqual(asks('CHIEF'));
    expect(receive([['P', 1, 60]])).toEqual(refusedBy(34));
    if (approves) approve('P', 'CHIEF');
    else {
      expect(stops('BEN')).toEqual(OK);
      expect(as('BEN', () => change('P', (lines) => lines.slice(0, 1)))).toEqual(OK);
    }
    expect(press('BEN', 'P')).toEqual(OK);
    expect(receive([['P', 1, 60]])).toEqual(OK);
  });

  it("EX-07-95 a colleague's draft made one's own", () => {
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    buys('BEN', 'P', DESKS(1));
    edits('ANNA', 'P', { quantity: 90 });
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
  });

  it('EX-07-97 handed on to somebody who is no approver', () => {
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    expect(model.approval.handOn('P', 'BOSS', 'CARL')).toEqual(OK);
    approve('P', 'CARL');
    expect(press('ANNA', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'CARL', why: 'no approver' } });
  });

  it('EX-07-98 goods on hold and parts for a machine', () => {
    ISSUES();
    holds([['DESK', 10]]);
    expect(model.quality.holdGoods({ item: 'DESK', warehouse: 'MAIN', quantity: 4 }, { reason: 'other', what: 'broken' })).toMatchObject({ ok: true });
    expect(model.quality.decide(model.quality.holds()[0], 'Scrap', { quantity: 4 })).toMatchObject({ ok: true });
    expect(onHand()).toBe('6');
    // *Ask for Parts* saves a draft as anybody does.
    draftIssue('PARTS', [['DESK', 1]], 'own use');
    expect(posts('PARTS')).toEqual(asks('BOSS'));
  });

  it('EX-07-99 the item comes later', () => {
    model.saveItem({ code: 'LAMP', unit: 'piece', decimals: 0 });
    requests();
    const lines = (item: string | null) => [[item, 2, { line: 1, description: 'desk lamp', unit: 'piece' }], ['DESK', 3, { line: 2 }]] as Parameters<typeof ask>[1];
    for (const id of ['A', 'B']) {
      asksFor(id, lines(null));
      expect(submits(id)).toEqual(asks('BOSS'));
      approve(id);
    }
    asksFor('A', lines('DESK'));
    expect(submits('A')).toEqual(asks('BOSS'));
    expect(submits('B')).toEqual(OK);
    expect(as('ANNA', () => model.setRequestLine({ request: 'B', line: 1 }, { item: 'LAMP' }))).toEqual(OK);
    expect(state('B').writers).toEqual(['EVE', 'ANNA']);
    expect(as('EVE', () => model.withdraw('B', eve))).toEqual(OK);
    expect(submits('B')).toEqual(OK);
  });

  it.each([
    ['ANNA changes its date', 'wrote it', () => expect(as('ANNA', () => model.saveOrder({ ...headOf('P'), date: T(-1) }))).toEqual(OK)],
    ['ANNA is no approver any more', 'no approver', () => colleague('ANNA', {})],
  ])('EX-07-100 who approved is judged at the press: %s', (_, why, happens) => {
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS', 'ANNA'));
    approve('P', 'ANNA');
    happens();
    expect(press('BEN', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'ANNA', why } });
  });
});
const headOf = (id: string) => {
  const { kind, partner, lines } = model.order(id);
  return { id, kind, partner, lines: lines.map(({ line, item, quantity, warehouse }) => ({ line, item, quantity, warehouse: warehouse! })) };
};

describe('rules 341 to 351 beside the examples', () => {
  const boss = (id = 'P') => buys('BOSS', id, DESKS(20));

  it('345: an agent asks and never approves by pressing', () => {
    const agent = (who: string, id: string): Answer => model.approval.as(who, () => model.confirm(id), { agent: true });
    buys('ANNA', 'P', DESKS(20));
    expect(agent('BOSS', 'P')).toEqual(refusedBy(345));
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    buys('BEN', 'Q', DESKS(20));
    expect(agent('BOSS', 'Q')).toEqual(asks('ANNA'));
  });

  it('345: an administrator of the organization decides without being asked, but not what they wrote', () => {
    colleague('ADA', { administrator: true });
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    approve('P', 'ADA');
    expect(press('ANNA', 'P')).toEqual(OK);
    buys('ADA', 'Q', DESKS(20));
    press('ANNA', 'Q');
    approve('Q', 'ADA');
    expect(press('ANNA', 'Q')).toEqual({ ...asks('BOSS'), notCounted: { who: 'ADA', why: 'wrote it' } });
  });

  it('345: whoever asked does not decide, nor somebody who is not asked', () => {
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    expect(model.approval.approve('P', 'CHIEF')).toEqual(refusedBy(345));
    expect(model.approval.handOn('P', 'BOSS', 'ANNA')).toEqual(OK);
    expect(model.approval.approve('P', 'ANNA')).toEqual(refusedBy(345));
  });

  it('345: somebody inactive is not asked, and what they approved does not count', () => {
    approved('P', DESKS(20));
    colleague('BOSS', { approver: true, active: false });
    expect(press('ANNA', 'P')).toEqual(refusedBy(345));
    expect(state('P').requests).toHaveLength(1);
  });

  it('345: a refusal says whose approval does not count', () => {
    buys('ANNA', 'P', DESKS(20));
    press('ANNA', 'P');
    expect(model.approval.handOn('P', 'BOSS', 'CARL')).toEqual(OK);
    approve('P', 'CARL');
    colleague('BOSS', { approver: true, active: false });
    expect(press('ANNA', 'P')).toEqual(expect.objectContaining({ ok: false, rule: 345, notCounted: { who: 'CARL', why: 'no approver' } }));
  });

  it('345: a draft that is saved as it is has no other writer, however it is typed', () => {
    ISSUES();
    holds([['DESK', 10]]);
    draftIssue('A', [['DESK', 2]]);
    as('BOSS', () => expect(model.save({ id: 'A', type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ line: 1, item: 'DESK', quantity: '2.0', unit: 'piece' }] })).toEqual(OK));
    expect(state('A').writers).toEqual(['CARL']);
    expect(posts('A', 'BOSS')).toEqual({ ...OK, byPressing: { who: 'BOSS', lines: 1 } });
    expect(state('A').approvedBy).toBe('BOSS');
  });

  it('346: an order for another supplier, or in another currency', () => {
    approved('P', DESKS(20));
    expect(as('ANNA', () => model.saveOrder({ ...headOf('P'), partner: 'PAINTCO' }))).toEqual(OK);
    expect(line('P').price).toBe('100');
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
    // An order with lines keeps its currency (stage 2), so no button comes to this.
    const { version } = model.approval.kept('P').approved!;
    expect([version, { ...version, currency: 'EUR' }].map((now) => covers(version, now as Version, () => 'piece'))).toEqual([true, false]);
  });

  it.each([['the customer', { partner: 'SOUTH' }], ['the warehouse', { from: 'SHOP' }]])('346: %s of an issue is another one', (_, rest) => {
    ISSUES();
    holds([['DESK', 10]]);
    holds([['DESK', 10]], { to: 'SHOP' });
    draftIssue('A', [['DESK', 2]], 'sale', { partner: 'NORTH' });
    expect(posts('A')).toEqual(asks('BOSS'));
    approve('A');
    draftIssue('A', [['DESK', 2]], 'sale', { partner: 'NORTH', ...rest });
    expect(posts('A')).toEqual(asks('BOSS'));
  });

  it('347: what went on still counts when who approved it does not', () => {
    approved('P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(OK);
    colleague('BOSS', {});
    reopen('P');
    edits('ANNA', 'P', { quantity: 15 });
    expect(press('ANNA', 'P')).toEqual(OK);
  });

  it('345: what goes on has no writers but who created it', () => {
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    buys('BEN', 'P', DESKS(1));
    edits('ANNA', 'P', { quantity: 2 });
    expect(press('BEN', 'P')).toEqual(OK);
    reopen('P');
    edits('BEN', 'P', { quantity: 20 });
    expect(press('ANNA', 'P')).toEqual(pressed('ANNA', '2000'));
    expect(state('P').approvedBy).toBe('ANNA');
  });

  it('342: a row above zero counts for an order of 0.00 too', () => {
    row('P0', 'purchase order', 0, ['CHIEF']);
    buys('ANNA', 'P', DESKS(1, 0));
    expect(press('ANNA', 'P')).toEqual(asks('CHIEF'));
  });

  it('343: nobody is asked about a purchase order in a currency without a rate, once goods have a cost', () => {
    const abroad = (id: string) => buys('ANNA', id, DESKS(1), { currency: 'CHF' });
    abroad('P');
    expect(press('ANNA', 'P')).toEqual(asks('CHIEF'));
    model.costs.install();
    abroad('Q');
    expect(press('ANNA', 'Q')).toEqual(refusedBy(55));
    expect(state('Q')).toMatchObject({ approval: null, requests: [] });
    // Nor does an approver approve it by pressing.
    expect(as('CHIEF', () => model.confirm('Q', ['purchasing']))).toEqual(refusedBy(55));
    expect(state('Q').approvedBy).toBeNull();
  });

  it('343: an order that asks reserves nothing', () => {
    holds([['DESK', 100]]);
    sells('A', DESKS(60));
    expect(press('SAM', 'A')).toEqual(asks('BOSS'));
    expect([line('A').reserved, line('A').ordered, model.order('A').revision]).toEqual(['0', '0', 0]);
    approve('A');
    expect(press('SAM', 'A')).toEqual(OK);
    expect(line('A').reserved).toBe('60');
  });

  it('344: a draft that waits can be deleted, and actions on a reopened one are refused', () => {
    boss();
    press('ANNA', 'P');
    expect(model.deleteOrder('P')).toEqual(OK);
    expect(model.approval.documents()).toEqual([]);
    sells('A', DESKS(10));
    expect(press('SAM', 'A')).toEqual(OK);
    reopen('A');
    edits('SAM', 'A', { quantity: 60 });
    expect(press('SAM', 'A')).toEqual(asks('BOSS'));
    expect([model.closeOrder('A'), model.cancel('A'), model.release('A'), model.money.approveCredit('A'), model.deleteOrder('A')])
      .toEqual([344, 344, 344, 344, 30].map(refusedBy));
    expect(model.copyOrder('A', 'B')).toEqual(OK);
  });

  it('349: receipts, counts, reversals and closing ask nobody', () => {
    ISSUES();
    row('T', 'transfer', 0, ['BOSS']);
    holds([['DESK', 5]], { id: 'IN' });
    expect(countOf('DESK', 4)).toEqual(OK);
    expect(model.reverse('IN', `back ${next()}`)).toMatchObject({ ok: false });
    draftIssue('T1', [['DESK', 1]], undefined, { type: 'transfer', reason: undefined, to: 'SHOP' });
    expect(posts('T1')).toEqual(asks('BOSS'));
    approve('T1');
    expect(posts('T1')).toEqual(OK);
    expect(model.reverse('T1', `back ${next()}`)).toEqual(OK);
  });

  const eve = { who: 'EVE' };
  const asksFor = (lines: Parameters<typeof ask>[1]) => ask('R', lines, eve);
  const submits = () => as('EVE', () => model.submit('R'));
  const sets = (item: string, number = 1) => expect(as('ANNA', () => model.setRequestLine({ request: 'R', line: number }, { item }))).toEqual(OK);
  const withdraws = () => expect(as('EVE', () => model.withdraw('R'))).toEqual(OK);
  const REQUESTS = () => {
    model.saveItem({ code: 'LAMP', unit: 'piece', decimals: 0 });
    row('R', 'purchase request', 0, ['BOSS']);
  };

  it.each([['description', { description: 'a chandelier' }], ['unit', { unit: 'dozen' }]])('346: a line without an item has another %s', (_, more) => {
    REQUESTS();
    asksFor([[null, 2, { line: 1, description: 'lamp', unit: 'piece' }]]);
    expect(submits()).toEqual(asks('BOSS'));
    approve('R');
    asksFor([[null, 2, { line: 1, description: 'lamp', unit: 'piece', ...more }]]);
    expect(submits()).toEqual(asks('BOSS'));
  });

  it('346: what Purchasing set is not counted in the sum of that item', () => {
    REQUESTS();
    asksFor([[null, 2, { line: 1, description: 'lamp' }], ['LAMP', 3, { line: 2 }]]);
    expect(submits()).toEqual(asks('BOSS'));
    approve('R');
    expect(submits()).toEqual(OK);
    sets('LAMP');
    // Only the approval is looked at: what went on has 5 LAMP by now and covers it too.
    const { approved: was, wentOn } = model.approval.kept('R');
    withdraws();
    expect(submits()).toEqual(OK);
    const now = model.approval.kept('R').wentOn!;
    expect(covers(was!.version, now, () => 'piece')).toBe(true);
    expect(covers(wentOn!, now, () => 'piece')).toBe(true);
  });

  it('347: the item that Purchasing set is in what went on last', () => {
    // Submitted before the kind was switched on, so that there is no approval.
    model.saveItem({ code: 'LAMP', unit: 'piece', decimals: 0 });
    asksFor([[null, 2, { line: 1, description: 'lamp' }]]);
    expect(submits()).toEqual(OK);
    sets('LAMP');
    withdraws();
    row('R', 'purchase request', 0, ['BOSS']);
    // On another line now, which only a sum of LAMP covers.
    asksFor([['LAMP', 2]]);
    expect(submits()).toEqual(OK);
  });

  it('346: Purchasing sets an item, and somebody changes it', () => {
    model.saveItem({ code: 'LAMP', unit: 'piece', decimals: 0 });
    row('R', 'purchase request', 0, ['BOSS']);
    const eve = { who: 'EVE' };
    ask('R', [[null, 2, { line: 1, description: 'lamp' }]], eve);
    expect(as('EVE', () => model.submit('R'))).toEqual(asks('BOSS'));
    approve('R');
    expect(as('EVE', () => model.submit('R'))).toEqual(OK);
    expect(as('ANNA', () => model.setRequestLine({ request: 'R', line: 1 }, { item: 'LAMP' }))).toEqual(OK);
    expect(as('EVE', () => model.withdraw('R'))).toEqual(OK);
    ask('R', [['LAMP', 3, { line: 1, description: 'lamp' }]], eve);
    expect(as('EVE', () => model.submit('R'))).toEqual(asks('BOSS'));
  });
});

/** The eleventh batch. */
describe('while an approval holds', () => {
  it('EX-07-241 an approver presses while an approval holds', () => {
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS', 'ANNA'));
    approve('P');
    edits('BEN', 'P', { quantity: 12 });
    expect(press('ANNA', 'P')).toEqual(OK);
    as('BEN', () => reopen('P'));
    edits('BEN', 'P', { quantity: 20 });
    expect(press('BEN', 'P')).toEqual(OK);
    expect(state('P')).toMatchObject({ approvedBy: 'BOSS', byPressing: false });
    expect(state('P').requests).toHaveLength(1);
    expect(model.approval.kept('P').approved?.version.lines).toMatchObject([{ base: 2_000_000n }]);
  });

  /** 9,900.00 of the company currency today, and 10,100.00 tomorrow. */
  const inEuros = () => {
    expect(model.money.saveExchangeRate({ currency: 'EUR', from: T(-9), buys: '1' })).toEqual(OK);
    buys('BOSS', 'P', DESKS(99), { currency: 'EUR' });
    expect(press('BEN', 'P')).toEqual(asks('BOSS'));
    approve('P');
    expect(model.money.saveExchangeRate({ currency: 'EUR', from: T(), buys: '0.98019' })).toEqual(OK);
  };
  it('EX-07-284 (c) the rate moves after the approval', () => {
    ownToo(true);
    inEuros();
    expect(press('BEN', 'P')).toEqual(OK);
    expect(state('P').requests).toHaveLength(1);
  });
  it('345: nor does it change anything when the switch is turned off and BOSS leaves the row', () => {
    ownToo(true);
    inEuros();
    ownToo(false);
    SMALL(['CHIEF']);
    expect(press('BEN', 'P')).toEqual(OK);
  });
  it('345: *their own documents too* also holds for what an approver approved by pressing', () => {
    ownToo(true);
    buys('ANNA', 'P', DESKS(20));
    expect(press('BOSS', 'P')).toEqual(pressed('BOSS', '2000'));
    ownToo(false);
    reopen('P');
    edits('ANNA', 'P', { quantity: 15 });
    expect(press('ANNA', 'P')).toEqual(OK);
    // More than what went on last, and no more than BOSS approved.
    reopen('P');
    edits('BOSS', 'P', { quantity: 18 });
    expect(press('ANNA', 'P')).toEqual(OK);
    expect(state('P').requests).toEqual([]);
  });
  it('345: an administrator who is not in the row has none of *their own documents too*', () => {
    ownToo(true);
    colleague('ANNA', { administrator: true });
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS'));
    approve('P', 'ANNA');
    edits('ANNA', 'P', { quantity: 19 });
    expect(press('BEN', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'ANNA', why: 'wrote it' } });
  });

  it('EX-07-243 a request goes round once more', () => {
    model.saveItem({ code: 'LAMP', unit: 'piece', decimals: 0 });
    row('R', 'purchase request', 0, ['BOSS']);
    const eve = { who: 'EVE' };
    const submits = () => as('EVE', () => model.submit('R'));
    ask('R', [[null, 2, { line: 1, description: 'desk lamp' }], ['LAMP', 5, { line: 2 }]], eve);
    expect(submits()).toEqual(asks('BOSS'));
    approve('R');
    expect(submits()).toEqual(OK);
    expect(as('ANNA', () => model.setRequestLine({ request: 'R', line: 1 }, { item: 'LAMP' }))).toEqual(OK);
    expect(as('EVE', () => model.withdraw('R'))).toEqual(OK);
    ask('R', [['LAMP', 4, { line: 1, description: 'desk lamp' }], ['LAMP', 3, { line: 2 }]], eve);
    expect(submits()).toEqual(OK);
    expect(state('R').requests).toHaveLength(1);
  });
});

/** The thirteenth batch. */
describe('what the page showed, and a request that an administrator hands on', () => {
  const pressOn = (who: string, id: string, page: ReturnType<typeof model.approval.page> | null) => model.approval.as(who, () => model.confirm(id, SETS[who]), { page });
  const CHANGED = expect.objectContaining({ ok: false, rule: 345, toRead: 'just changed' });
  const NOT_OPENED = expect.objectContaining({ ok: false, rule: 345, toRead: 'not opened' });

  it('EX-07-244 changed after the page was read', () => {
    buys('BEN', 'P', DESKS(20));
    const page = model.approval.page('P');
    edits('BEN', 'P', { quantity: 90 });
    expect(pressOn('BOSS', 'P', page)).toEqual(CHANGED);
    expect([model.order('P').status, state('P').approvedBy, state('P').requests]).toEqual(['draft', null, []]);
    expect(pressOn('BOSS', 'P', null)).toEqual(NOT_OPENED);
    expect(model.order('P').status).toBe('draft');
    expect(pressOn('BOSS', 'P', model.approval.page('P'))).toEqual(pressed('BOSS', '9000'));
    expect(model.order('P').status).toBe('confirmed');
  });
  it('345: whatever moved it, also with the same total', () => {
    buys('BEN', 'P', DESKS(20));
    const page = model.approval.page('P');
    edits('BEN', 'P', { quantity: 10, price: 200 });
    expect(pressOn('BOSS', 'P', page)).toEqual(CHANGED);
  });
  it('345: another percentage changes the total that Confirm would set: the draft keeps it, and nobody wrote it for that', () => {
    tax();
    buys('BEN', 'P', [['DESK', 20, { price: 100, taxRate: 'VAT' }]]);
    tax(10);
    expect(press('BOSS', 'P')).toEqual(CHANGED);
    expect(state('P').writers).toEqual(['BEN']);
    expect(press('BOSS', 'P')).toEqual(pressed('BOSS', '2200'));
  });
  it('345: a press that would approve nothing is not held to what a page showed', () => {
    for (const id of ['P', 'Q', 'R']) buys('BEN', id, DESKS(20));
    const page = model.approval.page('P');
    edits('BEN', 'P', { quantity: 19 });
    expect(pressOn('ANNA', 'P', page)).toEqual(asks('BOSS'));
    expect(pressOn('ANNA', 'Q', null)).toEqual(asks('BOSS'));
    approve('Q');
    expect(pressOn('BOSS', 'Q', null)).toEqual(OK);
    // An agent never approves, so it asks.
    colleague('ANNA');
    SMALL(['BOSS', 'ANNA']);
    expect(model.approval.as('BOSS', () => model.confirm('R', SETS.BOSS), { agent: true, page: null })).toEqual(asks('ANNA'));
  });
  it('349: several ticked orders: one goes on, one waits and one has to be opened', () => {
    buys('BEN', 'A', DESKS(5));
    buys('BOSS', 'B', DESKS(101));
    buys('BEN', 'C', DESKS(20));
    expect(model.approval.confirmTicked(['A', 'B', 'C'], (id) => pressOn('BOSS', id, null))).toMatchObject([{ id: 'A', ...OK }, { id: 'B', ...asks('CHIEF') }, { id: 'C', ok: false, toRead: 'not opened' }]);
  });
  it('345: the answer names the first ten lines without a price', () => {
    row('P2', 'purchase order', 10_000, ['BOSS']);
    buys('BEN', 'P', [...DESKS(1), ...Array.from({ length: 11 }, (): Goods => ['SCREW', 1, { price: null }])]);
    expect(press('BOSS', 'P')).toEqual({ ...OK, byPressing: { who: 'BOSS', total: '100', currency: 'USD', withoutPrice: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11] } });
  });
  it('345: Submit and Post are held to it too', () => {
    ISSUES();
    draftIssue('I', [['DESK', 0]]);
    const page = model.approval.page('I');
    as('CARL', () => expect(model.save({ id: 'I', type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ line: 1, item: 'DESK', quantity: 1 }] })).toEqual(OK));
    onHandForIssue();
    expect(model.approval.as('BOSS', () => model.post('I'), { page })).toEqual(CHANGED);
    expect(onHand()).toBe('5');
    expect(posts('I', 'BOSS')).toEqual({ ...OK, byPressing: { who: 'BOSS', lines: 1 } });
  });
  it('345: whatever moves *last changed*: asked, answered, taken back, confirmed and reopened, and by no one a save that changes nothing', () => {
    buys('BEN', 'P', DESKS(20));
    const seen = [model.approval.page('P').changes];
    const moved = (work: () => unknown) => {
      expect(work()).toMatchObject(OK);
      seen.push(model.approval.page('P').changes);
      return seen.at(-1)! > seen.at(-2)!;
    };
    expect(moved(() => as('BEN', () => setLine('P', 1, { quantity: 20 })))).toBe(false);
    expect(moved(() => press('BEN', 'P'))).toBe(true);
    expect(moved(() => model.approval.reject('P', 'BOSS', 'too dear'))).toBe(true);
    expect(moved(() => press('BOSS', 'P'))).toBe(true);
  });
  it('345: an administrator hands on for the one who is named, a person beside them stays asked', () => {
    colleague('ADA', { administrator: true });
    colleague('BEN');
    colleague('CARA');
    SMALL(['BOSS', 'CHIEF']);
    buys('ANNA', 'P', DESKS(20));
    expect(press('CARA', 'P')).toEqual(asks('BOSS', 'CHIEF'));
    expect(model.approval.handOn('P', 'ADA', 'BEN', 'CHIEF')).toEqual(OK);
    expect(state('P').askedOf).toEqual(['BOSS', 'BEN']);
    expect(model.approval.handOn('P', 'ADA', 'EVE', 'CHIEF')).toEqual(refusedBy(345));
  });
  it('345: a writer who did not ask hands on: no answer counts', () => {
    colleague('BEN', { administrator: true });
    buys('BEN', 'P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
    expect(model.approval.handOn('P', 'BEN', 'CHIEF')).toEqual(OK);
    approve('P', 'CHIEF');
    expect(press('ANNA', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'CHIEF', why: 'handed on' } });
  });
  it('345: Submit answers what was approved', () => {
    ownToo(true);
    row('R', 'purchase request', 0, ['BOSS']);
    as('BOSS', () => ask('R', [['DESK', 2], ['SCREW', 5]], { who: 'BOSS' }));
    expect(as('BOSS', () => model.submit('R'))).toEqual({ ...OK, byPressing: { who: 'BOSS', lines: 2 } });
    const { changes } = model.approval.page('R');
    expect(as('ANNA', () => model.setRequestLine({ request: 'R', line: 1 }, { item: 'SCREW' }))).toEqual(OK);
    expect(model.approval.page('R').changes).toBeGreaterThan(changes);
  });
  const onHandForIssue = () => {
    expect(model.save({ id: 'START', type: 'receipt', reason: 'opening stock', to: 'MAIN', lines: [{ item: 'DESK', quantity: 5 }] })).toEqual(OK);
    expect(model.post('START')).toEqual(OK);
  };

  it.each([['ADA', 'CHIEF', OK], ['ADA', 'CARL', { ...asks('BOSS'), notCounted: { who: 'CARL', why: 'no approver' } }], ['ANNA', 'CHIEF', { ...asks('BOSS'), notCounted: { who: 'CHIEF', why: 'handed on' } }]])(
    'EX-07-245 an administrator hands a request on: %s to %s', (administrator, to, answer) => {
      colleague(administrator, { administrator: true });
      buys('ANNA', 'P', DESKS(20));
      expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
      expect(model.approval.handOn('P', administrator, to)).toEqual(OK);
      expect(state('P').askedOf).toEqual([to]);
      approve('P', to);
      expect(press('ANNA', 'P')).toEqual(answer);
      expect(state('P').approvedBy).toBe(answer === OK ? to : null);
    });
  it('345: an administrator who asked for it and hands it on: no answer counts; nobody else hands on', () => {
    colleague('CARA', { administrator: true });
    buys('ANNA', 'P', DESKS(20));
    expect(press('CARA', 'P')).toEqual(asks('BOSS'));
    expect(model.approval.handOn('P', 'CARL', 'BEN')).toEqual(refusedBy(345));
    expect(model.approval.handOn('P', 'CARA', 'BEN')).toEqual(OK);
    colleague('BEN', { approver: true });
    approve('P', 'BEN');
    expect(press('ANNA', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'BEN', why: 'handed on' } });
  });
});

/** The fifteenth batch. */
describe('one switch for what approvers write themselves, and colleagues stop asking', () => {
  const notCounted = { who: 'BOSS', why: 'wrote it' };

  it('EX-07-284 (a) and (b): the owner writes, and is in the row that counts or not', () => {
    ownToo(true);
    buys('BOSS', 'A', DESKS(20));
    expect(press('ANNA', 'A')).toEqual(asks('BOSS'));
    approve('A');
    expect(press('ANNA', 'A')).toEqual(OK);
    buys('BOSS', 'B', DESKS(120));
    expect(press('BOSS', 'B')).toEqual(asks('CHIEF'));
  });

  it('EX-07-285 the switch is turned off again', () => {
    ownToo(true);
    for (const id of ['A', 'B']) {
      buys('BOSS', id, DESKS(20));
      expect(press('BEN', id)).toEqual(asks('BOSS'));
      if (id === 'A') approve('A');
    }
    ownToo(false);
    approve('B');
    expect([press('BEN', 'A'), press('BEN', 'B')]).toEqual([OK, OK]);
    buys('BOSS', 'C', DESKS(20));
    expect(press('BOSS', 'C')).toEqual(refusedBy(345));
  });

  it('EX-07-286 a colleague stops asking', () => {
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS'));
    expect(stops('SAM')).toEqual(refusedBy(344));
    isWaiting('P', 'BOSS');
    expect(stops('ANNA')).toEqual(OK);
    expect([state('P').approval, state('P').askedOf, state('P').writers]).toEqual(['withdrawn', [], ['BEN']]);
    edits('ANNA', 'P', { quantity: 9 });
    expect(press('ANNA', 'P')).toEqual(OK);
    expect([model.order('P').total, state('P').requests.length]).toEqual(['900', 1]);
  });

  it('345: turned on after the answer, it changes nothing: whoever wrote it since does not count', () => {
    approved('P', DESKS(20));
    edits('BOSS', 'P', { quantity: 19 });
    SMALL(['CHIEF']);
    ownToo(true);
    expect(press('ANNA', 'P')).toEqual({ ...asks('CHIEF'), notCounted });
  });
  it('345: turned on between the question and the answer, it counts as it was when it was asked', () => {
    buys('ANNA', 'P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(asks('BOSS'));
    ownToo(true);
    approve('P');
    edits('BOSS', 'P', { quantity: 19 });
    SMALL(['CHIEF']);
    expect(press('ANNA', 'P')).toEqual({ ...asks('CHIEF'), notCounted });
  });
  it('345: pressed while it was off, and turned on later', () => {
    buys('ANNA', 'P', DESKS(20));
    expect(press('BOSS', 'P')).toEqual(pressed('BOSS', '2000'));
    ownToo(true);
    reopen('P');
    edits('ANNA', 'P', { quantity: 15 });
    expect(press('ANNA', 'P')).toEqual(OK);
    reopen('P');
    // More than what went on last, and no more than BOSS approved.
    edits('BOSS', 'P', { quantity: 18 });
    ownToo(false);
    expect(press('ANNA', 'P')).toEqual(expect.objectContaining({ ok: false, rule: 345, notCounted }));
  });
  it('345: who was in the row is read as it was when it was asked, and a new approver of it has nothing of the switch', () => {
    ownToo(true);
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS'));
    expect(model.approval.handOn('P', 'BOSS', 'CHIEF')).toEqual(OK);
    SMALL(['BOSS', 'CHIEF']);
    approve('P', 'CHIEF');
    edits('CHIEF', 'P', { quantity: 19 });
    SMALL(['BOSS']);
    expect(press('BEN', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'CHIEF', why: 'wrote it' } });
  });
  it('345: it is one switch for all kinds, and off at first', () => {
    expect(model.approval.settings()).toEqual({ ownToo: false });
    ISSUES();
    holds([['DESK', 10]]);
    const issue = (id: string) => as('BOSS', () => model.save({ id, type: 'issue', reason: 'sample', from: 'MAIN', lines: [{ line: 1, item: 'DESK', quantity: 1 }] }));
    for (const id of ['A', 'B']) expect(issue(id)).toEqual(OK);
    expect(posts('A', 'BOSS')).toEqual(refusedBy(345));
    ownToo(true);
    expect(posts('A', 'BOSS')).toEqual({ ...OK, byPressing: { who: 'BOSS', lines: 1 } });
    expect(posts('B')).toEqual(asks('BOSS'));
  });
  it('role table: the accounts manager turns the switch, and not who keeps master data or administers the installation', () => {
    const tries = (by: PermissionSet[]) => model.approval.saveSettings({ ownToo: true }, by);
    for (const by of [['master data'], ['accounts'], ['approver'], ['administers'], []] as PermissionSet[][]) expect(tries(by)).toEqual(refusedBy('role'));
    expect(model.approval.settings().ownToo).toBe(false);
    expect(tries(['accounts manager'])).toEqual(OK);
  });

  const SEVERAL: PermissionSet[] = ['employee', 'sales', 'purchasing', 'clerk', 'manager', 'master data', 'accounts', 'accounts manager', 'production', 'approver'];
  const waits = (kind: ApprovalRule['kind']) => {
    if (kind === 'purchase order' || kind === 'sales order') {
      as('BEN', () => (kind === 'sales order' ? sell : buy)('P', DESKS(60)));
      expect(as('BEN', () => model.confirm('P'))).toEqual(asks('BOSS'));
      return;
    }
    row('0', kind, 0, ['BOSS']);
    holds([['DESK', 10]]);
    if (kind === 'purchase request') ask('P', [['DESK', 2]], { who: 'BEN' });
    else draftIssue('P', [['DESK', 2]], kind === 'issue' ? 'sample' : undefined, kind === 'issue' ? {} : { type: 'transfer', reason: undefined, to: 'SHOP' });
    expect(as('BEN', () => (kind === 'purchase request' ? model.submit('P') : model.post('P')))).toEqual(asks('BOSS'));
  };
  it.each<[ApprovalRule['kind'], PermissionSet[]]>([
    ['sales order', ['sales']], ['purchase order', ['purchasing']], ['purchase request', []], ['issue', ['clerk', 'manager']], ['transfer', ['clerk', 'manager']],
  ])('344: who of the others stops asking about a %s: %j', (kind, allowed) => {
    waits(kind);
    for (const set of SEVERAL.filter((one) => !allowed.includes(one))) expect(model.approval.stopAsking('P', 'DORA', [set]), set).toEqual(refusedBy(344));
    expect(state('P').approval).toBe('pending');
    const { writers } = state('P');
    for (const set of allowed) {
      expect(model.approval.stopAsking('P', 'DORA', [set]), set).toEqual(OK);
      expect(state('P')).toMatchObject({ approval: 'withdrawn', writers });
      expect(as('BEN', () => (writers[0] === 'CARL' ? model.post('P') : model.confirm('P')))).toEqual(asks('BOSS'));
    }
    // Whoever asked needs no right for it, nor does an administrator of the organization.
    colleague('ADA', { administrator: true });
    expect(model.approval.stopAsking('P', 'ADA', [])).toEqual(OK);
    expect(state('P')).toMatchObject({ writers, requests: expect.arrayContaining([expect.objectContaining({ by: 'ADA', outcome: 'withdrawn' })]) });
  });
  it('344: whoever holds every set of HotERP, and wrote nothing of a purchase request, does not take it back', () => {
    waits('purchase request');
    expect(model.approval.stopAsking('P', 'DORA')).toEqual(refusedBy(344));
    expect(model.approval.stopAsking('P', 'BEN', [])).toEqual(OK);
  });
  it('344: taking it back makes nobody a writer: an approver who did so approves by pressing', () => {
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS'));
    expect(stops('BOSS')).toEqual(OK);
    expect(press('BOSS', 'P')).toEqual(pressed('BOSS', '2000'));
  });
  it('344: an agent takes back only what the person it works for asked', () => {
    colleague('ADA', { administrator: true });
    buys('BEN', 'P', DESKS(20));
    expect(press('BEN', 'P')).toEqual(asks('BOSS'));
    const agent = (who: string) => model.approval.as(who, () => model.approval.stopAsking('P', who), { agent: true });
    expect([agent('ANNA'), agent('ADA')]).toEqual([refusedBy(344), refusedBy(344)]);
    expect(agent('BEN')).toEqual(OK);
  });
});

/** Rule 345 for somebody who administers the organization, with *their own documents too* on and off. */
describe('an administrator who wrote it or asked for it', () => {
  const ada = (approver: boolean) => colleague('ADA', { administrator: true, approver });
  const handsOn = (from: string, to: string, of?: string) => model.approval.handOn('P', from, to, of);
  /** ADA's order for 2,000.00, for which ANNA presses. */
  const adas = (...asked: string[]) => {
    buys('ADA', 'P', DESKS(20));
    expect(press('ANNA', 'P')).toEqual(asks(...asked));
  };
  const notCounted = (who: string, why: string) => expect.objectContaining({ ok: true, notCounted: { who, why } });

  it.each([false, true])('without the position when it was asked, and with it at the press: %s', (gets) => {
    ownToo(true);
    ada(true);
    SMALL(['BOSS', 'ADA']);
    ada(false);
    adas('BOSS');
    approve('P', 'ADA');
    if (gets) ada(true);
    expect(press('ANNA', 'P')).toEqual(notCounted('ADA', 'wrote it'));
  });
  it('the position has ended after the approval', () => {
    ownToo(true);
    ada(true);
    SMALL(['BOSS', 'ADA']);
    adas('BOSS', 'ADA');
    approve('P', 'ADA');
    ada(false);
    expect(press('ANNA', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'ADA', why: 'no approver' } });
  });
  it('with the position at the approval and at the press it counts', () => {
    ownToo(true);
    ada(true);
    SMALL(['BOSS', 'ADA']);
    adas('BOSS', 'ADA');
    approve('P', 'ADA');
    expect(press('ANNA', 'P')).toEqual(OK);
  });
  it.each([true, false])('hands on as administrator, without the position, the switch is on: %s', (isOn) => {
    ownToo(isOn);
    ada(false);
    adas('BOSS');
    expect(handsOn('ADA', 'CHIEF', 'BOSS')).toEqual(OK);
    approve('P', 'CHIEF');
    expect(press('ANNA', 'P')).toEqual({ ...asks('BOSS'), notCounted: { who: 'CHIEF', why: 'handed on' } });
  });
  it.each([undefined, 'ADA'])('hands on their own place, of: %s', (of) => {
    ownToo(true);
    ada(true);
    SMALL(['BOSS', 'ADA']);
    adas('BOSS', 'ADA');
    expect(handsOn('ADA', 'CHIEF', of)).toEqual(OK);
    expect(state('P').askedOf).toEqual(['BOSS', 'CHIEF']);
    approve('P', 'CHIEF');
    expect(press('ANNA', 'P')).toEqual(OK);
  });
  it('moves the place of somebody else beside their own, in the row with the switch on', () => {
    ownToo(true);
    ada(true);
    SMALL(['BOSS', 'ADA']);
    adas('BOSS', 'ADA');
    expect(handsOn('ADA', 'CHIEF', 'BOSS')).toEqual(OK);
    expect(state('P').askedOf).toEqual(['CHIEF', 'ADA']);
    approve('P', 'CHIEF');
    expect(press('ANNA', 'P')).toEqual({ ...asks('BOSS', 'ADA'), notCounted: { who: 'CHIEF', why: 'handed on' } });
  });
  it.each([['wrote it', true], ['wrote it', false], ['asked', true], ['asked', false], ['neither', true], ['neither', false]] as const)(
    'moves the place of somebody else beside one that was handed to them: %s, the switch is on: %s', (what, isOn) => {
      ownToo(isOn);
      ada(false);
      colleague('BEN');
      SMALL(['BOSS', 'BEN']);
      buys(what === 'wrote it' ? 'ADA' : 'ANNA', 'P', DESKS(20));
      expect(press(what === 'asked' ? 'ADA' : 'ANNA', 'P')).toEqual(asks('BOSS', 'BEN'));
      expect(handsOn('BOSS', 'ADA')).toEqual(OK);
      expect(handsOn('ADA', 'CHIEF', 'BEN')).toEqual(OK);
      expect(state('P').askedOf).toEqual(['ADA', 'CHIEF']);
      approve('P', 'CHIEF');
      expect(press('ANNA', 'P')).toEqual(what === 'neither' ? OK : { ...asks('BOSS', 'BEN'), notCounted: { who: 'CHIEF', why: 'handed on' } });
    });
  it('nobody else moves a place that is not their own, nor one of somebody who is not asked', () => {
    colleague('BEN');
    ada(false);
    SMALL(['BOSS', 'BEN']);
    adas('BOSS', 'BEN');
    expect([handsOn('BEN', 'CHIEF', 'BOSS'), handsOn('ADA', 'CHIEF', 'EVE')]).toEqual([refusedBy(345), refusedBy(345)]);
    expect(state('P').askedOf).toEqual(['BOSS', 'BEN']);
  });
});

/** Rule 345: "the document then has no approval, an older one included". */
describe('an approval that does not count at a press never counts again', () => {
  const BOTH = asks('BOSS', 'CARA');
  /** BEN's order for 20 DESK. Above 1,000.00 BOSS and CARA are asked, and ANNA presses. */
  const begins = () => {
    colleague('CARA');
    SMALL(['BOSS', 'CARA']);
    buys('BEN', 'P', DESKS(20));
  };
  const isApproved = (by = 'BOSS') => {
    expect(press('ANNA', 'P')).toEqual(BOTH);
    approve('P', by);
  };
  const quantity = (many: number) => edits('BEN', 'P', { quantity: many });
  const reopened = (many: number) => {
    reopen('P');
    quantity(many);
    return press('ANNA', 'P');
  };
  const hasNone = (approval: string | null) => {
    expect(state('P')).toMatchObject({ approvedBy: null, byPressing: false, approval });
    expect(model.approval.kept('P')).toMatchObject({ approved: null, isGone: true });
  };
  /** It is spent, and the page still says who approved. */
  const isHistory = (by: string, approval: string | null) => {
    has(by, approval);
    expect(model.approval.kept('P')).toMatchObject({ approved: { by, isSpent: true }, isGone: false });
  };
  const has = (by: string, approval: string | null = 'approved') => expect(state('P')).toMatchObject({ approvedBy: by, approval });

  /** What makes it not count, what the press says and whom it asks, and what makes it count again once the order has gone on. */
  const CASES: [string, () => void, Answer, () => void][] = [
    ['whoever approved has written it', () => {
      isApproved();
      edits('BOSS', 'P', { due: T(9) });
    }, { ...asks('CARA'), notCounted: { who: 'BOSS', why: 'wrote it' } } as Answer, () => {}],
    ['a handing on that did not count', () => {
      colleague('ADA', { administrator: true });
      edits('ADA', 'P', { due: T(9) });
      expect(press('ANNA', 'P')).toEqual(BOTH);
      expect(model.approval.handOn('P', 'ADA', 'CHIEF', 'BOSS')).toEqual(OK);
      approve('P', 'CHIEF');
    }, { ...BOTH, notCounted: { who: 'CHIEF', why: 'handed on' } } as Answer, () => {}],
    ['the position has ended, and is given back', () => {
      isApproved();
      colleague('BOSS', {});
    }, { ...asks('CARA'), notCounted: { who: 'BOSS', why: 'no approver' } } as Answer, () => colleague('BOSS')],
    ['whoever approved is inactive, and active again', () => {
      isApproved();
      colleague('BOSS', { approver: true, active: false });
    }, { ...asks('CARA'), notCounted: { who: 'BOSS', why: 'inactive' } } as Answer, () => colleague('BOSS')],
  ];
  it.each(CASES)('asked again, withdrawn, lowered, gone on, reopened and raised: %s', (_, happens, answer, mends) => {
    begins();
    happens();
    expect(press('ANNA', 'P')).toEqual(answer);
    hasNone('pending');
    expect(stops('ANNA')).toEqual(OK);
    hasNone('withdrawn');
    quantity(5);
    expect(press('ANNA', 'P')).toEqual(OK);
    hasNone('withdrawn');
    mends();
    expect(reopened(20)).toEqual(BOTH);
  });
  it.each(CASES)('lowered below the row, gone on, reopened and raised: %s', (_, happens, _answer, mends) => {
    begins();
    happens();
    quantity(5);
    expect(press('ANNA', 'P')).toEqual(OK);
    hasNone(null);
    mends();
    expect(reopened(20)).toEqual(BOTH);
  });
  it.each(CASES)('gone on without a row: %s', (_, happens, _answer, mends) => {
    begins();
    happens();
    SMALL(['CARA'], { active: false });
    quantity(10);
    expect(press('ANNA', 'P')).toEqual(OK);
    hasNone(null);
    mends();
    SMALL(['BOSS', 'CARA']);
    expect(reopened(20)).toEqual(BOTH);
  });

  it('gone on because what went on last covers it', () => {
    begins();
    isApproved();
    quantity(15);
    expect(press('ANNA', 'P')).toEqual(OK);
    has('BOSS');
    reopen('P');
    edits('BOSS', 'P', { due: T(9) });
    expect(press('ANNA', 'P')).toEqual(OK);
    isHistory('BOSS', 'approved');
    expect(reopened(18)).toEqual(BOTH);
    hasNone('pending');
  });
  it('asked again and rejected: *rejected* stays when it goes on', () => {
    begins();
    isApproved();
    edits('BOSS', 'P', { due: T(9) });
    expect(press('ANNA', 'P')).toMatchObject(asks('CARA'));
    expect(model.approval.reject('P', 'CARA', 'too dear')).toEqual(OK);
    quantity(5);
    expect(press('ANNA', 'P')).toEqual(OK);
    hasNone('rejected');
  });
  it.each([['asked for', 'approved'], ['by pressing', null]] as const)('approved, gone on, reopened, and whoever approved changes a note: %s', (how, answer) => {
    begins();
    if (how === 'asked for') {
      isApproved();
      expect(press('ANNA', 'P')).toEqual(OK);
    } else expect(press('BOSS', 'P')).toEqual(pressed('BOSS', '2000'));
    reopen('P');
    edits('BOSS', 'P', { due: T(9) });
    expect(press('ANNA', 'P')).toEqual(OK);
    isHistory('BOSS', answer);
    // Lowered it goes on and the name stays, and raised again, within the 20 of then, it asks.
    expect(reopened(12)).toEqual(OK);
    isHistory('BOSS', answer);
    expect(reopened(18)).toEqual(BOTH);
    hasNone('pending');
    expect(stops('ANNA')).toEqual(OK);
    hasNone('withdrawn');
  });
  it('an approver presses on one whose approval is history: the name is theirs, and the answer stays', () => {
    begins();
    isApproved();
    quantity(15);
    expect(press('ANNA', 'P')).toEqual(OK);
    reopen('P');
    edits('BOSS', 'P', { quantity: 18 });
    expect(press('CARA', 'P')).toEqual(pressed('CARA', '1800'));
    has('CARA', 'approved');
    expect(model.approval.kept('P').approved).toMatchObject({ byPressing: true, isSpent: false });
  });
  it('a press that is refused leaves it as it was, also after it has gone on', () => {
    begins();
    isApproved();
    expect(press('ANNA', 'P')).toEqual(OK);
    reopen('P');
    edits('BOSS', 'P', { quantity: 25 });
    colleague('CARA', { approver: true, active: false });
    expect(press('ANNA', 'P')).toEqual(refusedBy(345));
    has('BOSS');
    expect(model.approval.kept('P').approved).toMatchObject({ isSpent: false });
  });
  it('an approval by pressing stays too, and does not count when the position is given back', () => {
    begins();
    expect(press('BOSS', 'P')).toEqual(pressed('BOSS', '2000'));
    colleague('BOSS', {});
    expect(reopened(5)).toEqual(OK);
    isHistory('BOSS', null);
    colleague('BOSS');
    expect(reopened(20)).toEqual(BOTH);
  });
  it('an approver presses: the new approval is theirs, and no answer of the old one is left', () => {
    begins();
    isApproved();
    edits('BOSS', 'P', { due: T(9) });
    expect(press('CARA', 'P')).toEqual(pressed('CARA', '2000'));
    has('CARA', null);
    expect(model.approval.kept('P').isGone).toBe(false);
  });
  it('also one that did not cover the order at that press', () => {
    begins();
    isApproved();
    edits('BOSS', 'P', { quantity: 25 });
    expect(press('ANNA', 'P')).toEqual(asks('CARA'));
    hasNone('pending');
  });
  it('a new approval counts as any other', () => {
    begins();
    isApproved();
    edits('BOSS', 'P', { due: T(9) });
    expect(press('ANNA', 'P')).toMatchObject(asks('CARA'));
    approve('P', 'CARA');
    has('CARA');
    expect(press('ANNA', 'P')).toEqual(OK);
    has('CARA');
  });

  it('a press that is refused changes nothing', () => {
    begins();
    isApproved();
    colleague('BOSS', {});
    colleague('CARA', { approver: true, active: false });
    const before = [state('P'), model.approval.kept('P'), model.approval.page('P')];
    expect(press('ANNA', 'P')).toEqual(refusedBy(345));
    expect([state('P'), model.approval.kept('P'), model.approval.page('P')]).toEqual(before);
    colleague('BOSS');
    expect(press('ANNA', 'P')).toEqual(OK);
    has('BOSS');
  });
  it('without a press in between, a position that is given back counts', () => {
    begins();
    isApproved();
    colleague('BOSS', {});
    colleague('BOSS');
    expect(press('ANNA', 'P')).toEqual(OK);
  });
  it.each([['below the row', () => quantity(5)], ['without a row', () => {
    SMALL(['BOSS'], { active: false });
    quantity(10);
  }]])('one that counts stays at a press that does not need it: %s', (_, happens) => {
    begins();
    isApproved();
    happens();
    expect(press('ANNA', 'P')).toEqual(OK);
    has('BOSS');
    SMALL(['BOSS', 'CARA']);
    expect(reopened(20)).toEqual(OK);
    expect(state('P').requests).toHaveLength(1);
  });
  it('one that counts and does not cover it stays when somebody is asked', () => {
    begins();
    isApproved();
    quantity(25);
    expect(press('ANNA', 'P')).toEqual(BOTH);
    has('BOSS', 'pending');
    expect(stops('ANNA')).toEqual(OK);
    quantity(20);
    expect(press('ANNA', 'P')).toEqual(OK);
  });
});
