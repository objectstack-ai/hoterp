import { beforeEach, describe, expect, it } from 'vitest';
import { bought, model, OK, receive, refusedBy, reopen, setLine, T } from './bench';
import { beginMoney, billed, buys, goodwill, opening, owes, paid, pay, paper, taxRate, write } from './money-bench';
import type { Bill, BillLine } from './bills';
import type { Payment, PaymentLine } from './model';
import type { PermissionSet } from './roles';

// The model against EX-03-231 to 236 of docs/stages/03/examples.md, which came with the seventh batch of additions, on 27 December: payments and
// suppliers' bills that wait for the accounts manager (rule 95), Match with a paid bill, and the price of a very small unit. Each number of an
// example below is the example's.

beforeEach(beginMoney);

const ACCOUNTS: PermissionSet[] = ['accounts'];
const CHIEF: PermissionSet[] = ['accounts manager'];
const amounts = (payments: number | string | null, bills: number | string | null = null) => expect(model.money.setApprovalAmounts({ payments, bills }, CHIEF)).toEqual(OK);
/** Refused by rule 95, and the message says so much of why. */
const waits = (...says: string[]) => ({ ok: false, rule: 95, says: expect.stringMatching(new RegExp(['accounts manager', ...says].map((one) => `(?=.*${one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`).join(''))) });
const posts = (id: string, by = ACCOUNTS) => model.money.postPayment(id, by);
const isPosted = (...ids: string[]) => expect(ids.map((id) => posts(id))).toEqual(ids.map(() => OK));
/** Saves a draft as Accounts. */
const drafted = (id: string, amount: number | string, lines: PaymentLine[] = [], rest: Partial<Payment> = {}) =>
  expect(model.money.savePayment({ id, kind: 'paid', partner: 'MILL', account: 'BANK', ...rest, amount, lines }, ACCOUNTS)).toEqual(OK);
/** Saves and posts as Accounts, and gives the answer to the posting. */
const pays = (...[id, amount, lines, rest]: Parameters<typeof drafted>) => {
  drafted(id, amount, lines, rest);
  return posts(id);
};
/** Saves a draft again with another amount, other lines or another head. A line keeps its number. */
const changed = (id: string, patch: Partial<Payment>) => {
  const { kind, partner, date, account, currency, amount, inAccount, lines } = model.money.payment(id);
  expect(model.money.savePayment({ id, kind, partner, date, account, currency, amount, inAccount: inAccount ?? undefined, lines, ...patch }, ACCOUNTS)).toEqual(OK);
};
/** Another amount for the draft and for its first line. */
const both = (id: string, amount: number | string) => changed(id, { amount, lines: model.money.payment(id).lines.map((line, index) => (index === 0 ? { ...line, amount } : line)) });
const approved = (id: string) => expect(model.money.approvePayment(id, CHIEF)).toEqual({ ...OK, approved: expect.anything() });
const state = (id: string) => model.money.payment(id).approvalState;
/** What MILL is owed, as a bill without goods, and the line that pays all of it. */
const owed = (id: string, amount: number | string, rest: Partial<Bill> = {}): PaymentLine[] => {
  owes(id, amount, { side: 'purchase', ...rest });
  return [{ item: id, amount }];
};
const NONE = { needsNone: true };

