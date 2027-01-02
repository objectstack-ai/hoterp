import { beforeEach, describe, expect, it } from 'vitest';
import { batch, beginOn, bought, confirm, countOf, deliver, draftDocument, free, holds, line, model, move, moveTo, next, OK, onDay, onHand, receive, refusedBy, reopen, sendBack, setLine, sold, start, T, takeBack } from './bench';
import { addCost, begin as beginCosts, credited, plain, received, setCost } from './cost-bench';
import { beginConverting, converted } from './converting-bench';
import { beginMaking, bringBack, full, issueFor, material, toMake, without } from './making-bench';
import { createModel } from './model';
import { beginShelves, carried, enterShelves, lie, linesOf, save, shelf, where } from './shelves-bench';
import { asSaved, beginMoney, billed, edit, goodwill, open, owes, paid, pay, pressBill, startMoney, taxRate, write } from './money-bench';
import { beginOutside, orderOutside, receiveWork, send } from './outside-bench';
import { beginQuality, came, decide, finish, putAside } from './quality-bench';
import type { PermissionSet } from './roles';

// The model against what rules 401 to 411 of docs/stages/07/design.md say beside the worked examples.

const HOUR = 3_600_000;
const DESK = { item: 'DESK', warehouse: 'MAIN' };
const keeping = () => model.keeping;
const check = () => {
  expect(keeping().checkNow()).toMatchObject(OK);
  keeping().run();
};
const checks = () => keeping().checks().map(({ why, status, allLines }) => [why, status, allLines]);
const states = () => keeping().differences().map(({ of, kept, workedOut, status }) => [of, kept, workedOut, status]);
const told = () => keeping().notices().map(({ to, what }) => `${to}: ${what}`);
const correct = (id: string, rest: { date?: string; by?: PermissionSet[] } = {}, as = 'NEW') => model.correcting.correct(id, as, rest);
const desks = (quantity: number, id = 'R', rest = {}) => expect(move('receipt', [['DESK', quantity]], { id, reason: 'opening stock', ...rest })).toEqual(OK);

describe('when it checks (rules 402, 403 and 405)', () => {
  let clock: number;
  const at = (moment: string) => (clock = Date.parse(moment));
  const beginIn = (timeZone: string, moment: string) => {
    at(moment);
    beginOn(createModel({ timeZone, now: () => clock, checksBalances: true }));
    for (const item of ['DESK']) model.saveItem({ code: item, unit: 'piece', decimals: 0 });
    model.saveWarehouse('MAIN');
  };
  const looks = (moment: string) => {
    at(moment);
    keeping().run();
    return keeping().checks().length;
  };

  it.each([
    // The clocks go from four back to three, and from three on to four.
    ['Europe/Helsinki', '2026-10-24T12:00:00Z', ['2026-10-24T23:59:00Z', '2026-10-25T00:00:00Z', '2026-10-25T01:00:00Z', '2026-10-25T20:00:00Z', '2026-10-26T00:59:00Z', '2026-10-26T01:00:00Z'], [0, 1, 1, 1, 1, 2]],
    ['Europe/Helsinki', '2027-03-27T12:00:00Z', ['2027-03-28T00:59:00Z', '2027-03-28T01:00:00Z', '2027-03-28T23:59:00Z', '2027-03-29T00:00:00Z'], [0, 1, 1, 2]],
    ['America/Los_Angeles', '2026-12-29T12:00:00Z', ['2026-12-30T10:59:00Z', '2026-12-30T11:00:00Z', '2026-12-31T10:00:00Z'], [0, 1, 1]],
  ])('402: once in each night of %s from %s on', (zone, from, moments, expected) => {
    beginIn(zone, from);
    expect(moments.map(looks)).toEqual(expected);
  });

  it('402: whoever asks while one is there gets that one, and one that looks at all lines follows', () => {
    beginIn('UTC', '2026-12-01T12:00:00Z');
    looks('2026-12-02T03:00:00Z');
    at('2026-12-03T03:00:00Z');
    keeping().lookAround();
    expect(checks()).toEqual([['night', 'done', true], ['night', 'running', false]]);
    expect([keeping().checkNow(), keeping().checkNow()]).toEqual([{ ok: true, check: 2 }, { ok: true, check: 2 }]);
    keeping().fail();
    expect(checks().slice(1)).toEqual([['night', 'failed', false], ['button', 'waiting', true]]);
    expect(keeping().checkNow()).toEqual({ ok: true, check: 3 });
    keeping().run();
    expect(checks().slice(2)).toEqual([['button', 'done', true]]);
    at('2026-12-04T03:00:00Z');
    keeping().lookAround();
    expect(keeping().checkNow()).toEqual({ ok: true, check: 4 });
    keeping().run();
    expect(checks().slice(3)).toEqual([['night', 'done', false], ['button', 'done', true]]);
  });
  it('402: a check that a server stopped in is begun again', () => {
    beginIn('UTC', '2026-12-01T12:00:00Z');
    keeping().checkNow();
    keeping().lookAround();
    keeping().stop();
    // Not before ten minutes without a sign of life, and the one that was running writes nothing any more.
    for (const [moment, status] of [['12:09', 'running'], ['12:10', 'done']]) {
      at(`2026-12-01T${moment}:00Z`);
      keeping().finish();
      keeping().run();
      expect(checks()).toEqual([['button', status, true]]);
    }
    expect(keeping().checks()).toMatchObject([{ begun: 2 }]);
  });
  it('401 and 402: all lines every six days, and checks for 400 days', () => {
    beginIn('UTC', '2026-12-01T12:00:00Z');
    for (let day = 2; day <= 9; day++) looks(`2026-12-0${day}T03:00:00Z`);
    expect(checks().map(([, , all]) => all)).toEqual([true, false, false, false, false, false, true, false]);
    expect(looks('2028-01-08T02:00:00Z')).toBe(6);
  });
  it('405: a check that fails or is late is told once, until one has ended well', () => {
    beginIn('UTC', '2026-12-01T12:00:00Z');
    const three = (what: string) => ['stock manager', 'accounts manager', 'administrators'].map((to) => `${to}: ${what}`);
    keeping().checkNow();
    keeping().lookAround();
    at('2026-12-01T13:59:59Z');
    keeping().lookAround();
    expect(told()).toEqual([]);
    at('2026-12-01T14:00:00Z');
    keeping().lookAround();
    keeping().stop();
    keeping().lookAround();
    keeping().fail();
    keeping().checkNow();
    keeping().lookAround();
    keeping().fail();
    expect(told()).toEqual(three('the check is late'));
    keeping().checkNow();
    keeping().run();
    keeping().checkNow();
    keeping().lookAround();
    keeping().fail();
    expect(told().slice(3)).toEqual(three('the check failed'));
  });

  it('403: a check that failed or is late, and a day that is reopened', () => {
    beginIn('UTC', '2026-12-10T12:00:00Z');
    const close = (day: string, anyway = false) => model.close(day, undefined, { anyway });
    // It asks for one, whatever is ticked, and for no second one.
    expect(close('2026-12-05', true)).toMatchObject({ rule: 403, closing: { asked: true, noCheck: true } });
    expect(close('2026-12-05', true)).toMatchObject({ rule: 403, closing: { asked: true } });
    expect(checks()).toEqual([['closing', 'waiting', true]]);
    at('2026-12-10T14:00:00Z');
    expect(close('2026-12-05')).toMatchObject({ rule: 403, closing: { asked: false, noCheck: true } });
    expect(close('2026-12-05', true)).toEqual(OK);
    keeping().lookAround();
    keeping().fail();
    expect(close('2026-12-06')).toMatchObject({ rule: 403, closing: { asked: false, noCheck: true } });
    expect(close('2026-12-06', true)).toEqual(OK);
    expect(keeping().closings()).toMatchObject([{ noCheck: true }, { noCheck: true, anyway: 'somebody' }]);
    expect(close('2026-12-01')).toEqual(OK);
    expect(keeping().closings()).toHaveLength(2);
    expect(checks()).toEqual([['closing', 'failed', true]]);
    // EX-07-283: one that is done holds for a day, also when a later one failed.
    check();
    at('2026-12-11T13:59:00Z');
    keeping().checkNow();
    keeping().lookAround();
    keeping().fail();
    expect(close('2026-12-07')).toEqual(OK);
    at('2026-12-11T14:00:01Z');
    expect(close('2026-12-08')).toMatchObject({ rule: 403, closing: { asked: false, noCheck: true } });
  });
  it('403: without the part a closing asks nothing', () => {
    beginOn(start());
    expect(model.close(T(-1))).toEqual(OK);
    expect(checks()).toEqual([]);
  });
});

