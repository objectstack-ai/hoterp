/** Points of the rules of docs/stages/05/design.md that its examples do not reach, on the model. */
import { beforeEach, describe, expect, it } from 'vitest';
import { bought, buy, change as changePurchase, confirm, countOf, holds, line, model, onDay, OK, orderLines, receive, refusedBy, reopen as reopenPurchase, reserved, sendBack, sold, T, takeBack } from './bench';
import { addCost, begin, billed, billReversed, ordered, received, setCost } from './cost-bench';
import { change, did, material, plan, recipe, release, reopen, toMake, undo } from './making-bench';
import { buys } from './money-bench';
import { beginOutside, BRIGHT, COAT, coat, coating, FRAME_LINES, FRAME_STEPS, OAK, orderOutside, PACK, pieces, receiveWork, returned, send, sent, usualOrder, WELD, workLine } from './outside-bench';
import { workOut, type Plan, type PlanBill, type PlanBooks, type PlanItem, type PlanWorkOrder } from './planning';
import { beginPlanning, cover, everything, needs, of, pin, planItem, run, suggested } from './planning-bench';
import type { BillLine, Operation } from './model';
import type { PermissionSet } from './roles';

/** A plan for one bought item, PIN, which takes 5 days. */
const books = (rest: Partial<PlanBooks> = {}, item: Partial<PlanItem> = {}): PlanBooks => ({
  today: T(), main: 'MAIN', tooEarly: 7, lessNeeded: 5, warehouses: [{ code: 'MAIN', active: true, planned: 'with the main one' }],
  items: [{ code: 'PIN', decimals: 0, planned: 'by need', by: 'buying', days: 5, ...item }], bills: [], levels: [], stock: [], sales: [], workOrders: [], purchases: [], requests: [], ...rest,
});
const PIN = { item: 'PIN', warehouse: 'MAIN' };
const sale = (quantity: number, day: number, number = 1, rest = {}) => ({ order: `S${number}`, number, line: 1, customer: 'NORTH', ...PIN, quantity, promised: T(day), ...rest });
const purchase = (quantity: number, day: number, number = 1, rest = {}) => ({ order: `P${number}`, number, line: 1, ...PIN, quantity, confirmed: true, expected: T(day), date: T(), entered: T(), ...rest });
const asked = (quantity: number, day: number, number = 1, rest = {}) => ({ request: `R${number}`, number, line: 1, ...PIN, quantity, submitted: true, neededBy: T(day), entered: T(), ...rest });
const suggestions = (of: PlanBooks) => workOut(of).suggestions.map(({ item, quantity, neededOn, on }) => [item, Number(quantity), neededOn, on]);
const about = (of: PlanBooks) => workOut(of).messages.map(({ kind, document, would }) => [kind, document, would]);

describe('rules 251 to 253: what is planned, and where', () => {
  beforeEach(() => beginPlanning());

  it('251 what an item planned by need has to say', () => {
    const how = { item: 'PIN', by: 'buying' } as const;
    expect(model.planning.saveItem({ item: 'ASSEMBLY', by: 'buying' })).toEqual(refusedBy(251));
    expect(model.planning.saveItem({ item: 'PIN' })).toEqual(refusedBy(251));
    for (const wrong of [{ days: 1000 }, { days: -1 }, { days: 1.5 }, { together: 366 }, { smallest: 0 }, { smallest: '0.5' }, { multiples: 0 }, { multiples: '2.5' }]) {
      expect(model.planning.saveItem({ ...how, ...wrong })).toEqual(refusedBy(251));
    }
    expect(model.planning.saveItem({ ...how, days: 999, together: 365, smallest: 1, multiples: 1 })).toEqual(OK);
    expect(model.planning.saveItem({ ...how, days: 0, together: 0 })).toEqual(OK);
    expect(model.planning.saveItem({ item: 'PIN', planned: 'by level' })).toEqual(OK);
  });

  it('251 its levels are never low, and it does not become a service', () => {
    expect(model.saveLevel({ item: 'PIN', warehouse: 'MAIN', minimum: 100, target: 1000 })).toEqual(OK);
    const isLow = () => {
      model.checkLevels();
      return model.levels().find(({ item }) => item === 'PIN')?.low;
    };
    expect(isLow()).toBe(false);
    expect(model.saveItem({ ...model.item('PIN'), kind: 'service' })).toEqual(refusedBy(50));
    pin({ planned: 'by level' });
    expect(isLow()).toBe(true);
  });

  it('251 and 127 the projected quantity of an item by level counts released work orders only', () => {
    for (const item of ['DESK', 'TOP']) {
      planItem({ item, planned: 'by level', by: 'making' });
      expect(model.saveLevel({ item, warehouse: 'MAIN', minimum: 50, target: 100 })).toEqual(OK);
    }
    holds([['TOP', 40]]);
    const projected = () => {
      model.checkLevels();
      return ['DESK', 'TOP'].map((code) => model.levels().find(({ item }) => item === code)?.projected);
    };
    plan('W', 'DESK', 10);
    expect(projected()).toEqual(['0', '40']);
    release('W');
    expect(projected()).toEqual(['10', '30']);
    // What it makes comes into another warehouse.
    toMake('V', 7, 'DESK', { to: 'SHOP' });
    expect(projected()).toEqual(['10', '23']);
  });

  it('252 warehouses that are planned together', () => {
    for (const code of ['A', 'B']) model.saveWarehouse(code);
    const how = model.planning.saveWarehouse;
    expect(how('A', { with: 'B' })).toEqual(refusedBy(252));
    expect(how('A', { with: 'A' })).toEqual(refusedBy(252));
    expect(how('B', 'by itself')).toEqual(OK);
    expect(how('A', { with: 'B' })).toEqual(OK);
    expect(how('B', 'not at all')).toEqual(refusedBy(252));
    expect(model.planning.places()).toEqual({ places: { B: ['A', 'B'], MAIN: ['MAIN', 'SHOP'] }, leftOut: [] });
    expect(how('A', 'with the main one')).toEqual(OK);
    expect(how('B', 'not at all')).toEqual(OK);
    expect(model.planning.places()).toEqual({ places: { MAIN: ['A', 'MAIN', 'SHOP'] }, leftOut: ['B'] });
  });

  it('252 the main one is the main one and nothing else', () => {
    for (const code of ['A', 'B']) model.saveWarehouse(code);
    const { saveWarehouse: how, saveSettings } = model.planning;
    for (const wrong of ['by itself', 'not at all', { with: 'SHOP' }] as const) expect(how('MAIN', wrong)).toEqual(refusedBy(252));
    expect(how('A', { with: 'MAIN' })).toEqual(refusedBy(252));
    expect(how('B', 'by itself')).toEqual(OK);
    expect(how('A', { with: 'B' })).toEqual(OK);
    expect(saveSettings({ main: 'B' })).toEqual(refusedBy(252));
    expect(saveSettings({ main: 'SHOP' })).toEqual(OK);
    expect(how('A', 'with the main one')).toEqual(OK);
    // It has another choice than the default until somebody takes that back.
    expect(saveSettings({ main: 'B' })).toEqual(refusedBy(252));
    expect(how('B', 'with the main one')).toEqual(OK);
    expect(saveSettings({ main: 'B' })).toEqual(OK);
    expect(model.planning.places()).toEqual({ places: { B: ['A', 'B', 'MAIN', 'SHOP'] }, leftOut: [] });
  });

  it('252 an inactive warehouse counts, but a place named after one is not planned', () => {
    const old = { code: 'OLD', active: false };
    const of = (planned: PlanBooks['warehouses'][number]['planned'], rest: Partial<PlanBooks> = {}) =>
      books({ warehouses: [...books().warehouses, { ...old, planned }], stock: [{ item: 'PIN', warehouse: 'OLD', quantity: 6 }], sales: [sale(10, 20)], ...rest });
    expect(suggestions(of('with the main one'))).toEqual([['PIN', 4, T(20), T(15)]]);
    expect(suggestions(of('by itself'))).toEqual([['PIN', 10, T(20), T(15)]]);
    expect(workOut(of('by itself')).leftOut).toEqual(['OLD']);
    // Rule 254: the minimum of its level does not count.
    const levels = ['MAIN', 'OLD'].map((warehouse) => ({ item: 'PIN', warehouse, minimum: 3 }));
    expect(suggestions(of('with the main one', { levels, sales: [], stock: [] }))).toEqual([['PIN', 3, T(5), T()]]);
    expect(workOut(books({ main: null, sales: [sale(10, 20)] }))).toMatchObject({ suggestions: [], cover: [], leftOut: ['MAIN'] });
  });
});

describe('rules 254 to 258: needs, supplies and new suggestions', () => {
  it('255 a draft counts in full when the plan leaves out the request line that it names', () => {
    const warehouses: PlanBooks['warehouses'] = [
      { code: 'MAIN', active: true, planned: 'with the main one' }, { code: 'SHOP', active: true, planned: 'with the main one' }, { code: 'YARD', active: true, planned: 'not at all' },
    ];
    const drafts = [6, 8].map((quantity, index) => purchase(quantity, 10, index + 1, { confirmed: false, request: { document: 'R1', line: 1 } }));
    const missing = (warehouse: string, submitted: boolean) =>
      suggestions(books({ warehouses, sales: [sale(20, 10)], requests: [asked(16, 10, 1, { warehouse, submitted })], purchases: drafts })).map(([, quantity]) => quantity);
    for (const submitted of [true, false]) {
      // 16 on the request, and nothing goes beyond it.
      expect(['MAIN', 'SHOP'].map((warehouse) => missing(warehouse, submitted))).toEqual([[4], [4]]);
      // 14 on the drafts. A request may have no warehouse yet.
      expect(['YARD', ''].map((warehouse) => missing(warehouse, submitted))).toEqual([[6], [6]]);
    }
  });

  it('255 what drafts bring elsewhere is taken off a request, submitted or not', () => {
    const warehouses: PlanBooks['warehouses'] = [{ code: 'MAIN', active: true, planned: 'with the main one' }, { code: 'YARD', active: true, planned: 'not at all' }];
    const away = purchase(6, 10, 1, { confirmed: false, warehouse: 'YARD', request: { document: 'R1', line: 1 } });
    for (const submitted of [true, false]) {
      expect(suggestions(books({ warehouses, sales: [sale(20, 10)], requests: [asked(16, 10, 1, { submitted })], purchases: [away] })).map(([, quantity]) => quantity)).toEqual([10]);
    }
  });

  it('257 drafts come last on their day, and purchase orders before requests', () => {
    const sales = [sale(4, 10)];
    // What is left over is not needed.
    const left = (rest: Partial<PlanBooks>) => about(books({ sales, ...rest })).filter(([kind]) => kind === 'not needed').map(([, document]) => document);
    expect(left({ purchases: [purchase(4, 10, 1, { confirmed: false }), purchase(4, 10, 2)] })).toEqual(['P1']);
    expect(left({ purchases: [purchase(4, 10, 1), purchase(4, 10, 2)] })).toEqual(['P2']);
    expect(left({ purchases: [purchase(4, 10, 9)], requests: [asked(4, 10, 1)] })).toEqual(['R1']);
    expect(left({ purchases: [purchase(4, 10, 1, { confirmed: false })], requests: [asked(4, 10, 1)] })).toEqual(['P1']);
    expect(left({ purchases: [purchase(4, 11, 1)], requests: [asked(4, 10, 1, { submitted: false })] })).toEqual(['P1']);
  });

  it('257 lines of one document in their turn, and suggestions by product and line', () => {
    const second = { order: 'P1', line: 2 };
    expect(about(books({ sales: [sale(4, 10)], purchases: [purchase(4, 10, 1, second), purchase(4, 10)] }))).toEqual([['not needed', 'P1', null]]);
    expect(workOut(books({ sales: [sale(4, 10)], purchases: [purchase(4, 10, 1, second), purchase(4, 10)] })).messages[0].line).toBe(2);
    const made = (code: string): PlanItem => ({ code, decimals: 0, planned: 'by need', by: 'making', days: 1 });
    const of = (item: string, number: number, line = 1) => ({ ...sale(1, 20, number, { line }), item });
    const parts = (count: number) => Array.from({ length: count }, () => ({ item: 'PIN', quantity: 1 }));
    const found = workOut({
      ...books({ levels: [{ ...PIN, minimum: 2 }], sales: [sale(1, 19, 9), sale(1, 19, 10), sale(1, 19, 9, { line: 2 }), of('BOX', 1), of('ARM', 2)] }, { together: 30 }),
      items: [{ ...books().items[0], together: 30 }, made('BOX'), made('ARM')], bills: [{ item: 'BOX', makes: 1, lines: parts(2) }, { item: 'ARM', makes: 1, lines: parts(1) }],
    });
    expect(found.suggestions.find(({ item }) => item === 'PIN')?.for).toEqual(['minimum', 'S9/1', 'S9/2', 'S10/1', 'ARM', 'BOX', 'BOX']);
  });

  it('260 what is bought asks for nothing, also when it has a bill', () => {
    const wire: PlanItem = { code: 'WIRE', decimals: 0, planned: 'by need', by: 'buying' };
    // Were PIN made, this would be a circle.
    const bills = [{ item: 'PIN', makes: 1, lines: [{ item: 'WIRE', quantity: 2 }, { item: 'PIN', quantity: 1 }] }];
    const found = workOut({ ...books({ sales: [sale(4, 20)], bills }), items: [...books().items, wire] });
    expect([found.suggestions.map(({ item }) => item), found.couldNot]).toEqual([['PIN'], []]);
  });

  it('254 and 255 a line with nothing open is no need and no supply', () => {
    expect(workOut(books({ sales: [sale(0, -3)], purchases: [purchase(0, -3)], requests: [asked(0, -3)] }))).toMatchObject({ suggestions: [], messages: [], late: [] });
  });

  it('258 the days together count from the day on which it can be there', () => {
    const three = (last: number) => books({ sales: [sale(1, 1, 1), sale(1, 7, 2), sale(1, last, 3)] }, { together: 3 });
    expect(suggestions(three(8))).toEqual([['PIN', 3, T(1), T()]]);
    expect(suggestions(three(9))).toEqual([['PIN', 2, T(1), T()], ['PIN', 1, T(9), T(4)]]);
  });

  it('258 the smallest order first, then the multiple, then the decimals', () => {
    const of = (quantity: number, item: Partial<PlanItem>) => suggestions(books({ sales: [sale(quantity, 20)] }, item))[0][1];
    expect(of(3, { smallest: 10, multiples: 4 })).toBe(12);
    expect(of(13, { smallest: 10, multiples: 4 })).toBe(16);
    expect(of(10, { smallest: 10 })).toBe(10);
    expect(of(11, { smallest: 10 })).toBe(11);
  });

  it('254 materials of a work order: when it starts, or its due day less the days to make it', () => {
    const work = (rest: object) => ({ order: 'W', number: 1, product: 'BOX', to: 'MAIN', quantity: 1, live: true, entered: T(), materials: [{ line: 1, ...PIN, quantity: 2 }], ...rest });
    const box: PlanItem = { code: 'BOX', decimals: 0, planned: 'by level', by: 'making', days: 3 };
    const of = (rest: object) => suggestions({ ...books({ workOrders: [work(rest)] }), items: [...books().items, box] })[0]?.[2];
    expect(of({ start: T(9), due: T(30) })).toBe(T(9));
    expect(of({ due: T(30) })).toBe(T(27));
    expect(of({})).toBe(T());
    expect(of({ start: T(-4) })).toBe(T());
  });
});