describe('EX-03-231 a payment above the amount', () => {
  const euros = { partner: 'HOLZ', currency: 'EUR', inAccount: 1 };
  beforeEach(() => {
    amounts(10_000);
    buys('EUR', { [T()]: '0.92' });
  });
  const second = () => pays('P2', '10000.01', owed('B2', '10000.01'));
  const fourth = () => pays('P4', '9200.01', owed('B4', '9200.01', { partner: 'HOLZ', currency: 'EUR' }), euros);
  /** What NORTH paid on account can be paid back. */
  const back = (id: string, amount: number, currency = 'USD') => {
    const rest = { partner: 'NORTH', currency, ...(currency === 'USD' ? {} : { inAccount: 1 }) };
    paid(`${id} came`, amount, [], rest);
    return pays(id, amount, [{ item: `${id} came`, amount }], { kind: 'paid back', ...rest });
  };
  it('to a supplier', () => {
    expect(pays('P1', 10_000, owed('B1', 10_000))).toEqual(OK);
    expect(second()).toEqual(waits('above 10000 USD'));
  });
  it('in another currency', () => {
    expect(pays('P3', 9200, owed('B3', 9200, { partner: 'HOLZ', currency: 'EUR' }), euros)).toEqual(OK);
    expect(fourth()).toEqual(waits('above 10000 USD'));
  });
  it('to a customer, and from one', () => {
    expect(back('P5', 5, 'GBP')).toEqual(waits('GBP', T()));
    expect(back('P6', 12_000)).toEqual(waits('above 10000 USD'));
    expect(back('P10', 60)).toEqual(OK);
    expect(pays('P7', 50_000, [], { kind: 'received', partner: 'NORTH' })).toEqual(OK);
  });
  it('two on one day', () => {
    for (const id of ['P8', 'P9']) expect(pays(id, 6000, owed(`B ${id}`, 6000))).toEqual(OK);
  });
  it('the amount is emptied', () => {
    expect([second(), fourth(), back('P5', 5, 'GBP'), back('P6', 12_000)].map(({ ok }) => ok)).toEqual([false, false, false, false]);
    amounts(null);
    isPosted('P2', 'P4', 'P5', 'P6');
  });
});

describe('EX-03-232 in advance, and more than the order', () => {
  let theBill: string;
  const order = (id: string) => bought(id, [['DESK', 10, { price: 59, taxRate: 'T10' }]]);
  const ahead = (amount: number | string, id: string): PaymentLine[] => [{ order: id, amount }];
  beforeEach(() => {
    amounts(10_000);
    taxRate(10);
    order('O1');
    order('O2');
    expect(receive([['O2', 1, 4]])).toEqual(OK);
    theBill = billed('O2', { number: 'INV', paper: '259.6' });
    expect([model.money.orderTotals('O1').total, model.money.open(theBill)]).toEqual(['649', '259.6']);
  });
  it('row by row', () => {
    expect(pays('P1', 649, ahead(649, 'O1'))).toEqual(OK);
    expect(pays('P2', 0.01, ahead(0.01, 'O1'))).toEqual(waits('0 are left to pay in advance on O1'));
    expect(pays('P3', '389.41', ahead('389.41', 'O2'))).toEqual(waits('389.4 are left to pay in advance on O2'));
    expect(pays('P4', 649, [{ item: theBill, amount: '259.6' }, ...ahead('389.4', 'O2')])).toEqual(OK);
    expect(pays('P5', 200)).toEqual(waits('200 are left over'));
    order('O3');
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B3', 649), lines: [{ goods: { order: 'O3', line: 1 }, quantity: 10 }] })).toEqual(OK);
    expect(pays('P6', 0.01, ahead(0.01, 'O3'))).toEqual(waits('0 are left to pay in advance on O3'));
    amounts(null);
    isPosted('P2', 'P5', 'P6');
  });

  // Points of rule 95 that no example reaches.
  it('what is to bill counts with what is open, with one tax for both', () => {
    // 3 × 0.05 with 10 percent are 0.165, or 0.17. Two and one apart would be 0.11 + 0.06, three apart 0.18.
    bought('S', [['SCREW', 3, { price: 0.05, taxRate: 'T10' }]]);
    expect(receive([['S', 1, 1]])).toEqual(OK);
    expect(pays('P', 0.18, ahead(0.18, 'S'))).toEqual(waits('0.17 are left'));
    expect(pays('Q', 0.17, ahead(0.17, 'S'))).toEqual(OK);
  });
  it('an order counts as it was confirmed last, also while it is reopened', () => {
    reopen('O1');
    expect(setLine('O1', 1, { quantity: 100, price: 100 })).toEqual(OK);
    expect(pays('P', '649.01', ahead('649.01', 'O1'))).toEqual(waits('649 are left'));
    expect(model.confirm('O1')).toEqual(OK);
    expect(posts('P')).toEqual(OK);
  });
  it('of a closed order nothing is open, only what came and is not billed', () => {
    expect(receive([['O1', 1, 1]])).toEqual(OK);
    expect(model.closeOrder('O1')).toEqual(OK);
    expect(pays('P', '64.91', ahead('64.91', 'O1'))).toEqual(waits('64.9 are left'));
    expect(pays('Q', '64.9', ahead('64.9', 'O1'))).toEqual(OK);
  });
  it('what is billed ahead on one line takes nothing from another', () => {
    bought('S', [['SCREW', 1, { price: 100 }], ['DESK', 1, { price: 40 }]]);
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('BS', 300), lines: [{ goods: { order: 'S', line: 1 }, quantity: 3 }] })).toEqual(refusedBy(71));
    expect([model.money.acceptDifference('BS'), model.money.postBill('BS')]).toEqual([OK, OK]);
    expect(pays('P', '40.01', ahead('40.01', 'S'))).toEqual(waits('40 are left'));
    expect(pays('Q', 40, ahead(40, 'S'))).toEqual(OK);
  });
  it('a deposit that came back is open no more, and the order can be paid again', () => {
    expect(pays('P', 649, ahead(649, 'O1'))).toEqual(OK);
    expect(model.money.reversePayment('P', 'R')).toEqual(OK);
    expect(pays('Q', 649, ahead(649, 'O1'))).toEqual(OK);
  });
  it('a draft that needed none waits when less is left on the order', () => {
    drafted('P', '649.01', ahead('649.01', 'O1'));
    approved('P');
    isPosted('P');
    drafted('Q', '389.4', ahead('389.4', 'O2'));
    drafted('Q2', '389.4', ahead('389.4', 'O2'));
    expect([state('Q'), state('Q2'), model.money.approvePayment('Q2')]).toEqual(['not needed', 'not needed', { ...OK, ...NONE }]);
    isPosted('Q');
    // The list shows the old state until the draft is saved, or its Post is refused.
    expect(state('Q2')).toBe('not needed');
    expect(posts('Q2')).toEqual(waits('0 are left'));
    expect(state('Q2')).toBe('needed');
    approved('Q2');
    isPosted('Q2');
  });
});