describe('what it checks, and rebuilding (rules 401 and 406)', () => {
  beforeEach(() => {
    beginOn(startMoney({ billing: true, costs: true, checksBalances: true }));
  });

  it('401: each number of an order line, a movement line, an open item and an item in the costs', () => {
    desks(10);
    sold('N', [['DESK', 5, { price: 100 }]]);
    expect(deliver([['N', 1, 3]], { id: 'D' })).toEqual(OK);
    const bill = billed('N');
    paid('Z', 100, [{ item: bill, amount: 100, writeOff: 5, reason: 'bank charge' }]);
    expect([sendBack('D', [[1, 1]]), sendBack('D', [[1, 1, { replacement: true }]])]).toEqual([OK, OK]);
    credited('C', [{ bill, quantity: 1 }], { side: 'sales' });
    model.costs.run();
    const all = Object.fromEntries(model.keeping.workedOut().map(({ of, on, value }) => [`${of} ${Object.values(on).filter((one) => one !== null).join(' ')}`, value]));
    expect(all).toEqual({
      'on hand DESK MAIN': '9', 'waiting DESK MAIN': '0', 'held DESK MAIN': '0', 'delivered N 1': '3', 'returned N 1': '2', 'to be replaced N 1': '1', 'billed N 1': '2',
      [`open ${bill}`]: '95', [`paid ${bill}`]: '100', [`credited ${bill}`]: '100', [`written off ${bill}`]: '5',
      'open Z': '0', 'paid Z': '100', 'credited Z': '0', 'written off Z': '0', 'open C': '0', 'paid C': '0', 'credited C': '100', 'written off C': '0',
      'quantity DESK': '9', 'value DESK': '0',
    });
  });
  it('401: what a blanket order line has given, and the lines of a sale without an order', () => {
    desks(20);
    expect(model.blanket.save({ id: 'BA', kind: 'sales', partner: 'NORTH', from: T(-30), through: T(300), warehouse: 'MAIN', lines: [{ item: 'DESK', quantity: 100, price: 90 }, { item: 'SCREW', quantity: 50, price: 80 }] })).toEqual(OK);
    expect(model.blanket.confirm('BA')).toEqual(OK);
    for (const [id, number, quantity] of [['N', 1, 7], ['O', 1, 3], ['P', 2, 4]] as const) sold(id, [[number === 1 ? 'DESK' : 'SCREW', quantity, { blanket: { order: 'BA', line: number } }]]);
    expect([1, 2].map((number) => keeping().kept('taken', { blanket: 'BA', line: number }))).toEqual(['10', '4']);
    expect(move('issue', [['DESK', 2]], { id: 'S', partner: 'NORTH' })).toEqual(OK);
    expect(move('issue', [['DESK', 1]], { id: 'U', reason: 'own use' })).toEqual(OK);
    expect(model.save({ id: 'V', type: 'issue', reason: 'sale', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] })).toEqual(OK);
    expect(keeping().workedOut().filter(({ on }) => 'movement' in on || 'blanket' in on)).toEqual([
      { of: 'billed', on: { movement: 'S', line: 1 }, value: '0' }, { of: 'taken', on: { blanket: 'BA', line: 1 }, value: '10' }, { of: 'taken', on: { blanket: 'BA', line: 2 }, value: '4' },
    ]);
  });
  it('401: a match with a reversal counts for nothing', () => {
    owes('B', 100);
    paid('Z', 40, [{ item: 'B', amount: 40 }]);
    expect(model.money.reverseBill('B', 'B back')).toEqual(OK);
    expect((['open', 'paid', 'credited', 'written off'] as const).map((of) => keeping().kept(of, { openItem: 'B' }))).toEqual(['0', '0', '0', '0']);
  });

  it('401: the costs of an item are passed over until the job has seen every posting', () => {
    received('R', [['DESK', 10, 100]]);
    keeping().underneath('value', { costsOf: 'DESK' }, 900);
    check();
    expect(states()).toEqual([]);
    model.costs.run();
    check();
    expect(states()).toEqual([['value', '900', '1000', 'open']]);
    // An open one stays open while its item waits, though its number is right by now.
    received('S', [['SCREW', 1, 1], ['DESK', 1, 100]]);
    keeping().underneath('value', { costsOf: 'DESK' }, 1100);
    check();
    expect(states()).toEqual([['value', '900', '1000', 'open']]);
    model.costs.run();
    check();
    expect(states()).toEqual([['value', '900', '1000', 'gone']]);
  });
  it('406: costs are rebuilt by the job, and not in a closed day', () => {
    received('R', [['DESK', 10, 100]], { date: T(-2) });
    model.costs.run();
    keeping().underneath('value', { costsOf: 'DESK' }, 900);
    check();
    expect(keeping().rebuild([1], 'Look again', ['accounts manager'])).toEqual(OK);
    expect(states()).toEqual([['value', '900', '1000', 'open']]);
    model.costs.run();
    expect([states(), keeping().kept('value', { costsOf: 'DESK' })]).toEqual([[['value', '900', '1000', 'rebuilt']], '1000']);

    keeping().underneath('quantity', { costsOf: 'DESK' }, 9);
    moveTo(T(1));
    check();
    expect([model.close(T()), model.closeAccounts(T(), undefined, { anyway: true })]).toEqual([OK, OK]);
    expect(keeping().rebuild([2], 'Look again')).toEqual(OK);
    model.costs.run();
    check();
    expect(states()[0]).toEqual(['quantity', '9', '10', 'open']);
  });

  it('401: a line and its rows, of each kind of document', () => {
    desks(10);
    expect(model.save({ id: 'M', type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 2 }] })).toEqual(OK);
    expect([model.post('M'), model.reverse('M', 'M back')]).toEqual([OK, OK]);
    check();
    expect(states()).toEqual([]);
    expect(keeping().lines().map(({ document, says }) => [document, says.quantity, says.warehouse])).toEqual([['R', '10', 'MAIN'], ['M', '2', 'MAIN, SHOP'], ['M back', '2', 'SHOP, MAIN']]);
    keeping().documentLine({ document: 'M', line: 1 }, { quantity: '3', warehouse: 'MAIN, MAIN' });
    check();
    expect(states()).toEqual([['document line', { quantity: '3', warehouse: 'MAIN, MAIN' }, { quantity: '2', warehouse: 'MAIN, SHOP' }, 'open']]);
    keeping().documentLine({ document: 'M', line: 1 }, {});
    check();
    expect(states()[0][3]).toBe('gone');
  });
  it('401: a night looks at the lines posted since two minutes before the last check began', () => {
    check();
    onDay(0.01, () => desks(5, 'S'));
    moveTo(T(1));
    keeping().documentLine({ document: 'S', line: 1 }, { quantity: '6' });
    keeping().run();
    expect(keeping().checks().at(-1)).toMatchObject({ why: 'night', allLines: false, found: 1 });
    expect(states()).toEqual([['document line', { quantity: '6' }, { quantity: '5' }, 'open']]);
    // The next night does not look at it again, though it is right by now.
    keeping().documentLine({ document: 'S', line: 1 }, {});
    moveTo(T(2));
    keeping().run();
    expect(states()[0][3]).toBe('open');
  });

  it('404: a record that is not there, and one that has no source', () => {
    desks(10);
    expect(putAside('DESK', 4)).toMatchObject(OK);
    keeping().underneath('on hand', DESK, null);
    keeping().underneath('held', DESK, null);
    keeping().underneath('on hand', { item: 'OIL', warehouse: 'SHOP' }, 3);
    check();
    expect(states()).toEqual([['on hand', null, '10', 'open'], ['held', null, '4', 'open'], ['on hand', '3', '0', 'open']]);
    // 0 on hand would be less than what is held.
    expect(keeping().rebuild([2], 'Put right')).toMatchObject({ rule: 406 });
    expect(keeping().rebuild([1, 2, 3], 'Put right')).toEqual(OK);
    expect(model.inStock()).toMatchObject([{ onHand: '10', held: '4', usable: '6' }]);
    check();
    expect(states().map(([, , , status]) => status)).toEqual(['rebuilt', 'rebuilt', 'rebuilt']);
  });
  it('404: one whose numbers have changed is written over and not told again', () => {
    desks(10);
    keeping().underneath('on hand', DESK, 9);
    check();
    const before = told().length;
    desks(5, 'S');
    check();
    expect([states(), told().length]).toEqual([[['on hand', '14', '15', 'open']], before]);
    // Posting goes by what is kept.
    expect(move('issue', [['DESK', 15]], { reason: 'own use' })).toEqual(refusedBy(6));
    expect(move('issue', [['DESK', 14]], { reason: 'own use' })).toEqual(OK);
  });

  it('406: several that are ticked, each by itself and with a note', () => {
    desks(10);
    owes('B', 100);
    keeping().underneath('on hand', DESK, 9);
    keeping().underneath('paid', { openItem: 'B' }, 5);
    keeping().underneath('billed', { movement: 'R', line: 1 }, null);
    check();
    expect(keeping().rebuild([1], ' ')).toEqual(refusedBy(406));
    expect(keeping().rebuild([1], 'Put right', ['clerk'])).toEqual(refusedBy('role'));
    expect(keeping().rebuild([1, 2], 'Put right', ['manager'])).toMatchObject({ ok: true, notRebuilt: [{ difference: 2 }] });
    expect(keeping().rebuild([1, 2], 'Put right', ['accounts manager'])).toMatchObject({ ok: true, notRebuilt: [{ difference: 1 }] });
    expect(states().map(([, , , status]) => status)).toEqual(['rebuilt', 'rebuilt']);
  });
  it('406: what is not there can be made for a balance only, and an amount beyond its document is refused', () => {
    owes('B', 100);
    keeping().underneath('open', { openItem: 'B' }, null);
    check();
    expect(states()).toEqual([['open', null, '100', 'open']]);
    expect(keeping().rebuild([1], 'Put right')).toEqual(refusedBy(406));
    keeping().underneath('open', { openItem: 'B' }, 100);
    for (const [amount, source] of [[20, '120'], [-140, '-20']] as const) {
      keeping().entry('B', amount);
      check();
      const [{ number, workedOut, kept }] = keeping().differences();
      expect([kept, workedOut]).toEqual(['100', source]);
      expect(keeping().rebuild([number], 'Put right')).toEqual(refusedBy(406));
    }
    // Of a bill that nobody has paid all is open, and of what was paid too much the rest is below zero.
    owes('C', 100);
    pay('Z', 50, []);
    keeping().underneath('open', { openItem: 'C' }, 90);
    keeping().underneath('open', { openItem: 'Z' }, 0);
    check();
    const wrong = keeping().differences().filter(({ kept, status }) => status === 'open' && (kept === '90' || kept === '0')).map(({ number }) => number);
    expect(wrong).toHaveLength(2);
    expect(keeping().rebuild(wrong, 'Put right')).toEqual(OK);
    expect(open('C', 'Z')).toEqual(['100', '-50']);
  });
  it('406: a balance that is not there is made with all that it keeps', () => {
    desks(10);
    for (const of of ['on hand', 'waiting', 'held'] as const) keeping().underneath(of, DESK, null);
    check();
    expect(states()).toEqual([['on hand', null, '10', 'open'], ['waiting', null, '0', 'open'], ['held', null, '0', 'open']]);
    expect(keeping().rebuild([1], 'Put right')).toEqual(OK);
    expect((['on hand', 'waiting', 'held'] as const).map((of) => keeping().kept(of, DESK))).toEqual(['10', '0', '0']);
    check();
    expect(states().map(([, , , status]) => status)).toEqual(['rebuilt', 'gone', 'gone']);
  });

  it('405: who reads what, and who checks', () => {
    desks(10);
    owes('B', 100);
    keeping().underneath('on hand', DESK, 9);
    keeping().underneath('open', { openItem: 'B' }, 5);
    expect(['manager', 'accounts manager', 'administers', 'clerk', 'accounts', 'sales'].map((one) => keeping().checkNow([one as PermissionSet]).ok)).toEqual([true, true, true, false, false, false]);
    keeping().run();
    const sees = (one: PermissionSet) => [keeping().checks([one]).length, keeping().differences([one]).map(({ of }) => of)];
    expect(sees('manager')).toEqual([1, ['on hand']]);
    expect(sees('clerk')).toEqual([0, ['on hand']]);
    expect(sees('administers')).toEqual([1, ['on hand', 'open']]);
    expect(sees('sales')).toEqual([0, []]);
    expect(keeping().notices().map(({ to, new: many, first }) => [to, many, first!.map(({ kept }) => kept)])).toEqual([
      ['stock manager', 1, ['9']], ['accounts manager', 1, ['5']], ['administrators', 2, ['9', undefined]],
    ]);
  });
  it('403: stock is closed with differences of money, accounts are not', () => {
    owes('B', 100);
    desks(1);
    model.costs.run();
    keeping().underneath('open', { openItem: 'B' }, 5);
    check();
    expect(model.close(T(-1))).toEqual(OK);
    expect(model.closeAccounts(T(-1))).toMatchObject({ rule: 403, closing: { differences: 1 } });
  });

  it('411: where nothing was ever closed', () => {
    beginMoney();
    expect(keeping().openSince('stock')).toBeNull();
    onDay(-60, () => owes('B', 100, { date: T(-60) }));
    onDay(-45, () => desks(1, 'R', { date: T(-45) }));
    expect([keeping().openSince('stock'), keeping().openSince('accounts')]).toEqual([null, T(-60)]);
    keeping().remindAfter({ stock: 44 });
    expect(keeping().openSince('stock')).toBe(T(-45));
  });
});

