import { beforeEach, describe, expect, it } from 'vitest';
import { begin, beginOn, bought, confirm, deliver, holds, line, model, move, moveTo, OK, onDay, onHand, receive, refusedBy, reopen, setLine, sold, start, T, takeBack } from './bench';
import { beginMaking, issueFor, material, without } from './making-bench';
import { asSaved, beginMoney, billed, edit, open, owes, paid, startMoney, taxRate, write } from './money-bench';
import type { PermissionSet } from './roles';

// The model against EX-07-261 to 282 and 288 to 290 of docs/stages/07/examples.md, part 7F. Each number below is the example's.

const HOUR = 3_600_000;
const [STOCK, MONEY, CLERK, ACCOUNTS]: PermissionSet[][] = [['manager'], ['accounts manager'], ['clerk'], ['accounts']];
const DESK = { item: 'DESK', warehouse: 'MAIN' };
const keeping = () => model.keeping;
const check = () => {
  expect(keeping().checkNow()).toMatchObject(OK);
  keeping().run();
};
const found = () => keeping().differences().map(({ of, kept, workedOut, status }) => [of, kept, workedOut, status]);
const told = (from = 0) => keeping().notices().slice(from).map(({ to, what, new: news }) => [to, what, news]);
const desks = (quantity: number, id: string, day = 0, rest = {}) => expect(move('receipt', [['DESK', quantity]], { id, reason: 'opening stock', date: T(day), ...rest })).toEqual(OK);
const issues = (quantity: number, id = 'I', day = 0) => move('issue', [['DESK', quantity]], { id, reason: 'own use', date: T(day) });