describe('EX-03-233 a bill for something else than goods', () => {
  const freight = (price: number | string, more: Partial<BillLine> = {}): BillLine => ({ line: 1, category: 'Freight', price, ...more });
  const bill = (id: string, total: number | string, lines: BillLine[], more: Partial<Bill> = {}) => {
    expect(model.money.saveBill({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), id, lines, ...more }, ACCOUNTS)).toEqual(OK);
    return model.money.postBill(id, ACCOUNTS);
  };
  const T10 = { taxRate: 'T10' };
  const approvedBill = (id: string) => expect(model.money.approveBill(id, CHIEF)).toEqual({ ...OK, approved: expect.anything() });
  const billState = (id: string) => model.money.showBill(id).approvalState;
  beforeEach(() => {
    amounts(null, 1000);
    taxRate(10);
  });
  it('freight', () => {
    expect(bill('B1', 1000, [freight('909.09', T10)])).toEqual(OK);
    expect(bill('B2', 1001, [freight(910, T10)])).toEqual(waits('above 1000 USD'));
    approvedBill('B2');
    expect(bill('B2', '1000.45', [freight('909.5', T10)])).toEqual(OK);
    expect(model.money.showBill('B2').approval).toMatchObject({ by: CHIEF, amount: '1001' });
    expect(bill('B4', 1001, [freight(910, T10)]).ok).toBe(false);
    approvedBill('B4');
    expect(bill('B4', 1012, [freight(920, T10)])).toEqual(waits());
    expect(bill('B4', '1000.45', [freight('909.5', T10)])).toEqual(waits());
  });
  it('goods, what is taken off, a credit, and what was owed before', () => {
    bought('O', [['DESK', 10, { price: 500 }]]);
    expect(receive([['O', 1, 10]])).toEqual(OK);
    expect(bill('B5', 5100, [{ goods: { order: 'O', line: 1 }, quantity: 10 }, { category: 'Freight', price: 100 }])).toEqual(OK);
    expect(bill('B6', 800, [freight(2000), { category: 'Freight', quantity: -1, price: 1200 }])).toEqual(OK);
    expect(bill('B7', 2000, [freight(2000)], { kind: 'credit' })).toEqual(OK);
    expect(opening('B8', 8000, { side: 'purchase' })).toEqual(OK);
  });

  // Points of rule 95 that no example reaches.
  it('in another currency it is converted at the rate of the bill, and the approval goes by the amount in it', () => {
    buys('EUR', { [T(-9)]: '0.5', [T()]: '0.92' });
    const euros = { partner: 'HOLZ', currency: 'EUR' };
    expect(bill('B1', 920, [freight(920)], euros)).toEqual(OK);
    expect(bill('B2', '920.01', [freight('920.01')], euros)).toEqual(waits());
    approvedBill('B2');
    // It is worth 1,840.02 on that day.
    expect(bill('B2', '920.01', [freight('920.01')], { ...euros, date: T(-1) })).toEqual(OK);
  });
  it('tax that was typed over counts, as far as it is on the lines without goods', () => {
    bought('O', [['DESK', 1, { price: 909, ...T10 }]]);
    const lines = [freight('909.09', T10), { goods: { order: 'O', line: 1 }, quantity: 1 }];
    expect(bill('B1', '1000.01', [freight('909.09', T10)], { taxes: { T10: '90.92' } })).toEqual(waits());
    // 181.81 of tax, of which half is the freight's.
    expect(bill('B2', '1999.9', lines)).toEqual(OK);
  });
  it('another supplier needs another approval, and what is accepted and what is approved are two things', () => {
    const lines = (price: number) => [freight(2000), { line: 2, goods: { order: 'O', line: 1 }, quantity: 1, price }];
    bought('O', [['DESK', 1, { price: 1 }]]);
    expect(bill('B', 2002, lines(2))).toEqual(refusedBy(71));
    expect(model.money.acceptDifference('B')).toEqual(OK);
    expect(model.money.postBill('B')).toEqual(waits());
    approvedBill('B');
    expect(model.money.showBill('B')).toMatchObject({ accepted: true, approvalState: 'given' });
    // Saved again, somebody has to accept the price again and nobody the freight.
    expect(bill('B', 2003, lines(3))).toEqual(refusedBy(71));
    expect(model.money.acceptDifference('B')).toEqual(OK);
    expect([billState('B'), model.money.postBill('B', ACCOUNTS)]).toEqual(['given', OK]);
    expect(bill('C', 2000, [freight(2000)])).toEqual(waits());
    approvedBill('C');
    expect(bill('C', 2000, [freight(2000)], { partner: 'PAINTCO' })).toEqual(waits());
  });
  it('another currency needs another approval', () => {
    buys('EUR', { [T()]: '0.92' });
    expect(bill('B', 2000, [freight(2000)])).toEqual(waits());
    approvedBill('B');
    // The currency can be changed while there are no lines.
    bill('B', 0, []);
    bill('B', 0, [], { currency: 'EUR' });
    expect(bill('B', 2000, [freight(2000)], { currency: 'EUR' })).toEqual(waits());
  });
  it('at zero everything needs it, but for goods and what is taken off', () => {
    amounts(null, 0);
    bought('O', [['DESK', 1, { price: 10 }]]);
    expect(bill('B1', 0.01, [freight(0.01)])).toEqual(waits());
    expect(bill('B2', 9, [{ goods: { order: 'O', line: 1 }, quantity: 1 }, { category: 'Freight', quantity: -1, price: 1 }])).toEqual(OK);
    expect(bill('B3', 0, [freight(5), { category: 'Freight', quantity: -1, price: 5 }])).toEqual(OK);
  });
  it('a bill to a customer and what was settled elsewhere need nobody', () => {
    owes('S', 5000);
    bought('O', [['DESK', 1, { price: 5000 }]]);
    expect(receive([['O', 1, 1]])).toEqual(OK);
    const answer = model.money.settleOutside('purchase', ['O'], 'X');
    expect(answer).toMatchObject({ ok: true, made: ['X-1'] });
    expect([model.money.approveBill('X-1'), model.money.postBill('X-1')]).toEqual([{ ...OK, ...NONE }, OK]);
  });
  it('its approval is taken back, stays when it is posted, and is not on the reversal', () => {
    expect(bill('B', 2000, [freight(2000)])).toEqual(waits());
    expect(model.money.takeBillApprovalBack('B')).toEqual(refusedBy(95));
    approvedBill('B');
    expect(model.money.takeBillApprovalBack('B', ACCOUNTS)).toEqual(refusedBy('role'));
    expect(model.money.takeBillApprovalBack('B', CHIEF)).toEqual(OK);
    expect([billState('B'), model.money.postBill('B').ok]).toEqual(['needed', false]);
    approvedBill('B');
    expect(model.money.postBill('B')).toEqual(OK);
    expect(model.money.takeBillApprovalBack('B')).toEqual(refusedBy(8));
    expect(model.money.reverseBill('B', 'R')).toEqual(OK);
    expect(['B', 'R'].map((id) => model.money.showBill(id).approval?.amount)).toEqual(['2000', undefined]);
  });
});