describe('*Correct*, goods (rule 408)', () => {
  it('a movement keeps what was entered, and a unit that holds something else is refused until its line is saved anew', () => {
    beginOn(start());
    expect(model.save({ id: 'R', type: 'receipt', reason: 'other', note: 'As told', to: 'MAIN', date: T(-1), lines: [{ item: 'SCREW', quantity: 2, unit: 'box', unitCost: 3 }, { item: 'DESK', quantity: 1 }] })).toEqual(OK);
    expect(model.post('R')).toEqual(OK);
    expect(correct('R')).toMatchObject({ ok: true, corrected: { draft: 'NEW', date: T(-1) } });
    expect(model.movement('NEW')).toEqual({ ...model.movement('R'), id: 'NEW', status: 'draft', lines: [{ line: 1, item: 'SCREW', quantity: 2, unit: 'box', unitCost: 3 }, { line: 2, item: 'DESK', quantity: 1 }] });
    expect(model.saveUnit('SCREW', 'box', 250)).toEqual(OK);
    const refused = model.post('NEW');
    expect(refused).toMatchObject({ ok: false, rule: 408, says: expect.stringMatching(/200.*250/) });
    model.correcting.saveAnew('NEW', 1);
    expect(model.post('NEW')).toEqual(OK);
    expect(onHand('SCREW')).toBe('500');
    // A correction can be corrected again.
    expect(correct('NEW', {}, 'NEWER')).toMatchObject(OK);
    expect([model.correcting.links('NEW'), correct('R', {}, 'X'), correct('NEWER', {}, 'X')]).toMatchObject([{ corrects: 'R', correctedBy: 'NEWER' }, { ok: false, rule: 8 }, { ok: false, rule: 18 }]);
    expect(model.save({ id: 'NEWER', type: 'receipt', reason: 'other', note: 'As told', to: 'MAIN', lines: [{ line: 1, item: 'SCREW', quantity: 1, unit: 'box' }] })).toEqual(OK);
    model.saveUnit('SCREW', 'box', 300);
    expect(model.post('NEWER')).toEqual(OK);
    expect(onHand('SCREW')).toBe('300');
  });

  it('what only *Correct* refuses, before anything is reversed', () => {
    beginOn(startMoney());
    bought('P', [['DESK', 5]]);
    expect(receive([['P', 1, 5]], { id: 'D' })).toEqual(OK);
    expect(model.closeOrder('P')).toEqual(OK);
    expect(correct('D')).toEqual(refusedBy(408));
    expect(model.document('D').status).toBe('posted');
    expect(model.reverseDocument('D', 'D back')).toEqual(OK);
    // A return is corrected all the same.
    sold('N', [['DESK', 5]]);
    desks(5);
    expect([deliver([['N', 1, 5]], { id: 'E' }), sendBack('E', [[1, 2]], { id: 'F' }), model.closeOrder('N')]).toEqual([OK, OK, OK]);
    expect(correct('F', {}, 'NEW F')).toMatchObject(OK);

    received('S', [['DESK', 5, 10]]);
    const bill = billed(plain('S'), { number: 'M-1', paper: 50 });
    expect(correct('S')).toMatchObject({ ok: false, rule: 408, says: expect.stringContaining('billed') });
    expect(model.movement('S').status).toBe('posted');
    expect(model.money.reverseBill(bill, 'bill back')).toEqual(OK);
    expect(correct('S', {}, 'S2')).toMatchObject(OK);

    countOf('DESK', 1);
    expect(correct('N')).toEqual(refusedBy(410));
    expect(correct(model.ledger().at(-1)!.document)).toEqual(refusedBy(410));
  });
  it('a line that names a hold: the decision is made anew', () => {
    beginQuality();
    const [inspection] = came([['PANEL', 10]], { id: 'R' });
    const answer = finish(inspection, 4);
    const { hold } = answer as { hold: string };
    const made = decide(hold, 'Scrap');
    expect(made).toMatchObject(OK);
    const scrapped = model.ledger().at(-1)!.document;
    expect(correct(scrapped)).toEqual(refusedBy(408));
    expect(model.movement(scrapped).status).toBe('posted');
  });

  it('a return: its draft has the lines of the document it returns', () => {
    beginOn(start());
    holds([['DESK', 10]]);
    sold('N', [['DESK', 5], ['DESK', 5]]);
    expect([deliver([['N', 1, 5], ['N', 2, 5]], { id: 'D' }), sendBack('D', [[1, 3]], { id: 'F' })]).toEqual([OK, OK]);
    // Its delivery stays: a return is in force only until it is reversed.
    expect(correct('D')).toEqual(refusedBy(40));
    expect(correct('F')).toMatchObject(OK);
    expect([model.document('NEW'), onHand()]).toMatchObject([{ of: 'D', kind: 'return', lines: [{ returns: 1, quantity: '3' }] }, '0']);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect([onHand(), line('N').returned]).toEqual(['3', '3']);
  });

  it('409: today where Reverse would be refused with the day of the document only, and nothing stays of what was tried', () => {
    beginOn(start());
    desks(10, 'R', { date: T(-3) });
    sold('N', [['DESK', 4]]);
    expect([deliver([['N', 1, 4]], { id: 'D', date: T(-2) }), sendBack('D', [[1, 1]], { id: 'F', date: T(-1) })]).toEqual([OK, OK]);
    expect(takeBack('F')).toEqual(OK);
    countOf('DESK', 6);
    const before = JSON.stringify([model.ledger(), model.countings(), model.documents(), model.order('N')]);
    expect(model.correcting.window('D')).toEqual({ date: T(), counted: [{ item: 'DESK', warehouse: 'MAIN' }] });
    expect(JSON.stringify([model.ledger(), model.countings(), model.documents(), model.order('N')])).toBe(before);
    // Whoever corrects may give another day.
    expect(correct('D', { date: T(-2) })).toMatchObject({ ok: false, rule: 40 });
    expect(correct('D')).toMatchObject({ corrected: { date: T() } });
  });
  it('409: today where the day of the document or a later one would be short of stock, also when today is refused too', () => {
    beginOn(start());
    desks(10, 'R', { date: T(-3) });
    expect(move('issue', [['DESK', 4]], { reason: 'own use', date: T(-1) })).toEqual(OK);
    expect(model.correcting.window('R').date).toBe(T());
    expect(correct('R')).toMatchObject({ ok: false, rule: 6 });
    // Enough by now, but not on T-1.
    desks(4, 'S');
    expect(model.correcting.window('R').date).toBe(T());
    expect(correct('R')).toMatchObject({ corrected: { date: T() } });
  });
  it('409: today where the product of a receipt for outside work would be short', () => {
    beginOutside();
    onDay(-3, () => {
      holds([['BOARD', 5]]);
      toMake('D', 5, 'DRAWER');
      expect(orderOutside('D', 10)).toHaveLength(1);
      confirm('P-1');
      expect(model.making.postIssue(send('D', 10)[0].id)).toEqual(OK);
      expect(receiveWork('P-1', 5, 0, { id: 'R', line: { batch: 'D-7' } })).toEqual(OK);
    });
    expect(move('issue', [['DRAWER', 2, 'D-7']], { reason: 'own use', date: T(-1) })).toEqual(OK);
    expect(model.correcting.window('R').date).toBe(T());
    expect(correct('R')).toMatchObject({ ok: false, rule: 6 });
  });
  it('409: each batch by itself', () => {
    beginOn(start());
    for (const number of ['A', 'B']) batch(number);
    holds([['GLUE', 5, 'A'], ['GLUE', 5, 'B']], { id: 'R', date: T(-3) });
    sold('N', [['GLUE', 4]], { reserve: 'by hand' });
    expect(model.reserve('N')).toMatchObject(OK);
    expect(model.correcting.window('R').date).toBe(T(-3));
  });
  it('409: the day of the document where both days are refused for another reason than stock', () => {
    beginOn(start());
    desks(10, 'R', { date: T(-3) });
    sold('N', [['DESK', 4]], { reserve: 'by hand' });
    expect(model.reserve('N')).toMatchObject(OK);
    expect(model.correcting.window('R').date).toBe(T(-3));
    expect(correct('R')).toEqual(refusedBy(42));
  });

  it('a delivery: what it reserves again', () => {
    beginOn(start());
    desks(12);
    sold('A', [['DESK', 10]], { reserve: 'by hand' });
    sold('B', [['DESK', 6]], { reserve: 'by hand' });
    expect(model.reserve('B')).toMatchObject(OK);
    expect(line('B').reserved).toBe('6');
    expect(deliver([['A', 1, 6]], { id: 'D' })).toEqual(OK);
    // Of what the draft line asks for, what the reversal freed. All that was free before stays free.
    desks(3, 'S');
    expect(correct('D')).toMatchObject(OK);
    expect([line('A').reserved, line('B').reserved, free()]).toEqual(['6', '6', '3']);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect([line('A').reserved, free()]).toEqual(['0', '3']);
  });
  it('a delivery reserves no more than is free now, where more was reserved than is usable', () => {
    beginOn(start());
    batch('OLD', T());
    batch('GOOD', T(90));
    holds([['GLUE', 5, 'OLD'], ['GLUE', 6, 'GOOD']]);
    sold('A', [['GLUE', 6]], { reserve: 'by hand' });
    sold('B', [['GLUE', 4]], { reserve: 'by hand' });
    expect(deliver([['A', 1, 6, { batch: 'GOOD' }]], { id: 'D' })).toEqual(OK);
    expect(model.reserve('B')).toMatchObject(OK);
    moveTo(T(1));
    // The 4 for B are of the batch that has expired: of the 6 that come back 2 are free.
    expect(correct('D')).toMatchObject(OK);
    expect([line('A').reserved, line('B').reserved, free('GLUE')]).toEqual(['2', '4', '0']);
  });
  it('a delivery from another warehouse than that of its order line frees nothing there', () => {
    beginOn(start());
    desks(5, 'R', { to: 'SHOP' });
    desks(5, 'S');
    sold('A', [['DESK', 5]], { reserve: 'by hand' });
    expect(deliver([['A', 1, 5]], { id: 'D', warehouse: 'SHOP' })).toEqual(OK);
    expect(correct('D')).toMatchObject(OK);
    expect([line('A').reserved, free()]).toEqual(['0', '5']);
  });

  it('names the cost entries, to be reversed and entered again', () => {
    beginCosts();
    received('R', [['DESK', 10, 100]]);
    received('S', [['SCREW', 10]]);
    expect([addCost('F', ['R'], { amount: 50 }), addCost('G', ['R'], { amount: 5 }), setCost('H', 'S', 1)]).toEqual([OK, OK, OK]);
    expect(model.costs.reverse('G')).toEqual(OK);
    expect(correct('R')).toMatchObject({ corrected: { costEntries: ['F'] } });
  });

  it('an issue and a return of a work order, and a conversion', () => {
    beginMaking();
    full();
    toMake('A', 10);
    expect([issueFor('A', [['TOP', 10]], { id: 'I' }), bringBack('A', [['TOP', 2]], { id: 'B' })]).toEqual([OK, OK]);
    expect(correct('B')).toMatchObject(OK);
    expect(model.making.issue('NEW')).toMatchObject({ kind: 'return', order: 'A', status: 'draft', lines: [{ item: 'TOP', quantity: '2' }] });
    expect(material('TOP')).toMatchObject({ issued: '10', returned: '0' });
    expect(model.correcting.deleteDraft('NEW')).toEqual(OK);
    expect(correct('I')).toMatchObject(OK);
    expect(material('TOP').issued).toBe('0');
    expect(model.making.postIssue('NEW')).toEqual(OK);
    expect(material('TOP').issued).toBe('10');

    beginConverting();
    received('R', [['DESK', 10, 100]]);
    converted('C', [['DESK', 4]], [['NEW', 4]], { note: 'As told' });
    expect(correct('C')).toMatchObject(OK);
    expect(model.converting.conversion('NEW')).toMatchObject({ status: 'draft', note: 'As told', lines: [{ side: 'out', item: 'DESK', quantity: 4 }, { side: 'in', item: 'NEW', quantity: 4 }] });
    expect([onHand(), onHand('NEW')]).toEqual(['10', '0']);
    expect(model.converting.post('NEW')).toEqual(OK);
    expect(onHand('NEW')).toBe('4');
    model.costs.run();
    expect(model.costs.onDay('NEW')).toEqual({ quantity: '4', value: '400' });
  });
  describe('408: an issue of a work order reserves again', () => {
    /** So many DESK, each from a TOP that is issued by hand. */
    const tops = (id: string, quantity: number, reserve: 'when released' | 'by hand' = 'by hand') => without(id, 'DESK', quantity, [{ item: 'TOP', quantity: 1, how: 'by hand' }], { reserve });
    const reserved = (order = 'A') => material('TOP', order).reserved;
    beforeEach(() => {
      beginMaking();
      model.making.install();
    });
    it('what its draft asks for, also where the order reserves by hand', () => {
      full({ TOP: 10 });
      tops('A', 10);
      expect(issueFor('A', [['TOP', 6]], { id: 'I' })).toEqual(OK);
      expect(reserved()).toBe('0');
      expect(correct('I')).toMatchObject(OK);
      expect(reserved()).toBe('6');
      // Posting the draft uses it up.
      expect(model.making.postIssue('NEW')).toEqual(OK);
      expect([reserved(), material('TOP').issued]).toEqual(['0', '6']);
    });
    it('beside what the order has reserved already, so another order does not get it', () => {
      full({ TOP: 10 });
      tops('A', 10, 'when released');
      expect(issueFor('A', [['TOP', 6]], { id: 'I' })).toEqual(OK);
      expect(reserved()).toBe('4');
      expect(correct('I')).toMatchObject(OK);
      expect(reserved()).toBe('10');
      tops('B', 5, 'when released');
      expect(reserved('B')).toBe('0');
    });
    it('no more than is still needed', () => {
      full({ TOP: 30 });
      tops('A', 10);
      expect(issueFor('A', [['TOP', 8]], { id: 'I' })).toEqual(OK);
      expect(issueFor('A', [['TOP', 7]])).toEqual(OK);
      expect(correct('I')).toMatchObject(OK);
      expect(reserved()).toBe('3');
    });
    it('a material that reports take is needed all the same after an extra issue, so that is reserved too', () => {
      full({ TOP: 30 });
      toMake('A', 10, 'DESK', { reserve: 'by hand' });
      expect(issueFor('A', [['TOP', 8]], { id: 'I' })).toEqual(OK);
      expect(correct('I')).toMatchObject(OK);
      expect(reserved()).toBe('8');
    });
    it('no more than the reversal made free: what comes back and has expired gives nothing, also where another batch is free', () => {
      batch('OLD', T());
      batch('GOOD', T(90));
      holds([['GLUE', 5, 'OLD'], ['GLUE', 5, 'GOOD']]);
      without('A', 'DESK', 5, [{ item: 'GLUE', quantity: 1, how: 'by hand' }], { reserve: 'by hand' });
      expect(issueFor('A', [['GLUE', 5, 'OLD']], { id: 'I' })).toEqual(OK);
      moveTo(T(1));
      expect(correct('I')).toMatchObject(OK);
      expect([material('GLUE').reserved, free('GLUE')]).toEqual(['0', '5']);
    });
    it('no more than is free now, where more was reserved than is usable', () => {
      batch('OLD', T());
      batch('GOOD', T(90));
      holds([['GLUE', 5, 'OLD'], ['GLUE', 6, 'GOOD']]);
      without('A', 'DESK', 6, [{ item: 'GLUE', quantity: 1, how: 'by hand' }], { reserve: 'by hand' });
      expect(issueFor('A', [['GLUE', 6, 'GOOD']], { id: 'I' })).toEqual(OK);
      without('B', 'DESK', 4, [{ item: 'GLUE', quantity: 1, how: 'by hand' }]);
      moveTo(T(1));
      expect(correct('I')).toMatchObject(OK);
      expect([material('GLUE').reserved, material('GLUE', 'B').reserved]).toEqual(['2', '4']);
    });
    it('where nobody named a material the draft names the one that the issue was posted on, and that one is reserved for', () => {
      holds([['TOP', 8]]);
      without('A', 'DESK', 4, [{ item: 'TOP', quantity: 1, how: 'by hand' }, { item: 'TOP', quantity: 1, how: 'by hand' }], { reserve: 'by hand' });
      for (const id of ['K', 'I']) {
        expect(model.making.saveIssue({ id, kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'TOP', quantity: 4 }] })).toEqual(OK);
        expect(model.making.postIssue(id)).toEqual(OK);
      }
      expect(bringBack('A', [['TOP', 4]])).toEqual(OK);
      sold('S', [['TOP', 4]]);
      expect(line('S').reserved).toBe('4');
      expect(correct('I')).toMatchObject(OK);
      expect(model.making.issue('NEW').lines).toMatchObject([{ material: 2, item: 'TOP', quantity: '4' }]);
      expect(model.making.order('A').materials.map((one) => one.reserved)).toEqual(['0', '4']);
      expect(model.making.postIssue('NEW')).toEqual(OK);
      expect(model.making.order('A').materials.map((one) => one.issued)).toEqual(['4', '4']);
    });
    it('the draft of a return names it too', () => {
      full({ TOP: 10 });
      tops('A', 10);
      expect(issueFor('A', [['TOP', 6]])).toEqual(OK);
      expect(model.making.saveIssue({ id: 'B', kind: 'return', order: 'A', warehouse: 'MAIN', lines: [{ item: 'TOP', quantity: 2 }] })).toEqual(OK);
      expect(model.making.postIssue('B')).toEqual(OK);
      expect(correct('B')).toMatchObject(OK);
      expect(model.making.issue('NEW').lines).toMatchObject([{ material: 1, item: 'TOP', quantity: '2' }]);
    });
    it('counts what the unit of the line holds', () => {
      full();
      without('A', 'DESK', 10, [{ item: 'SCREW', quantity: 50, how: 'by hand' }], { reserve: 'by hand' });
      expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: 1, quantity: 2, unit: 'box' }] })).toEqual(OK);
      expect(model.making.postIssue('I')).toEqual(OK);
      expect(correct('I')).toMatchObject(OK);
      expect(material('SCREW').reserved).toBe('400');
    });
    it('what came free is given once: of two materials of one item the second gets what the first left', () => {
      batch('OLD', T());
      batch('GOOD', T(90));
      holds([['GLUE', 5, 'OLD'], ['GLUE', 10, 'GOOD']]);
      without('A', 'DESK', 5, [{ item: 'GLUE', quantity: 1, how: 'by hand' }, { item: 'GLUE', quantity: 1, how: 'by hand' }], { reserve: 'by hand' });
      const lines = ['OLD', 'GOOD'].map((number, at) => ({ material: at + 1, quantity: 5, batch: number }));
      expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines })).toEqual(OK);
      expect(model.making.postIssue('I')).toEqual(OK);
      moveTo(T(1));
      expect(correct('I')).toMatchObject(OK);
      expect(model.making.order('A').materials.map((one) => one.reserved)).toEqual(['5', '0']);
    });
    it('two materials of one item share what came free in the order of their lines', () => {
      full({ TOP: 10 });
      without('A', 'DESK', 5, [{ item: 'TOP', quantity: 1, how: 'by hand' }, { item: 'TOP', quantity: 1, how: 'by hand' }], { reserve: 'by hand' });
      const [first, second] = model.making.order('A').materials;
      expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [first, second].map((one, at) => ({ material: one.line, item: 'TOP', quantity: at + 3 })) })).toEqual(OK);
      expect(model.making.postIssue('I')).toEqual(OK);
      expect(correct('I')).toMatchObject(OK);
      expect(model.making.order('A').materials.map((one) => one.reserved)).toEqual(['3', '4']);
    });
    it('two lines for one material together, also one that names none', () => {
      full({ TOP: 10 });
      tops('A', 10);
      const lines = [{ material: material('TOP').line, item: 'TOP', quantity: 2 }, { item: 'TOP', quantity: 3 }];
      expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines })).toEqual(OK);
      expect(model.making.postIssue('I')).toEqual(OK);
      expect(correct('I')).toMatchObject(OK);
      expect(reserved()).toBe('5');
    });
    it('nothing for a return, and for a material of another warehouse; for a reopened order it is refused', () => {
      full({ TOP: 20 });
      tops('A', 10);
      expect(issueFor('A', [['TOP', 6]], { id: 'I' })).toEqual(OK);
      expect(bringBack('A', [['TOP', 2]], { id: 'B' })).toEqual(OK);
      expect(correct('B')).toMatchObject(OK);
      expect(reserved()).toBe('0');
      expect(model.correcting.deleteDraft('NEW')).toEqual(OK);
      expect(model.making.reopen('A')).toEqual(OK);
      expect(correct('I')).toEqual(refusedBy(107));

      expect(move('receipt', [['TOP', 5]], { reason: 'opening stock', to: 'SHOP' })).toEqual(OK);
      tops('C', 5);
      expect(issueFor('C', [['TOP', 5]], { id: 'J', warehouse: 'SHOP' })).toEqual(OK);
      expect(correct('J', {}, 'NEW J')).toMatchObject(OK);
      expect(reserved('C')).toBe('0');
    });
  });
  it('a unit that holds something else: of an issue and of a conversion', () => {
    beginMaking();
    full();
    toMake('A', 10);
    const { line: screws } = material('SCREW');
    expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: screws, quantity: 1, unit: 'box' }] })).toEqual(OK);
    expect(model.making.postIssue('I')).toEqual(OK);
    expect(correct('I')).toMatchObject(OK);
    expect(model.saveUnit('SCREW', 'box', 250)).toEqual(OK);
    expect(model.making.postIssue('NEW')).toMatchObject({ rule: 408, says: expect.stringMatching(/Line 1.*200.*250/) });

    beginConverting();
    expect(model.saveUnit('DESK', 'pair', 2)).toEqual(OK);
    received('R', [['DESK', 10, 100]]);
    converted('C', [['DESK', 2, { unit: 'pair' }]], [['NEW', 4]]);
    expect(correct('C', {}, 'C2')).toMatchObject(OK);
    expect(model.saveUnit('DESK', 'pair', 3)).toEqual(OK);
    expect(model.converting.post('C2')).toMatchObject({ rule: 408, says: expect.stringMatching(/Line 1.*2.*3/) });
  });
  it('a delivery: several lines of one order line, a service, and lines of another order', () => {
    beginOn(start());
    desks(10);
    model.saveItem({ code: 'FITTING', unit: 'hour', decimals: 1, kind: 'service' });
    sold('A', [['DESK', 8], ['FITTING', 2, { warehouse: undefined }]], { reserve: 'by hand' });
    sold('B', [['DESK', 2]], { reserve: 'by hand' });
    expect(deliver([['A', 1, 2], ['A', 1, 3], ['A', 2, 2], ['B', 1, 1]], { id: 'D' })).toEqual(OK);
    expect(correct('D')).toMatchObject(OK);
    expect([line('A').reserved, line('B').reserved, line('A', 2).reserved, free()]).toEqual(['5', '1', '0', '4']);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect([line('A').delivered, line('A', 2).delivered, free()]).toEqual(['5', '2', '4']);
    // Of what comes back in a receipt nothing is reserved.
    expect(sendBack('NEW', [[1, 2]], { id: 'F' })).toEqual(OK);
    expect(correct('F', {}, 'NEW F')).toMatchObject(OK);
    expect(line('A').reserved).toBe('0');
  });
  it('a unit that holds something else: of a receipt and of a bill, and none where the line has none', () => {
    beginOn(startMoney());
    bought('P', [['SCREW', 2, { unit: 'box', price: 10 }], ['DESK', 1]]);
    expect(receive([['P', 1, 2, { unit: 'box' }], ['P', 2, 1]], { id: 'D' })).toEqual(OK);
    expect(correct('D')).toMatchObject(OK);
    expect(model.saveUnit('SCREW', 'box', 250)).toEqual(OK);
    expect(model.postDocument('NEW')).toMatchObject({ rule: 408, says: expect.stringMatching(/Line 1.*200.*250/) });
    expect(onHand('DESK')).toBe('0');
    expect(model.saveUnit('SCREW', 'box', 200)).toEqual(OK);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect(onHand('SCREW')).toBe('400');
  });
  it('409: the window names what was counted there on the day of the document or later', () => {
    beginOn(start());
    desks(5, 'R', { date: T(-1) });
    expect(move('receipt', [['SCREW', 5]], { id: 'S', reason: 'opening stock', date: T(-1) })).toEqual(OK);
    desks(5, 'U', { to: 'SHOP', date: T(-1) });
    desks(5, 'V');
    countOf('DESK', 10);
    const counted = [{ item: 'DESK', warehouse: 'MAIN' }];
    expect(['R', 'S', 'U', 'V'].map((id) => model.correcting.window(id).counted)).toEqual([counted, [], [], counted]);
    moveTo(T(1));
    desks(5, 'W');
    expect(model.correcting.window('W').counted).toEqual([]);
  });
  it('says what is left to do only where goods of a receipt are gone', () => {
    beginOn(start());
    desks(5);
    expect(move('transfer', [['DESK', 5]], { id: 'M' })).toEqual(OK);
    expect(move('issue', [['DESK', 5]], { from: 'SHOP', reason: 'own use' })).toEqual(OK);
    expect(correct('R')).toMatchObject({ ok: false, says: expect.stringContaining('a receipt or an issue of its own') });
    expect(correct('M')).toMatchObject({ ok: false, says: expect.not.stringContaining('of its own') });
    desks(5, 'S');
    expect(correct('S', { date: T(-1) })).toMatchObject({ rule: 18, says: expect.not.stringContaining('of its own') });
  });
  describe('408: goods of a receipt have left, and nothing else of them was there', () => {
    const LEFT = [{ item: 'DESK', date: T(-5) }];
    const use = (quantity: number, day: number) => expect(move('issue', [['DESK', quantity]], { id: `I${day}`, reason: 'own use', note: 'As told', date: T(day) })).toEqual(OK);
    /** 10 DESK on T-5, of which 3 are used on T-4, and 20 more on T-3. */
    const gone = () => {
      received('R', [['DESK', 10, 100]], { date: T(-5) });
      use(3, -4);
      received('S', [['DESK', 20, 60]], { date: T(-3) });
    };
    const refused = (answer: unknown) => {
      expect(answer).toMatchObject({ ok: false, rule: 408, leftWithout: LEFT, says: expect.stringMatching(/DESK.*Set cost.*a receipt or an issue of its own/) });
      expect([model.movement('R').status, model.correcting.notPosted(), model.ledger().length]).toEqual(['posted', [], 3]);
    };
    beforeEach(() => beginCosts());

    it('a stock movement too: the answer names the goods and the day', () => {
      gone();
      expect(correct('R')).toMatchObject({ corrected: { date: T(), leftWithout: LEFT, giveDate: T(-5) } });
    });
    it.each([false, true])('it is refused where that day is closed, also with a day that is typed; for accounts too: %s', (isForAccounts) => {
      gone();
      model.costs.run();
      expect(model.close(T(-5))).toEqual(OK);
      if (isForAccounts) expect(model.closeAccounts(T(-5))).toEqual(OK);
      refused(correct('R'));
      refused(correct('R', { date: T(-1) }));
      // Reverse alone is not.
      expect(model.reverse('R', 'back')).toMatchObject(OK);
      expect(model.costs.leftWithout('R')).toEqual(LEFT);
    });
    it('not where nothing has left', () => {
      received('R', [['DESK', 10, 100]], { date: T(-5) });
      expect(model.close(T(-5))).toEqual(OK);
      expect(correct('R')).toMatchObject({ corrected: { date: T(), leftWithout: [], giveDate: null } });
    });
    it('not where something else was there', () => {
      received('O', [['DESK', 1, 100]], { date: T(-6) });
      gone();
      expect(model.close(T(-5))).toEqual(OK);
      expect(correct('R')).toMatchObject({ corrected: { leftWithout: [], giveDate: null } });
    });
    it('not where what left is back', () => {
      gone();
      expect(model.reverse('I-4', 'I-4 back')).toMatchObject(OK);
      expect(model.close(T(-5))).toEqual(OK);
      expect(correct('R')).toMatchObject({ corrected: { leftWithout: [], giveDate: null } });
    });
    it('the draft has the day of the receipt already: the goods are named and no date is asked for', () => {
      received('R', [['DESK', 10, 100]], { date: T(-5) });
      received('S', [['DESK', 20, 60]], { date: T(-4) });
      use(3, -3);
      expect(model.close(T(-6))).toEqual(OK);
      expect(model.correcting.window('R').date).toBe(T(-5));
      expect(correct('R')).toMatchObject({ corrected: { date: T(-5), leftWithout: LEFT, giveDate: null } });
    });
    it('what Reverse refuses for want of stock keeps its own words', () => {
      received('R', [['DESK', 10, 100]], { date: T(-5) });
      use(3, -4);
      expect(model.close(T(-5))).toEqual(OK);
      expect(correct('R')).toMatchObject({ ok: false, rule: 6, says: expect.stringContaining('a receipt or an issue of its own') });
    });
    it('a day that somebody typed is not replaced', () => {
      gone();
      expect(model.correcting.window('R').date).toBe(T());
      expect(correct('R', { date: T(-5) })).toMatchObject({ ok: false, rule: 14 });
      expect(model.close(T(-5))).toEqual(OK);
      expect(correct('R', { date: T(-5) })).toEqual(refusedBy(13));
      expect(model.movement('R').status).toBe('posted');
    });
    it('a conversion and a return are no receipts', () => {
      beginConverting();
      received('O', [['DESK', 10, 100]], { date: T(-5) });
      converted('C', [['DESK', 2]], [['NEW', 4]], { date: T(-5) });
      expect(move('issue', [['NEW', 1]], { reason: 'own use', date: T(-4) })).toEqual(OK);
      received('S', [['NEW', 9, 10]], { date: T(-3) });
      expect(model.close(T(-5))).toEqual(OK);
      expect(correct('C', {}, 'C2')).toMatchObject({ corrected: { date: T(), leftWithout: [], giveDate: null } });
    });
  });
  describe('408: the shelves of a corrected document come along', () => {
    const shelvesOf = (lines: { shelf?: string | null; toShelf?: string | null }[]) => lines.map(({ shelf: from, toShelf }) => [from ?? null, toShelf ?? null]);
    beforeEach(beginShelves);

    it('of a receipt, an issue and a transfer', () => {
      lie([['DESK', 10, 'A1'], ['DESK', 2]], { id: 'R', date: T(-1) });
      expect(correct('R', {}, 'R2')).toMatchObject(OK);
      expect(shelvesOf(model.movement('R2').lines)).toEqual([['A1', null], [null, null]]);
      expect([model.post('R2'), where()]).toEqual([OK, { '–': 2, A1: 10 }]);

      expect(save('issue', [['DESK', 4, 'A1']], { id: 'I' }).answer).toEqual(OK);
      expect([model.post('I'), correct('I', {}, 'I2'), model.post('I2')]).toMatchObject([OK, OK, OK]);
      expect([shelvesOf(model.movement('I2').lines), where()]).toEqual([[['A1', null]], { '–': 2, A1: 6 }]);

      carried([['DESK', 6, 'A1', 'B1']], { id: 'M' });
      expect(correct('M', {}, 'M2')).toMatchObject(OK);
      expect([shelvesOf(model.movement('M2').lines), where()]).toEqual([[['A1', 'B1']], { '–': 2, A1: 6 }]);
      expect([model.post('M2'), where()]).toEqual([OK, { '–': 2, B1: 6 }]);
    });
    it('a line that somebody left without the usual shelf stays without, and an inactive shelf is refused at Post', () => {
      expect(model.shelves.setUsual('DESK', 'MAIN', 'B1')).toEqual(OK);
      expect(save('receipt', [['DESK', 3], ['DESK', 5, 'A1']], { id: 'R' }).answer).toEqual(OK);
      const { reverses: _, status: _status, ...draft } = model.movement('R');
      expect(linesOf(draft.lines)).toEqual([[3, 'B1'], [5, 'A1']]);
      expect([model.save({ ...draft, lines: draft.lines.map((one, at) => (at === 0 ? { ...one, shelf: null } : one)) }), model.post('R')]).toEqual([OK, OK]);
      expect(correct('R')).toMatchObject(OK);
      expect(linesOf(model.movement('NEW').lines)).toEqual([[3, '–'], [5, 'A1']]);
      expect(shelf('A1', 'A', { active: false })).toEqual(OK);
      expect(model.post('NEW')).toMatchObject({ ok: false });
    });
    it('goods that have been put away since are brought back first (rule 391)', () => {
      lie([['DESK', 5, 'A1']], { id: 'R' });
      carried([['DESK', 5, 'A1', 'B1']], { id: 'M' });
      expect(correct('R')).toMatchObject({ ok: false, rule: 6, short: [{ shelf: 'A1' }] });
      expect(model.reverse('M', 'M back')).toMatchObject(OK);
      expect(correct('R')).toMatchObject(OK);
    });
    it('of receipts, deliveries and returns', () => {
      bought('P', [['DESK', 10]]);
      expect(receive([['P', 1, 10, { shelf: 'A1' }]], { id: 'R' })).toMatchObject(OK);
      expect(correct('R', {}, 'R2')).toMatchObject(OK);
      expect(shelvesOf(model.document('R2').lines)).toEqual([['A1', null]]);
      expect(model.postDocument('R2')).toMatchObject(OK);
      sold('N', [['DESK', 4]]);
      expect(deliver([['N', 1, 4, { shelf: 'A1' }]], { id: 'D' })).toEqual(OK);
      expect(correct('D', {}, 'D2')).toMatchObject(OK);
      expect(shelvesOf(model.document('D2').lines)).toEqual([['A1', null]]);
      expect([model.postDocument('D2'), where()]).toMatchObject([OK, { A1: 6 }]);
      expect(sendBack('D2', [[1, 1, { shelf: 'B1' }]], { id: 'F' })).toMatchObject(OK);
      expect(correct('F', {}, 'F2')).toMatchObject(OK);
      expect(shelvesOf(model.document('F2').lines)).toEqual([['B1', null]]);
    });
    it('of an issue of a work order and of a conversion', () => {
      beginMaking();
      enterShelves();
      lie([['TOP', 10, 'A1']]);
      without('A', 'DESK', 5, [{ item: 'TOP', quantity: 1, how: 'by hand' }]);
      expect(model.making.saveIssue({ id: 'I', kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ material: material('TOP').line, quantity: 5, shelf: 'A1' }] })).toEqual(OK);
      expect([model.making.postIssue('I'), correct('I')]).toMatchObject([OK, OK]);
      expect(shelvesOf(model.making.issue('NEW').lines)).toEqual([['A1', null]]);
      expect([model.making.postIssue('NEW'), where('TOP')]).toEqual([OK, { A1: 5 }]);

      beginConverting();
      enterShelves();
      lie([['DESK', 5, 'A1']]);
      converted('C', [['DESK', 2, { shelf: 'A1' }]], [['NEW', 4, { shelf: 'B1' }]]);
      expect(correct('C', {}, 'C2')).toMatchObject(OK);
      expect(shelvesOf(model.converting.conversion('C2')!.lines)).toEqual([['A1', null], ['B1', null]]);
      expect([model.converting.post('C2'), where(), where('NEW')]).toEqual([OK, { A1: 3 }, { B1: 4 }]);
    });
  });
  it('410: *Replaces* only for the same customer or supplier, and what is posted is not deleted', () => {
    beginOn(start());
    desks(5);
    expect(move('issue', [['DESK', 1]], { id: 'M', partner: 'NORTH' })).toEqual(OK);
    expect([correct('R', {}, 'R2'), correct('M')]).toMatchObject([{ rule: 6 }, OK]);
    expect(model.correcting.links('NEW')).toEqual({ corrects: 'M', correctedBy: null, replaces: 'M' });
    const { reverses: _, status: _status, ...draft } = model.movement('NEW');
    expect(model.save({ ...draft, partner: 'SOUTH' })).toEqual(OK);
    expect(model.correcting.links('NEW')).toMatchObject({ corrects: 'M', replaces: null });
    expect(model.post('NEW')).toEqual(OK);
    expect(model.correcting.deleteDraft('NEW')).toEqual(refusedBy(8));
    expect(move('receipt', [['DESK', 1]], { id: 'S', reason: 'other', note: 'Found' })).toEqual(OK);
    expect(correct('S', {}, 'S2')).toMatchObject(OK);
    expect(model.correcting.links('S2')).toMatchObject({ corrects: 'S', replaces: null });
  });
  it('403: which corrections a closing names', () => {
    beginOn(startMoney({ billing: true, checksBalances: true }));
    desks(5, 'R', { date: T(-2) });
    desks(5, 'S', { date: T(-1) });
    owes('B', 100, { date: T(-2) });
    expect([correct('R', {}, 'R2'), correct('S', {}, 'S2'), correct('B', {}, 'B2')]).toMatchObject([OK, OK, OK]);
    check();
    const named = (answer: unknown) => (answer as { closing?: { corrections: string[] } }).closing?.corrections;
    expect([named(model.close(T(-3))), named(model.close(T(-2))), named(model.close(T(-1)))]).toEqual([undefined, ['R2'], ['R2', 'S2']]);
    expect(model.close(T(-1), undefined, { anyway: true })).toEqual(OK);
    expect(named(model.closeAccounts(T(-2)))).toEqual(['R2', 'B2']);
    expect([model.correcting.deleteDraft('R2'), model.money.postBill('B2')]).toEqual([OK, OK]);
    expect(model.closeAccounts(T(-2))).toEqual(OK);
  });
  it('without the right to write one there is no *Correct*', () => {
    beginOn(start());
    desks(1);
    expect(correct('R', { by: ['production'] })).toEqual(refusedBy('role'));
    expect(correct('R', { by: ['manager'] })).toMatchObject(OK);
  });
});

