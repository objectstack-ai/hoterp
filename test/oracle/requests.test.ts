import { beforeEach, describe, expect, it } from 'vitest';
import {
  ask, asked, begin, bought, buy, change, confirm, countOf, deliver, draftDocument, draftOf, holds, ITEMS, level, line, model, next, OK, onHand, orderLines, receive, refusedBy,
  reopen, requested, rows, runsLow, SCREW_IN_MAIN, sell, sendBack, setLine, sold, start, stillAsked, submit, T, takeBack, using,
} from './bench';
import { allowedOutcomes, type Deed } from './orders';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';

// The model against the worked examples of docs/stages/02/examples.md about purchase requests, and against points of rules 46, 47 and
// 49 that no example reaches. The numbers of the examples are theirs, not the model's.

beforeEach(begin);

const named = (request: string, line = 1) => ({ request: { request, line } });
const quantitiesOf = (order: string) => model.order(order).lines.map(({ item, quantity, unit }) => [item, quantity, unit]);
const askedFor = (request: string) => model.request(request).lines.map(({ item, quantity, unit }) => [item, quantity, unit]);
const lines = (request: string, ...numbers: number[]) => numbers.map((line) => ({ request, line }));
const EMPLOYEE = { by: ['employee'] satisfies PermissionSet[], who: 'Employee 1' };

