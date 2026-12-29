import { beforeEach, describe, expect, it } from 'vitest';
import { bought, model, OK, receive, refusedBy, T } from './bench';
import { beginMoney, billed, goodwill, opening, owes, paper, taxRate, write } from './money-bench';
import type { Payment, PaymentLine } from './model';
import type { PermissionSet } from './roles';

// The model against EX-03-268 and 269 of docs/stages/03/examples.md, which came with the tenth batch of additions: payments to a supplier are on
// hold (rule 95a). Each number of an example below is the example's.

beforeEach(beginMoney);

const ACCOUNTS: PermissionSet[] = ['accounts'];
const CHIEF: PermissionSet[] = ['accounts manager'];
const BROKEN = 'Two desks were broken';
const hold = (reason: string | null = BROKEN, supplier = 'MILL') => expect(model.money.holdPayments(supplier, reason, CHIEF)).toEqual(OK);
const amounts = (payments: number | null) => expect(model.money.setApprovalAmounts({ payments, bills: null }, CHIEF)).toEqual(OK);
const draft = (id: string, amount: number | string, lines: PaymentLine[] = [], rest: Partial<Payment> = {}) =>
  expect(model.money.savePayment({ id, kind: 'paid', partner: 'MILL', account: 'BANK', ...rest, amount, lines }, ACCOUNTS)).toEqual(OK);
const posts = (id: string) => model.money.postPayment(id, ACCOUNTS);
const approve = (id: string) => model.money.approvePayment(id, CHIEF);
const state = (id: string) => model.money.payment(id).approvalState;
/** Refused by the hold, with each of these in the message. */
const isHeld = (...says: string[]) => {
  const all = ['MILL', 'on hold', 'accounts manager', 'takes the hold off', 'approves', ...says];
  return { ok: false, rule: 95, says: expect.stringMatching(new RegExp(all.map((one) => `(?=.*${one})`).join(''))) };
};
const pay = (as: string, ...items: string[]) => model.money.pay(items, as, { account: 'BANK', by: ACCOUNTS });