describe('EX-03-234 what an approval is for', () => {
  beforeEach(() => {
    amounts(10_000);
    drafted('P', 12_000, owed('B', 12_000));
  });
  it('row by row', () => {
    expect(model.money.approvePayment('P', ACCOUNTS)).toEqual(refusedBy('role'));
    expect([state('P'), model.money.payment('P').approval]).toEqual(['needed', null]);
    approved('P');
    expect([state('P'), model.money.payment('P').approval]).toMatchObject(['given', { by: CHIEF, amount: '12000', leftOver: '0' }]);
    const { lines } = model.money.payment('P');
    drafted('copy', 12_000, lines);
    expect(state('copy')).toBe('needed');
    both('P', 11_000);
    expect(state('P')).toBe('given');
    both('P', '12000.01');
    expect(state('P')).toBe('needed');
    both('P', 12_000);
    expect(state('P')).toBe('needed');
    approved('P');
    bought('O', [['DESK', 10, { price: 59 }]]);
    changed('P', { lines: [{ ...lines[0], amount: 11_500 }, { order: 'O', amount: 500 }] });
    expect(state('P')).toBe('needed');
    approved('P');
    expect(model.money.takePaymentApprovalBack('P', CHIEF)).toEqual(OK);
    expect(posts('P')).toEqual(waits());
    approved('P');
    expect(posts('P')).toEqual(OK);
    expect(model.money.payment('P').approval).toMatchObject({ by: CHIEF, amount: '12000' });
  });
  it('a draft that needs none', () => {
    drafted('Q', 100, owed('C', 100));
    expect(model.money.approvePayment('Q', CHIEF)).toEqual({ ...OK, ...NONE });
    expect([state('Q'), model.money.payment('Q').approval]).toEqual(['not needed', null]);
  });
  it('more is left over than when it was approved', () => {
    approved('P');
    const [line] = model.money.payment('P').lines;
    changed('P', { lines: [{ ...line, amount: 11_000 }] });
    expect(state('P')).toBe('needed');
    expect(posts('P')).toEqual(waits('with 1000 left over', '12000 with 0 left over'));
    both('P', 11_000);
    expect(state('P')).toBe('given');
    expect(posts('P')).toEqual(OK);
    expect(model.money.payment('P').approval!.amount).toBe('12000');
  });
  it('a credit that is used leaves something over', () => {
    const lines = owed('C', 100);
    goodwill('G', 50, { side: 'purchase', partner: 'MILL', ...paper('G', 50) });
    expect(pays('Q', 100, [...lines, { item: 'G', amount: 50 }])).toEqual(waits('50 are left over'));
    expect(state('Q')).toBe('needed');
  });

  // Points of rule 95 that no example reaches.
  it('the amount counts against the one that was approved, also after it was lower', () => {
    approved('P');
    both('P', 11_000);
    both('P', 11_500);
    expect(state('P')).toBe('given');
  });
  it('an approval that nobody needs for a while stays', () => {
    approved('P');
    both('P', 9000);
    expect([state('P'), model.money.approvePayment('P')]).toEqual(['not needed', { ...OK, ...NONE }]);
    both('P', 12_000);
    expect(state('P')).toBe('given');
  });
  it('a new approval takes the place of one that holds', () => {
    approved('P');
    both('P', 11_000);
    approved('P');
    both('P', 11_001);
    expect(state('P')).toBe('needed');
  });
  it.each([
    ['another supplier', { partner: 'PAINTCO', lines: [] }, 'needed'],
    ['another kind', { kind: 'paid back', partner: 'NORTH', lines: [] }, 'needed'],
    ['another currency', { currency: 'EUR', lines: [] }, 'needed'],
    ['another day, account and reference', { date: T(-1), account: 'BANK', reference: 'wire' }, 'given'],
  ] satisfies [string, Partial<Payment>, string][])('%s', (_, patch, wanted) => {
    // Without a line, so that the currency can be changed. All of it is left over then, before and after.
    changed('P', { lines: [] });
    approved('P');
    changed('P', patch);
    expect(state('P')).toBe(wanted);
  });
  it('one that was money from the supplier for a while', () => {
    changed('P', { lines: [] });
    approved('P');
    changed('P', { kind: 'received back' });
    expect(state('P')).toBe('not needed');
    changed('P', { kind: 'paid' });
    expect(state('P')).toBe('needed');
  });
  it('a line is given an order, another one, or more for it', () => {
    for (const id of ['O', 'O2']) bought(id, [['DESK', 100, { price: 1000 }]]);
    const [line] = model.money.payment('P').lines;
    const afterwards = (from: PaymentLine[], to: (lines: PaymentLine[]) => PaymentLine[]) => {
      changed('P', { lines: from });
      approved('P');
      changed('P', { lines: to(model.money.payment('P').lines) });
      return state('P');
    };
    const first = (patch: PaymentLine) => ([one, ...rest]: PaymentLine[]) => [{ line: one.line, ...patch }, ...rest];
    expect(afterwards([line], first({ order: 'O', amount: 12_000 }))).toBe('needed');
    expect(afterwards([{ order: 'O', amount: 12_000 }], first({ order: 'O2', amount: 12_000 }))).toBe('needed');
    expect(afterwards([{ order: 'O', amount: 5000 }, { item: 'B', amount: 7000 }], first({ order: 'O', amount: 5000.01 }))).toBe('needed');
    // Entered anew, it is another line.
    expect(afterwards([{ order: 'O', amount: 12_000 }], () => [{ order: 'O', amount: 12_000 }])).toBe('needed');
    expect(afterwards([{ order: 'O', amount: 5000 }, { item: 'B', amount: 7000 }], (lines) => lines)).toBe('given');
    expect(afterwards([{ order: 'O', amount: 12_000 }], first({ item: 'B', amount: 12_000 }))).toBe('given');
  });
  it('at zero everything that goes out needs it, also what is worth less than a cent', () => {
    amounts(0);
    buys('JPY', { [T()]: 1000 });
    const yen = { partner: 'PAINTCO', currency: 'JPY', inAccount: 1 };
    expect(pays('Y', 1, owed('BY', 1, { partner: 'PAINTCO', currency: 'JPY' }), yen)).toEqual(waits());
    expect(pay('R', 5, [], {}, ACCOUNTS)).toEqual(OK);
    expect(pays('S', 5, [], { kind: 'received back' })).toEqual(OK);
    amounts('0.01');
    expect(posts('Y')).toEqual(OK);
  });
  it('what is written off is not paid', () => {
    const [line] = owed('C', 100);
    expect(pays('Q', 90, [{ ...line, amount: 90, writeOff: 10, reason: 'bank charge' }])).toEqual(OK);
    const [other] = owed('D', 100);
    expect(pays('R', 100, [{ ...other, amount: 90, writeOff: 10, reason: 'bank charge' }])).toEqual(waits('10 are left over'));
  });
  it('a reversal needs nobody and has no approval, and a posted payment is not approved', () => {
    approved('P');
    isPosted('P');
    for (const answer of [model.money.approvePayment('P'), model.money.takePaymentApprovalBack('P')]) expect(answer).toEqual(refusedBy(8));
    expect(model.money.reversePayment('P', 'R')).toEqual(OK);
    expect([model.money.payment('P').approval?.amount, model.money.payment('R').approval, state('R')]).toEqual(['12000', null, null]);
  });
  it('only the accounts manager writes the amounts, and none below zero', () => {
    expect(model.money.setApprovalAmounts({ payments: null, bills: null }, ['accounts', 'master data', 'purchasing', 'sales'])).toEqual(refusedBy('role'));
    expect(model.money.setApprovalAmounts({ payments: -1, bills: null })).toEqual(refusedBy(95));
    expect(posts('P')).toEqual(waits());
  });
});