describe('the worked examples', () => {
  it('EX-02-01 the whole way', () => {
    const shown = () => [onHand(), line('S').reserved, line('S').open, line('P-1').open];
    holds([['DESK', 5]]);
    sold('S', [['DESK', 12, { due: T(7) }]]);
    expect([onHand(), line('S').reserved, line('S').open]).toEqual(['5', '5', '12']);
    expect(model.requestMissing('S', 'R')).toEqual({ ok: true, made: ['R'] });
    submit('R');
    expect(model.orderRequested([{ request: 'R', line: 1 }], 'P', { supplier: 'MILL' })).toEqual({ ok: true, made: ['P-1'] });
    expect(line('P-1')).toMatchObject({ request: { request: 'R', line: 1 }, for: { order: 'S', line: 1 } });
    confirm('P-1');
    expect(shown()).toEqual(['5', '5', '12', '7']);
    expect(receive([['P-1', 1, 4]])).toEqual(OK);
    expect(shown()).toEqual(['9', '9', '12', '3']);
    const leaves = () => {
      const answer = model.deliver('S', `D${next()}`);
      expect(model.postDocument((answer as { made: string[] }).made[0])).toEqual(OK);
    };
    leaves();
    expect(shown()).toEqual(['0', '0', '3', '3']);
    expect(receive([['P-1', 1, 3]])).toEqual(OK);
    expect(shown()).toEqual(['3', '3', '3', '0']);
    leaves();
    expect(shown()).toEqual(['0', '0', '0', '0']);
    expect(asked('R')).toMatchObject({ baseQuantity: '7', ordered: '7', open: '0' });
    expect(rows()).toEqual(['5', '4', '-9', '3', '-3']);
  });

  it('EX-02-44 what a request still needs', () => {
    requested('R', [['SCREW', 500]]);
    bought('P1', [['SCREW', 2, { unit: 'box', ...named('R') }]]);
    expect(stillAsked('R')).toEqual(['400', '100']);
    buy('P2', [['SCREW', 1, { unit: 'box', ...named('R') }]]);
    expect(model.confirm('P2')).toMatchObject({ ok: false, rule: 46, orderedTwice: [{ request: 'R', line: 1, requested: '500', ordered: [{ order: 'P1', quantity: '400' }], drafts: [] }] });
    expect(model.confirm('P2', undefined, { anyway: true })).toEqual(OK);
    expect(stillAsked('R')).toEqual(['600', '0']);
    receive([['P1', 1, 150]]);
    model.closeOrder('P1');
    expect(stillAsked('R')).toEqual(['350', '150']);
    model.cancel('P2');
    expect(stillAsked('R')).toEqual(['150', '350']);
  });

  it('EX-02-45 orders from requests', () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    model.saveItem({ ...ITEMS.OIL, supplier: 'PAINTCO' });
    requested('R', [['SCREW', 500], ['OIL', 20], [null, 1, { description: 'office chair, blue' }]]);
    const ticked = [1, 2, 3].map((line) => ({ request: 'R', line }));
    const chair = { request: 'R', line: 3, why: 'no item' };
    expect(model.orderRequested(ticked, 'P')).toEqual({ ok: true, made: ['P-1', 'P-2'], leftLines: [chair] });
    expect([model.order('P-1').partner, ...quantitiesOf('P-1')]).toEqual(['MILL', ['SCREW', '500', 'piece']]);
    expect([model.order('P-2').partner, ...quantitiesOf('P-2')]).toEqual(['PAINTCO', ['OIL', '20', 'litre']]);
    expect(model.orderRequested(ticked, 'Q')).toMatchObject({ ok: true, made: [], drafts: ['P-1', 'P-2'] });
  });

  /** MAIN holds 90 SCREW, on order 200, requested 30, sold 150. */
  const lowWithOrders = () => {
    holds([['SCREW', 90]]);
    level(100, 400);
    bought('P', [['SCREW', 1, { unit: 'box' }]]);
    requested('R', [['SCREW', 30]]);
    sold('A', [['SCREW', 150]]);
  };

  it('EX-02-46 running low counts orders', () => {
    lowWithOrders();
    expect(runsLow()).toEqual({ projected: '170', low: false, suggested: null });
    sold('B', [['SCREW', 80]]);
    expect(runsLow()).toEqual({ projected: '90', low: true, suggested: '310' });
  });

  it('EX-02-47 ordering what runs low', () => {
    lowWithOrders();
    sold('B', [['SCREW', 80]]);
    expect(model.requestLow(SCREW_IN_MAIN, 'Q')).toEqual({ ok: true, made: ['Q'] });
    expect(askedFor('Q')).toEqual([['SCREW', '310', 'piece']]);
    expect(runsLow().low).toBe(true);
    submit('Q');
    expect(runsLow()).toEqual({ projected: '400', low: false, suggested: null });
  });

  it('EX-02-48 what an order is missing', () => {
    holds([['DESK', 4]]);
    sold('S', [['DESK', 10]]);
    bought('P', [['DESK', 3, { for: { order: 'S', line: 1 } }]]);
    expect(model.requestMissing('S', 'R')).toEqual({ ok: true, made: ['R'] });
    expect(askedFor('R')).toEqual([['DESK', '3', 'piece']]);
    expect(model.requestMissing('S', 'Q')).toEqual({ ok: true, made: [], drafts: ['R'] });
  });

  it.each([[200, '1', 'box'], [100, '200', 'piece']])('EX-02-73 a request in boxes, of %i at the end', (size, quantity, unit) => {
    requested('R', [['SCREW', 3, { unit: 'box' }]]);
    bought('P', [['SCREW', 400, named('R')]]);
    expect(stillAsked('R')).toEqual(['400', '200']);
    model.saveUnit('SCREW', 'box', size);
    expect(stillAsked('R')).toEqual(['400', '200']);
    model.orderRequested([{ request: 'R', line: 1 }], 'Q', { supplier: 'MILL' });
    expect(quantitiesOf('Q-1')).toEqual([['SCREW', quantity, unit]]);
  });

  it('EX-02-135 a supplier who is not there any more', () => {
    for (const code of ['WOODCO', 'MILL']) expect(model.saveSupplier({ code, active: code !== 'MILL' })).toEqual(OK);
    for (const [code, supplier] of [['BENCH', 'MILL'], ['STOOL', 'WOODCO']]) expect(model.saveItem({ code, unit: 'piece', decimals: 0, supplier })).toEqual(OK);
    const low = [{ item: 'BENCH', warehouse: 'MAIN' }];
    expect(model.saveLevel({ ...low[0], minimum: 2, target: 6 })).toEqual(OK);
    requested('R', [['STOOL', 4]]);
    const ticked = [{ request: 'R', line: 1 }];
    expect(model.orderLow(low, 'P', { supplier: 'MILL' })).toEqual(refusedBy(29));
    expect(model.orderRequested(ticked, 'P', { supplier: 'MILL' })).toEqual(refusedBy(29));
    expect(model.orders()).toEqual([]);
    expect(model.orderLow(low, 'P')).toEqual({ ok: true, made: [], left: [{ item: 'BENCH', warehouse: 'MAIN', why: 'no supplier' }] });
    expect(model.orderRequested(ticked, 'Q')).toEqual({ ok: true, made: ['Q-1'] });
    expect([model.order('Q-1').partner, quantitiesOf('Q-1')]).toEqual(['WOODCO', [['STOOL', '4', 'piece']]]);
  });

  it('EX-02-136 half a desk on a draft', () => {
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 5, target: 10 })).toEqual(OK);
    const desks = [{ item: 'DESK', warehouse: 'MAIN' }];
    ask('R', [['DESK', 2.5]]);
    expect(model.submit('R')).toEqual(refusedBy(2));
    expect(model.requestLow(desks, 'Q')).toEqual({ ok: true, made: ['Q'], partly: ['R'] });
    expect(askedFor('Q')).toEqual([['DESK', '8', 'piece']]);
    ask('R', [['DESK', 3, { line: 1 }]]);
    for (const id of ['R', 'Q']) submit(id);
    expect(runsLow()).toEqual({ projected: '11', low: false, suggested: null });
  });
  it('EX-02-146 takes off the exact quantities of several drafts, and rounds only what remains', () => {
    model.saveUnit('DESK', 'pack', '2.5');
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 5, target: 10 })).toEqual(OK);
    // 2.500025 and 2.499975 desks: 5 together.
    ask('A', [['DESK', '1.00001', { unit: 'pack' }]]);
    ask('B', [['DESK', '0.99999', { unit: 'pack' }]]);
    expect(model.requestLow([{ item: 'DESK', warehouse: 'MAIN' }], 'Q')).toEqual({ ok: true, made: ['Q'], partly: ['A', 'B'] });
    expect(askedFor('Q')).toEqual([['DESK', '5', 'piece']]);
  });
  it('EX-02-146 what drafts ask for already', () => {
    for (const [draft, rest] of [[2.5, '8'], [4, '6']] as const) {
      begin();
      requested('R', [['DESK', 10]]);
      buy('P', [['DESK', draft, named('R')]]);
      expect(model.orderRequested(lines('R', 1), 'Q', { supplier: 'MILL' })).toEqual({ ok: true, made: ['Q-1'], partly: ['P'] });
      expect(quantitiesOf('Q-1')).toEqual([['DESK', rest, 'piece']]);
    }
    // The third case is the next test.
  });
  it.each(['MAIN', 'OLD', undefined])('EX-02-147 a warehouse for the lines without one: %s', (warehouse) => {
    for (const code of ['CHAIR', 'TRANSPORT']) expect(model.saveItem({ code, unit: 'piece', decimals: 0, ...(code === 'TRANSPORT' ? { kind: 'service' as const } : {}) })).toEqual(OK);
    model.saveWarehouse('STORE');
    model.saveWarehouse('OLD', false);
    const none = { warehouse: undefined };
    requested('R', [['DESK', 10, none], ['SCREW', 500, { warehouse: 'STORE' }], ['TRANSPORT', 1, none], ['CHAIR', 6, none]]);
    buy('P', [['CHAIR', 6, named('R', 4)]]);
    const places = () => model.request('R').lines.map((one) => one.warehouse);
    const onDraft = (id: string) => model.order(id).lines.map((one) => [one.item, one.quantity, one.warehouse]);
    const answer = model.orderRequested(lines('R', 1, 2, 3, 4), 'Q', { supplier: 'MILL', warehouse });
    // The example says that CHAIR is left alone, and not for which of its two reasons.
    const chair = { request: 'R', line: 4, why: 'nothing left to order' };
    if (warehouse === 'OLD') {
      expect(answer).toEqual(refusedBy(29));
      expect([model.orders(), places()]).toEqual([['P'], [null, 'STORE', null, null]]);
    } else if (warehouse === undefined) {
      expect(answer).toEqual({ ok: true, made: ['Q-1'], drafts: ['P'], leftLines: [{ request: 'R', line: 1, why: 'no warehouse' }, chair] });
      expect([onDraft('Q-1'), places()]).toEqual([[['SCREW', '500', 'STORE'], ['TRANSPORT', '1', null]], [null, 'STORE', null, null]]);
    } else {
      expect(answer).toEqual({ ok: true, made: ['Q-1'], drafts: ['P'], leftLines: [chair] });
      expect([onDraft('Q-1'), places()]).toEqual([[['DESK', '10', 'MAIN'], ['SCREW', '500', 'STORE'], ['TRANSPORT', '1', null]], ['MAIN', 'STORE', null, null]]);
      expect(setLine('Q-1', 1, { quantity: 6 })).toEqual(OK);
      confirm('Q-1');
      expect(stillAsked('R')).toEqual(['6', '4']);
      expect(model.available('DESK', 'MAIN').projected).toBe('10');
    }
  });
  it('EX-02-148 left alone, and asked for already', () => {
    expect(model.saveItem({ code: 'BOLT', unit: 'piece', decimals: 0 })).toEqual(OK);
    expect(model.saveSupplier({ code: 'BOARD MILL' })).toEqual(OK);
    const bolt = { item: 'BOLT', warehouse: 'MAIN' };
    expect(model.saveLevel({ ...bolt, minimum: 5, target: 10 })).toEqual(OK);
    buy('P', [['BOLT', 4]], { partner: 'BOARD MILL' });
    expect(model.orderLow([bolt], 'Q')).toEqual({ ok: true, made: [], partly: ['P'], left: [{ ...bolt, why: 'no supplier' }] });
    expect(model.orderLow([bolt], 'Q', { supplier: 'BOARD MILL' })).toEqual({ ok: true, made: ['Q-1'], partly: ['P'] });
    expect([model.order('Q-1').partner, quantitiesOf('Q-1')]).toEqual(['BOARD MILL', [['BOLT', '6', 'piece']]]);
  });
  it('EX-02-153 inactive, and asked for already', () => {
    requested('R', [['SCREW', 10, { warehouse: undefined }]]);
    buy('P', [['SCREW', 10, named('R')]]);
    expect(model.saveItem({ ...ITEMS.SCREW, active: false })).toEqual(OK);
    expect(model.orderRequested(lines('R', 1), 'Q')).toEqual({ ok: true, made: [], drafts: ['P'], leftLines: [{ request: 'R', line: 1, why: 'inactive' }] });
  });

  it('EX-02-149 made inactive after it was requested', () => {
    const bolt = { code: 'BOLT', unit: 'piece', decimals: 0, supplier: 'MILL' };
    for (const item of [bolt, { ...ITEMS.SCREW, supplier: 'MILL' }]) expect(model.saveItem(item)).toEqual(OK);
    requested('R', [['BOLT', 10], ['SCREW', 5]]);
    expect(model.saveItem({ ...bolt, active: false })).toEqual(OK);
    expect(model.orderRequested(lines('R', 1, 2), 'P')).toEqual({ ok: true, made: ['P-1'], leftLines: [{ request: 'R', line: 1, why: 'inactive' }] });
    expect(quantitiesOf('P-1')).toEqual([['SCREW', '5', 'piece']]);
    expect(asked('R')).toMatchObject({ item: 'BOLT', open: '10' });
    // Active again it is ordered, and with another item on it so is that one.
    const press = (as: string) => {
      expect(model.orderRequested(lines('R', 1), as, { supplier: 'MILL' })).toEqual({ ok: true, made: [`${as}-1`] });
      return quantitiesOf(`${as}-1`);
    };
    expect(model.saveItem(bolt)).toEqual(OK);
    expect(press('Q')).toEqual([['BOLT', '10', 'piece']]);
    expect(model.deleteOrder('Q-1')).toEqual(OK);
    expect(model.saveItem({ ...bolt, active: false })).toEqual(OK);
    expect(model.setRequestLine({ request: 'R', line: 1 }, { item: 'DESK' })).toEqual(OK);
    expect(press('X')).toEqual([['DESK', '10', 'piece']]);
    expect(model.closeRequest('R')).toEqual(OK);
  });
  it('names the drafts also where nobody could order the rest', () => {
    expect(model.saveItem({ code: 'BENCH', unit: 'piece', decimals: 0 })).toEqual(OK);
    const bench = { item: 'BENCH', warehouse: 'MAIN' };
    expect(model.saveLevel({ ...bench, minimum: 5, target: 10 })).toEqual(OK);
    ask('R', [['BENCH', 4]]);
    expect(model.orderLow([bench], 'P')).toEqual({ ok: true, made: [], partly: ['R'], left: [{ ...bench, why: 'no supplier' }] });
    requested('S', [['BENCH', 6]]);
    buy('B', [['BENCH', 2, named('S')]]);
    expect(model.orderRequested(lines('S', 1), 'P')).toEqual({ ok: true, made: [], partly: ['B'], leftLines: [{ request: 'S', line: 1, why: 'no supplier' }] });
  });
  it('rounds up a remainder below a half, and names whole drafts too', () => {
    holds([['SCREW', 90]]);
    level(100, 400);
    ask('A', [['SCREW', '0.333', { unit: 'box' }]]);
    ask('B', [['SCREW', 10]]);
    // 310 − 66.6 − 10 = 233.4.
    expect(model.requestLow(SCREW_IN_MAIN, 'Q')).toEqual({ ok: true, made: ['Q'], partly: ['A', 'B'] });
    expect(askedFor('Q')).toEqual([['SCREW', '234', 'piece']]);
    expect(model.requestLow(SCREW_IN_MAIN, 'X')).toMatchObject({ made: [], drafts: ['A', 'B', 'Q'] });
  });
  it('takes off a part of a piece on a draft order for the line of a sales order', () => {
    sold('S', [['SCREW', 100]]);
    buy('P', [['SCREW', '0.333', { unit: 'box', for: { order: 'S', line: 1 } }]]);
    expect(model.requestMissing('S', 'Q')).toEqual({ ok: true, made: ['Q'], partly: ['P'] });
    expect(askedFor('Q')).toEqual([['SCREW', '34', 'piece']]);
  });
  it('EX-02-136 a box that is no unit any more', () => {
    holds([['SCREW', 90]]);
    level(100, 400);
    ask('R', [['SCREW', 1, { unit: 'box' }]]);
    expect(model.deleteUnit('SCREW', 'box')).toEqual(OK);
    expect(model.requestLow(SCREW_IN_MAIN, 'Q')).toEqual({ ok: true, made: ['Q'] });
    expect(askedFor('Q')).toEqual([['SCREW', '310', 'piece']]);
  });
  it('EX-02-136 half a desk for an order', () => {
    sold('S', [['DESK', 10]]);
    ask('R', [['DESK', 2.5, { for: { order: 'S', line: 1 } }]]);
    expect(model.requestMissing('S', 'Q')).toEqual({ ok: true, made: ['Q'], partly: ['R'] });
    expect(askedFor('Q')).toEqual([['DESK', '8', 'piece']]);
  });

  it('EX-02-74 withdrawing a request', () => {
    requested('R', [['DESK', 4]]);
    model.orderRequested([{ request: 'R', line: 1 }], 'P', { supplier: 'MILL' });
    expect(model.withdraw('R')).toEqual(refusedBy(46));
    model.cancel('P-1');
    expect(model.withdraw('R')).toEqual(OK);
    expect(model.request('R').status).toBe('draft');
  });

  it.each([[100, []], [4, [['DESK', '6', 'piece']]]])('EX-02-76 nothing is missing, with %i on hand', (stock, lines) => {
    holds([['DESK', stock]]);
    sold('S', [['DESK', 10]], { reserve: 'by hand' });
    expect(model.requestMissing('S', 'R')).toEqual({ ok: true, made: lines.length > 0 ? ['R'] : [] });
    if (lines.length > 0) expect(askedFor('R')).toEqual(lines);
  });

  it('EX-02-78 forty purchase orders for one request', () => {
    requested('R', [['DESK', 100], ['SCREW', 100]]);
    for (let i = 0; i < 40; i++) {
      const lines: Parameters<typeof buy>[1] = [['DESK', 1, named('R', 1)], ['SCREW', 1, named('R', 2)]];
      bought(`P${i}`, i % 2 === 0 ? lines : lines.reverse());
    }
    expect([stillAsked('R', 1), stillAsked('R', 2)]).toEqual([['40', '60'], ['40', '60']]);
  });

  it('EX-02-79, the first case: what is requested is not ordered twice', () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    holds([['SCREW', 90]]);
    level(200, 400);
    requested('R', [['SCREW', 100]]);
    model.orderRequested([{ request: 'R', line: 1 }], 'P');
    expect(runsLow()).toEqual({ projected: '190', low: true, suggested: '210' });
    expect(model.orderLow(SCREW_IN_MAIN, 'Q')).toEqual({ ok: true, made: ['Q-1'] });
    expect(quantitiesOf('Q-1')).toEqual([['SCREW', '210', 'piece']]);
  });

  it('EX-02-80 Withdraw and Order at the same moment', () => {
    const withdraw: Deed = (on) => void on.withdraw('R');
    const order: Deed = (on) => void on.orderRequested([{ request: 'R', line: 1 }], 'P', { supplier: 'MILL' });
    const outcomes = allowedOutcomes(
      () => using(start(), () => {
        requested('R', [['DESK', 10]]);
        return model;
      }),
      [withdraw, order],
      (on) => [on.request('R').status, on.orders()],
    );
    expect(outcomes).toEqual([['draft', []], ['submitted', ['P-1']]]);
  });

  describe('EX-02-150 requested once, ordered twice', () => {
    const DESK = (quantity: number, link: object = named('R')): Parameters<typeof buy>[1] => [['DESK', quantity, link]];
    const twice = (ordered: [string, string][], drafts: [string, string][] = []) => ({
      ok: false, rule: 46,
      orderedTwice: [{ request: 'R', line: 1, requested: '10', ordered: ordered.map(([order, quantity]) => ({ order, quantity })), drafts: drafts.map(([order, quantity]) => ({ order, quantity })) }],
    });
    const anyway = (id: string) => expect(model.confirm(id, undefined, { anyway: true })).toEqual(OK);
    beforeEach(() => requested('R', [['DESK', 10]]));

    it('row by row', () => {
      expect(model.orderRequested(lines('R', 1), 'A', { supplier: 'MILL' })).toEqual({ ok: true, made: ['A-1'] });
      confirm('A-1');
      buy('B', DESK(10));
      buy('C', DESK(4));
      // From the list nothing can be ticked, so row 2 is this too.
      expect(model.confirm('B')).toMatchObject({ ...twice([['A-1', '10']], [['C', '4']]), says: '10 were requested on line 1 of R, A-1 has ordered 10, the draft C asks for 4' });
      expect([model.order('B').status, stillAsked('R')]).toEqual(['draft', ['10', '0']]);
      anyway('B');
      expect(stillAsked('R')).toEqual(['20', '0']);
      reopen('B');
      expect(setLine('B', 1, { price: 7 })).toEqual(OK);
      confirm('B');
      reopen('B');
      expect(setLine('B', 1, { quantity: 12 })).toEqual(OK);
      expect(model.confirm('B')).toMatchObject(twice([['A-1', '10']], [['C', '4']]));
    });
    it('EX-02-155 confirmed anyway, and who did so', () => {
      bought('A', DESK(10));
      buy('B', DESK(10));
      buy('C', DESK(4));
      buy('D', DESK(0));
      const by = (who: string, tick: boolean) => model.approval.as(who, () => model.confirm('B', ['purchasing'], { anyway: tick }));
      expect(by('Buyer', false)).toMatchObject(twice([['A', '10']], [['C', '4']]));
      expect(model.confirmedAnyway('B')).toBeNull();
      expect(by('Buyer', true)).toEqual(OK);
      const kept = { who: 'Buyer', named: [{ request: 'R', line: 1, requested: '10', ordered: [{ order: 'A', quantity: '10' }], drafts: [{ order: 'C', quantity: '4' }] }] };
      expect(model.confirmedAnyway('B')).toMatchObject(kept);
      reopen('B');
      // Kept until it is confirmed the next time, not until it is reopened.
      expect(model.confirmedAnyway('B')).toMatchObject(kept);
      expect(setLine('B', 1, { price: 7 })).toEqual(OK);
      expect(model.confirmedAnyway('B')).toMatchObject(kept);
      expect(by('Another', false)).toEqual(OK);
      expect(model.confirmedAnyway('B')).toBeNull();
    });
    it('*Confirm anyway* ticked where nothing is asked leaves nothing on the order', () => {
      buy('A', DESK(10));
      anyway('A');
      expect(model.confirmedAnyway('A')).toBeNull();
    });
    it('no more than was left, and more on the only order', () => {
      bought('A', DESK(6));
      bought('B', DESK(4));
      requested('Q', [['DESK', 10]]);
      bought('D', DESK(12, named('Q')));
    });
    /** A had 10 and is closed with 7. */
    const closedWith7 = () => {
      bought('A', DESK(10));
      expect(receive([['A', 1, 7]])).toEqual(OK);
      expect(model.closeOrder('A')).toEqual(OK);
    };
    it.each([[3, true], [4, false]])('the other was closed with 7: %i more', (quantity, passes) => {
      closedWith7();
      buy('B', DESK(quantity));
      expect(model.confirm('B')).toMatchObject(passes ? OK : twice([['A', '7']]));
    });
    it('the two are confirmed at the same moment', () => {
      const confirms = (id: string): Deed => (on) => {
        const answer = on.confirm(id);
        said.set(id, answer.ok ? 'confirmed' : answer.orderedTwice!.flatMap(({ ordered }) => ordered.map(({ order }) => order)).join());
      };
      const said = new Map<string, string>();
      const outcomes = allowedOutcomes(
        () => using(start(), () => {
          requested('R', [['DESK', 10]]);
          buy('A', DESK(10));
          buy('B', DESK(10));
          return model;
        }),
        [confirms('A'), confirms('B')],
        () => [said.get('A'), said.get('B')],
      );
      expect(outcomes).toHaveLength(2);
      expect(outcomes).toEqual(expect.arrayContaining([['confirmed', 'A'], ['B', 'confirmed']]));
    });
    it('a closed order is reopened', () => {
      closedWith7();
      bought('B', DESK(3));
      reopen('A');
      expect(model.confirm('A')).toMatchObject(twice([['B', '3']]));
      expect(setLine('A', 1, { quantity: 7 })).toEqual(OK);
      confirm('A');
    });
    it('the line gets the request after it was confirmed', () => {
      bought('A', DESK(10));
      bought('B', DESK(10, {}));
      reopen('B');
      expect(setLine('B', 1, named('R'))).toEqual(OK);
      expect(model.confirm('B')).toMatchObject(twice([['A', '10']]));
    });
    it('the line loses the request and gets it again', () => {
      buy('A', DESK(10));
      bought('B', DESK(10));
      reopen('B');
      expect(setLine('B', 1, { request: undefined })).toEqual(OK);
      confirm('A');
      expect(setLine('B', 1, named('R'))).toEqual(OK);
      expect(model.confirm('B')).toMatchObject(twice([['A', '10']]));
    });

    // Points of rule 46 that no example reaches.
    it('the lines of one order for the same request line ask together', () => {
      bought('A', DESK(4));
      buy('B', [...DESK(3), ...DESK(4)]);
      expect(model.confirm('B')).toMatchObject(twice([['A', '4']]));
      expect(setLine('B', 2, { quantity: 3 })).toEqual(OK);
      confirm('B');
      // One of the two was confirmed for it, and the other is new: 6 are asked for and 3 were confirmed.
      reopen('A');
      expect(change('A', (some) => [...some, ...orderLines(DESK(1))])).toEqual(OK);
      expect(model.confirm('A')).toMatchObject(twice([['B', '6']]));
    });
    it('a cancelled order counts for nothing, a reopened one for what was confirmed, and a line added to it as a draft', () => {
      bought('A', DESK(10));
      expect(model.cancel('A')).toEqual(OK);
      bought('B', DESK(4));
      reopen('B');
      expect(change('B', ([first]) => [{ ...first, quantity: 9 }, ...orderLines(DESK(2))])).toEqual(OK);
      buy('C', DESK(7));
      expect(model.confirm('C')).toMatchObject(twice([['B', '4']], [['B', '2']]));
      expect(setLine('C', 1, { quantity: 6 })).toEqual(OK);
      confirm('C');
    });
    it('another request line is another question, each named', () => {
      requested('Q', [['DESK', 5]]);
      bought('A', [...DESK(10), ...DESK(5, named('Q'))]);
      buy('B', [...DESK(1), ...DESK(1, named('Q'))]);
      const answer = model.confirm('B');
      expect(answer.ok || answer.orderedTwice!.map(({ request, requested: asked }) => [request, asked])).toEqual([['R', '10'], ['Q', '5']]);
      expect(model.confirm('A')).toMatchObject({ ok: false, rule: 30 });
    });
  });

  it('EX-02-84 what a request still needs when goods go back', () => {
    requested('R', [['SCREW', 500]]);
    bought('P', [['SCREW', 400, named('R')]]);
    receive([['P', 1, 150]], { id: 'IN' });
    model.closeOrder('P');
    expect(stillAsked('R')).toEqual(['150', '350']);
    expect(sendBack('IN', [[1, 50]], { id: 'BACK' })).toEqual(OK);
    expect(stillAsked('R')).toEqual(['100', '400']);
    expect(takeBack('BACK')).toEqual(OK);
    expect(stillAsked('R')).toEqual(['150', '350']);
    reopen('P');
    expect(stillAsked('R')).toEqual(['400', '100']);
  });

  it('EX-02-95 what is missing while too much is reserved', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 6]]);
    sold('B', [['DESK', 4]]);
    countOf('DESK', 7);
    sold('C', [['DESK', 2]]);
    expect(model.requestMissing('A', 'R')).toEqual({ ok: true, made: [] });
    expect(model.requestMissing('C', 'Q')).toEqual({ ok: true, made: ['Q'] });
    expect(askedFor('Q')).toEqual([['DESK', '2', 'piece']]);
  });

  it('EX-02-53 the role table, its rows about requests', () => {
    requested('R', [['DESK', 1]], EMPLOYEE);
    expect(may(['employee'], 'read a sales order')).toBe(false);
    expect(model.mayReadRequest('R', EMPLOYEE)).toBe(true);
    expect(model.mayReadRequest('R', { by: ['employee'], who: 'Employee 2' })).toBe(false);
    expect(model.mayReadRequest('R', { by: ['purchasing'], who: 'Buyer' })).toBe(true);
    expect(model.orderRequested([{ request: 'R', line: 1 }], 'P', { supplier: 'MILL', by: ['purchasing'] })).toEqual({ ok: true, made: ['P-1'] });
    expect(model.confirm('P-1', ['purchasing'])).toEqual(OK);
  });
});