describe('rules 259 to 261: dates and messages', () => {
  const kinds = (of: PlanBooks) => about(of).map(([kind]) => kind);

  it('259 an item that waits says for what, over every level', () => {
    const made = (code: string): PlanItem => ({ code, decimals: 0, planned: 'by need', by: 'making', days: 1 });
    const bill = (item: string, ...parts: string[]) => ({ item, makes: 1, lines: parts.map((part) => ({ item: part, quantity: 1 })) });
    const found = workOut({
      ...books(), items: [...books().items, ...['BOX', 'LID', 'KNOB'].map(made)], bills: [bill('BOX', 'LID', 'PIN'), bill('LID', 'KNOB')], sales: [{ ...sale(2, 20), item: 'BOX' }],
    });
    expect(found.couldNot).toEqual([{ item: 'KNOB', why: 'no active bill' }]);
    expect(found.suggestions.map(({ item, readyOn, waitsFor }) => [item, readyOn, waitsFor])).toEqual([['BOX', null, ['KNOB']], ['LID', null, ['KNOB']], ['PIN', T(19), []]]);
    expect(found.late).toMatchObject([{ order: 'S1', possible: null, waitsFor: ['KNOB'] }]);
  });

  it('260 a base unit that is not the one of the bill any more', () => {
    const box: PlanItem = { code: 'BOX', decimals: 0, planned: 'by need', by: 'making', days: 1 };
    const found = workOut({ ...books(), items: [...books().items, box], bills: [{ item: 'BOX', makes: 1, lines: [{ item: 'PIN', quantity: 1 }], otherUnit: true }], sales: [{ ...sale(2, 20), item: 'BOX' }] });
    expect(found).toMatchObject({ suggestions: [], couldNot: [{ item: 'BOX', why: 'another base unit' }], misses: [{ item: 'PIN', of: 'BOX' }] });
  });

  it('261 too early by more than the days in Settings, and never when they are empty', () => {
    const early = (day: number, tooEarly: number | null = 7) => kinds(books({ tooEarly, sales: [sale(4, day)], purchases: [purchase(4, 10)] }));
    expect([early(17), early(18), early(60, null), early(11, 0)]).toEqual([[], ['too early'], [], ['too early']]);
  });

  it('261 not too early when it also covers part of the minimum', () => {
    const levels = [{ ...PIN, minimum: 3 }];
    expect(kinds(books({ levels, sales: [sale(4, 40)], purchases: [purchase(7, 10)] }))).toEqual([]);
    expect(kinds(books({ levels, sales: [sale(4, 40)], purchases: [purchase(3, 5, 1), purchase(4, 10, 2)] }))).toEqual(['too early']);
  });

  it('261 less needed by more than the percentage, after rounding up as for a new order', () => {
    const less = (needed: number, item: Partial<PlanItem> = {}, lessNeeded = 5) => about(books({ lessNeeded, sales: [sale(needed, 10)], purchases: [purchase(100, 10)] }, item));
    expect([less(95), less(94), less(94, { multiples: 50 }), less(94, {}, 6)]).toEqual([[], [['less needed', 'P1', '94']], [], []]);
    expect(less(40, { smallest: 60 })).toEqual([['less needed', 'P1', '60']]);
  });

  it('261 still a draft, from the day after it should have been ordered', () => {
    const draft = (day: number, needed = day) => kinds(books({ sales: [sale(4, needed)], purchases: [purchase(4, day, 1, { confirmed: false })] }));
    expect([draft(5), draft(4), draft(4, 6)]).toEqual([[], ['still a draft'], []]);
    // A submitted request too, a confirmed order never.
    expect(kinds(books({ sales: [sale(4, 4)], requests: [asked(4, 4)] }))).toEqual(['still a draft']);
    expect(kinds(books({ sales: [sale(4, 4)], purchases: [purchase(4, 4)] }))).toEqual([]);
  });

  it('261 nothing is said about a row of zero, but a draft that its request line covers is still one', () => {
    const told = (quantity: number) => {
      const draft = { live: false, start: null, due: T(-1), entered: T(-9), materials: [] };
      const rows = { purchases: [purchase(quantity, -1, 1, { confirmed: false })], requests: [asked(quantity, -1, 1, { submitted: false })], workOrders: [{ order: 'W1', number: 1, product: 'PIN', to: 'MAIN', quantity, ...draft }] };
      const { messages, suggestions } = workOut(books({ ...rows, sales: [sale(9, 4)] }));
      return [messages.filter(({ kind }) => kind === 'still a draft').map(({ document }) => document).sort(), messages.length, suggestions.map((one) => Number(one.quantity))];
    };
    expect(told(0)).toEqual([[], 0, [9]]);
    expect(told(3)).toEqual([['P1', 'R1', 'W1'], 3, []]);
    // The request line counts for the 4, and the draft for nothing.
    const covered = { requests: [asked(4, 9)], purchases: [purchase(4, -1, 1, { confirmed: false, request: { document: 'R1', line: 1 } })], sales: [sale(4, 9)] };
    expect(about(books(covered))).toEqual([['still a draft', 'P1', T(-6)]]);
  });

  it('261 "still a draft" is seen for seven days at most', () => {
    beginPlanning();
    needs([4, 4]);
    buy('P', [['PIN', 4, { due: T(4) }]]);
    run();
    const [{ id }] = model.planning.messages();
    expect(model.planning.seen(id)).toEqual(OK);
    expect(model.planning.messages()).toEqual([]);
    expect(onDay(6, () => model.planning.messages())).toEqual([]);
    expect(onDay(7, () => model.planning.messages())).toHaveLength(1);
  });

  it('261 a day that is only counted from today does not bring back what was seen', () => {
    beginPlanning();
    // Neither order says a day: one comes five days from today, and the other is needed today.
    bought('P', [['PIN', 4]]);
    sold('S', [['PIN', 4]]);
    run();
    const shown = () => model.planning.messages().map(({ kind, day, would }) => [kind, day, would]);
    expect(shown()).toEqual([['needed earlier', T(5), T()]]);
    expect(model.planning.seen(model.planning.messages()[0].id)).toEqual(OK);
    onDay(1, () => run());
    expect(shown()).toEqual([]);
    expect(model.changeDates('P', [1], T(9))).toEqual(OK);
    onDay(1, () => run());
    expect(shown()).toEqual([['needed earlier', T(9), T(1)]]);
  });

  it('261 the day that a message names is the own one, also when it has passed', () => {
    const named = (rest: Partial<PlanBooks>, item: Partial<PlanItem> = {}) => workOut(books(rest, item)).messages.map(({ kind, would, restsOn }) => [kind, would, restsOn.would]);
    const purchases = [purchase(4, 10)];
    expect(named({ purchases, sales: [sale(4, -2)] })).toEqual([['needed earlier', T(-2), T(-2)]]);
    expect(named({ purchases, sales: [sale(4, 0, 1, { promised: null })] })).toEqual([['needed earlier', T(), null]]);
    // A draft: 5 days before its own day, or before the first need if that is later, both as they are.
    const drafts = (day: number) => [purchase(4, day, 1, { confirmed: false })];
    const ordered = (day: number) => [['still a draft', T(day), T(day)]];
    expect(named({ purchases: drafts(3), sales: [sale(4, 3)] })).toEqual(ordered(-2));
    expect(named({ purchases: drafts(-3), sales: [sale(4, 4)] })).toEqual(ordered(-1));
    expect(named({ purchases: drafts(-2), sales: [sale(4, -1)] }, { days: 8 })).toEqual(ordered(-9));
    expect(named({ purchases: drafts(-3), sales: [sale(4, -4)] })).toEqual(ordered(-8));
    expect(named({ purchases: drafts(-3), sales: [sale(4, 0, 1, { promised: null })] })).toEqual([['still a draft', T(-5), null]]);
    expect(named({ purchases: drafts(1), sales: [sale(4, 0, 1, { promised: null })] })).toEqual([['needed earlier', T(), null], ...ordered(-4)]);
    // What is there the same day is late from the day after, unless it is needed only now.
    const atOnce = (day: number) => named({ purchases: drafts(day), sales: [sale(4, day)] }, { days: 0 });
    expect([atOnce(0), atOnce(-3)]).toEqual([[], ordered(-3)]);
    expect(named({ purchases: drafts(-19), sales: [sale(4, 0)] }, { days: 0 })).toEqual([]);
  });

  it('261 what a minimum asks for moves on every night, over all levels', () => {
    // DESK takes 2 days, LEG 3 and PIN 5: with a minimum of 4 desks for T+10, legs are needed on T+8 and pins on T+5.
    const items: PlanItem[] = [{ code: 'DESK', decimals: 0, planned: 'by need', by: 'making', days: 2, multiples: 5 }, { code: 'LEG', decimals: 0, planned: 'by need', by: 'making', days: 3 }, ...books().items];
    const bills = [{ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 1 }] }, { item: 'LEG', makes: 1, lines: [{ item: 'PIN', quantity: 1 }] }];
    const named = (rest: Partial<PlanBooks>) => workOut(books({ items, bills, ...rest })).messages.map(({ kind, item, would, restsOn }) => [kind, item, would, restsOn.would]);
    // The fifth desk is for a customer, so this is not for the minimum only.
    const opened = { levels: [{ item: 'DESK', warehouse: 'MAIN', minimum: 4 }], sales: [sale(1, 60, 1, { item: 'DESK' })] };
    const wanted = { sales: [sale(5, 10, 1, { item: 'DESK' })] };
    const coming = [purchase(5, 30)];
    expect(named({ ...opened, purchases: coming })).toEqual([['needed earlier', 'PIN', T(5), null]]);
    expect(named({ ...wanted, purchases: coming })).toEqual([['needed earlier', 'PIN', T(5), T(5)]]);
    const tooEarly = 2;
    expect(named({ ...opened, tooEarly, purchases: [purchase(5, 1)] })).toEqual([['too early', 'PIN', T(5), null]]);
    expect(named({ ...opened, purchases: [purchase(5, 30, 1, { item: 'LEG' })] })).toEqual([['needed earlier', 'LEG', T(8), null]]);
    // A work order that is only for the minimum has a day of its own. A leg is left over for a customer.
    const work = { order: 'W', number: 1, product: 'DESK', to: 'MAIN', quantity: 4, live: true, start: T(8), due: T(10), entered: T(), materials: [{ line: 1, item: 'LEG', warehouse: 'MAIN', quantity: 4 }] };
    const inFives = { items: items.map((one) => (one.code === 'LEG' ? { ...one, multiples: 5 } : one)), workOrders: [work], sales: [sale(1, 60, 1, { item: 'LEG' })] };
    expect(named({ ...opened, ...inFives, purchases: coming })).toEqual([['needed earlier', 'PIN', T(5), T(5)]]);
    // What should have begun before today begins today. A day that comes out as today by itself is one of its own.
    const promised = (day: number) => named({ sales: [sale(5, day, 1, { item: 'DESK' })], purchases: coming });
    expect([promised(4), promised(5), promised(6)]).toEqual([[['needed earlier', 'PIN', T(), null]], [['needed earlier', 'PIN', T(), T()]], [['needed earlier', 'PIN', T(1), T(1)]]]);
    const atOnce = { items: items.map((one) => ({ ...one, days: 0 })), purchases: coming };
    expect([-4, 0].map((day) => named({ ...atOnce, sales: [sale(5, day, 1, { item: 'DESK' })] }))).toEqual([[['needed earlier', 'PIN', T(), null]], [['needed earlier', 'PIN', T(), T()]]]);
  });

  it('261 what the day of a message rests on', () => {
    const work = (rest: object) => ({ order: 'W', number: 1, product: 'PIN', to: 'MAIN', quantity: 4, live: true, entered: T(-9), materials: [], ...rest });
    const on = (rest: Partial<PlanBooks>) => workOut(books(rest)).messages[0].restsOn.day;
    expect(on({ workOrders: [work({})] })).toBe(null);
    expect(on({ workOrders: [work({ start: T(2) })] })).toBe(T(7));
    expect(on({ workOrders: [work({ due: T(2) })] })).toBe(T(2));
    expect(on({ workOrders: [work({ live: false })] })).toBe(T(-4));
    const bare = { expected: null };
    expect(on({ purchases: [purchase(4, 0, 1, bare)] })).toBe(null);
    expect(on({ purchases: [purchase(4, 0, 1, { ...bare, date: T(3) })] })).toBe(T(8));
    expect(on({ purchases: [purchase(4, -2)] })).toBe(T(-2));
  });

  it('262 a run that is overtaken twice takes the plan before it reads again', () => {
    beginPlanning();
    needs([4, 10], [5, 12], [6, 14]);
    run();
    expect(model.planning.calculate('Ann')).toEqual(OK);
    const attempt = model.planning.begin()!;
    const accepting = (id: string) => model.planning.accept('order', of('PIN').slice(0, 1), id).ok;
    for (const id of ['A', 'B']) {
      expect(model.planning.readAndCalculate(attempt)).toBe(true);
      expect(accepting(id)).toBe(true);
      expect(model.planning.take(attempt)).toBe(id === 'A' ? 'read again' : 'writing');
    }
    expect(accepting('C')).toBe(false);
    expect(model.planning.write(attempt)).toBe(true);
    expect(model.planning.suggestions().filter(({ item }) => item === 'PIN')).toMatchObject([{ quantity: '6' }]);
    expect(model.planning.runs().map(({ id, status }) => [id, status])).toEqual([[1, 'done'], [2, 'done']]);
  });

  /** DESK takes 2 days and is on a work order for 5, from T+8 to T+10, that needs 5 PIN. They come on T+30. */
  const making = (rest: Partial<PlanBooks> = {}, material = 'PIN') => books({
    items: [...books().items, { code: 'DESK', decimals: 0, planned: 'by need', by: 'making', days: 2 }], purchases: [purchase(5, 30)],
    workOrders: [{ order: 'W', number: 1, product: 'DESK', to: 'MAIN', quantity: 5, live: true, start: T(8), due: T(10), entered: T(), materials: [{ line: 1, item: material, warehouse: 'MAIN', quantity: 5 }] }], ...rest,
  });
  const desks = (quantity: number, day: number) => sale(quantity, day, 1, { item: 'DESK' });

  it('254 a work order that is only for the minimum hurries nobody', () => {
    const levels = [{ item: 'DESK', warehouse: 'MAIN', minimum: 5 }];
    expect(about(making({ levels }))).toEqual([]);
    // What is suggested for it is for the minimum only, on the day it starts.
    expect(workOut(making({ levels, purchases: [] })).suggestions.filter(({ item }) => item === 'PIN')).toMatchObject([{ quantity: '5', neededOn: T(8), minimumOnly: true, openedByMinimum: false, lateBy: 0 }]);
    // Also what it has too much covers a customer: then it is not.
    expect(about(making({ levels: [{ ...levels[0], minimum: 4 }], sales: [desks(1, 60)] }))).toEqual([['needed earlier', 'P1', T(8)]]);
    expect(about(making({ sales: [desks(5, 10)] }))).toEqual([['needed earlier', 'P1', T(8)]]);
    // The same for a material that no bill names and whose code comes first.
    const items: PlanItem[] = [{ code: 'BOLT', decimals: 0, planned: 'by need', by: 'buying' }, { code: 'DESK', decimals: 0, planned: 'by need', by: 'making', days: 2 }];
    const bolts = { items, purchases: [purchase(5, 30, 1, { item: 'BOLT' })] };
    expect(about(making({ ...bolts, levels }, 'BOLT'))).toEqual([]);
    expect(about(making({ ...bolts, sales: [desks(5, 10)] }, 'BOLT'))).toEqual([['needed earlier', 'P1', T(8)]]);
  });

  it('257 on one day a work order comes before the minimum, also when it is only for one', () => {
    const levels = [{ item: 'DESK', warehouse: 'MAIN', minimum: 5 }, { item: 'PIN', warehouse: 'MAIN', minimum: 3 }];
    const works = making().workOrders.map((one) => ({ ...one, start: T(5) }));
    const { suggestions: [first] } = workOut(making({ levels, workOrders: works, purchases: [] }));
    expect(first).toMatchObject({ item: 'PIN', quantity: '8', for: ['W/1', 'minimum'], minimumOnly: true, openedByMinimum: false });
  });

  it('259 rework that has nothing to take its product from waits for itself', () => {
    const waits = workOut(making({ sales: [desks(5, 10)] }, 'DESK'));
    expect(waits.stuck).toEqual([{ order: 'W', item: 'DESK' }]);
    expect(waits.late).toMatchObject([{ order: 'S1', possible: null, waitsFor: ['DESK'] }]);
    const there = workOut(making({ sales: [desks(5, 10)], stock: [{ item: 'DESK', warehouse: 'MAIN', quantity: 5 }] }, 'DESK'));
    expect([there.stuck, there.late]).toEqual([[], []]);
  });

  describe('257 rework', () => {
    /** A work order that makes PIN out of PIN, from T+2 to T+4. */
    const work = (quantity: number, number = 1, rest: Partial<PlanWorkOrder> = {}): PlanWorkOrder =>
      ({ order: `W${number}`, number, product: 'PIN', to: 'MAIN', quantity, live: true, start: T(2), due: T(4), entered: T(), materials: [{ line: 1, ...PIN, quantity }], ...rest });
    /** The stuck ones, what is suggested, and which documents come too late for what they cover. */
    const look = (rest: Partial<PlanBooks>, item?: Partial<PlanItem>) => {
      const { stuck, suggestions, messages } = workOut(books({ tooEarly: null, workOrders: [work(10)], ...rest }, item));
      return [stuck.map(({ order }) => order), suggestions.map(({ quantity }) => Number(quantity)), messages.map(({ kind, document }) => `${kind} ${document}`)];
    };
    const customer = [sale(10, 60)];
    const later = (quantity: number, rest = {}) => [purchase(quantity, 30, 1, rest)];

    it('takes from its own order only when there is not enough else, and then first', () => {
      expect(look({ purchases: later(10), sales: customer })).toEqual([[], [], ['needed earlier P1']]);
      expect(look({ purchases: later(10, { confirmed: false }), sales: customer })).toEqual([[], [], ['needed earlier P1']]);
      expect(look({ requests: [asked(10, 30)], sales: customer })).toEqual([[], [], ['needed earlier R1']]);
      // The 9 are for the customer then.
      expect(look({ purchases: later(9), sales: customer })).toEqual([['W1'], [1], ['needed earlier W1']]);
      // The stock counts as well, and stays there for others when it is not enough.
      const stock = (quantity: number) => [{ ...PIN, quantity }];
      expect(look({ stock: stock(4), purchases: later(6), sales: customer })).toEqual([[], [], ['needed earlier P1']]);
      expect(look({ stock: stock(4), purchases: later(3), sales: [sale(4, 5)] })).toEqual([['W1'], [], ['needed earlier W1', 'not needed P1']]);
      expect(workOut(books({ workOrders: [work(10)], stock: stock(4), purchases: later(3), sales: [sale(4, 5)] })).late).toEqual([]);
      // Of what it needs 4 are reserved: for the other 6 there is enough.
      const reserving = [work(10, 1, { materials: [{ line: 1, ...PIN, quantity: 10, reserved: 4 }] })];
      expect(look({ workOrders: reserving, stock: stock(4), purchases: later(6), sales: customer })).toEqual([[], [], ['needed earlier P1']]);
      // Only what nobody took before it.
      expect(look({ purchases: [purchase(10, 3)], sales: [sale(1, 1), sale(9, 60, 2)] })).toEqual([['W1'], [], ['needed earlier P1', 'needed earlier W1']]);
      // More than it makes: the rest from the others.
      expect(look({ workOrders: [work(6, 1, { materials: [{ line: 1, ...PIN, quantity: 10 }] })], purchases: later(9), sales: [sale(5, 60)] })).toEqual([['W1'], [], ['needed earlier W1', 'needed earlier P1']]);
    });

    it('takes from other rework last', () => {
      // W2 is there on T+4, long before the purchase orders, of which there are enough for both.
      const both = { workOrders: [work(10), work(10, 2)], sales: [sale(20, 60)] };
      expect(look({ ...both, purchases: [...later(10), purchase(10, 31, 2)] })).toEqual([[], [], ['needed earlier P1', 'needed earlier P2']]);
      // Without them each has only the other.
      expect(look(both)).toEqual([['W1', 'W2'], [20], ['needed earlier W1', 'needed earlier W2']]);
      // It has taken its materials already: then it is a supply like any other.
      const other = work(10, 2, { materials: [{ line: 1, ...PIN, quantity: 0 }] });
      expect(look({ workOrders: [work(10), other], purchases: later(10), sales: [sale(20, 60)] })).toEqual([[], [], ['needed earlier W2']]);
      // One whose material is reserved already comes last all the same.
      const reserved = work(10, 2, { materials: [{ line: 1, ...PIN, quantity: 10, reserved: 10 }] });
      expect(look({ workOrders: [work(10), reserved], stock: [{ ...PIN, quantity: 10 }], purchases: later(10), sales: [sale(20, 60)] })).toEqual([[], [], ['needed earlier P1']]);
      // What a work order makes out of something else is a supply like any other.
      const made = work(10, 2, { materials: [{ line: 1, item: 'SCREW', warehouse: 'MAIN', quantity: 10 }] });
      expect(look({ workOrders: [work(10), made], purchases: later(10), sales: [sale(20, 60)] })).toEqual([[], [], ['needed earlier W2']]);
      // A customer takes by day, whatever it is made of.
      expect(look({ purchases: [...later(10), purchase(10, 31, 2)], sales: customer })).toEqual([[], [], ['needed earlier P1', 'not needed P2']]);
      expect(look({ workOrders: [other], purchases: later(10), sales: customer })).toEqual([[], [], ['not needed P1']]);
    });
  });

  describe('257 rework over several places', () => {
    const PLACES = ['MAIN', 'SHOP', 'YARD', 'BACK'];
    /** 10 PIN out of 10 PIN, from one warehouse into another. W1 takes them on T+2, before all others, and they are there on T+4. */
    const work = (number: number, from: string, to: string, rest: Partial<PlanWorkOrder> & { needs?: number; reserved?: number } = {}): PlanWorkOrder => {
      const { needs: quantity = 10, reserved = 0, ...others } = rest;
      return { order: `W${number}`, number, product: 'PIN', to, quantity: 10, live: true, start: T(number === 1 ? 2 : 3), due: T(4), entered: T(), materials: [{ line: 1, item: 'PIN', warehouse: from, quantity, reserved }], ...others };
    };
    /** Every place is planned by itself, and a purchase order brings 10 on T+30 to where W1 takes its material. */
    const plan = (workOrders: PlanWorkOrder[], rest: Partial<PlanBooks> = {}) => workOut(books({
      tooEarly: null, lessNeeded: 100, workOrders, warehouses: PLACES.map((code) => ({ code, active: true, planned: code === 'MAIN' ? 'with the main one' : 'by itself' })),
      purchases: [purchase(10, 30, 1, { warehouse: workOrders[0].materials[0].warehouse })], ...rest,
    }));
    /** What is needed on that day, which is W1's. */
    const neededOn = ({ messages }: Plan, day: number) => messages.filter((one) => one.kind === 'needed earlier' && one.would === T(day)).map(({ document }) => document);
    const first = (workOrders: PlanWorkOrder[], rest?: Partial<PlanBooks>) => neededOn(plan(workOrders, rest), 2);

    it('takes last from what could come to wait for it, over any number of places', () => {
      // W2 brings it where W1 takes it. Out of SHOP it could wait for W1 only if W1, or somebody who waits for W1, brings something there.
      expect(first([work(1, 'MAIN', 'MAIN'), work(2, 'SHOP', 'MAIN')])).toEqual(['W2']);
      expect(first([work(1, 'MAIN', 'SHOP'), work(2, 'SHOP', 'MAIN')])).toEqual(['P1']);
      expect(first([work(1, 'MAIN', 'YARD'), work(2, 'SHOP', 'MAIN')])).toEqual(['W2']);
      expect(first([work(1, 'MAIN', 'YARD'), work(2, 'SHOP', 'MAIN'), work(3, 'YARD', 'SHOP')])).toEqual(['P1']);
      expect(first([work(1, 'MAIN', 'BACK'), work(2, 'SHOP', 'MAIN'), work(3, 'YARD', 'SHOP'), work(4, 'BACK', 'YARD')])).toEqual(['P1']);
      expect(first([work(1, 'MAIN', 'BACK'), work(2, 'SHOP', 'MAIN'), work(3, 'YARD', 'SHOP'), work(4, 'MAIN', 'YARD')])).toEqual(['W2']);
      // W1 itself is no way round: what goes on from MAIN goes on without it.
      expect(first([work(1, 'MAIN', 'YARD'), work(2, 'SHOP', 'MAIN'), work(3, 'MAIN', 'SHOP')])).toEqual(['W2']);
      expect(first([work(1, 'MAIN', 'MAIN'), work(2, 'SHOP', 'MAIN'), work(3, 'MAIN', 'SHOP')])).toEqual(['P1']);
    });

    it('goes by what is still to be taken and to be made, and by the place', () => {
      const round = (second: object, third: object = {}) => first([work(1, 'MAIN', 'YARD'), work(2, 'SHOP', 'MAIN', second), work(3, 'YARD', 'SHOP', third)]);
      expect(round({ reserved: 10 }, { reserved: 10 })).toEqual(['P1']);
      expect(round({ live: false }, { live: false })).toEqual(['P1']);
      expect(round({ needs: 0 })).toEqual(['W2']);
      expect(round({}, { needs: 0 })).toEqual(['W2']);
      expect(round({}, { quantity: 0 })).toEqual(['W2']);
      expect(round({}, { product: 'SCREW' })).toEqual(['W2']);
      expect(round({}, { materials: [{ line: 1, item: 'SCREW', warehouse: 'YARD', quantity: 10 }] })).toEqual(['W2']);
      // Several materials: one of them is enough.
      expect(round({}, { materials: [{ line: 1, item: 'SCREW', warehouse: 'BACK', quantity: 10 }, { line: 2, item: 'PIN', warehouse: 'YARD', quantity: 10 }] })).toEqual(['P1']);
      // A warehouse planned with another one is the same place, and one that is not planned is none.
      const back = (planned: PlanBooks['warehouses'][number]['planned'], [to, from]: string[]) => first([work(1, 'MAIN', to), work(2, from, 'MAIN')], { warehouses: [
        { code: 'MAIN', active: true, planned: 'with the main one' }, { code: 'SHOP', active: true, planned: 'by itself' }, { code: 'BACK', active: true, planned },
      ] });
      for (const way of [['BACK', 'SHOP'], ['SHOP', 'BACK']]) expect([back({ with: 'SHOP' }, way), back('by itself', way), back('not at all', way)]).toEqual([['P1'], ['W2'], ['W2']]);
      expect([back('by itself', ['BACK', 'BACK']), back('not at all', ['BACK', 'BACK'])]).toEqual([['P1'], ['W2']]);
    });

    it('is a supply like any other for everybody else', () => {
      const circle = [work(1, 'MAIN', 'SHOP'), work(2, 'SHOP', 'MAIN')];
      // A customer takes what W2 makes. W1 has the purchase order 28 days late, and W2 what W1 makes 29 days late.
      expect(plan(circle, { sales: [sale(10, 1)] }).late).toMatchObject([{ order: 'S1', possible: T(33) }]);
      // A work order that makes something else out of it takes W2's too, and W1 the purchase order.
      const desk: PlanWorkOrder = { ...work(3, 'MAIN', 'MAIN'), product: 'SCREW', start: T(1) };
      const found = plan([...circle, desk]);
      expect([neededOn(found, 1), neededOn(found, 2)]).toEqual([['W2'], ['P1']]);
    });

    it('is ready when what it took is there', () => {
      const stock = [{ item: 'PIN', warehouse: 'SHOP', quantity: 10 }];
      const late = (workOrders: PlanWorkOrder[], quantity: number, rest = {}) => plan(workOrders, { sales: [sale(quantity, 5)], ...rest }).late.map(({ possible }) => possible);
      // The days of EX-05-106 and EX-05-107, for a customer who does not wait so long.
      expect(late([work(1, 'MAIN', 'MAIN'), work(2, 'SHOP', 'MAIN')], 10, { stock })).toEqual([T(6)]);
      expect(late([work(3, 'MAIN', 'SHOP', { start: T(2) }), work(2, 'SHOP', 'MAIN', { start: T(2) })], 10)).toEqual([T(34)]);
    });
  });

  it('259 and 260 a ring of work orders is never ready, and its first item is named', () => {
    const made = (code: string): PlanItem => ({ code, decimals: 0, planned: 'by need', by: 'making', days: 2 });
    /** Of 2 that it makes, the next one takes 1. */
    const work = (number: number, product: string, ...from: string[]): PlanWorkOrder => ({
      order: `W${number}`, number, product, to: 'MAIN', quantity: 2, live: true, start: T(2), due: T(4), entered: T(), materials: from.map((item, index) => ({ line: index + 1, item, warehouse: 'MAIN', quantity: 1 })),
    });
    const look = (workOrders: PlanWorkOrder[], needed: string, bills: PlanBill[] = []) => {
      const { stuck, late, suggestions } = workOut(books({ items: ['A', 'B', 'C', 'D', 'E'].map(made), bills, workOrders, sales: [sale(1, 9, 1, { item: needed })] }));
      return { stuck, waits: late.map(({ possible, waitsFor }) => [possible, waitsFor]), suggested: suggestions.map(({ item, waitsFor }) => [item, waitsFor]) };
    };
    const ring = [work(1, 'C', 'D'), work(2, 'D', 'B'), work(3, 'B', 'C')];
    // A waits for the ring and is not in it, by whatever item it comes to it.
    for (const by of ['B', 'C', 'D']) {
      expect(look([...ring, work(4, 'A', by)], 'A')).toMatchObject({ stuck: [{ order: 'W3', item: 'B' }], waits: [[null, ['B']]] });
    }
    // What the ring waits for besides is not in it, and is named too when it is never there.
    expect(look([work(1, 'C', 'B', 'E'), work(2, 'B', 'C'), work(3, 'E', 'E')], 'C')).toMatchObject({ stuck: [{ order: 'W2', item: 'B' }, { order: 'W3', item: 'E' }], waits: [[null, ['B', 'E']]] });
    // One in it that also takes from itself is named besides.
    expect(look([{ ...work(1, 'C', 'B', 'C'), quantity: 3 }, work(2, 'B', 'C')], 'C')).toMatchObject({ stuck: [{ order: 'W2', item: 'B' }, { order: 'W1', item: 'C' }], waits: [[null, ['B', 'C']]] });
    // A suggestion can close a ring.
    expect(look([work(1, 'C', 'B')], 'C', [{ item: 'B', makes: 1, lines: [{ item: 'E', quantity: 1 }] }, { item: 'E', makes: 1, lines: [] }]).stuck).toEqual([]);
    const byBill = [{ item: 'B', makes: 1, lines: [{ item: 'E', quantity: 1 }] }];
    expect(look([work(1, 'C', 'B'), work(2, 'E', 'C')], 'D', byBill)).toMatchObject({ stuck: [{ order: null, item: 'B' }], suggested: [['B', ['B']]] });
    // It is not named where a work order makes the item as well.
    const more = { ...work(1, 'C'), materials: [{ line: 1, item: 'B', warehouse: 'MAIN', quantity: 3 }] };
    expect(look([more, work(2, 'E', 'C'), work(3, 'B', 'E')], 'D', byBill)).toMatchObject({ stuck: [{ order: 'W3', item: 'B' }], suggested: [['B', ['B']]] });
  });

  it('259 at most five are named that something waits for', () => {
    const parts = ['A', 'B', 'C', 'D', 'E', 'F'];
    const items = [...parts, 'DESK'].map((code): PlanItem => ({ code, decimals: 0, planned: 'by need', by: code === 'DESK' ? 'making' : 'buying', active: code === 'DESK' }));
    const { suggestions: [desk], late: [line] } = workOut(books({ items, sales: [desks(5, 10)], bills: [{ item: 'DESK', makes: 1, lines: parts.map((item) => ({ item, quantity: 1 })) }] }));
    expect(desk).toMatchObject({ readyOn: null, lateBy: null, waitsFor: ['A', 'B', 'C', 'D', 'E'] });
    expect(line).toMatchObject({ possible: null, waitsFor: ['A', 'B', 'C', 'D', 'E'] });
  });

  it('262 more than a run can take', () => {
    const items = (count: number) => Array.from({ length: count }, (_, index): PlanItem => ({ code: `I${index}`, decimals: 0, planned: 'by need', by: 'buying' }));
    expect(workOut(books({}, {})).suggestions).toEqual([]);
    expect(() => workOut({ ...books(), items: items(30_001) })).toThrow('30000');
    expect(workOut({ ...books(), items: items(30_000) }).suggestions).toEqual([]);
    const bill = (lines: number) => [{ item: 'PIN', makes: 1, lines: Array.from({ length: lines }, () => ({ item: 'OTHER', quantity: 1 })) }];
    expect(() => workOut(books({ bills: bill(200_001) }))).toThrow('200000');
    expect(workOut(books({ bills: bill(200_000) })).suggestions).toEqual([]);
    expect(() => workOut(books({ bills: bill(199_999), sales: [sale(1, 1)], purchases: [purchase(1, 1)] }))).toThrow('200000');
    // A suggestion for each of 100 days, for 500 items and one more.
    const many = (days: number) => ({ ...books(), items: items(501), sales: items(501).flatMap(({ code }, index) => Array.from({ length: index < 500 ? 100 : days }, (_, day) => sale(1, day, index * 100 + day, { item: code }))) });
    expect(workOut(many(0)).suggestions).toHaveLength(50_000);
    expect(() => workOut(many(1))).toThrow('50000');
  });
});