it('EX-03-235 one of the ticked has nothing open', () => {
  owes('B1', 50);
  goodwill('C', 30);
  owes('B2', 100);
  paid('P', 100, [{ item: 'B2', amount: 100 }]);
  expect(model.money.match(['B1', 'C', 'B2'])).toMatchObject({ ok: false, rule: 65, says: expect.stringContaining('B2') });
  expect(['B1', 'C'].map((id) => model.money.open(id))).toEqual(['50', '-30']);
  expect(model.money.match(['B1', 'C'])).toEqual(OK);
  expect(['B1', 'C'].map((id) => model.money.open(id))).toEqual(['20', '0']);
});

describe('EX-03-236 a price smaller than five decimals can say', () => {
  const inLitres = (id: string, price: string, total: number) =>
    write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper(id, total), id, lines: [{ line: 1, goods: { order: 'P', line: 1 }, quantity: 1_000_000, unit: 'litre', price }] });
  const ordered = (price: string) => {
    bought('P', [['OIL', 300_000, { unit: 'US gallon', price }]]);
    expect(receive([['P', 1, 300_000, { unit: 'US gallon' }]])).toEqual(OK);
  };
  it('at the price that Bill would give', () => {
    ordered('0.00002');
    expect(inLitres('B', '0.00001', 10)).toEqual(OK);
  });
  it('above it', () => {
    ordered('0.00002');
    expect(inLitres('B', '0.00002', 20)).toEqual(refusedBy(71));
    expect([model.money.acceptDifference('B', ['purchasing']), model.money.postBill('B')]).toEqual([OK, OK]);
  });
  it('rule 71: what was accepted holds while Bill would give the same price', () => {
    // A litre is 0.0000132, and 0.0000053 later: Bill gives 0.00001 for both.
    ordered('0.00005');
    expect(inLitres('B', '0.00002', 20)).toEqual(refusedBy(71));
    expect(model.money.acceptDifference('B')).toEqual(OK);
    reopen('P');
    expect(setLine('P', 1, { price: '0.00002' })).toEqual(OK);
    expect(model.confirm('P')).toEqual(OK);
    expect(model.money.postBill('B')).toEqual(OK);
  });
});