describe('rule 46: a request and its lines', () => {
  it('belongs to its writer until it is submitted, and then to Purchasing', () => {
    const other = { by: ['purchasing'] satisfies PermissionSet[], who: 'Buyer' };
    ask('R', [['DESK', 1]], EMPLOYEE);
    expect(model.saveRequest({ id: 'R', lines: [] }, other)).toEqual(refusedBy('role'));
    expect(model.submit('R', other)).toEqual(refusedBy('role'));
    expect(model.deleteRequest('R', other)).toEqual(refusedBy('role'));
    submit('R', EMPLOYEE);
    expect(model.saveRequest({ id: 'R', lines: [] }, EMPLOYEE)).toEqual(refusedBy(8));
    expect(model.deleteRequest('R', EMPLOYEE)).toEqual(refusedBy(8));
    expect(model.withdraw('R', other)).toEqual(refusedBy('role'));
    for (const by of [['employee'], ['sales'], ['clerk'], ['manager'], ['master data']] as PermissionSet[][]) {
      expect(model.reject('R', 'No', by)).toEqual(refusedBy('role'));
      expect(model.closeRequest('R', by)).toEqual(refusedBy('role'));
      expect(model.setRequestLine({ request: 'R', line: 1 }, { warehouse: 'SHOP' }, by)).toEqual(refusedBy('role'));
      expect(model.orderRequested([{ request: 'R', line: 1 }], 'P', { supplier: 'MILL', by })).toEqual(refusedBy('role'));
    }
    for (const by of [['clerk'], ADMINISTRATOR] as PermissionSet[][]) expect(may(by, "set a request line's ordered quantity")).toBe(false);
  });

  it('is rejected with a reason or closed, for good', () => {
    requested('R', [['DESK', 1]]);
    expect(model.reject('R', ' ')).toEqual(refusedBy('document'));
    expect(model.reject('R', 'Too dear')).toEqual(OK);
    expect(model.request('R')).toMatchObject({ status: 'rejected', reason: 'Too dear', lines: [{ open: '0' }] });
    requested('Q', [['DESK', 5]]);
    bought('P', [['DESK', 2, named('Q')]]);
    expect(model.closeRequest('Q')).toEqual(OK);
    expect(stillAsked('Q')).toEqual(['2', '0']);
    for (const id of ['R', 'Q']) {
      expect(model.withdraw(id)).toEqual(refusedBy(46));
      expect(model.submit(id)).toEqual(refusedBy(8));
      expect(model.closeRequest(id)).toEqual(refusedBy(46));
      expect(model.reject(id, 'No')).toEqual(refusedBy(46));
    }
  });

  it('keeps the base quantity from Submit on, and works it out anew when it is submitted again', () => {
    ask('R', [['SCREW', 2, { unit: 'box' }]]);
    expect(asked('R').baseQuantity).toBeNull();
    submit('R');
    model.saveUnit('SCREW', 'box', 250);
    expect(asked('R')).toMatchObject({ baseQuantity: '400', open: '400' });
    model.withdraw('R');
    expect(asked('R')).toMatchObject({ baseQuantity: null, open: '0' });
    submit('R');
    expect(asked('R').baseQuantity).toBe('500');
  });

  it('is not submitted without lines, with a line for nothing or with a unit that the item has lost', () => {
    ask('R', []);
    expect(model.submit('R')).toEqual(refusedBy(46));
    ask('R', [['DESK', 0]]);
    expect(model.submit('R')).toEqual(refusedBy(1));
    ask('Q', [[null, 0, { description: 'chair' }]]);
    expect(model.submit('Q')).toEqual(refusedBy(1));
    expect(model.saveRequest({ id: 'X', lines: [{ quantity: 1 }] })).toEqual(refusedBy('document'));
    expect(model.saveRequest({ id: 'X', lines: [{ item: 'DESK', quantity: 1, unit: 'box' }] })).toEqual(refusedBy(2));
    ask('B', [['SCREW', 1, { unit: 'box' }]]);
    model.deleteUnit('SCREW', 'box');
    expect(model.submit('B')).toEqual(refusedBy(2));
  });

  it('gets an item and a warehouse from Purchasing while no order names the line', () => {
    requested('R', [[null, 3, { description: 'long screws', unit: 'box', warehouse: undefined }], ['DESK', 2]]);
    const first = { request: 'R', line: 1 };
    expect(stillAsked('R')).toEqual(['0', '0']);
    expect(model.orderRequested([first], 'P', { supplier: 'MILL' })).toMatchObject({ made: [], leftLines: [{ ...first, why: 'no item' }] });
    // A desk has no boxes.
    expect(model.setRequestLine(first, { item: 'DESK' })).toEqual(refusedBy(2));
    expect(model.setRequestLine(first, { item: 'SCREW' })).toEqual(OK);
    expect(asked('R')).toMatchObject({ item: 'SCREW', quantity: '3', unit: 'box', description: 'long screws', baseQuantity: '600', open: '600' });
    expect(model.orderRequested([first], 'P', { supplier: 'MILL' })).toMatchObject({ made: [], leftLines: [{ ...first, why: 'no warehouse' }] });
    model.saveUnit('SCREW', 'box', 100);
    expect(model.setRequestLine(first, { warehouse: 'SHOP' })).toEqual(OK);
    expect(asked('R').baseQuantity).toBe('600');
    model.orderRequested([first], 'P', { supplier: 'MILL' });
    expect(model.setRequestLine(first, { warehouse: 'MAIN' })).toEqual(refusedBy(46));
    // The other line is not named.
    expect(model.setRequestLine({ request: 'R', line: 2 }, { warehouse: 'SHOP' })).toEqual(OK);
    model.cancel('P-1');
    expect(model.setRequestLine(first, { warehouse: 'MAIN' })).toEqual(OK);
  });

  it('is not withdrawn, rejected or given another item while a closed order names it, as a cancelled one does not', () => {
    requested('R', [['DESK', 5]]);
    bought('P', [['DESK', 2, named('R')]]);
    model.closeOrder('P');
    expect(stillAsked('R')).toEqual(['0', '5']);
    expect(model.withdraw('R')).toEqual(refusedBy(46));
    expect(model.reject('R', 'No')).toEqual(refusedBy(46));
    expect(model.setRequestLine({ request: 'R', line: 1 }, { warehouse: 'SHOP' })).toEqual(refusedBy(46));
  });

  it('is neither submitted nor changed by Purchasing with goods that do not go together', () => {
    sell('S', [['DESK', 5]]);
    ask('A', [['ASSEMBLY', 1, { warehouse: 'MAIN' }]]);
    ask('B', [['SCREW', 5, { for: { order: 'S', line: 1 } }]]);
    for (const id of ['A', 'B']) expect(model.submit(id)).toEqual(refusedBy(29));
    requested('R', [['DESK', 5, { for: { order: 'S', line: 1 } }]]);
    model.saveItem({ ...ITEMS.OIL, active: false });
    model.saveWarehouse('SHOP', false);
    for (const patch of [{ item: 'OIL' }, { warehouse: 'SHOP' }, { item: 'SCREW' }]) expect(model.setRequestLine({ request: 'R', line: 1 }, patch), JSON.stringify(patch)).toEqual(refusedBy(29));
    expect(asked('R')).toMatchObject({ item: 'DESK', warehouse: 'MAIN' });
  });

  it('is ordered with lines of its own item only, and while it is submitted', () => {
    requested('R', [['DESK', 5]]);
    ask('D', [['DESK', 5]]);
    expect(model.saveOrder({ id: 'P', kind: 'purchase', partner: 'MILL', lines: [{ item: 'DESK', quantity: 1, warehouse: 'MAIN', ...named('D') }] })).toEqual(refusedBy(46));
    buy('P', [['SCREW', 1, named('R')]]);
    expect(model.confirm('P')).toEqual(refusedBy(29));
    buy('Q', [['DESK', 1, named('R')]]);
    model.closeRequest('R');
    // Its price can still be changed, but it is not confirmed any more.
    expect(setLine('Q', 1, { price: 2 })).toEqual(OK);
    expect(model.confirm('Q')).toEqual(refusedBy(46));
  });

  it('counts an order that was confirmed before the request was closed when it is confirmed again', () => {
    requested('R', [['DESK', 5]]);
    bought('P', [['DESK', 2, named('R')]]);
    model.closeRequest('R');
    reopen('P');
    setLine('P', 1, { quantity: 4 });
    expect(model.confirm('P')).toEqual(OK);
    expect(stillAsked('R')).toEqual(['4', '0']);
  });

  it('counts anew when a line of a reopened order names another request line, or is deleted', () => {
    requested('R', [['DESK', 5], ['DESK', 6]]);
    bought('P', [['DESK', 2, named('R')], ['DESK', 1, named('R')]]);
    expect(stillAsked('R')).toEqual(['3', '2']);
    reopen('P');
    setLine('P', 1, named('R', 2));
    expect([stillAsked('R', 1), stillAsked('R', 2)]).toEqual([['1', '4'], ['2', '4']]);
    change('P', (lines) => lines.filter((one) => one.line !== 2));
    expect(stillAsked('R')).toEqual(['0', '5']);
    setLine('P', 1, { request: undefined });
    expect(stillAsked('R', 2)).toEqual(['0', '6']);
  });

  it('loses lines that only cancelled orders name, and these lose the link', () => {
    requested('R', [['DESK', 5], ['SCREW', 5]]);
    bought('P', [['DESK', 5, named('R')]]);
    model.cancel('P');
    expect(model.withdraw('R')).toEqual(OK);
    expect(model.saveRequest({ id: 'R', lines: [{ line: 2, item: 'SCREW', quantity: 5 }] })).toEqual(OK);
    expect(line('P').request).toBeNull();
    expect(model.request('R').lines.map((one) => one.line)).toEqual([2]);
    expect(model.deleteRequest('R')).toEqual(OK);
    // The same when the whole request goes.
    requested('Q', [['DESK', 5]]);
    bought('X', [['DESK', 5, named('Q')]]);
    model.cancel('X');
    model.withdraw('Q');
    expect(line('X').request).toEqual({ request: 'Q', line: 1 });
    expect(model.deleteRequest('Q')).toEqual(OK);
    expect(line('X').request).toBeNull();
  });

  it('stays without the link when the sales order line it was for is deleted', () => {
    sold('S', [['DESK', 5], ['SCREW', 1]]);
    model.requestMissing('S', 'R');
    submit('R');
    reopen('S');
    change('S', (lines) => lines.slice(1));
    expect(asked('R')).toMatchObject({ for: null, open: '5' });
  });
});