describe('rules 263 to 266: accepting and reserving', () => {
  beforeEach(() => beginPlanning());

  it('254 a material without a warehouse is needed where the product goes', () => {
    expect(model.planning.saveWarehouse('SHOP', 'by itself')).toEqual(OK);
    plan('W', 'TOP', 5, { from: null, to: 'SHOP', start: T(20) });
    expect(model.making.order('W').materials).toMatchObject([{ item: 'BOARD', warehouse: null }]);
    const places = () => model.planning.suggestions().filter(({ item }) => item === 'BOARD').map(({ item, place, quantity }) => [item, place, quantity]);
    run();
    expect(places()).toEqual([['BOARD', 'SHOP', '10']]);
    expect(change('W', ({ materials }) => ({ materials: materials.map((one) => ({ ...one, warehouse: 'MAIN' })) }))).toEqual(OK);
    run();
    expect(places()).toEqual([['BOARD', 'MAIN', '10']]);
  });

  it('255 what a request line still brings', () => {
    const { planning } = model;
    const lines = [{ ...PIN, quantity: 10 }, { ...PIN, quantity: 20 }];
    expect(planning.saveRequest('R1', [{ ...PIN, quantity: 1 }])).toEqual(OK);
    expect(planning.saveRequest('R1', lines)).toEqual(OK);
    expect(planning.saveRequest('R2', lines)).toEqual(OK);
    const open = () => planning.read().requests.map(({ request, number, line: at, quantity }) => [request, number, at, Number(quantity)]);
    expect(open()).toEqual([['R1', 1, 1, 10], ['R1', 1, 2, 20], ['R2', 2, 1, 10], ['R2', 2, 2, 20]]);
    for (const id of ['R1', 'R2']) planning.submitRequest(id);
    expect(planning.saveRequest('R1', lines)).toEqual(refusedBy(46));
    // An order that is live counts with all it ordered, a draft not at all, and a closed one with what it brought and kept.
    buy('P', [['PIN', 1], ['PIN', 8]]);
    planning.ordersFrom('P', 2, { document: 'R1', line: 2 });
    expect(open()[1]).toEqual(['R1', 1, 2, 20]);
    confirm('P');
    expect(open()).toEqual([['R1', 1, 1, 10], ['R1', 1, 2, 12], ['R2', 2, 1, 10], ['R2', 2, 2, 20]]);
    expect(receive([['P', 2, 5]], { id: 'came' })).toEqual(OK);
    expect(sendBack('came', [[1, 2]])).toEqual(OK);
    expect(open()[1][3]).toBe(12);
    expect(model.closeOrder('P')).toEqual(OK);
    expect(open()[1][3]).toBe(17);
    bought('Q', [['PIN', 30]]);
    planning.ordersFrom('Q', 1, { document: 'R1', line: 2 });
    expect(open()[1][3]).toBe(0);
    expect(planning.read().purchases.map(({ order, quantity }) => [order, quantity])).toEqual([['Q', '30']]);
  });

  it('255 a line that was added to a purchase order since counts by itself, from the day it was entered', () => {
    const orders = () => model.planning.read().purchases.map(({ confirmed, quantity, entered }) => [confirmed, Number(quantity), entered]);
    bought('P', [['PIN', 8]]);
    expect(receive([['P', 1, 3]])).toEqual(OK);
    reopenPurchase('P');
    onDay(2, () => expect(changePurchase('P', ([one]) => [{ ...one, quantity: 20 }, ...orderLines([['PIN', 6]])])).toEqual(OK));
    // What was typed on the first line counts from the next Confirm on.
    expect(orders()).toEqual([[true, 5, T()], [false, 6, T(2)]]);
    confirm('P');
    expect(orders()).toEqual([[true, 17, T()], [true, 6, T(2)]]);
    expect(model.closeOrder('P')).toEqual(OK);
    expect(orders()).toEqual([]);
  });

  it('263 a request in base units, one for all, and only what is to be ordered', () => {
    everything();
    expect(model.planning.accept('request', of('LEG', 'DESK', 'GLUE'), 'Q')).toMatchObject({ ok: true, made: ['Q'], left: [{ id: of('DESK')[0], why: 'another kind' }] });
    expect(model.planning.request('Q')).toMatchObject({ status: 'draft', lines: [{ item: 'GLUE', quantity: '2.5' }, { item: 'LEG', quantity: '100', neededBy: T(18) }] });
  });

  it('the numbers in Settings', () => {
    const { saveSettings } = model.planning;
    for (const wrong of [0, 1000, 1.5]) expect(saveSettings({ reserveAhead: wrong })).toEqual(refusedBy(266));
    for (const wrong of [{ tooEarly: -1 }, { tooEarly: 1000 }, { lessNeeded: -1 }, { lessNeeded: 101 }]) expect(saveSettings(wrong)).toEqual(refusedBy(261));
    for (const right of [{ reserveAhead: 1, tooEarly: 0, lessNeeded: 0 }, { reserveAhead: 999, tooEarly: 999, lessNeeded: 100 }, { reserveAhead: null, tooEarly: null }]) expect(saveSettings(right)).toEqual(OK);
  });

  it('251 the buttons say of an item planned by need only that, and name no draft', () => {
    sold('S', [['DESK', 10]]);
    model.making.install();
    const level = { item: 'DESK', warehouse: 'MAIN' };
    expect(model.saveLevel({ ...level, minimum: 5, target: 10 })).toEqual(OK);
    for (const quantity of [4, 10]) {
      buy(`P${quantity}`, [['DESK', quantity, { for: { order: 'S', line: 1 } }]]);
      const passedOver = { ok: true, made: [], left: [{ ...level, why: 'planned by need' }] };
      expect(model.orderLow([level], 'X', { supplier: 'MILL' })).toEqual(passedOver);
      expect(model.requestLow([level], 'X')).toEqual(passedOver);
      expect(model.making.makeLow([level], 'X')).toEqual(passedOver);
      const onOrder = { ...passedOver, left: [{ line: 1, ...passedOver.left[0] }] };
      expect(model.requestMissing('S', 'X')).toEqual(onOrder);
      expect(model.making.makeMissing('S', 'X')).toEqual(onOrder);
      expect(model.deleteOrder(`P${quantity}`)).toEqual(OK);
    }
  });

  it('263 days that have passed count from today', () => {
    everything();
    expect(onDay(12, () => model.planning.accept('order', of('LEG'), 'Q', { supplier: 'PAINTCO' }))).toMatchObject({ ok: true, made: ['Q-1'] });
    expect(model.order('Q-1')).toMatchObject({ partner: 'PAINTCO', lines: [{ due: T(22) }] });
  });

  it('263 what is left alone, and named', () => {
    everything();
    const why = (way: 'order' | 'make', item: string) => {
      const answer = model.planning.accept(way, of(item), `${way} ${item}`);
      return answer.ok ? answer.left.map((one) => one.why) : answer;
    };
    expect(model.saveSupplier({ code: 'MILL', active: false })).toEqual(OK);
    expect(why('order', 'LEG')).toEqual(['no active supplier']);
    // One that is chosen refuses the whole press, also when nothing would come of it.
    for (const ticked of [of('LEG', 'DESK'), []]) expect(model.planning.accept('order', ticked, 'Q', { supplier: 'MILL' })).toEqual(refusedBy(29));
    planItem({ item: 'GLUE', planned: 'by level', by: 'buying' });
    expect(why('order', 'GLUE')).toEqual(['not planned by need']);
    const [glue] = of('GLUE');
    expect(model.planning.accept('order', Array.from({ length: 501 }, () => glue), 'Q')).toEqual(refusedBy(263));
    expect(model.planning.accept('order', Array.from({ length: 500 }, () => glue), 'Q')).toMatchObject({ ok: true, made: [] });
  });

  it('263 an item that is inactive by now, and one that was accepted already, also when its draft is deleted', () => {
    everything();
    const [leg] = of('LEG');
    expect(model.planning.accept('order', [leg], 'Q')).toMatchObject({ ok: true, made: ['Q-1'] });
    expect(model.deleteOrder('Q-1')).toEqual(OK);
    expect(model.planning.accept('order', [leg], 'R')).toEqual({ ok: true, made: [], left: [{ id: leg, why: 'taken' }] });
    run();
    // The run has deleted the one that was accepted.
    expect(model.planning.accept('order', [leg, ...of('BOARD')], 'R')).toEqual(refusedBy(263));
    const [again] = of('LEG');
    expect(model.saveItem({ ...model.item('LEG'), active: false })).toEqual(OK);
    for (const way of ['order', 'request'] as const) expect(model.planning.accept(way, [again], 'S')).toEqual({ ok: true, made: [], left: [{ id: again, why: 'inactive' }] });
  });

  it('263 a place that is none any more', () => {
    expect(model.planning.saveWarehouse('SHOP', 'by itself')).toEqual(OK);
    sold('A', [['PIN', 4, { due: T(10), warehouse: 'SHOP' }], ['PIN', 3, { due: T(10) }]]);
    run();
    expect(model.planning.saveWarehouse('SHOP', 'with the main one')).toEqual(OK);
    const [main, shop] = of('PIN');
    expect(model.planning.accept('order', [shop], 'Q')).toEqual({ ok: true, made: [], left: [{ id: shop, why: 'no place any more' }] });
    // Those 4 are needed in the main one now, so more is needed there than the plan knew.
    expect(model.planning.accept('order', [main], 'Q')).toEqual({ ok: true, made: ['Q-1'], left: [] });
  });

  it('264 accepted as it is while no more is there than the plan left', () => {
    needs([5, 10], [5, 30]);
    run();
    // The first day is not asked for any more, but as much is needed as before.
    expect(model.cancel('N1')).toEqual(OK);
    sold('N3', [['PIN', 5, { due: T(40) }]]);
    expect(model.planning.accept('order', of('PIN').slice(0, 1), 'Q')).toEqual({ ok: true, made: ['Q-1'], left: [] });
  });

  it('264 what the plan left is compared as it is, not as it is shown', () => {
    pin({ together: 1 });
    expect(model.saveUnit('PIN', 'pack', '2.4')).toEqual(OK);
    expect(model.planning.saveRequest('R', [{ item: 'PIN', warehouse: 'MAIN', quantity: '1.00001', unit: 'pack', neededBy: T(1) }])).toEqual(OK);
    needs([10, 5], [10, 7]);
    run();
    expect(suggested('PIN').map(([, quantity]) => quantity)).toEqual([8, 10]);
    // 2.400024 + 18 - 20 = 0.400024. Nothing has changed a day later.
    expect(cover()).toBe(0.40002);
    expect(onDay(1, () => model.planning.accept('order', of('PIN'), 'Q'))).toMatchObject({ ok: true, left: [] });
  });

  it('264 when planned again, an earlier one comes first', () => {
    needs([4, 10], [5, 30], [5, 50]);
    run();
    const [first, second] = of('PIN');
    // Instead of 4 on the first day 3 are needed in between: nobody has accepted what is made for them.
    expect(model.cancel('N1')).toEqual(OK);
    sold('N4', [['PIN', 3, { due: T(20) }]]);
    const why = 'would be different now';
    expect(model.planning.accept('order', [first, second], 'Q')).toEqual({ ok: true, made: [], left: [{ id: first, why }, { id: second, why }] });
  });

  it('264 what is to be made where nothing is planned any more asks for nothing, and what others need stays', () => {
    recipe('TOP 4', 'TOP', [{ item: 'PIN', quantity: 4 }]);
    recipe('DESK by pin', 'DESK', [{ item: 'PIN', quantity: 1 }]);
    sold('S1', [['TOP', 5, { due: T(40) }]]);
    sold('S2', [['DESK', 3, { due: T(20) }]]);
    run();
    const [first, second] = of('PIN');
    expect(suggested('PIN').map(([, quantity]) => quantity)).toEqual([3, 20]);
    expect(model.saveItem({ ...model.item('TOP'), active: false })).toEqual(OK);
    // The 20 are not needed any more. The 3 come out as before.
    expect(model.planning.accept('order', [first, second], 'Q')).toEqual({ ok: true, made: ['Q-1'], left: [{ id: second, why: 'would be different now' }] });
  });

  it('264 a suggestion that is ticked twice is accepted once', () => {
    needs([5, 10]);
    run();
    const [only] = of('PIN');
    expect(model.planning.accept('order', [only, only], 'Q')).toEqual({ ok: true, made: ['Q-1'], left: [] });
    expect(model.order('Q-1').lines).toMatchObject([{ quantity: '5' }]);
  });

  it('262 an attempt that ends with an error is given up at once, and the third one for good', () => {
    needs([5, 10]);
    run();
    const before = model.planning.plan();
    const { calculate, begin: next, readAndCalculate, take, write, fail, accept } = model.planning;
    expect(calculate('Ann')).toEqual(OK);
    for (const status of ['waiting', 'waiting', 'failed']) {
      const attempt = next()!;
      readAndCalculate(attempt);
      expect(take(attempt)).toBe('writing');
      expect(accept('order', of('PIN'), 'Q')).toEqual(refusedBy(264));
      fail(attempt);
      expect(model.planning.runs().at(-1)).toMatchObject({ status });
      expect([write(attempt), model.planning.plan()]).toEqual([false, before]);
    }
    expect(next()).toBe(null);
    expect(accept('order', of('PIN'), 'Q')).toMatchObject({ made: ['Q-1'] });
  });

  it('264 at most 50 items of a press are planned again', () => {
    const codes = Array.from({ length: 52 }, (_, index) => `N${String(index).padStart(2, '0')}`);
    for (const code of codes) {
      expect(model.saveItem({ code, unit: 'piece', decimals: 0, supplier: 'MILL' })).toEqual(OK);
      planItem({ item: code, by: 'buying', days: 1 });
    }
    sold('S', codes.map((code) => [code, 5, { due: T(10) }]));
    run();
    // Something else has come for each of them, so that less is needed; it is all still the same for none.
    bought('P', codes.map((code) => [code, 1, { due: T(9) }]));
    const answer = model.planning.accept('order', of(...codes), 'Q');
    const names = new Map(model.planning.suggestions().map(({ id, item }) => [id, item]));
    const left = (why: string) => (answer.ok ? answer.left.filter((one) => one.why === why).map(({ id }) => names.get(id)) : []);
    expect([left('would be different now'), left('too many to plan again')]).toEqual([codes.slice(0, 50), codes.slice(50)]);
  });

  it('264 a suggestion that a minimum opened moves on with today, also when it serves a customer', () => {
    pin({ multiples: 50 });
    expect(model.saveLevel({ item: 'PIN', warehouse: 'MAIN', minimum: 10, target: 20 })).toEqual(OK);
    needs([30, 10], [1, 12]);
    run();
    // One needs less by the next day, so PIN is planned again, and comes out as needed a day later.
    expect(model.closeOrder('N2')).toEqual(OK);
    expect(onDay(1, () => model.planning.accept('order', of('PIN'), 'Q'))).toEqual({ ok: true, made: ['Q-1'], left: [] });
  });

  it('264 one for the minimum that has moved behind the order of a customer meanwhile', () => {
    planItem({ item: 'DESK', by: 'making', days: 2, multiples: 10 });
    expect(model.saveLevel({ item: 'DESK', warehouse: 'MAIN', minimum: 10, target: 10 })).toEqual(OK);
    sold('S', [['DESK', 10, { due: T(13) }]]);
    run();
    expect(suggested('DESK')).toEqual([['DESK', 10, 12, 10], ['DESK', 10, 13, 11]]);
    expect(countOf('DESK', 2)).toEqual(OK);
    const [minimum, customer] = of('DESK');
    onDay(2, () => {
      // By now what the customer needs comes out first, and nobody has ticked it. In the plan the one for the minimum still stands before it.
      expect(model.planning.accept('make', [minimum], 'M')).toEqual({ ok: true, made: [], left: [{ id: minimum, why: 'would be different now' }] });
      expect(model.planning.accept('make', [customer], 'M')).toEqual({ ok: true, made: [], left: [{ id: customer, why: 'not the earliest' }] });
      expect(model.planning.accept('make', [minimum, customer], 'M')).toEqual({ ok: true, made: ['M-1', 'M-2'], left: [] });
    });
  });

  it('264 the cover is that of the item in its place', () => {
    expect(model.planning.saveWarehouse('SHOP', 'by itself')).toEqual(OK);
    pin({ multiples: 10 });
    sold('A', [['PIN', 4, { due: T(10) }], ['PIN', 9, { due: T(10), warehouse: 'SHOP' }]]);
    run();
    // Two more in SHOP than its plan left: it is planned again, and comes out the same.
    bought('P', [['PIN', 2, { due: T(9), warehouse: 'SHOP' }]]);
    expect(suggested('PIN')).toEqual([['PIN', 10, 10, 5], ['PIN', 10, 10, 5]]);
    expect(model.planning.accept('order', of('PIN'), 'Q')).toMatchObject({ ok: true, made: ['Q-1', 'Q-2'], left: [] });
    // Four more are too many.
    run();
    expect(suggested('PIN')).toEqual([]);
    sold('B', [['PIN', 9, { due: T(20), warehouse: 'SHOP' }], ['PIN', 9, { due: T(20) }]]);
    run();
    bought('R', [['PIN', 9, { due: T(9), warehouse: 'SHOP' }]]);
    const answer = model.planning.accept('order', of('PIN'), 'Z');
    expect(answer).toMatchObject({ ok: true, made: ['Z-1'], left: [{ why: 'would be different now' }] });
    expect(model.order('Z-1').lines).toMatchObject([{ warehouse: 'MAIN' }]);
  });

  it('264 what is left in another place says nothing', () => {
    expect(model.planning.saveWarehouse('SHOP', 'by itself')).toEqual(OK);
    pin({ multiples: 10 });
    holds([['PIN', 100]]);
    sold('A', [['PIN', 9, { due: T(10), warehouse: 'SHOP' }]]);
    run();
    bought('P', [['PIN', 9, { due: T(9), warehouse: 'SHOP' }]]);
    expect(model.planning.accept('order', of('PIN'), 'Q')).toMatchObject({ ok: true, made: [], left: [{ why: 'would be different now' }] });
  });

  it('266 a line without a date is reserved, and one on the last day too', () => {
    model.planning.saveSettings({ reserveAhead: 30 });
    holds([['DESK', 10]]);
    sold('A', [['DESK', 1]]);
    sold('B', [['DESK', 1, { due: T(30) }]]);
    sold('C', [['DESK', 1, { due: T(31) }]]);
    sold('D', [['DESK', 1, { wanted: T(31) }]]);
    sold('E', [['DESK', 1, { wanted: T(31), due: T(3) }]]);
    expect(reserved('A', 'B', 'C', 'D', 'E')).toEqual(['1', '1', '0', '0', '1']);
    // What is there stays when the number changes.
    model.planning.saveSettings({ reserveAhead: 1 });
    expect(model.shareOut()).toEqual(OK);
    expect(reserved('B')).toEqual(['1']);
  });

  it('266 what was bought for a line is reserved for it, whatever its day', () => {
    model.planning.saveSettings({ reserveAhead: 30 });
    sold('A', [['DESK', 4, { due: T(90) }]]);
    bought('P', [['DESK', 4, { for: { order: 'A', line: 1 } }]]);
    expect(receive([['P', 1, 4]])).toEqual(OK);
    expect(reserved('A')).toEqual(['4']);
  });

  it('who may', () => {
    everything();
    const may = (set: PermissionSet, act: (by: PermissionSet[]) => { ok: boolean }) => act([set]).ok;
    const { planning } = model;
    const all: PermissionSet[] = ['purchasing', 'production', 'clerk', 'manager', 'sales', 'master data', 'shop floor'];
    const those = (act: (by: PermissionSet[]) => { ok: boolean }) => all.filter((set) => may(set, act));
    expect(those((by) => planning.calculate('', by))).toEqual(['purchasing']); // Production finds that one waits already.
    planning.work();
    expect(those((by) => planning.accept('order', [], 'Q', { by }))).toEqual(['purchasing']);
    expect(those((by) => planning.accept('request', [], 'Q', { by }))).toEqual(['purchasing', 'production']);
    expect(those((by) => planning.accept('make', [], 'Q', { by }))).toEqual(['production']);
    expect(those((by) => planning.saveItem({ item: 'PIN', by: 'buying' }, by))).toEqual(['purchasing', 'production', 'master data']);
    expect(those((by) => planning.saveWarehouse('SHOP', 'by itself', by))).toEqual(['master data']);
    expect(those((by) => planning.saveSettings({ tooEarly: 3 }, by))).toEqual(['master data']);
  });
});