describe('part 7F, checks', () => {
  beforeEach(() => {
    beginMoney();
    keeping().install();
  });

  it('EX-07-261 nothing is wrong', () => {
    desks(20, 'R');
    sold('N', [['DESK', 5, { price: 100 }]]);
    bought('P', [['DESK', 5, { price: 80 }]]);
    expect([deliver([['N', 1, 3]]), receive([['P', 1, 5]]), takeBack('receipt 2')]).toMatchObject([OK, OK, OK]);
    owes('B', 1000);
    paid('Z', 400, [{ item: 'B', amount: 400 }]);
    check();
    expect([keeping().checks(), found(), told()]).toMatchObject([[{ status: 'done', why: 'button', allLines: true, found: 0 }], [], []]);
  });

  /** 10 received, 3 issued, and 9 kept. */
  const nine = () => {
    desks(10, 'R');
    expect(issues(3)).toEqual(OK);
    keeping().underneath('on hand', DESK, 9);
    moveTo(T(1));
    keeping().run();
    expect(found()).toEqual([['on hand', '9', '7', 'open']]);
    expect(told()).toEqual([['stock manager', 'differences', 1], ['administrators', 'differences', 1]]);
  };
  it('EX-07-262 on hand is wrong', () => {
    nine();
    expect(keeping().notices()[0].first).toEqual([{ of: 'on hand', on: { ...DESK, batch: null }, kept: '9', workedOut: '7' }]);
    moveTo(T(2));
    keeping().run();
    expect([keeping().checks().map(({ why }) => why), told(2)]).toEqual([['night', 'night'], []]);
    expect(onHand()).toBe('9');
    expect(model.approval.as('MIA', () => keeping().rebuild([1], 'Looked at the shelf', STOCK))).toEqual(OK);
    expect(model.inStock()).toMatchObject([{ onHand: '7', usable: '7' }]);
    expect(keeping().differences()).toMatchObject([{ kept: '9', workedOut: '7', status: 'rebuilt', rebuiltBy: 'MIA', note: 'Looked at the shelf' }]);
    expect(model.ledger()).toHaveLength(2);
    check();
    expect([found(), told(2)]).toEqual([[['on hand', '9', '7', 'rebuilt']], []]);
  });
  it('EX-07-263 it goes by itself', () => {
    nine();
    keeping().underneath('on hand', DESK, 7);
    check();
    expect([found(), told(2)]).toEqual([[['on hand', '9', '7', 'gone']], []]);
  });

  it('EX-07-264 held', () => {
    desks(10, 'R');
    expect(model.quality.holdGoods({ ...DESK, quantity: 4 }, { reason: 'other', what: 'broken' }, { user: 'Marcus', sets: CLERK })).toMatchObject(OK);
    keeping().underneath('held', DESK, 0);
    check();
    expect(found()).toEqual([['held', '0', '4', 'open']]);
    expect(model.inStock()).toMatchObject([{ held: '0', usable: '10' }]);
    expect([issues(10), model.reverse('I', 'J')]).toEqual([OK, OK]);
    expect(keeping().rebuild([1], 'As the hold says')).toEqual(OK);
    expect(issues(7, 'K')).toEqual(refusedBy(204));
    expect(issues(6, 'L')).toEqual(OK);
  });

  it('EX-07-265 the ledger itself is wrong', () => {
    desks(10, 'R');
    keeping().ledgerRow({ ...DESK, value: -15 });
    check();
    expect(found()).toEqual([['on hand', '10', '-5', 'open']]);
    expect(keeping().rebuild([1], 'Try')).toMatchObject({ ok: false, rule: 406, notRebuilt: [{ difference: 1 }] });
    expect([onHand(), found()]).toEqual(['10', [['on hand', '10', '-5', 'open']]]);
  });

  it('EX-07-266 an open amount', () => {
    owes('B', 1000);
    paid('Z', 400, [{ item: 'B', amount: 400 }]);
    keeping().underneath('open', { openItem: 'B' }, 1000);
    check();
    expect(found()).toEqual([['open', '1000', '600', 'open']]);
    expect(told()).toEqual([['accounts manager', 'differences', 1], ['administrators', 'differences', 1]]);
    // Without amounts of money.
    expect(keeping().notices()[1].first).toEqual([{ of: 'open', on: { openItem: 'B' } }]);
    expect(keeping().differences(STOCK)).toEqual([]);
    expect(keeping().rebuild([1], 'As the entries say', STOCK)).toEqual(refusedBy(406));
    expect(keeping().rebuild([1], 'As the entries say', MONEY)).toEqual(OK);
    expect(keeping().kept('open', { openItem: 'B' })).toBe('600');
  });

  it('EX-07-267 a line that says something else than the ledger', () => {
    onDay(-1, () => {
      bought('P', [['DESK', 10]]);
      expect(receive([['P', 1, 10]], { id: 'R' })).toEqual(OK);
    });
    keeping().documentLine({ document: 'R', line: 1 }, { item: 'BOARD' });
    check();
    expect(keeping().differences()).toMatchObject([{ of: 'document line', on: { document: 'R', line: 1 }, kept: { item: 'BOARD' }, workedOut: { item: 'DESK' }, whose: 'stock', status: 'open' }]);
    expect(keeping().rebuild([1], 'Try')).toMatchObject({ ok: false, rule: 406 });
    const before = told().length;
    moveTo(T(1));
    keeping().run();
    expect(keeping().checks().at(-1)).toMatchObject({ why: 'night', allLines: false, status: 'done', found: 0 });
    expect([keeping().differences()[0].status, told(before)]).toEqual(['open', []]);
  });

  it('EX-07-268 people post while it checks', () => {
    desks(100, 'R');
    keeping().checkNow();
    keeping().lookAround();
    for (let who = 1; who <= 40; who++) expect(issues(1, `I${who}`)).toEqual(OK);
    keeping().finish();
    expect([onHand(), found()]).toEqual(['60', []]);
  });

  it('EX-07-269 a closing asks for a check', () => {
    desks(10, 'R', -3);
    onDay(-1.25, check);
    expect(model.close(T(-1), STOCK)).toMatchObject({ ok: false, rule: 403, closing: { asked: true } });
    expect(keeping().checks().at(-1)).toMatchObject({ why: 'closing', status: 'waiting' });
    keeping().run();
    expect(model.close(T(-1), STOCK)).toEqual(OK);

    keeping().underneath('on hand', DESK, 9);
    check();
    const today = (anyway: boolean) => model.approval.as('MIA', () => model.close(T(), STOCK, { anyway }));
    expect(today(false)).toMatchObject({ ok: false, rule: 403, closing: { differences: 1, asked: false } });
    expect(today(true)).toEqual(OK);
    expect(keeping().closings()).toEqual([
      { what: 'stock', through: T(-1), anyway: null, differences: 0, corrections: 0, noCheck: false }, { what: 'stock', through: T(), anyway: 'MIA', differences: 1, corrections: 0, noCheck: false },
    ]);
  });

  /** The server stops in it three times, after 0, 11 and 22 minutes: each time ten without a sign of life pass before it is begun again. */
  const stopsAlways = () => {
    expect(keeping().checkNow()).toEqual({ ok: true, check: 1 });
    for (let times = 1; times <= 3; times += 1) {
      onDay(((times - 1) * 11) / 1440, () => {
        keeping().lookAround();
        expect(keeping().checks()).toMatchObject([{ status: 'running', begun: times }]);
        keeping().stop();
      });
    }
  };
  it('EX-07-282 a check that never gets to its end', () => {
    stopsAlways();
    onDay(33 / 1440, () => {
      expect(keeping().checkNow()).toEqual({ ok: true, check: 2 });
      expect([keeping().checks().map(({ status }) => status), told()]).toEqual([['failed', 'waiting'], [
        ['stock manager', 'the check failed', undefined], ['accounts manager', 'the check failed', undefined], ['administrators', 'the check failed', undefined],
      ]]);
      keeping().run();
      expect(keeping().checks()).toMatchObject([{ status: 'failed', begun: 3 }, { status: 'done', begun: 1 }]);
      expect(told()).toHaveLength(3);
    });
  });
  it('EX-07-282 two minutes after the last sign of life', () => {
    stopsAlways();
    onDay(24 / 1440, () => {
      expect(keeping().checkNow()).toEqual({ ok: true, check: 1 });
      expect([keeping().checks(), told()]).toMatchObject([[{ status: 'running', begun: 3 }], []]);
    });
  });
  it('EX-07-276 not closed for 45 days', () => {
    onDay(-50, () => desks(1, 'R', -50));
    onDay(0, check);
    expect([model.close(T(-45)), model.closeAccounts(T(-46))]).toEqual([OK, OK]);
    const lines = () => [keeping().openSince('stock', STOCK), keeping().openSince('accounts', MONEY)];
    expect(lines()).toEqual([null, T(-45)]);
    expect(keeping().openSince('stock', MONEY)).toBeNull();
    moveTo(T(1));
    expect(lines()).toEqual([T(-44), T(-45)]);
    check();
    expect(model.close(T(-1))).toEqual(OK);
    expect(lines()).toEqual([null, T(-45)]);
    keeping().remindAfter({ stock: null, accounts: null });
    expect(lines()).toEqual([null, null]);
  });
});