describe('rule 47: Order on request lines', () => {
  it('makes one order for several requests, and leaves out what cannot be ordered', () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    model.saveItem({ ...ITEMS.OIL, supplier: 'PAINTCO' });
    model.saveSupplier({ code: 'PAINTCO', active: false });
    requested('A', [['SCREW', 5], ['OIL', 1], ['DESK', 1], ['SCREW', 2, { warehouse: undefined }]]);
    requested('B', [['SCREW', 7]]);
    ask('C', [['SCREW', 9]]);
    expect(model.orderRequested([...lines('C', 1), ...lines('B', 1), ...lines('A', 4, 3, 2, 1)], 'P')).toEqual({
      ok: true, made: ['P-1'],
      leftLines: [
        { request: 'A', line: 2, why: 'no supplier' }, { request: 'A', line: 3, why: 'no supplier' }, { request: 'A', line: 4, why: 'no warehouse' },
        { request: 'C', line: 1, why: 'not submitted' },
      ],
    });
    expect(model.order('P-1').lines.map(({ quantity, request }) => [quantity, request!.request])).toEqual([['5', 'A'], ['7', 'B']]);
    // Whoever chooses one that is inactive hears it, whatever is ticked: C is not submitted.
    for (const ticked of [lines('A', 3), lines('C', 1)]) expect(model.orderRequested(ticked, 'Q', { supplier: 'PAINTCO' })).toEqual(refusedBy(29));
  });

  describe('with a warehouse for the lines without one', () => {
    const BLANK = { warehouse: undefined };
    const press = (as: string, more: { supplier?: string; warehouse?: string } = {}) => model.orderRequested(lines('R', 1), as, { supplier: 'MILL', warehouse: 'SHOP', ...more });
    const noWarehouse = { leftLines: [{ request: 'R', line: 1, why: 'no warehouse' }] };

    it('gives none to a line that an order names, also when something is open on it', () => {
      requested('R', [['DESK', 10, BLANK]]);
      buy('P', [['DESK', 4, named('R')]]);
      expect(press('Q')).toEqual({ ok: true, made: [], partly: ['P'], ...noWarehouse });
      confirm('P');
      // An order that is confirmed is no draft, so it is not named.
      const nothing = { ok: true, made: [], ...noWarehouse };
      expect(stillAsked('R')).toEqual(['4', '6']);
      expect(press('Q')).toEqual(nothing);
      reopen('P');
      expect(press('Q')).toEqual(nothing);
      confirm('P');
      expect(model.closeOrder('P')).toEqual(OK);
      expect(stillAsked('R')).toEqual(['0', '10']);
      expect(press('Q')).toEqual(nothing);
      expect(asked('R').warehouse).toBeNull();
    });

    it('gives it to a line that only a cancelled order names', () => {
      requested('R', [['DESK', 10, BLANK]]);
      bought('P', [['DESK', 4, named('R')]]);
      expect(model.cancel('P')).toEqual(OK);
      expect(press('Q')).toEqual({ ok: true, made: ['Q-1'] });
      expect([asked('R').warehouse, line('Q-1').warehouse, line('Q-1').quantity]).toEqual(['SHOP', 'SHOP', '10']);
      // From then on it is the line's own, also when that draft is gone.
      expect(model.deleteOrder('Q-1')).toEqual(OK);
      expect(press('X', { warehouse: 'MAIN' })).toEqual({ ok: true, made: ['X-1'] });
      expect([asked('R').warehouse, line('X-1').warehouse]).toEqual(['SHOP', 'SHOP']);
    });

    it('gives it to a line for a sales order line too, for which a receipt elsewhere reserves nothing', () => {
      sold('S', [['DESK', 10]]);
      requested('R', [['DESK', 10, { ...BLANK, for: { order: 'S', line: 1 } }]]);
      expect(model.orderRequested(lines('R', 1), 'Q', { supplier: 'MILL', warehouse: 'SHOP', by: ['purchasing'] })).toEqual({ ok: true, made: ['Q-1'] });
      expect([asked('R').warehouse, line('Q-1')]).toMatchObject(['SHOP', { warehouse: 'SHOP', for: { order: 'S', line: 1 } }]);
      confirm('Q-1');
      expect(receive([['Q-1', 1, 10]], { warehouse: 'SHOP' })).toEqual(OK);
      expect(line('S').reserved).toBe('0');
    });

    it('gives none to a service, and writes none on a line that gets onto no draft', () => {
      requested('R', [['DESK', 10, BLANK], ['ASSEMBLY', 2], [null, 1, { description: 'a lamp', ...BLANK }]]);
      ask('D', [['DESK', 3, BLANK]]);
      expect(model.orderRequested([...lines('R', 1, 2, 3), ...lines('D', 1)], 'Q', { warehouse: 'SHOP' })).toEqual({
        ok: true, made: [],
        leftLines: [
          { request: 'R', line: 1, why: 'no supplier' }, { request: 'R', line: 2, why: 'no supplier' }, { request: 'R', line: 3, why: 'no item' },
          { request: 'D', line: 1, why: 'not submitted' },
        ],
      });
      expect(model.orderRequested(lines('R', 2), 'Q', { supplier: 'MILL', warehouse: 'SHOP' })).toEqual({ ok: true, made: ['Q-1'] });
      expect(line('Q-1').warehouse).toBeNull();
      expect([...model.request('R').lines, ...model.request('D').lines].map((one) => one.warehouse)).toEqual([null, null, null, null]);
    });

    it('refuses an inactive one, whatever is ticked, and writes nothing', () => {
      model.saveWarehouse('OLD', false);
      requested('R', [['DESK', 10, BLANK], ['SCREW', 5]]);
      const before = model.request('R');
      for (const ticked of [lines('R', 1, 2), lines('R', 2)]) expect(model.orderRequested(ticked, 'Q', { supplier: 'MILL', warehouse: 'OLD' })).toEqual(refusedBy(29));
      expect([model.orders(), model.request('R')]).toEqual([[], before]);
      // An inactive supplier refuses the warehouse too.
      model.saveSupplier({ code: 'PAINTCO', active: false });
      expect(press('Q', { supplier: 'PAINTCO' })).toEqual(refusedBy(29));
      expect([model.orders(), model.request('R')]).toEqual([[], before]);
    });

    it('from then on is where the goods are expected, and Purchasing can set another once the order is gone', () => {
      requested('R', [['DESK', 10, BLANK]]);
      const projected = (warehouse: string) => model.available('DESK', warehouse).projected;
      expect([projected('MAIN'), projected('SHOP')]).toEqual(['0', '0']);
      expect(press('Q')).toEqual({ ok: true, made: ['Q-1'] });
      expect([projected('MAIN'), projected('SHOP')]).toEqual(['0', '10']);
      expect(model.setRequestLine(lines('R', 1)[0], { warehouse: 'MAIN' })).toEqual(refusedBy(46));
      expect(model.deleteOrder('Q-1')).toEqual(OK);
      expect(model.setRequestLine(lines('R', 1)[0], { warehouse: 'MAIN' })).toEqual(OK);
      expect([projected('MAIN'), projected('SHOP')]).toEqual(['10', '0']);
    });
  });

  it('names the draft that asks for a part of a line or for all of a line whose item is inactive by now, and says only that it is inactive', () => {
    requested('R', [['DESK', 10, { warehouse: undefined }], ['DESK', 4], ['DESK', 5]]);
    buy('P', [['DESK', 4, named('R', 2)], ['DESK', 2, named('R', 3)]]);
    expect(model.saveItem({ ...ITEMS.DESK, active: false })).toEqual(OK);
    const press = (...numbers: number[]) => model.orderRequested(lines('R', ...numbers), 'Q', { supplier: 'MILL', warehouse: 'SHOP' });
    expect(model.orderRequested(lines('R', 1), 'Q')).toEqual({ ok: true, made: [], leftLines: [{ request: 'R', line: 1, why: 'inactive' }] });
    expect(press(1)).toEqual({ ok: true, made: [], leftLines: [{ request: 'R', line: 1, why: 'inactive' }] });
    expect(asked('R').warehouse).toBeNull();
    expect(press(2)).toEqual({ ok: true, made: [], drafts: ['P'], leftLines: [{ request: 'R', line: 2, why: 'inactive' }] });
    expect(press(3)).toEqual({ ok: true, made: [], partly: ['P'], leftLines: [{ request: 'R', line: 3, why: 'inactive' }] });
  });

  it('names no draft beside a closed request, or a level that is not low, also because its item is inactive', () => {
    requested('R', [['DESK', 10]]);
    buy('P', [['DESK', 4, named('R')], ['SCREW', 5]]);
    expect(model.closeRequest('R')).toEqual(OK);
    expect(model.orderRequested(lines('R', 1), 'Q', { supplier: 'MILL' })).toEqual({ ok: true, made: [], leftLines: [{ request: 'R', line: 1, why: 'not submitted' }] });
    const nothing = { ok: true, made: [], left: [{ ...SCREW_IN_MAIN[0], why: 'nothing left to order' }] };
    level(100, 400);
    expect(model.saveItem({ ...ITEMS.SCREW, active: false })).toEqual(OK);
    expect(model.orderLow(SCREW_IN_MAIN, 'Q', { supplier: 'MILL' })).toEqual(nothing);
    expect(model.requestLow(SCREW_IN_MAIN, 'Q')).toEqual(nothing);
    expect(model.saveItem(ITEMS.SCREW)).toEqual(OK);
    level(0, 400);
    expect(model.orderLow(SCREW_IN_MAIN, 'Q', { supplier: 'MILL' })).toEqual(nothing);
  });

  it('names the draft that asks for a part of a line without an item', () => {
    requested('R', [[null, 3, { description: 'a lamp' }]]);
    buy('P', [['DESK', 2, named('R')]]);
    expect(model.orderRequested(lines('R', 1), 'Q', { supplier: 'MILL' })).toEqual({ ok: true, made: [], partly: ['P'], leftLines: [{ request: 'R', line: 1, why: 'no item' }] });
  });

  it('takes off what lines never confirmed hold, with what their unit holds now', () => {
    requested('R', [['SCREW', 1000]]);
    buy('P', [['SCREW', 2, { unit: 'box', ...named('R') }]]);
    model.saveUnit('SCREW', 'box', 250);
    model.orderRequested(lines('R', 1), 'Q', { supplier: 'MILL' });
    expect(quantitiesOf('Q-1')).toEqual([['SCREW', '500', 'piece']]);
    expect(model.orderRequested(lines('R', 1), 'X', { supplier: 'MILL' })).toEqual({
      ok: true, made: [], drafts: ['P', 'Q-1'], leftLines: [{ request: 'R', line: 1, why: 'nothing left to order' }],
    });
  });

  it('takes off a quantity that Confirm would refuse, and rounds up what remains', () => {
    requested('R', [['DESK', 10], ['SCREW', 100]]);
    // 0.333 × 200 = 66.6 pieces.
    buy('P', [['DESK', 2.5, named('R')], ['SCREW', '0.333', { unit: 'box', ...named('R', 2) }]]);
    expect(model.confirm('P')).toEqual(refusedBy(2));
    expect(model.orderRequested(lines('R', 1, 2), 'Q', { supplier: 'MILL' })).toEqual({ ok: true, made: ['Q-1'], partly: ['P'] });
    expect(quantitiesOf('Q-1')).toEqual([['DESK', '8', 'piece'], ['SCREW', '34', 'piece']]);
    // Together they ask for more than was requested, and then for all of it.
    expect(model.orderRequested(lines('R', 1), 'X', { supplier: 'MILL' })).toEqual({
      ok: true, made: [], drafts: ['P', 'Q-1'], leftLines: [{ request: 'R', line: 1, why: 'nothing left to order' }],
    });
  });

  it('does not name a draft that asks for nothing', () => {
    requested('R', [['SCREW', 10]]);
    buy('P', [['SCREW', 1, { unit: 'box', ...named('R') }]]);
    buy('Q', [['SCREW', 0, named('R')]]);
    expect(model.deleteUnit('SCREW', 'box')).toEqual(OK);
    expect(model.orderRequested(lines('R', 1), 'X', { supplier: 'MILL' })).toEqual({ ok: true, made: ['X-1'] });
    expect(model.orderRequested(lines('R', 1), 'Y', { supplier: 'MILL' })).toMatchObject({ made: [], drafts: ['X-1'] });
  });

  it('takes off a line that was added to a reopened order', () => {
    requested('R', [['DESK', 10]]);
    bought('P', [['DESK', 4, named('R')]]);
    reopen('P');
    change('P', (lines) => [...lines, { item: 'DESK', quantity: 5, warehouse: 'MAIN', ...named('R') }]);
    expect(stillAsked('R')).toEqual(['4', '6']);
    model.orderRequested(lines('R', 1), 'Q', { supplier: 'MILL' });
    expect(quantitiesOf('Q-1')).toEqual([['DESK', '1', 'piece']]);
    expect([model.confirm('P'), model.confirm('Q-1')]).toEqual([OK, OK]);
    expect(stillAsked('R')).toEqual(['10', '0']);
  });

  it('orders a service without a warehouse', () => {
    requested('R', [['ASSEMBLY', '2.5']]);
    model.orderRequested(lines('R', 1), 'P', { supplier: 'MILL' });
    expect(line('P-1')).toMatchObject({ item: 'ASSEMBLY', quantity: '2.5', warehouse: null });
    expect(model.confirm('P-1')).toEqual(OK);
    expect(stillAsked('R')).toEqual(['2.5', '0']);
  });

  it('begins a further order after 500 lines', () => {
    requested('R', Array.from({ length: 500 }, () => ['DESK', 1]));
    requested('Q', [['DESK', 1]]);
    const all = Array.from({ length: 500 }, (_, i) => ({ request: 'R', line: i + 1 }));
    expect(model.orderRequested([...all, ...lines('Q', 1)], 'P', { supplier: 'MILL' })).toEqual({ ok: true, made: ['P-1', 'P-2'] });
    expect(['P-1', 'P-2'].map((id) => model.order(id).lines.length)).toEqual([500, 1]);
  });

  it('on a level leaves out what draft requests ask for, and rounds up to whole pieces', () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    model.saveLevel({ item: 'SCREW', warehouse: 'MAIN', minimum: 5, target: '100.5' });
    ask('R', [['SCREW', 40], ['SCREW', 7, { warehouse: 'SHOP' }]]);
    model.orderLow(SCREW_IN_MAIN, 'P');
    expect(quantitiesOf('P-1')).toEqual([['SCREW', '61', 'piece']]);
    expect(model.orderLow(SCREW_IN_MAIN, 'Q')).toMatchObject({ made: [], drafts: ['P-1', 'R'] });
  });

  it('on a level leaves out a line that was added to a reopened order', () => {
    model.saveItem({ ...ITEMS.SCREW, supplier: 'MILL' });
    model.saveLevel({ item: 'SCREW', warehouse: 'MAIN', minimum: 50, target: 100 });
    bought('P', [['SCREW', 10]]);
    reopen('P');
    change('P', (lines) => [...lines, { item: 'SCREW', quantity: 30, warehouse: 'MAIN' }]);
    model.orderLow(SCREW_IN_MAIN, 'Q');
    expect(quantitiesOf('Q-1')).toEqual([['SCREW', '60', 'piece']]);
    expect(model.requestLow(SCREW_IN_MAIN, 'R')).toMatchObject({ made: [], drafts: ['P', 'Q-1'] });
  });
});