describe('rules 271 to 279: work done outside', () => {
  /** An active bill whose materials are marked after its services were named (rule 274). */
  const marked = (id: string, item: string, lines: BillLine[], operations: Operation[]) => {
    const bill = { id, item, makes: 1, lines: lines.map((one, index) => ({ ...one, line: index + 1 })), operations: operations.map((one, index) => ({ ...one, line: index + 1 })) };
    for (let saved = 0; saved < 2; saved++) expect(model.making.saveBill(bill)).toEqual(OK);
    expect(model.making.activate(id)).toEqual(OK);
  };
  beforeEach(() => beginOutside());
  const setCoat = (id: string, patch: object) => change(id, ({ operations }) => ({ operations: operations.map((one) => (one.number === COAT ? { ...one, ...patch } : one)) }));

  it('42 and 124 an issue for one order does not take what is reserved for another', () => {
    holds([['BOARD', 12], ['TUBE', 200]]);
    toMake('D', 8, 'DRAWER');
    toMake('W', 20, 'FRAME');
    expect(did('W', WELD, 5)).toEqual(OK);
    expect(model.making.order('D').materials).toMatchObject([{ item: 'BOARD', reserved: '8' }]);
    expect(pieces('issue', 5, [['BOARD', 5]])).toEqual(refusedBy(42));
    expect(pieces('issue', 5, [['BOARD', 4]])).toEqual(OK);
    expect(model.making.order('D').materials).toMatchObject([{ item: 'BOARD', reserved: '8' }]);
  });

  it('271 an outside operation is reported and has no time', () => {
    recipe('FRAME 2', 'FRAME', FRAME_LINES, { operations: FRAME_STEPS.map((one) => ({ ...one, setup: 5, minutes: 3, ...(one.number === COAT ? { reported: false } : {}) })) });
    plan('W', 'FRAME', 20);
    expect(model.making.order('W').operations.find(({ number }) => number === COAT)).toMatchObject({ reported: true, setup: '0', minutes: '0', supplier: BRIGHT, service: 'COATING' });
  });

  it('271 a supplier that is missing or inactive stops Release', () => {
    plan('W', 'FRAME', 20);
    expect(setCoat('W', { supplier: OAK })).toEqual(OK);
    expect(model.saveSupplier({ code: OAK, active: false })).toEqual(OK);
    expect(model.making.release('W')).toEqual(refusedBy(271));
    expect(model.saveSupplier({ code: OAK })).toEqual(OK);
    release('W');
    // Rule 279: now a live work order names it.
    expect(model.saveSupplier({ code: OAK, active: false })).toEqual(refusedBy(279));
    expect(model.saveItem({ ...model.item('COATING'), active: false })).toEqual(refusedBy(279));
    expect(model.making.saveWorkCenter({ code: 'COATER', supplier: BRIGHT, active: false })).toEqual(refusedBy(279));
    expect(model.making.finish('W')).toMatchObject(OK);
    expect(model.saveSupplier({ code: OAK, active: false })).toEqual(OK);
  });

  it('272 what Confirm asks', () => {
    usualOrder();
    const line = (more: object) => model.saveOrder({ id: 'P', kind: 'purchase', partner: BRIGHT, lines: [{ item: 'COATING', quantity: 5, operation: { order: 'W', number: COAT }, ...more }] });
    expect(line({ item: 'DRAWER WORK' })).toEqual(refusedBy(272));
    expect(line({ operation: { order: 'W', number: PACK } })).toEqual(refusedBy(272));
    expect(line({ warehouse: 'SHOP' })).toEqual(OK);
    confirm('P');
    // Once confirmed, a line is for that operation for good, and stays paid for scrap or not until somebody changes it.
    toMake('V', 20, 'FRAME');
    reopenPurchase('P');
    expect(line({ line: 1, warehouse: 'SHOP', operation: { order: 'V', number: COAT } })).toEqual(refusedBy(272));
    expect(line({ line: 1, quantity: 7, warehouse: 'SHOP', paysScrap: true })).toEqual(OK);
    expect(line({ line: 1, quantity: 7, warehouse: 'SHOP' })).toEqual(OK);
    expect(model.order('P').lines).toMatchObject([{ paysScrap: true }]);
    expect(model.making.finish('W')).toMatchObject({ ok: true, ordered: [{ order: 'P', line: 1 }] });
    expect(model.confirm('P')).toEqual(refusedBy(272));
  });

  it('273 one draft for each supplier, less what other drafts hold', () => {
    usualOrder();
    toMake('D', 10, 'DRAWER');
    buy('mine', [workLine(4)], { partner: BRIGHT });
    const answer = model.outside.order([{ order: 'W', operation: COAT }, { order: 'D', operation: 10 }, { order: 'W', operation: PACK }], 'P');
    expect(answer).toEqual({ ok: true, made: ['P-1', 'P-2'], partly: ['mine'], notReleased: [{ order: 'W', operation: PACK }] });
    expect(['P-1', 'P-2'].map((id) => [model.order(id).partner, model.order(id).lines[0].quantity])).toEqual([[BRIGHT, '16'], [OAK, '10']]);
    // A reopened one still holds its lines, a cancelled one does not.
    confirm('mine');
    reopenPurchase('mine');
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toEqual({ ok: true, made: [], drafts: ['mine', 'P-1'] });
    expect(model.cancel('P-1')).toEqual(OK);
    expect(orderOutside('W', COAT, 'Q')).toMatchObject([[BRIGHT, ['COATING', 16, '6', null]]]);
  });

  it('273 a confirmed order beside a new draft is on order, and is not named', () => {
    usualOrder();
    coating('P', 4);
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toEqual({ ok: true, made: ['Q-1'] });
    expect(model.order('Q-1').lines).toMatchObject([{ quantity: '16' }]);
  });

  it('273 a part of a piece counts, on a line that was added to a reopened order too', () => {
    usualOrder();
    coating('P', 4);
    reopenPurchase('P');
    // The 4 are on order still, and 2.5 more are held.
    expect(model.saveOrder({ id: 'P', kind: 'purchase', partner: BRIGHT, lines: [4, 2.5].map((quantity, index) => ({ ...(index === 0 ? { line: 1 } : {}), item: 'COATING', quantity, operation: { order: 'W', number: COAT } })) })).toEqual(OK);
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'Q')).toEqual({ ok: true, made: ['Q-1'], partly: ['P'] });
    expect(model.order('Q-1').lines).toMatchObject([{ quantity: '14' }]);
    expect(model.outside.order([{ order: 'W', operation: COAT }], 'none')).toEqual({ ok: true, made: [], drafts: ['P', 'Q-1'] });
  });

  it('273 expected when the work order is due, but only for its last operation and not before today', () => {
    for (const [due, expected] of [[T(9), T(9)], [T(-3), T()], [undefined, null]] as const) {
      beginOutside();
      toMake('D', 10, 'DRAWER', { due });
      toMake('W', 10, 'FRAME', { due });
      expect(orderOutside('D', 10)).toEqual([[OAK, ['DRAWER WORK', 10, '9', expected]]]);
      expect(orderOutside('W', COAT, 'Q')).toEqual([[BRIGHT, ['COATING', 10, '6', null]]]);
    }
  });

  it('274 other drafts hold pieces, and pieces need no materials', () => {
    usualOrder();
    expect(model.making.saveIssue({ id: 'five', kind: 'issue', order: 'W', warehouse: 'MAIN', operation: COAT, pieces: 5, lines: [] })).toEqual(OK);
    expect(send()).toMatchObject([{ pieces: 7 }]);
    expect(model.making.saveIssue({ id: 'none', kind: 'issue', order: 'W', warehouse: 'MAIN', operation: COAT, pieces: 0, lines: [] })).toEqual(OK);
    expect(model.making.postIssue('none')).toMatchObject({ ok: false });
    // The first operation is given nothing that could be sent.
    toMake('D', 5, 'DRAWER');
    expect(model.making.saveIssue({ id: 'first', kind: 'issue', order: 'D', warehouse: 'MAIN', operation: 10, pieces: 2, lines: [] })).toEqual(OK);
    expect(model.making.postIssue('first')).toEqual(refusedBy(274));
  });

  it('274 pieces alone go from the warehouse for materials, or else from that of the product', () => {
    holds([['TUBE', 200]]);
    for (const [id, from] of [['W', 'SHOP'], ['V', null]] as const) {
      plan(id, 'FRAME', 5, { from });
      expect(change(id, ({ materials }) => ({ materials: materials.filter(({ item }) => item === 'TUBE').map((one) => ({ ...one, warehouse: 'MAIN' })) }))).toEqual(OK);
      release(id);
      expect(did(id, WELD, 5)).toEqual(OK);
      expect(model.outside.of(id, COAT).somethingToSend).toBe(true);
      expect(send(id)).toMatchObject([{ warehouse: from ?? 'MAIN', pieces: 5, lines: [] }]);
    }
  });

  it('274 the reversal of an issue takes back at most what is there', () => {
    usualOrder();
    coating('P', 20);
    sent(12, 'all');
    expect(receiveWork('P', 1)).toEqual(OK);
    expect(undo('all')).toEqual(refusedBy(274));
    expect(pieces('return', 12)).toEqual(refusedBy(274));
    returned(11);
    expect(coat()[4]).toBe(0);
  });

  it('274 naming a service hands out by hand what was taken when reported, where a person saves it', () => {
    // BOARD names no operation: it belongs to the first that is reported.
    const [take, weld] = [{ how: 'when reported' as const }, { number: WELD, name: 'Weld', reported: true }];
    const lines = [{ item: 'BOARD', quantity: 1, ...take }, { item: 'TUBE', quantity: 3, operation: PACK, ...take }, { item: 'HANGER', quantity: 2, operation: PACK, how: 'by hand' as const }];
    const pack = { number: PACK, name: 'Pack', reported: true };
    const work = { service: 'COATING', workCenter: 'COATER' };
    recipe('PLAIN', 'FRAME', lines, { operations: [weld, pack] });
    const hows = (id: string) => model.making.order(id).materials.map(({ item, how }) => [item, how]);
    const [boardByHand, tubeByHand] = [
      [['BOARD', 'by hand'], ['TUBE', 'when reported'], ['HANGER', 'by hand']],
      [['BOARD', 'when reported'], ['TUBE', 'by hand'], ['HANGER', 'by hand']],
    ];
    const plain = lines.map(({ item, how }) => [item, how]);

    // Whatever the save that names the service says of the materials, the first one of a bill too: so an import.
    const bill = (id: string, operations: Operation[]) => {
      expect(model.making.saveBill({
        id, item: 'FRAME', makes: 1, operations: operations.map((one, index) => ({ ...one, line: index + 1 })), lines: lines.map((one, index) => ({ ...one, line: index + 1 })),
      })).toEqual(OK);
      return model.making.bill(id).lines.map(({ item, how }) => [item, how]);
    };
    expect(bill('DRAFT', [weld, pack])).toEqual(plain);
    for (const id of ['DRAFT', 'IMPORTED']) expect(bill(id, [{ ...weld, ...work }, pack])).toEqual(boardByHand);
    expect(bill('IMPORTED', [{ ...weld, ...work }, pack])).toEqual(plain);

    plan('W', 'FRAME', 20);
    expect(hows('W')).toEqual(plain);
    const first = ({ operations }: { operations: Operation[] }, more = work) => operations.map((one) => (one.number === WELD ? { ...one, ...more } : one));
    expect(change('W', (order) => ({ operations: first(order) }))).toEqual(OK);
    expect(hows('W')).toEqual(boardByHand);
    // A new operation, and in the same save the material that goes with it.
    plan('V', 'FRAME', 20);
    expect(change('V', ({ operations, materials }) => ({
      operations: [...operations, { number: COAT, name: 'Coat', ...work }], materials: materials.map((one) => (one.item === 'TUBE' ? { ...one, operation: COAT } : one)),
    }))).toEqual(OK);
    expect(hows('V')).toEqual(tubeByHand);
    for (const how of ['by hand', 'when reported']) {
      expect(change('V', ({ operations, materials }) => ({
        operations: operations.map((one) => (one.number === PACK ? { ...one, ...work } : one)), materials: materials.map((one) => (one.item === 'HANGER' ? { ...one, ...take } : one)),
      }))).toEqual(OK);
      expect(hows('V').at(-1)).toEqual(['HANGER', how]);
    }
    // What a bill says stays in its next version and on an order.
    marked('MARKED', 'FRAME', lines, [{ ...weld, ...work }, pack]);
    expect(model.making.newVersion('MARKED', 'NEXT')).toEqual(OK);
    expect(model.making.bill('NEXT').lines.map(({ item, how }) => [item, how])).toEqual(plain);
    plan('A', 'FRAME', 20);
    expect(hows('A')).toEqual(plain);
    expect(model.making.loadBill('A')).toEqual(OK);
    expect(hows('A')).toEqual(plain);
    // BOARD goes with the receipt: there is nothing to send, and *Issue* names nothing.
    holds([['BOARD', 20], ['HANGER', 40]]);
    release('A');
    expect([material('BOARD', 'A').stillNeeded, model.outside.of('A', WELD).somethingToSend]).toEqual(['20', false]);
    expect(model.making.proposeIssue('A', 'issue')).toEqual({ ok: true, made: ['issue-1'] });
  });

  it('274 the supplier and the orders on an issue are those of its last save, and then of its posting', () => {
    expect(model.saveSupplier({ code: BRIGHT, name: 'Bright', address: 'Mill Lane' })).toEqual(OK);
    usualOrder();
    for (const [id, quantity] of [['P', 5], ['closed', 5], ['Q', 5]] as const) coating(id, quantity);
    expect(model.closeOrder('closed')).toEqual(OK);
    reopenPurchase('Q');
    const [{ id }] = send();
    const texts = () => model.making.issue(id).sentTo;
    expect(texts()).toEqual({ supplier: 'Bright', address: 'Mill Lane', orders: [1] });
    expect(model.saveSupplier({ code: BRIGHT, name: 'Brighter' })).toEqual(OK);
    confirm('Q');
    expect(texts()).toEqual({ supplier: 'Bright', address: 'Mill Lane', orders: [1] });
    expect(model.making.postIssue(id)).toEqual(OK);
    expect(texts()).toEqual({ supplier: 'Brighter', address: null, orders: [1, 3] });
  });

  it('276 and 277 several work orders on one receipt go by their first line, and back the other way round', () => {
    for (const code of ['PANEL', 'DOOR']) expect(model.saveItem({ code, unit: 'piece', decimals: 0 })).toEqual(OK);
    const operations = [{ number: 10, name: 'Coat', service: 'COATING', workCenter: 'COATER' }];
    recipe('PANEL 1', 'PANEL', [{ item: 'BOARD', quantity: 1 }], { operations });
    marked('DOOR 1', 'DOOR', [{ item: 'PANEL', quantity: 1, how: 'when reported' }], operations);
    // By their ids the one that uses the panels would come first.
    toMake('Z', 5, 'PANEL');
    toMake('A', 5, 'DOOR');
    bought('P', [workLine(5, 'Z', 10), workLine(5, 'A', 10)], { partner: BRIGHT });
    const both = (id: string, orderLines: number[]) => {
      expect(model.saveDocument({ id, kind: 'receipt', partner: BRIGHT, warehouse: 'MAIN', lines: orderLines.map((orderLine) => ({ order: 'P', orderLine, quantity: 5 })) })).toEqual(OK);
      return model.postDocument(id);
    };
    const there = () => ['PANEL', 'DOOR'].map((code) => model.onHand(code, 'MAIN'));
    expect(both('uses first', [2, 1])).toEqual(refusedBy(116));
    expect(both('makes first', [1, 2])).toEqual(OK);
    expect(there()).toEqual(['0', '5']);
    expect(takeBack('makes first')).toEqual(OK);
    expect(there()).toEqual(['0', '0']);
  });

  it('276 good or scrapped above zero, and a reason for what is scrapped', () => {
    usualOrder();
    coating('P', 20);
    expect(receiveWork('P', 0)).toEqual(refusedBy(114));
    expect(receiveWork('P', 1, 1, { line: { reason: undefined } })).toEqual(refusedBy(114));
    expect(receiveWork('P', 1, 0, { date: T(1) })).toMatchObject({ ok: false });
    expect(coat()[2]).toBe(0);
  });

  it('276 materials that are taken when reported go with the receipt and come back with its reversal', () => {
    holds([['TUBE', 200], ['HANGER', 50]]);
    plan('W', 'FRAME', 20);
    expect(change('W', ({ materials }) => ({ materials: materials.map((one) => (one.item === 'HANGER' ? { ...one, how: 'when reported' } : one)) }))).toEqual(OK);
    release('W');
    expect(did('W', WELD, 12)).toEqual(OK);
    coating('P', 20);
    expect(receiveWork('P', 5, 1, { id: 'R' })).toEqual(OK);
    expect([material('HANGER', 'W').taken, model.onHand('HANGER', 'MAIN')]).toEqual(['12', '38']);
    expect(takeBack('R')).toEqual(OK);
    expect([material('HANGER', 'W').taken, model.onHand('HANGER', 'MAIN')]).toEqual(['0', '50']);
  });

  it('276 the purchase order may be closed for a line that only takes what is owed', () => {
    holds([['TUBE', 200], ['HANGER', 4]]);
    plan('W', 'FRAME', 20);
    expect(change('W', ({ materials }) => ({ materials: materials.map((one) => (one.item === 'HANGER' ? { ...one, how: 'when reported' } : one)) }))).toEqual(OK);
    release('W');
    expect(did('W', WELD, 12)).toEqual(OK);
    coating('P', 20);
    expect(receiveWork('P', 5, 0, { line: { anyway: true } })).toEqual(OK);
    expect(model.closeOrder('P')).toEqual(OK);
    holds([['HANGER', 10]]);
    expect(receiveWork('P', 1)).toMatchObject({ ok: false });
    expect(receiveWork('P', 0)).toEqual(OK);
    expect(material('HANGER', 'W')).toMatchObject({ taken: '10', owed: '0' });
  });

  it('277 a receipt can be reversed when its purchase order is closed, and not when it is reopened', () => {
    usualOrder();
    coating('P', 20);
    expect(receiveWork('P', 5, 0, { id: 'R' })).toEqual(OK);
    reopenPurchase('P');
    expect(takeBack('R')).toEqual(refusedBy(40));
    confirm('P');
    expect(model.closeOrder('P')).toEqual(OK);
    reopen('W');
    expect(takeBack('R')).toMatchObject({ ok: false });
    release('W');
    expect(takeBack('R')).toEqual(OK);
    expect(line('P').delivered).toBe('0');
  });

  it('278 the lists', () => {
    usualOrder();
    const names = () => Object.fromEntries(Object.entries(model.outside.lists()).map(([list, all]) => [list, all.map(({ order }) => order)]));
    expect(names()).toEqual({ toOrder: ['W'], toSend: ['W'], atSupplier: [], notNeeded: [] });
    coating('P', 22);
    sent(12);
    // The pieces are gone, their materials not yet.
    expect(names()).toEqual({ toOrder: [], toSend: ['W'], atSupplier: ['W'], notNeeded: ['W'] });
    for (const { id } of send()) expect(model.making.postIssue(id)).toEqual(OK);
    expect(names()).toEqual({ toOrder: [], toSend: [], atSupplier: ['W'], notNeeded: ['W'] });
    toMake('E', 6, 'FRAME');
    coating('for E', 6, {}, 'E');
    // Nothing is ready for E, and no pieces go to a first operation. Both wait for their materials.
    toMake('D', 5, 'DRAWER');
    for (const [order, operation] of [['E', COAT], ['D', 10]] as const) expect(model.outside.of(order, operation).toSend).toBe('0');
    expect(names()).toEqual({ toOrder: ['D'], toSend: ['E', 'D'], atSupplier: ['W'], notNeeded: ['W'] });
    plan('V', 'FRAME', 5);
    coating('Q', 6, {}, 'V');
    expect(model.outside.of('V', COAT)).toMatchObject({ onOrder: '6', notNeeded: '1', leftToDo: '0' });
    expect(model.making.cancel('V')).toMatchObject({ ok: true, ordered: [{ order: 'Q', line: 1, open: '6' }] });
    expect(model.outside.of('V', COAT)).toMatchObject({ onOrder: '6', notNeeded: '6' });
  });

  it('278 while a work order is reopened, what was left when it was last released counts', () => {
    usualOrder();
    expect(did('W', WELD, 0, 2)).toEqual(OK);
    coating('P', 22);
    expect(receiveWork('P', 1)).toEqual(OK);
    const notNeeded = () => [COAT, 25].map((number) => model.making.order('W').operations.some((one) => one.number === number && one.service) && model.outside.of('W', number).notNeeded);
    const numbered = (from: number, to: number) =>
      expect(change('W', ({ operations, materials }) => ({
        operations: operations.map((one) => (one.number === from ? { ...one, number: to } : one)),
        materials: materials.map((one) => (one.operation === from ? { ...one, operation: to } : one)),
      }))).toEqual(OK);
    expect(notNeeded()).toEqual(['2', false]);
    reopen('W');
    expect(change('W', () => ({ quantity: 30 }))).toEqual(OK);
    // After *Coat* the two that *Weld* scrapped would be made again there.
    numbered(WELD, 23);
    expect(notNeeded()).toEqual(['2', false]);
    // One that was not there counts from the quantity to make.
    expect(change('W', ({ operations }) => ({ operations: [...operations, { number: 25, name: 'Coat again', service: 'COATING', workCenter: 'COATER' }] }))).toEqual(OK);
    bought('Q', [workLine(21, 'W', 25)], { partner: BRIGHT });
    expect(notNeeded()).toEqual(['2', '1']);
    expect(model.closeOrder('P')).toEqual(OK);
    expect(notNeeded()).toEqual(['0', '1']);
  });

  it('279 what is named is not deleted', () => {
    plan('W', 'FRAME', 5);
    const withoutCoat = () => change('W', ({ operations, materials }) => ({
      operations: operations.filter(({ number }) => number !== COAT), materials: materials.map((one) => ({ ...one, operation: one.operation === COAT ? PACK : one.operation })),
    }));
    buy('P', [workLine(5)], { partner: BRIGHT });
    expect(withoutCoat()).toEqual(refusedBy(279));
    expect(model.making.delete('W')).toEqual(refusedBy(279));
    expect(model.cancel('P')).toEqual(OK);
    expect(withoutCoat()).toEqual(OK);
    // The cancelled order can still be looked at.
    expect(model.order('P')).toMatchObject({ status: 'cancelled', lines: [{ operation: { order: 'W', number: null } }] });
    expect(model.making.delete('W')).toEqual(OK);
  });
});