describe('rule 95: what the page showed', () => {
  const READ_AGAIN = expect.objectContaining({ ok: false, rule: 95, toRead: 'just changed' });
  const NOT_OPENED = expect.objectContaining({ ok: false, rule: 95, toRead: 'not opened' });
  const presses = (id: string, page?: ReturnType<typeof model.money.paymentPage> | null) => model.money.approvePayment(id, CHIEF, { page });
  beforeEach(() => amounts(1000));

  it('EX-03-277 a payment changed after the page was read', () => {
    drafted('P', 1500);
    const page = model.money.paymentPage('P');
    changed('P', { amount: 1900 });
    expect(presses('P', page)).toEqual(READ_AGAIN);
    expect(model.money.payment('P').approval).toBeNull();
    expect(presses('P', model.money.paymentPage('P'))).toMatchObject({ ...OK, approved: { amount: '1900' } });
  });
  it('a press that names no page approves nothing, and one on a draft that needs none says so', () => {
    drafted('P', 1500);
    expect(presses('P', null)).toEqual(NOT_OPENED);
    expect(model.money.payment('P').approval).toBeNull();
    drafted('Q', 1000, owed('B', 1000));
    expect(presses('Q', null)).toEqual({ ...OK, ...NONE });
  });
  it('changed and changed back, approved by another and taken back: read it again; saved as it is: go on', () => {
    drafted('P', 1500);
    const page = model.money.paymentPage('P');
    changed('P', {});
    expect(presses('P', page)).toMatchObject(OK);
    expect(presses('P', page)).toEqual(READ_AGAIN);
    const approvedPage = model.money.paymentPage('P');
    expect(model.money.takePaymentApprovalBack('P', CHIEF)).toEqual(OK);
    expect(presses('P', approvedPage)).toEqual(READ_AGAIN);
    const open = model.money.paymentPage('P');
    changed('P', { amount: 1400 });
    changed('P', { amount: 1500 });
    expect(presses('P', open)).toEqual(READ_AGAIN);
  });
  it('a bill without goods too', () => {
    amounts(null, 1000);
    const bill = (amount: number) => expect(model.money.saveBill({ id: 'B', side: 'purchase', kind: 'bill', partner: 'MILL', number: 'M-1', lines: [{ line: 1, category: 'Delivery', price: amount }] }, ACCOUNTS)).toEqual(OK);
    bill(1500);
    const page = model.money.billPage('B');
    bill(1900);
    expect(model.money.approveBill('B', CHIEF, { page })).toEqual(READ_AGAIN);
    expect(model.money.approveBill('B', CHIEF, { page: model.money.billPage('B') })).toMatchObject({ ...OK, approved: { amount: '1900' } });
  });
});