describe('rule 49: Request', () => {
  it('on levels makes one request, needs no supplier and says what is left out', () => {
    level(5, 9);
    model.saveLevel({ item: 'DESK', warehouse: 'SHOP', minimum: 2, target: 3 });
    model.saveLevel({ item: 'OIL', warehouse: 'MAIN', minimum: 0, target: 3 });
    const levels = [...SCREW_IN_MAIN, { item: 'DESK', warehouse: 'SHOP' }, { item: 'OIL', warehouse: 'MAIN' }];
    expect(model.requestLow(levels, 'R', EMPLOYEE)).toEqual({ ok: true, made: ['R'], left: [{ item: 'OIL', warehouse: 'MAIN', why: 'nothing left to order' }] });
    expect(model.request('R')).toMatchObject({ writer: 'Employee 1', status: 'draft', lines: [{ item: 'SCREW', quantity: '9', warehouse: 'MAIN' }, { item: 'DESK', quantity: '3', warehouse: 'SHOP' }] });
    expect(model.requestLow(SCREW_IN_MAIN, 'Q')).toMatchObject({ made: [], drafts: ['R'] });
    buy('P', [['SCREW', 1]]);
    model.deleteRequest('R', EMPLOYEE);
    model.requestLow(SCREW_IN_MAIN, 'Q');
    expect(asked('Q').quantity).toBe('8');
  });

  it('on more than 500 levels makes a further request', () => {
    const levels = Array.from({ length: 501 }, (_, i) => ({ item: `PART${i}`, warehouse: 'MAIN' }));
    for (const { item, warehouse } of levels) {
      model.saveItem({ ...ITEMS.DESK, code: item });
      model.saveLevel({ item, warehouse, minimum: 1, target: 2 });
    }
    expect(model.requestLow(levels, 'R', EMPLOYEE)).toEqual({ ok: true, made: ['R', 'R-2'] });
    expect(['R', 'R-2'].map((id) => model.request(id).lines.length)).toEqual([500, 1]);
  });

  it('for an order is needed by the day that the line is promised on', () => {
    sold('S', [['DESK', 5, { due: T(9) }], ['OIL', 2]]);
    model.requestMissing('S', 'R');
    expect(model.request('R').lines.map(({ item, neededBy }) => [item, neededBy])).toEqual([['DESK', T(9)], ['OIL', null]]);
    submit('R');
    model.orderRequested(lines('R', 1), 'P', { supplier: 'MILL' });
    expect(line('P-1')).toMatchObject({ due: null, for: { order: 'S', line: 1 } });
  });

  it('for an order counts drafts and what is ordered from requests once', () => {
    sold('S', [['DESK', 10]]);
    const link = { for: { order: 'S', line: 1 } };
    buy('P', [['DESK', 2, link]]);
    requested('R', [['DESK', 3, link]]);
    // Of the 3 requested 1 is on a draft order, which holds nothing more.
    buy('Q', [['DESK', 1, { ...link, ...named('R') }]]);
    model.requestMissing('S', 'X');
    expect(asked('X').quantity).toBe('5');
    confirm('Q');
    expect(model.requestMissing('S', 'Y')).toEqual({ ok: true, made: [], drafts: ['P', 'X'] });
    model.deleteRequest('X');
    model.requestMissing('S', 'X');
    expect(asked('X').quantity).toBe('5');
  });

  it('for an order shares what is free among its lines, after the draft deliveries of others', () => {
    holds([['DESK', 10]]);
    sold('A', [['DESK', 4]], { reserve: 'by hand' });
    draftDocument('delivery', [['A', 1, 3]]);
    sold('S', [['DESK', 5], ['DESK', 5], ['ASSEMBLY', 3], ['DESK', 1, { warehouse: 'SHOP' }]], { reserve: 'by hand' });
    model.requestMissing('S', 'R');
    expect(model.request('R').lines.map(({ quantity, warehouse, for: link }) => [quantity, warehouse, link!.line])).toEqual([['3', 'MAIN', 2], ['1', 'SHOP', 4]]);
    // What a draft holds for the line itself is there for it.
    model.deleteRequest('R');
    draftDocument('delivery', [['S', 1, 5]]);
    model.requestMissing('S', 'R');
    expect(model.request('R').lines.map(({ quantity }) => quantity)).toEqual(['3', '1']);
  });

  it('for an order finds nothing free where drafts of others hold more than there is', () => {
    holds([['DESK', 3]]);
    sold('A', [['DESK', 5]], { reserve: 'by hand' });
    draftDocument('delivery', [['A', 1, 5]]);
    sold('S', [['DESK', 4]], { reserve: 'by hand' });
    model.requestMissing('S', 'R');
    expect(asked('R').quantity).toBe('4');
  });

  it('for an order leaves a draft of others what it takes here, also when they have it reserved elsewhere', () => {
    holds([['DESK', 3]]);
    holds([['DESK', 2]], { to: 'SHOP' });
    sold('S', [['DESK', 4]], { reserve: 'by hand' });
    sold('B', [['DESK', 2, { warehouse: 'SHOP' }]]);
    expect(line('B').reserved).toBe('2');
    draftDocument('delivery', [['B', 1, 2]], { warehouse: 'MAIN' });
    model.requestMissing('S', 'R');
    expect(asked('R').quantity).toBe('3');
  });

  it('for an order counts a draft request that names no warehouse', () => {
    sold('S', [['DESK', 5]]);
    ask('D', [['DESK', 2, { warehouse: undefined, for: { order: 'S', line: 1 } }]]);
    model.requestMissing('S', 'R');
    expect(asked('R').quantity).toBe('3');
  });

  it('is refused on an order that is not live, and asks for what was confirmed on one that is reopened', () => {
    sell('S', [['DESK', 5]]);
    expect(model.requestMissing('S', 'R')).toMatchObject({ rule: 49, says: 'S is not confirmed' });
    confirm('S');
    reopen('S');
    setLine('S', 1, { quantity: 9 });
    model.requestMissing('S', 'R');
    expect(asked('R').quantity).toBe('5');
    model.closeOrder('S');
    expect(model.requestMissing('S', 'Q')).toMatchObject({ rule: 49, says: 'S is closed' });
    expect(model.requestMissing('S', 'Q', EMPLOYEE)).toEqual(refusedBy('role'));
  });

  it('for an order is for Sales alone, whoever else may read the order', () => {
    sell('S', [['DESK', 5]]);
    confirm('S');
    for (const set of ['clerk', 'manager', 'purchasing'] as const) expect(model.requestMissing('S', 'R', { who: set, by: [set] })).toEqual(refusedBy('role'));
    expect(model.requestMissing('S', 'R', { who: 'seller', by: ['sales'] })).toEqual({ ok: true, made: ['R'] });
  });

  it('for an order brings what goes to the line and no other', () => {
    holds([['DESK', 2]]);
    sold('S', [['DESK', 5], ['DESK', 4]]);
    bought('P', [['DESK', 4, { for: { order: 'S', line: 2 } }]]);
    model.requestMissing('S', 'R');
    expect(model.request('R').lines.map(({ quantity, for: link }) => [quantity, link!.line])).toEqual([['3', 1]]);
    expect(deliver([['S', 1, 2]])).toEqual(OK);
    expect(model.requestMissing('S', 'Q')).toEqual({ ok: true, made: [], drafts: ['R'] });
    expect(draftOf(draftDocument('receipt', [['P', 1, 1]])).partner).toBe('MILL');
  });
});