describe('EX-03-268 payments to a supplier are on hold', () => {
  beforeEach(() => {
    owes('M', 500, { side: 'purchase' });
    owes('N', 200, { side: 'purchase', partner: 'PAINTCO' });
  });
  it('row by row', () => {
    expect(model.money.holdPayments('MILL', '', CHIEF)).toEqual(refusedBy(95));
    expect(model.money.paymentHold('MILL')).toBeNull();
    hold();
    expect(model.money.items('purchase', ACCOUNTS).map(({ id, onHold }) => [id, onHold])).toEqual([['M', BROKEN], ['N', undefined]]);
    expect(pay('Q', 'M', 'N')).toEqual({ ok: true, made: ['Q-1'], passedSuppliers: [{ supplier: 'MILL', reason: BROKEN }] });
    expect(model.money.payment('Q-1')).toMatchObject({ partner: 'PAINTCO', amount: '200' });
    draft('P', 500, [{ item: 'M', amount: 500 }]);
    expect(posts('P')).toEqual(isHeld(BROKEN));
    expect(approve('P')).toEqual({ ok: true, approved: { amount: '500', leftOver: '0', orders: [], hold: { supplier: 'MILL', reason: BROKEN } } });
    expect(posts('P')).toEqual(OK);
    expect(write({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('F', 100), lines: [{ category: 'Freight', quantity: 1, price: 100 }] })).toEqual(OK);
    draft('R', 50, [], { kind: 'received back' });
    expect(posts('R')).toEqual(OK);
  });

  // Points of rule 95a that no row reaches.
  it('nobody but the accounts manager sets it, gives another reason or takes it off', () => {
    const others: PermissionSet[] = ['accounts', 'purchasing', 'master data', 'sales', 'manager', 'clerk'];
    expect(model.money.holdPayments('MILL', BROKEN, others)).toEqual(refusedBy('role'));
    hold();
    expect([BROKEN, null].map((reason) => model.money.holdPayments('MILL', reason, others))).toEqual([refusedBy('role'), refusedBy('role')]);
  });
  it('holds with the smallest amount, for an order and for a draft that was made before', () => {
    bought('O', [['DESK', 10, { price: 10 }]]);
    draft('P', 0.01);
    draft('A', 20, [{ order: 'O', amount: 20 }]);
    expect(['P', 'A'].map(state)).toEqual(['not needed', 'not needed']);
    hold();
    expect(['P', 'A'].map(state)).toEqual(['not needed', 'not needed']);
    expect(['P', 'A'].map(posts)).toEqual([isHeld(BROKEN), isHeld(BROKEN)]);
    expect(['P', 'A'].map(state)).toEqual(['needed', 'needed']);
    draft('Z', 1);
    expect(state('Z')).toBe('needed');
  });
  it('while no amount is filled in, what is left over and what is left on an order are not asked about', () => {
    bought('O', [['DESK', 10, { price: 10 }]]);
    hold();
    draft('P', 150, [{ order: 'O', amount: 100 }]);
    expect(approve('P')).toMatchObject({ approved: { leftOver: '50' } });
    // Lowering the line leaves more over, and another deposit leaves less on the order.
    draft('P', 150, [{ line: 1, order: 'O', amount: 90 }]);
    draft('A', 60, [{ order: 'O', amount: 60 }]);
    expect(approve('A')).toMatchObject({ ok: true });
    expect(posts('A')).toEqual(OK);
    expect(posts('P')).toEqual(OK);
  });
  it('while an amount is filled in, both are asked about besides the hold', () => {
    amounts(1000);
    hold();
    draft('P', 100, [{ item: 'M', amount: 100 }]);
    expect(approve('P')).toMatchObject({ ok: true });
    draft('P', 100, [{ line: 1, item: 'M', amount: 90 }]);
    expect(posts('P')).toMatchObject({ ok: false, rule: 95, says: expect.stringContaining('10 are left over') });
    amounts(null);
    expect(posts('P')).toEqual(OK);
  });
  it('the page of the draft says so to whoever reads it, and the prices to whoever sees them', () => {
    draft('P', 5);
    expect(model.money.toApprove('P', ACCOUNTS)).toBeNull();
    hold();
    expect(model.money.toApprove('P', ACCOUNTS)).toMatchObject({ leftOver: '5', hold: { supplier: 'MILL', reason: BROKEN } });
    hold('They sent the wrong colour');
    expect(model.money.toApprove('P', ACCOUNTS)).toMatchObject({ hold: { reason: 'They sent the wrong colour' } });
    expect(model.money.toApprove('P', ['sales'])).toBeNull();
    expect(approve('P')).toMatchObject({ ok: true });
    expect(model.money.toApprove('P', ACCOUNTS)).toMatchObject({ hold: { supplier: 'MILL' } });
  });
  it('Pay on a bill of theirs is refused with the reason, and Pay on nothing but theirs makes no draft', () => {
    hold();
    expect(model.money.payBill('M', 'Q', { account: 'BANK', by: ACCOUNTS })).toMatchObject({ ok: false, rule: 95, says: expect.stringMatching(/Two desks were broken.*entered by hand waits for the accounts manager/) });
    expect(model.money.payBill('N', 'Q', { account: 'BANK', by: ACCOUNTS })).toEqual({ ok: true, made: ['Q-1'] });
    expect(pay('S', 'M')).toEqual({ ok: true, made: [], passedSuppliers: [{ supplier: 'MILL', reason: BROKEN }] });
    // MILL would have got no draft: it owes us more than M is.
    opening('X', -600, { side: 'purchase', partner: 'MILL', reference: 'old' });
    expect(pay('S', 'M', 'X')).toEqual({ ok: true, made: [] });
    hold(null);
    expect(model.money.payBill('M', 'T', { account: 'BANK', by: ACCOUNTS })).toEqual({ ok: true, made: ['T-1'] });
    expect(posts('T-1')).toEqual(OK);
  });
  it('orders, receipts, bills, credits, Match, a write-off and a reversal go on', () => {
    taxRate(10);
    draft('P', 40);
    expect(posts('P')).toEqual(OK);
    draft('W', 30);
    expect(posts('W')).toEqual(OK);
    hold();
    bought('O', [['DESK', 10, { price: 10, taxRate: 'T10' }]]);
    expect(receive([['O', 1, 10]])).toEqual(OK);
    billed('O', { number: 'INV', paper: '110' });
    goodwill('C', 10, { side: 'purchase', partner: 'MILL', ...paper('C', 10) });
    expect(model.money.match(['M', 'P'], ACCOUNTS)).toEqual(OK);
    expect(model.money.writeOff([{ item: 'M', amount: 5 }], 'bank charge', ACCOUNTS)).toEqual(OK);
    expect(model.money.reversePayment('W', 'V', { by: CHIEF })).toEqual(OK);
  });
  it('a customer of the same name is paid back, and what they overpaid is not marked', () => {
    model.saveCustomer({ code: 'MILL', name: 'Mill' });
    expect(opening('X', -30, { side: 'sales', partner: 'MILL', reference: 'old' })).toEqual(OK);
    draft('Y', 10);
    expect(posts('Y')).toEqual(OK);
    hold();
    draft('B', 30, [{ item: 'X', amount: 30 }], { kind: 'paid back' });
    expect(posts('B')).toEqual(OK);
    expect(model.money.item('Y').onHold).toBeUndefined();
  });
});

describe('EX-03-269 approved before the hold', () => {
  beforeEach(() => {
    amounts(1000);
    owes('M', 1500, { side: 'purchase' });
    draft('P', 1500, [{ item: 'M', amount: 1500 }]);
  });
  const approved = () => expect(approve('P')).toMatchObject({ ok: true, approved: { amount: '1500' } });
  it('row by row', () => {
    approved();
    hold();
    expect(posts('P')).toEqual(isHeld(BROKEN, 'before this hold'));
    hold(null);
    expect(posts('P')).toEqual(OK);
  });
  it('approved once more while it is on', () => {
    approved();
    hold();
    approved();
    expect(posts('P')).toEqual(OK);
  });
  it('approved during an earlier hold', () => {
    hold();
    approved();
    hold(null);
    hold();
    expect(posts('P')).toEqual(isHeld(BROKEN, 'before this hold'));
    // It is gone again, so what was approved during the first one holds.
    hold(null);
    expect(posts('P')).toEqual(OK);
  });
  it('another reason is no other hold', () => {
    hold();
    approved();
    hold('The price is in dispute');
    expect(model.money.paymentHold('MILL')).toMatchObject({ reason: 'The price is in dispute' });
    expect(posts('P')).toEqual(OK);
  });
  it('the hold of one supplier says nothing of another', () => {
    approved();
    hold(BROKEN, 'PAINTCO');
    expect(posts('P')).toEqual(OK);
  });
  it('a save that takes the approval off takes off what it says of the hold', () => {
    hold();
    approved();
    draft('P', 1501, [{ line: 1, item: 'M', amount: 1500 }]);
    expect(state('P')).toBe('needed');
    expect(posts('P')).toEqual(isHeld(BROKEN));
  });
});