describe('*Correct*, bills and payments (rules 408 and 409)', () => {
  beforeEach(() => beginMoney());

  it('a bill: the payment that was matched with it is named, and is matched by hand', () => {
    owes('B', 1000);
    paid('Z', 400, [{ item: 'B', amount: 400 }]);
    expect(correct('B')).toMatchObject({ corrected: { lines: [], open: [{ item: 'Z', open: '-400' }] } });
    expect(asSaved('NEW')).toMatchObject({ lines: [{ category: 'Delivery', price: '1000' }] });
    expect(model.money.postBill('NEW')).toEqual(OK);
    expect(open('NEW', 'Z')).toEqual(['1000', '-400']);
  });
  it('a bill with *use deposits* takes the deposits of its orders again', () => {
    sold('N', [['DESK', 1, { price: 100 }]]);
    holds([['DESK', 1]]);
    paid('Z', 30, [{ order: 'N', amount: 30 }]);
    expect(deliver([['N', 1, 1]])).toEqual(OK);
    const bill = billed('N');
    expect(open(bill)).toEqual(['70']);
    expect(correct(bill)).toMatchObject({ corrected: { open: [] } });
    expect(model.money.postBill('NEW')).toEqual(OK);
    expect(open('NEW')).toEqual(['70']);
    expect(line('N').billed).toBe('1');
  });
  it('a bill without *use deposits*: a deposit that was matched by hand is named', () => {
    sold('N', [['DESK', 1, { price: 100 }]]);
    holds([['DESK', 1]]);
    paid('Z', 30, [{ order: 'N', amount: 30 }]);
    expect(deliver([['N', 1, 1]])).toEqual(OK);
    const bill = billed('N', { useDeposits: false });
    expect(model.money.match([bill, 'Z/N'])).toEqual(OK);
    expect(open(bill)).toEqual(['70']);
    expect(correct(bill)).toMatchObject({ corrected: { open: [{ item: 'Z/N', open: '-30' }] } });
    expect(model.money.postBill('NEW')).toEqual(OK);
    expect(open('NEW', 'Z/N')).toEqual(['100', '-30']);
  });
  it('a bill names the lines whose price or discount is another now', () => {
    sold('N', [['DESK', 1, { price: 100 }], ['DESK', 1, { price: 100 }], ['DESK', 1, { price: 100 }]]);
    holds([['DESK', 3]]);
    expect(deliver([['N', 1, 1], ['N', 2, 1], ['N', 3, 1]])).toEqual(OK);
    const bill = billed('N');
    reopen('N');
    expect([setLine('N', 1, { discount: 5 }), setLine('N', 3, { price: 90 })]).toEqual([OK, OK]);
    confirm('N');
    expect(correct(bill)).toMatchObject({ corrected: { lines: [1, 3] } });
    expect(model.money.showBill('NEW').lines.map(({ price, discount }) => [Number(price), Number(discount ?? 0)])).toEqual([[100, 5], [100, 0], [90, 0]]);
  });
  it('a bill names a line whose tax rate was changed while a credit had it open', () => {
    const [old, anew] = [taxRate(10), taxRate(20)];
    sold('N', [['DESK', 1, { price: 100, taxRate: old }]]);
    holds([['DESK', 1]]);
    expect(deliver([['N', 1, 1]], { id: 'D' })).toEqual(OK);
    const bill = billed('N');
    expect(sendBack('D', [[1, 1]])).toEqual(OK);
    credited('C', [{ bill, quantity: 1 }], { side: 'sales' });
    reopen('N');
    expect(setLine('N', 1, { taxRate: anew })).toEqual(OK);
    confirm('N');
    expect(model.money.reverseBill('C', 'credit back')).toEqual(OK);
    expect(correct(bill)).toMatchObject({ corrected: { lines: [1] } });
    expect(model.money.showBill('NEW').lines).toMatchObject([{ taxRate: anew }]);
  });
  it('a payment: another match and a deposit are not made again', () => {
    owes('B', 100);
    owes('C', 50);
    paid('Z', 200, [{ item: 'B', amount: 90, writeOff: 10, reason: 'bank charge' }]);
    expect(model.money.match(['Z', 'C'])).toEqual(OK);
    expect(open('B', 'C', 'Z')).toEqual(['0', '0', '-60']);
    expect(correct('Z')).toMatchObject({ corrected: { open: [{ item: 'C', open: '50' }] } });
    expect(open('B', 'C')).toEqual(['100', '50']);
    expect(model.money.payment('NEW')).toMatchObject({ status: 'draft', amount: '200', lines: [{ item: 'B', amount: 90, writeOff: 10, reason: 'bank charge' }] });
    expect(model.money.postPayment('NEW')).toEqual(OK);
    expect(open('B', 'C', 'NEW')).toEqual(['0', '50', '-110']);
  });
  it('a credit is set against the bill that its lines name', () => {
    owes('B', 100);
    credited('C', [{ bill: 'B', amount: 30 }], { side: 'sales' });
    goodwill('G', 20);
    expect(model.money.match(['B', 'G'])).toEqual(OK);
    expect(correct('B')).toEqual(refusedBy(59));
    expect(correct('C')).toMatchObject({ corrected: { open: [] } });
    expect(model.money.postBill('NEW')).toEqual(OK);
    expect(open('B', 'NEW')).toEqual(['50', '0']);
    expect(correct('G', {}, 'NEW G')).toMatchObject({ corrected: { open: [{ item: 'B', open: '70' }] } });
  });

  it('a supplier\'s bill keeps what was typed, and what was accepted is asked anew', () => {
    bought('P', [['DESK', 2, { price: 100 }]]);
    expect(receive([['P', 1, 2]])).toEqual(OK);
    expect(write({ id: 'PB', side: 'purchase', kind: 'bill', partner: 'MILL', number: 'M-1', paper: 230, lines: [{ goods: { order: 'P', line: 1 }, quantity: 2, price: 115 }] })).toEqual(refusedBy(71));
    expect([model.money.acceptDifference('PB'), model.money.postBill('PB')]).toEqual([OK, OK]);
    expect(correct('PB')).toMatchObject({ corrected: { lines: [] } });
    expect(asSaved('NEW')).toMatchObject({ number: 'M-1', paper: '230', lines: [{ price: '115', quantity: '2' }] });
    expect(model.money.postBill('NEW')).toEqual(refusedBy(71));
    expect([model.money.acceptDifference('NEW'), model.money.postBill('NEW')]).toEqual([OK, OK]);
    expect(correct('PB', {}, 'X')).toEqual(refusedBy(8));
  });
  it('names what is open again and nothing else', () => {
    // Two orders and their deposits: the bill of one of them, and a match that somebody made with the deposit of the other.
    sold('N', [['DESK', 1, { price: 100 }]]);
    sold('O', [['DESK', 1, { price: 100 }]]);
    holds([['DESK', 1]]);
    paid('Z', 30, [{ order: 'N', amount: 30 }]);
    paid('Y', 20, [{ order: 'O', amount: 20 }]);
    owes('C', 70);
    owes('A', 10);
    paid('W', 5, [{ item: 'A', amount: 5 }]);
    expect(deliver([['N', 1, 1]])).toEqual(OK);
    const bill = billed('N');
    expect(open(bill, 'Y/O')).toEqual(['70', '-20']);
    expect(model.money.match([bill, 'Y/O'])).toEqual(OK);
    expect(correct(bill)).toMatchObject({ corrected: { open: [{ item: 'Y/O', open: '-20' }] } });
  });
  describe('408: a unit on a bill or a credit that holds something else by now', () => {
    const box = (holds: number) => expect(model.saveUnit('SCREW', 'box', holds)).toEqual(OK);
    const post = (id = 'NEW') => model.money.postBill(id);
    /** Two boxes of 200 at 20 on an order, delivered. */
    const twoBoxes = () => {
      sold('N', [['SCREW', 2, { unit: 'box', price: 20 }]]);
      holds([['SCREW', 1000]]);
      expect(deliver([['N', 1, 2, { unit: 'box' }]], { id: 'D' })).toEqual(OK);
    };
    const inUnit = (id: string) => model.money.showBill(id).lines.map(({ quantity, unit, price }) => [quantity, unit, price]);

    it('in the unit of its order line it is posted with what that line holds, at the price of the order', () => {
      twoBoxes();
      const bill = billed('N');
      box(250);
      expect(correct(bill)).toMatchObject({ ...OK, corrected: { lines: [] } });
      expect(model.money.showBill('NEW')).toMatchObject({ total: '40', lines: [{ quantity: '2', unit: 'box', price: '20' }] });
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('400');
      expect(model.money.showBill('NEW').lines).toMatchObject([{ base: '400', amount: '40' }]);
      // What was corrected can be corrected again.
      expect(correct('NEW', {}, 'NEWER')).toMatchObject(OK);
      expect(post('NEWER')).toEqual(OK);
      expect(line('N').billed).toBe('400');
    });
    it('that holds also where the quantity of the line is changed', () => {
      twoBoxes();
      const bill = billed('N');
      box(250);
      expect(correct(bill)).toMatchObject(OK);
      const { lines, ...draft } = asSaved('NEW');
      const to = (quantity: number) => expect(model.money.saveBill({ ...draft, lines: [{ line: 1, goods: lines![0].goods, quantity, unit: 'box' }] })).toEqual(OK);
      to(3);
      expect(post()).toMatchObject({ rule: 52, asked: '600', toBill: '400' });
      to(1);
      expect(inUnit('NEW')).toEqual([['1', 'box', '20']]);
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('200');
    });
    it('the draft holds what it will bill, so *Bill* makes no second one', () => {
      twoBoxes();
      const bill = billed('N');
      box(100);
      expect(correct(bill)).toMatchObject(OK);
      expect(pressBill('N')).toEqual([]);
    });
    it('what does not come out is asked of the box of the order line too when the draft is saved', () => {
      twoBoxes();
      const bill = billed('N');
      box(25);
      expect(correct(bill)).toMatchObject(OK);
      edit('NEW', {}, { quantity: '0.5' });
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('100');
    });
    it('the order line counts as last confirmed, also when somebody typed another unit and closed the order', () => {
      twoBoxes();
      const bill = billed('N');
      box(250);
      reopen('N');
      setLine('N', 1, { unit: 'piece', quantity: 400 });
      expect(model.closeOrder('N')).toEqual(OK);
      expect(correct(bill)).toMatchObject(OK);
      expect(inUnit('NEW')).toEqual([['2', 'box', '20']]);
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('400');
    });
    it('the answer names a line whose first document was posted with another number for the unit', () => {
      twoBoxes();
      const bill = billed('N');
      expect(sendBack('D', [[1, 200]])).toEqual(OK);
      box(100);
      expect(model.money.saveBill({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill, line: 1 }, quantity: 1, unit: 'box' }] })).toEqual(OK);
      expect(post('C')).toEqual(OK);
      expect(model.money.showBill('C')).toMatchObject({ total: '10', lines: [{ base: '100' }] });
      expect(correct('C')).toMatchObject({ ...OK, corrected: { lines: [1], otherUnits: [{ line: 1, held: '100', holds: '200' }] } });
      expect(post()).toEqual(OK);
      expect(model.money.showBill('NEW')).toMatchObject({ total: '20', lines: [{ base: '200' }] });
      expect(correct('NEW', {}, 'NEWER')).toMatchObject({ corrected: { lines: [] } });
    });
    it('a line with another quantity and another price is named once', () => {
      twoBoxes();
      box(100);
      const [bill] = pressBill('N');
      edit(bill, {}, { quantity: 1, unit: 'box' });
      expect(post(bill)).toEqual(OK);
      expect(correct(bill)).toMatchObject({ ...OK, corrected: { lines: [1] } });
      expect(post()).toEqual(OK);
      expect(model.money.showBill('NEW')).toMatchObject({ total: '20', lines: [{ base: '200' }] });
    });
    it.each(['bill', 'settled outside'] as const)("a supplier's %s keeps what was typed, and the answer names the line that brings more goods", (kind) => {
      bought('P', [['SCREW', 2, { unit: 'box', price: 20 }]]);
      expect(receive([['P', 1, 2, { unit: 'box' }]])).toEqual(OK);
      box(100);
      const paper = kind === 'bill' ? { number: 'M-1', paper: 10 } : {};
      expect(model.money.saveBill({ id: 'B', side: 'purchase', kind, partner: 'MILL', ...paper, lines: [{ goods: { order: 'P', line: 1 }, quantity: 1, unit: 'box', price: 10 }] })).toEqual(OK);
      expect(post('B')).toEqual(OK);
      expect(line('P').billed).toBe('100');
      expect(correct('B')).toMatchObject({ corrected: { lines: [1] } });
      expect(model.money.showBill('NEW')).toMatchObject({ total: '10' });
      expect(post()).toEqual(OK);
      expect(line('P').billed).toBe('200');
    });
    it('a unit that the item has lost is refused at Post, on a bill and on a credit', () => {
      twoBoxes();
      const bill = billed('N');
      expect(sendBack('D', [[1, 200]])).toEqual(OK);
      expect(model.money.saveBill({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill, line: 1 }, quantity: 1, unit: 'box' }] })).toEqual(OK);
      expect(post('C')).toEqual(OK);
      bought('P', [['SCREW', 2, { unit: 'box', price: 20 }]]);
      expect(receive([['P', 1, 2, { unit: 'box' }]])).toEqual(OK);
      const paper = billed('P', { number: 'M-1', paper: 40 });
      expect(model.deleteUnit('SCREW', 'box')).toEqual(OK);
      expect(correct('C', {}, 'NEW C')).toMatchObject(OK);
      expect(post('NEW C')).toEqual(refusedBy(2));
      expect(correct(paper, {}, 'NEW P')).toMatchObject(OK);
      expect(post('NEW P')).toEqual(refusedBy(2));
      // The price of a customer's bill comes anew from the order, and there is none for a unit that is gone.
      expect(correct(bill)).toMatchObject(OK);
      expect(post()).toEqual(refusedBy(27));
    });
    it('a draft that *Correct* did not make goes by what the unit holds now', () => {
      twoBoxes();
      const [bill] = pressBill('N');
      box(250);
      expect(post(bill)).toMatchObject({ ok: false, rule: 52 });
    });
    it('in another unit than that of the line it names it is refused with both numbers, until it is saved anew', () => {
      sold('N', [['SCREW', 400, { price: 1 }]]);
      holds([['SCREW', 1000]]);
      expect(deliver([['N', 1, 400]])).toEqual(OK);
      const [bill] = pressBill('N');
      edit(bill, {}, { quantity: 2, unit: 'box' });
      expect(post(bill)).toEqual(OK);
      box(100);
      expect(correct(bill)).toMatchObject(OK);
      expect(post()).toMatchObject({ rule: 51, billLine: 1, says: expect.stringMatching(/Line 1.*200.*100/) });
      edit('NEW', {}, { savedAnew: true });
      expect(inUnit('NEW')).toEqual([['2', 'box', '100']]);
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('200');
    });
    it.each(['sales', 'purchase'] as const)('a %s order that is confirmed with another number before Post: refused with both numbers, until the line is saved anew', (side) => {
      const order = side === 'sales' ? sold : bought;
      holds([['SCREW', 1000]]);
      order('N', [['SCREW', 2, { unit: 'box', price: 20 }]]);
      expect(side === 'sales' ? deliver([['N', 1, 2, { unit: 'box' }]]) : receive([['N', 1, 2, { unit: 'box' }]])).toEqual(OK);
      const bill = billed('N', side === 'sales' ? {} : { number: 'M-1', paper: 40 });
      box(100);
      expect(correct(bill)).toMatchObject(OK);
      reopen('N');
      // In another unit and back: from now on the line has what a box holds today.
      setLine('N', 1, { quantity: 400, unit: 'piece', price: '0.2' });
      setLine('N', 1, { quantity: 4, unit: 'box', price: 20 });
      confirm('N');
      expect(post()).toMatchObject({ rule: 51, billLine: 1, says: expect.stringMatching(/Line 1.*200.*100/) });
      // Something else on the bill does not save the line.
      edit('NEW', { reference: 'Our number' });
      expect(post()).toMatchObject({ rule: 51, billLine: 1 });
      edit('NEW', {}, { savedAnew: true });
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('200');
    });
    it("a supplier's bill for an order", () => {
      bought('P', [['SCREW', 2, { unit: 'box', price: 20 }]]);
      expect(receive([['P', 1, 2, { unit: 'box' }]])).toEqual(OK);
      const paper = billed('P', { number: 'M-1', paper: 40 });
      box(100);
      expect(correct(paper)).toMatchObject(OK);
      // The price is that of the order for that box, so nobody has to accept it.
      expect(post()).toEqual(OK);
      expect(line('P').billed).toBe('400');
    });
    it('a bill for goods that were sold without an order takes what the line of the movement held', () => {
      holds([['SCREW', 1000]]);
      expect(model.save({ id: 'M', type: 'issue', reason: 'sale', from: 'MAIN', partner: 'NORTH', lines: [{ item: 'SCREW', quantity: 2, unit: 'box' }] })).toEqual(OK);
      expect(model.post('M')).toEqual(OK);
      const [bill] = pressBill('M');
      edit(bill, {}, { price: 30 });
      expect(post(bill)).toEqual(OK);
      box(250);
      expect(correct(bill)).toMatchObject(OK);
      expect(post()).toEqual(OK);
      expect(model.money.showBill('NEW').lines).toMatchObject([{ base: '400', price: '30', amount: '60' }]);
      expect(model.money.toBill({ movement: 'M', line: 1 })).toBe('0');
    });
    it('a credit takes what the line of the bill held', () => {
      twoBoxes();
      const bill = billed('N');
      expect(sendBack('D', [[1, 200]])).toEqual(OK);
      expect(model.money.saveBill({ id: 'C', side: 'sales', kind: 'credit', partner: 'NORTH', lines: [{ credits: { bill, line: 1 }, quantity: 1, unit: 'box' }] })).toEqual(OK);
      expect(post('C')).toEqual(OK);
      expect(line('N').billed).toBe('200');
      box(250);
      expect(correct('C')).toMatchObject(OK);
      expect(model.money.showBill('NEW').total).toBe('20');
      expect(post()).toEqual(OK);
      expect(line('N').billed).toBe('200');
    });
  });
  it('409: closed accounts, and a bill to a customer that is dated today gets the due date of its terms', () => {
    expect(model.money.saveTerms({ code: 'net 10', days: 10 })).toEqual(OK);
    owes('B', 100, { date: T(-5), terms: 'net 10', due: T(20) });
    owes('C', 100, { date: T(-5), terms: 'net 10', due: T(20) });
    expect(correct('C', {}, 'NEW C')).toMatchObject({ corrected: { date: T(-5) } });
    expect(asSaved('NEW C')).toMatchObject({ due: T(20) });
    expect([model.close(T(-5)), model.closeAccounts(T(-5))]).toEqual([OK, OK]);
    expect(correct('B')).toMatchObject({ corrected: { date: T() } });
    expect(asSaved('NEW')).toMatchObject({ date: T(), due: T(10) });
  });
  it('409: a bill whose goods are named by a cost entry, or that a credit names, is refused on both days', () => {
    owes('B', 100, { date: T(-5) });
    credited('C', [{ bill: 'B', amount: 30 }], { side: 'sales' });
    const before = JSON.stringify([model.money.matches(), model.money.entries(), model.money.bills()]);
    expect(model.correcting.window('B').date).toBe(T(-5));
    expect(correct('B')).toEqual(refusedBy(59));
    expect(JSON.stringify([model.money.matches(), model.money.entries(), model.money.bills()])).toBe(before);
  });
  it('approvals are asked anew', () => {
    expect(model.money.setApprovalAmounts({ payments: 100, bills: null })).toEqual(OK);
    expect(pay('Z', 500, [], { kind: 'paid' })).toEqual(refusedBy(95));
    expect(model.money.approvePayment('Z')).toMatchObject(OK);
    expect(model.money.postPayment('Z')).toEqual(OK);
    expect(correct('Z')).toMatchObject(OK);
    expect(model.money.payment('NEW')).toMatchObject({ approval: null });
    expect(model.money.postPayment('NEW')).toEqual(refusedBy(95));
  });
});