describe('rules 291 to 293: what it costs', () => {
  beforeEach(() => beginOutside(() => begin(true, { outsideWorkCosts: true })));
  const costs = () => model.costs.outside;
  const made = () => model.costs.making;
  const started = (quantity = 20, welded = quantity) => {
    received('stock', [['TUBE', 200, 2], ['HANGER', 50, 0.5]]);
    toMake('W', quantity, 'FRAME');
    expect(did('W', WELD, welded)).toEqual(OK);
  };
  const bill = (id: string, quantity: number, amount: number, rest = {}) => billed(id, [{ goods: ordered('P'), quantity, amount }], { partner: BRIGHT, ...rest });

  it('291 bills are laid on the receipts in turn, and the rest is expected', () => {
    started();
    coating('P', 20);
    for (const [id, good] of [['R1', 5], ['R2', 5], ['R3', 2]] as const) expect(receiveWork('P', good, 0, { id })).toEqual(OK);
    bill('B1', 7, 49);
    expect(costs().received('P')).toEqual([
      { document: 'R1', line: 1, keeps: '5', billed: '35', expected: '0' }, { document: 'R2', line: 1, keeps: '5', billed: '14', expected: '18' }, { document: 'R3', line: 1, keeps: '2', billed: '0', expected: '12' },
    ]);
    expect([made().cost('W').outside, costs().notBilled()]).toEqual(['79', '30']);
    // A receipt that is reversed keeps nothing, and the bill goes to the others.
    expect(takeBack('R1')).toEqual(OK);
    expect(costs().received('P').map(({ billed: final, expected }) => [final, expected])).toEqual([['0', '0'], ['35', '0'], ['14', '0']]);
    billReversed('B1');
    expect(costs().received('P').map(({ billed: final, expected }) => [final, expected])).toEqual([['0', '0'], ['0', '30'], ['0', '12']]);
  });

  it('291 a receipt without a price costs nothing until there is one, and takes no other cost', () => {
    started();
    model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, unit: 'piece', currency: 'USD' });
    coating('Q', 20);
    expect(receiveWork('Q', 5, 0, { id: 'R' })).toEqual(OK);
    expect([made().cost('W').outside, costs().withoutPrice('W')]).toEqual(['0', [{ document: 'R', line: 1 }]]);
    expect(setCost('C', 'R', 5)).toEqual(refusedBy(75));
    expect(addCost('A', ['R'], { amount: 5 })).toEqual(refusedBy(76));
    billed('B', [{ goods: ordered('Q'), quantity: 5, amount: 30 }], { partner: BRIGHT });
    expect([made().cost('W').outside, costs().withoutPrice('W')]).toEqual(['30', []]);
  });

  it('291 each day stands by itself', () => {
    started();
    coating('P', 20);
    expect(receiveWork('P', 10)).toEqual(OK);
    onDay(4, () => bill('B', 10, 65, { date: T(4) }));
    expect([made().cost('W', T(3)).outside, made().cost('W', T(4)).outside, costs().notBilled(T(3))]).toEqual(['60', '65', '60']);
  });

  it('292 the newest confirmed line, else the supplier\'s price at the rate of today', () => {
    received('stock', [['TUBE', 200, 2], ['HANGER', 50, 0.5]]);
    buys('EUR', { [T()]: '0.5' });
    expect(model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, price: 3, unit: 'piece', currency: 'EUR' })).toEqual(OK);
    toMake('W', 20, 'FRAME');
    model.costs.run();
    expect(made().expected('W')).toEqual({ toMake: '20', material: '140', work: '0', outside: '120', together: '260', withoutValue: [], withoutPrice: [] });
    coating('P', 5, { price: 7 });
    coating('Q', 5, { price: 8, discount: 50 });
    model.costs.run();
    expect(made().expected('W')).toMatchObject({ outside: '80' });
    // Confirmed again, it is the newest one again, at what it says then.
    reopenPurchase('P');
    expect(model.saveOrder({ id: 'P', kind: 'purchase', partner: BRIGHT, lines: [{ line: 1, item: 'COATING', quantity: 5, operation: { order: 'W', number: COAT }, price: 9 }] })).toEqual(OK);
    confirm('P');
    model.costs.run();
    expect(made().expected('W')).toMatchObject({ outside: '180' });
    // Set to 0 it is left out, and the one before counts again. An order has to ask for something, here for a tube.
    reopenPurchase('P');
    const line = { line: 1, item: 'COATING', operation: { order: 'W', number: COAT }, price: 9 };
    const tube = { line: 2, item: 'TUBE', warehouse: 'MAIN', quantity: 1 };
    expect(model.saveOrder({ id: 'P', kind: 'purchase', partner: BRIGHT, lines: [{ ...line, quantity: 0 }, tube] })).toEqual(OK);
    confirm('P');
    model.costs.run();
    expect(made().expected('W')).toMatchObject({ outside: '80' });
    reopenPurchase('P');
    expect(model.saveOrder({ id: 'P', kind: 'purchase', partner: BRIGHT, lines: [{ ...line, quantity: 5 }, tube] })).toEqual(OK);
    confirm('P');
    // A draft and a line for another work order say nothing.
    buy('R', [workLine(5, 'W', COAT, { price: 1 })], { partner: BRIGHT });
    model.costs.run();
    expect(made().expected('W')).toMatchObject({ outside: '180' });
  });

  it('292 a price in a currency without a rate is no price', () => {
    expect(model.saveSupplierItem({ item: 'COATING', supplier: BRIGHT, price: 3, unit: 'piece', currency: 'GBP' })).toEqual(OK);
    started();
    model.costs.run();
    expect(made().expected('W')).toMatchObject({ outside: '0', withoutPrice: [COAT] });
  });

  it('130 and 292 after another Release everything is worked out again, but what was valued keeps its amounts', () => {
    started(20, 8);
    coating('P', 20);
    expect(pieces('issue', 8, [['HANGER', 40]])).toEqual(OK);
    expect(receiveWork('P', 8)).toEqual(OK);
    expect(did('W', PACK, 4, 0, { id: 'first' })).toEqual(OK);
    model.costs.run();
    expect(made().report('first').together).toBe('52');
    reopen('W');
    expect(change('W', () => ({ quantity: 10 }))).toEqual(OK);
    release('W');
    model.costs.run();
    expect(made().expected('W')).toMatchObject({ toMake: '10', material: '70', outside: '60' });
    expect(made().report('first').together).toBe('52');
  });

  it('131 Finish shares what the order cost, and the last report takes what rounding leaves', () => {
    started(3);
    coating('P', 3);
    expect(receiveWork('P', 3)).toEqual(OK);
    for (const id of ['one', 'two', 'three']) expect(did('W', PACK, 1, 0, { id })).toEqual(OK);
    bill('B', 3, 20);
    expect(model.making.finish('W', { anyway: true })).toMatchObject(OK);
    model.costs.run();
    expect(['one', 'two', 'three'].map((id) => made().report(id))).toEqual([
      { material: '6', work: '0', outside: '6.67', together: '12.67' }, { material: '6', work: '0', outside: '6.67', together: '12.67' }, { material: '6', work: '0', outside: '6.66', together: '12.66' },
    ]);
    // The rows since then add only what differs, dated when the cost changed.
    onDay(3, () => {
      billReversed('B', T(3));
      model.costs.run();
    });
    expect(made().rows('W').filter(({ date }) => date === T(3))).toEqual([
      { date: T(3), document: 'one', kind: 'outside', expected: false, quantity: '0', amount: '-0.67' }, { date: T(3), document: 'two', kind: 'outside', expected: false, quantity: '0', amount: '-0.67' }, { date: T(3), document: 'three', kind: 'outside', expected: false, quantity: '0', amount: '-0.66' },
    ]);
  });

  it('131 the last one is the one that was posted last', () => {
    started(3);
    coating('P', 3);
    expect(receiveWork('P', 3)).toEqual(OK);
    bill('B', 3, 20);
    for (const id of ['one', 'two', 'three']) expect(model.making.saveReport({ id, order: 'W', operation: PACK, good: 1, scrapped: 0 })).toEqual(OK);
    for (const id of ['two', 'three', 'one']) expect(model.making.postReport(id)).toEqual(OK);
    expect(model.making.finish('W', { anyway: true })).toMatchObject(OK);
    model.costs.run();
    expect(['one', 'two', 'three'].map((id) => made().report(id).outside)).toEqual(['6.66', '6.67', '6.67']);
  });

  it('131 a report that is reversed is worth nothing, and the others carry its part', () => {
    started(4);
    coating('P', 4);
    expect(receiveWork('P', 4)).toEqual(OK);
    for (const id of ['one', 'two']) expect(did('W', PACK, 2, 0, { id })).toEqual(OK);
    model.costs.run();
    expect(made().report('one').outside).toBe('12');
    expect(undo('one')).toEqual(OK);
    expect(model.making.finish('W', { anyway: true })).toMatchObject(OK);
    model.costs.run();
    expect([made().report('one').together, made().report('two')]).toEqual(['0', { material: '24', work: '0', outside: '24', together: '48' }]);
  });

  it('291 a receipt that is reversed on its own day, and receipts in the order of posting', () => {
    started();
    coating('P', 20);
    for (const id of ['A', 'B']) {
      expect(model.saveDocument({ id, kind: 'receipt', partner: BRIGHT, warehouse: 'MAIN', lines: [{ order: 'P', orderLine: 1, quantity: 5 }] })).toEqual(OK);
    }
    for (const id of ['B', 'A']) expect(model.postDocument(id)).toEqual(OK);
    bill('bill', 5, 35);
    expect(costs().received('P').map(({ document, billed: final }) => [document, final])).toEqual([['B', '35'], ['A', '0']]);
    expect(takeBack('B')).toEqual(OK);
    expect(costs().received('P', 1, T()).map(({ document, keeps, billed: final }) => [document, keeps, final])).toEqual([['B', '0', '0'], ['A', '5', '35']]);
  });

  it('291 to 293 two work orders at once, and goods on the same purchase order', () => {
    started();
    toMake('V', 10, 'FRAME');
    expect(did('V', WELD, 10)).toEqual(OK);
    bought('P', [workLine(20), workLine(10, 'V', COAT, { price: 9 }), ['HANGER', 10, { price: 1 }]], { partner: BRIGHT });
    model.costs.run();
    expect(['W', 'V'].map((order) => made().expected(order)!.outside)).toEqual(['120', '90']);
    const lines = [[1, 20], [2, 10], [3, 10]].map(([orderLine, quantity]) => ({ order: 'P', orderLine, quantity }));
    expect(model.saveDocument({ id: 'R', kind: 'receipt', partner: BRIGHT, warehouse: 'MAIN', lines })).toEqual(OK);
    expect(model.postDocument('R')).toEqual(OK);
    expect(['W', 'V'].map((order) => made().cost(order).outside)).toEqual(['120', '90']);
    billed('B', [{ goods: ordered('P', 1), quantity: 20, amount: 120 }, { goods: ordered('P', 3), quantity: 10, amount: 10 }], { partner: BRIGHT });
    expect(costs().production()).toMatchObject({ billed: '120', notBilled: '90' });
  });

  it('293 what is billed beyond the pieces kept', () => {
    started();
    coating('P', 20);
    expect(receiveWork('P', 12, 0, { id: 'R' })).toEqual(OK);
    bill('B', 15, 90);
    const ahead = () => [costs().billedAhead(), costs().notBilled()];
    expect(ahead()).toEqual(['18', '0']);
    expect(takeBack('R')).toEqual(OK);
    expect(ahead()).toEqual(['90', '0']);
    expect(receiveWork('P', 20)).toEqual(OK);
    expect(ahead()).toEqual(['0', '30']);
  });

  it('293 what stands on the account of production', () => {
    started(4);
    coating('P', 4);
    expect(receiveWork('P', 4)).toEqual(OK);
    // Nothing made: all of it is work in progress.
    expect(costs().production()).toEqual({ billed: '0', used: '24', made: '0', notBilled: '24', left: '48' });
    expect(costs().elsewhere('PRODUCTION')).toEqual(['COATING', 'DRAWER WORK']);
    model.saveGroup('WORK');
    model.money.saveGroupAccounts('WORK', { purchases: 'PRODUCTION' });
    expect(model.saveItem({ ...model.item('COATING'), group: 'WORK' })).toEqual(OK);
    expect(costs().elsewhere('PRODUCTION')).toEqual(['DRAWER WORK']);
  });
});