describe("stage 1's rules with requests", () => {
  it('rule 11: a warehouse with open lines of submitted requests stays active', () => {
    ask('R', [['DESK', 1, { warehouse: 'SHOP' }]]);
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
    expect(model.submit('R')).toEqual(refusedBy(29));
    model.saveWarehouse('SHOP', true);
    submit('R');
    expect(model.saveWarehouse('SHOP', false)).toEqual(refusedBy(11));
    model.closeRequest('R');
    expect(model.saveWarehouse('SHOP', false)).toEqual(OK);
  });

  it('rule 50: an item on a request keeps its kind, unit and decimals', () => {
    ask('R', [['DESK', 1]]);
    for (const patch of [{ kind: 'service' as const }, { unit: 'pair' }, { decimals: 2 }]) expect(model.saveItem({ ...ITEMS.DESK, ...patch })).toEqual(refusedBy(50));
    model.deleteRequest('R');
    expect(model.saveItem({ ...ITEMS.DESK, kind: 'service' })).toEqual(OK);
  });

  it('rule 48: a request without a warehouse or an item counts nowhere', () => {
    level(5, 9);
    requested('R', [['SCREW', 3, { warehouse: undefined }], [null, 4, { description: 'screws' }], ['SCREW', 1]]);
    expect(runsLow()).toEqual({ projected: '1', low: true, suggested: '8' });
  });
});