describe('part 7F, *Correct*', () => {
  const correct = (id: string, as = 'NEW', rest = {}) => model.correcting.correct(id, as, rest);
  beforeEach(() => {
    beginOn(startMoney({ billing: true, costs: true, checksBalances: true }));
  });
  /** 10 DESK received on T−3 at 100.00. */
  const ten = () => {
    bought('P', [['DESK', 12, { price: 100 }]], { date: T(-3) });
    expect(receive([['P', 1, 10]], { id: 'R', date: T(-3) })).toEqual(OK);
  };
  const setQuantity = (id: string, quantity: number) => {
    const { kind, partner, warehouse, date, lines } = model.document(id);
    expect(model.saveDocument({ id, kind: kind as 'receipt' | 'delivery', partner, warehouse, date, lines: lines.map((one) => ({ ...one, quantity })) })).toEqual(OK);
  };

  it('EX-07-270 the wrong quantity', () => {
    ten();
    expect(model.correcting.window('R')).toEqual({ date: T(-3), counted: [] });
    expect(correct('R')).toMatchObject({ ok: true, corrected: { draft: 'NEW', date: T(-3) } });
    expect(model.document('R, reversed for NEW')).toMatchObject({ status: 'reversal', date: T(-3) });
    expect(model.document('NEW')).toMatchObject({ status: 'draft', date: T(-3), lines: [{ order: 'P', orderLine: 1, quantity: '10' }] });
    expect(onHand()).toBe('0');
    setQuantity('NEW', 12);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect([onHand(), model.balances(T(-3))]).toMatchObject(['12', [{ onHand: '12' }]]);
    expect([model.document('R').status, model.correcting.links('R'), model.correcting.links('NEW')]).toEqual([
      'reversed', { corrects: null, correctedBy: 'NEW', replaces: null }, { corrects: 'R', correctedBy: null, replaces: 'R' },
    ]);
    model.costs.run();
    expect(model.costs.onDay('DESK')).toEqual({ quantity: '12', value: '1200' });
    check();
    expect(keeping().differences()).toEqual([]);
  });

  it('EX-07-271 the day is closed', () => {
    ten();
    check();
    expect(model.close(T(-2))).toEqual(OK);
    expect(model.correcting.window('R').date).toBe(T());
    expect(correct('R')).toMatchObject(OK);
    expect(model.document('NEW').date).toBe(T());
  });

  it('EX-07-272 some are gone already', () => {
    ten();
    sold('N', [['DESK', 3]]);
    expect(deliver([['N', 1, 3]], { date: T(-1) })).toEqual(OK);
    expect(model.correcting.window('R').date).toBe(T());
    const answer = correct('R');
    expect(answer).toMatchObject({ ok: false, rule: 6, short: [{ item: 'DESK', onHand: '7' }], says: expect.stringContaining('as a receipt') });
    expect([model.documents().includes('NEW'), model.document('R').status, onHand(), model.correcting.links('R').correctedBy]).toEqual([false, 'posted', '7', null]);
  });

  describe('a bill with a wrong price', () => {
    const exported = () => expect(model.money.makeExport(`E${model.money.exports().length + 1}`, T())).toEqual(OK);
    const bills = (id: string) => model.money.exported(id).bills.map((one) => [one.id, one.total]);
    /** 2 DESK at 250.00 with 10 percent, billed on T−5, and the price set to 205.00. */
    const wrong = () => {
      expect(model.money.saveTerms({ code: 'net 30', days: 30 })).toEqual(OK);
      desks(2, 'S', -9);
      sold('N', [['DESK', 2, { price: 250, taxRate: taxRate(10) }]], { date: T(-9), terms: 'net 30' });
      expect(deliver([['N', 1, 2]], { date: T(-9) })).toEqual(OK);
      expect(model.money.bill('sales', ['N'], 'SB')).toMatchObject({ made: ['SB-1'] });
      edit('SB-1', { date: T(-5), due: undefined });
      expect(model.money.postBill('SB-1')).toEqual(OK);
      reopen('N');
      expect(setLine('N', 1, { price: 205 })).toEqual(OK);
      confirm('N');
    };
    it('EX-07-273 a bill with a wrong price', () => {
      wrong();
      expect(correct('SB-1')).toMatchObject({ ok: true, corrected: { date: T(-5), lines: [1] } });
      expect(model.money.showBill('SB-1, reversed for NEW').total).toBe('-550');
      expect(model.money.showBill('NEW').lines).toMatchObject([{ goods: { order: 'N', line: 1 }, price: '205' }]);
      expect(model.money.postBill('NEW')).toEqual(OK);
      expect(model.money.showBill('NEW')).toMatchObject({ total: '451', date: T(-5), due: T(25) });
      expect(line('N').billed).toBe('2');
      exported();
      expect(bills('E1')).toEqual([['NEW', '451']]);
    });
    it('EX-07-273 in an export already', () => {
      wrong();
      exported();
      expect(correct('SB-1')).toMatchObject({ corrected: { date: T() } });
      expect(model.money.postBill('NEW')).toEqual(OK);
      expect(model.money.showBill('NEW')).toMatchObject({ date: T(), due: T(30) });
      exported();
      expect([bills('E1'), bills('E2')]).toEqual([[['SB-1', '550']], [['NEW', '451'], ['SB-1, reversed for NEW', '-550']]]);
      expect(model.correcting.links('NEW').replaces).toBe('SB-1');
    });
  });

  it('EX-07-274 the draft is thrown away', () => {
    ten();
    expect(correct('R')).toMatchObject(OK);
    expect(model.correcting.notPosted()).toEqual(['NEW']);
    expect(model.correcting.deleteDraft('NEW')).toEqual(OK);
    expect([onHand(), model.document('R').status, model.correcting.links('R').correctedBy, model.correcting.notPosted()]).toEqual(['0', 'reversed', null, []]);
  });

  it('EX-07-275 who may', () => {
    desks(10, 'R');
    expect(issues(1)).toEqual(OK);
    owes('B', 100);
    expect(correct('I', 'NEW', { by: CLERK })).toEqual(refusedBy('role'));
    expect(correct('B', 'NEW', { by: ACCOUNTS })).toEqual(refusedBy('role'));
    expect([onHand(), open('B')]).toEqual(['9', ['100']]);
    expect(correct('I', 'NEW 1', { by: STOCK })).toMatchObject(OK);
    expect(correct('B', 'NEW 2', { by: MONEY })).toMatchObject(OK);
  });

  it('EX-07-277 a later day would be short', () => {
    ten();
    sold('N', [['DESK', 3]]);
    expect(deliver([['N', 1, 3]], { date: T(-2) })).toEqual(OK);
    desks(5, 'S', -1);
    expect(model.correcting.window('R').date).toBe(T());
    expect(onHand()).toBe('12');
    expect(correct('R')).toMatchObject(OK);
    expect(onHand()).toBe('2');
    setQuantity('NEW', 12);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect([T(-3), T(-2), T(-1), T()].map((day) => model.balances(day)[0].onHand)).toEqual(['10', '7', '12', '14']);
  });

  it.each([[-5, 25, 25], [-40, -10, 0]])('EX-07-278 the due date of a supplier\'s bill of T%i', (day, due, next) => {
    expect(write({ id: 'PB', side: 'purchase', kind: 'bill', partner: 'MILL', number: 'M-1', paper: 110, date: T(day), due: T(due), lines: [{ category: 'Freight', price: 110 }] })).toEqual(OK);
    expect(model.money.makeExport('E', T())).toEqual(OK);
    expect(correct('PB')).toMatchObject({ corrected: { date: T() } });
    expect(asSaved('NEW')).toMatchObject({ date: T(), due: T(next), number: 'M-1', paper: '110', lines: [{ category: 'Freight', price: '110' }] });
  });

  it('EX-07-279 a payment is corrected', () => {
    expect(model.money.saveMoneyAccount({ code: 'CASH', kind: 'cash', currency: 'USD' })).toEqual(OK);
    owes('B', 1000);
    paid('Z', 400, [{ item: 'B', amount: 400 }]);
    expect(correct('Z')).toMatchObject({ ok: true, corrected: { open: [] } });
    expect(open('B')).toEqual(['1000']);
    const { kind, partner, amount, lines } = model.money.payment('NEW');
    expect(model.money.savePayment({ id: 'NEW', kind, partner, amount, lines, account: 'CASH' })).toEqual(OK);
    expect(model.money.postPayment('NEW')).toEqual(OK);
    expect(open('B', 'NEW')).toEqual(['600', '0']);
  });

  it('EX-07-280 the goods stay with the order', () => {
    desks(10, 'S');
    for (const id of ['A', 'B']) sold(id, [['DESK', 10]]);
    expect(deliver([['A', 1, 10]], { id: 'D' })).toEqual(OK);
    expect(correct('D')).toMatchObject(OK);
    const reserved = () => [line('A').reserved, line('B').reserved];
    expect(reserved()).toEqual(['10', '0']);
    model.shareOut();
    expect(reserved()).toEqual(['10', '0']);
    setQuantity('NEW', 9);
    expect(model.postDocument('NEW')).toEqual(OK);
    expect([line('A').delivered, reserved(), onHand()]).toEqual(['9', ['1', '0'], '1']);
  });

  it('EX-07-281 closed while a correction waits', () => {
    ten();
    expect(correct('R')).toMatchObject(OK);
    model.costs.run();
    check();
    for (const [what, close] of [['stock', model.close], ['accounts', model.closeAccounts]] as const) {
      const closes = (anyway: boolean) => model.approval.as('MIA', () => close(T(-1), what === 'stock' ? STOCK : MONEY, { anyway }));
      expect(closes(false)).toMatchObject({ ok: false, rule: 403, closing: { differences: 0, corrections: ['NEW'], noCheck: false } });
      expect(closes(true)).toEqual(OK);
      expect(keeping().closings().at(-1)).toEqual({ what, through: T(-1), anyway: 'MIA', differences: 0, corrections: 1, noCheck: false });
    }
  });

  describe('EX-07-288 on an issue of a work order', () => {
    const LEG = (quantity: number) => ({ item: 'LEG', quantity, how: 'by hand' as const });
    beforeEach(() => {
      beginMaking();
      model.making.install();
    });
    it('what it gives back is reserved, also when the draft is deleted', () => {
      holds([['LEG', 5]]);
      without('A', 'DESK', 1, [LEG(4)], { reserve: 'by hand' });
      expect(model.making.reserve('A')).toMatchObject(OK);
      expect(issueFor('A', [['LEG', 3]], { id: 'I' })).toEqual(OK);
      const there = () => [onHand('LEG'), material('LEG').reserved];
      expect(there()).toEqual(['2', '1']);
      expect(correct('I')).toMatchObject(OK);
      expect(there()).toEqual(['5', '4']);
      expect(model.correcting.deleteDraft('NEW')).toEqual(OK);
      expect(there()).toEqual(['5', '4']);
    });
    it('two lines of one item', () => {
      holds([['LEG', 6]]);
      without('A', 'DESK', 1, [LEG(4), LEG(2)], { reserve: 'by hand' });
      const [first, second] = model.making.order('A').materials;
      for (const [id, quantity] of [['I', 4], ['J', 2]] as const) {
        expect(model.making.saveIssue({ id, kind: 'issue', order: 'A', warehouse: 'MAIN', lines: [{ item: 'LEG', quantity }] })).toEqual(OK);
        expect(model.making.postIssue(id)).toEqual(OK);
      }
      expect(correct('J')).toMatchObject(OK);
      expect(model.making.issue('NEW').lines).toMatchObject([{ material: second.line, quantity: '2' }]);
      expect(model.making.order('A').materials.map(({ line: number, reserved }) => [number, reserved])).toEqual([[first.line, '0'], [second.line, '2']]);
    });
  });

  it.each([false, true])('EX-07-289 a box that holds less by now, and is deleted before Post: %s', (isDeleted) => {
    holds([['SCREW', 1000]]);
    sold('N', [['SCREW', 2, { unit: 'box', price: 20 }]]);
    expect(deliver([['N', 1, 2, { unit: 'box' }]])).toEqual(OK);
    const bill = billed('N');
    expect(model.saveUnit('SCREW', 'box', 100)).toEqual(OK);
    expect(correct(bill)).toMatchObject({ ...OK, corrected: { lines: [], otherUnits: [] } });
    expect(model.money.showBill('NEW')).toMatchObject({ total: '40', lines: [{ quantity: '2', unit: 'box' }] });
    if (isDeleted) {
      expect(model.deleteUnit('SCREW', 'box')).toEqual(OK);
      return expect(model.money.postBill('NEW')).toMatchObject({ ok: false, says: expect.stringContaining('box') });
    }
    expect(model.money.postBill('NEW')).toEqual(OK);
    expect(model.money.showBill('NEW').lines).toMatchObject([{ base: '400' }]);
    expect(model.money.toBill({ order: 'N', line: 1 })).toBe('0');
  });

  describe('EX-07-290 on a receipt of which goods have left', () => {
    beforeEach(() => {
      ten();
      sold('N', [['DESK', 3]]);
      expect(deliver([['N', 1, 3]], { id: 'D', date: T(-2) })).toEqual(OK);
      bought('Q', [['DESK', 5, { price: 60 }]], { date: T(-1) });
      expect(receive([['Q', 1, 5]], { id: 'S', date: T(-1) })).toEqual(OK);
    });
    const LEFT = [{ item: 'DESK', date: T(-3) }];
    it.each([[undefined, 0], [T(-3), -300]])('the draft is given the date %s', (date, cost) => {
      expect(model.correcting.window('R').date).toBe(T());
      expect(correct('R')).toMatchObject({ ok: true, corrected: { date: T(), leftWithout: LEFT, giveDate: T(-3) } });
      if (date !== undefined) {
        const { kind, partner, warehouse, lines } = model.document('NEW');
        expect(model.saveDocument({ id: 'NEW', kind: kind as 'receipt', partner, warehouse, date, lines })).toEqual(OK);
      }
      expect(model.postDocument('NEW')).toEqual(OK);
      expect(Number(model.costs.worth('D'))).toBe(cost);
    });
    it('the day is closed', () => {
      check();
      expect(model.close(T(-3))).toEqual(OK);
      const before = [model.ledger(), model.documents(), model.document('R')];
      expect(correct('R')).toMatchObject({ ok: false, rule: 408, leftWithout: LEFT });
      expect([model.ledger(), model.documents(), model.document('R')]).toEqual(before);
    });
  });
});
