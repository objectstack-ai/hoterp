import { beforeEach, expect, it } from 'vitest';
import { bought, model, OK, receive } from './bench';
import { beginMoney, billed, goodwill, open, owes, paper, taxRate } from './money-bench';
import type { Payment, PaymentLine } from './model';
import type { PermissionSet } from './roles';

// The model against EX-03-237 and 238 of docs/stages/03/examples.md, of 27 December: who undoes a match and who writes off, once a payment took
// the money out (rules 64 and 66). Each number of an example below is the example's, and so is the order of its rows.

beforeEach(() => {
  beginMoney();
  taxRate(10);
  settings(10_000);
});

const ACCOUNTS: PermissionSet[] = ['accounts'];
const CHIEF: PermissionSet[] = ['accounts manager'];
const settings = (payments: number | null) => expect(model.money.setApprovalAmounts({ payments, bills: null }, CHIEF)).toEqual(OK);
const forTheChief = (rule: 64 | 66) => ({ ok: false, rule, says: expect.stringContaining('the accounts manager') });
const pays = (id: string, amount: number, lines: PaymentLine[], rest: Partial<Payment> = {}, by = ACCOUNTS) => {
  expect(model.money.savePayment({ id, kind: 'paid', partner: 'MILL', account: 'BANK', ...rest, amount, lines }, ACCOUNTS)).toEqual(OK);
  return model.money.postPayment(id, by);
};
/** The match of two open items that is in force. */
const matchOf = (...items: string[]) => model.money.matches().find((one) => one.undone === null && one.reason === null && items.every((item) => one.items.includes(item)))!.number;
const undo = (items: string[], by = ACCOUNTS) => model.money.undo(matchOf(...items), by);
const undoWriteOff = (item: string) => model.money.undo(model.money.matches().find((one) => one.undone === null && one.reason !== null && one.items[0] === item)!.number, ACCOUNTS);
const writesOff = (items: string[], by = ACCOUNTS) => model.money.writeOff(items.map((item) => ({ item })), 'bank charge', by);
const owe = (id: string, amount: number) => owes(id, amount, { side: 'purchase' });
const chairs = (order: string) => bought(order, [['DESK', 10, { price: 59, taxRate: 'T10' }]]);
const CUSTOMER = { partner: 'NORTH' };
/** What the supplier or a customer has a right to. */
const credited = (id: string, amount: number, side: 'sales' | 'purchase' = 'sales') => goodwill(id, amount, side === 'sales' ? {} : { side, partner: 'MILL', ...paper(id, amount) });

it('EX-03-237 who undoes the match of a payment', () => {
  owe('B1', 9000);
  expect([pays('P1', 9000, [{ item: 'B1', amount: 9000 }]), open('B1', 'P1')]).toEqual([OK, ['0', '0']]);
  expect([undo(['B1', 'P1']), open('B1', 'P1')]).toEqual([forTheChief(66), ['0', '0']]);
  expect([undo(['B1', 'P1'], CHIEF), open('B1', 'P1')]).toEqual([OK, ['9000', '-9000']]);
  expect([model.money.match(['B1', 'P1'], ACCOUNTS), undo(['B1', 'P1']), open('B1', 'P1')]).toEqual([OK, forTheChief(66), ['0', '0']]);

  credited('C5', 9000);
  expect([pays('P5', 9000, [{ item: 'C5', amount: 9000 }], { ...CUSTOMER, kind: 'paid back' }), undo(['C5', 'P5']), open('C5', 'P5')]).toEqual([OK, forTheChief(66), ['0', '0']]);

  owes('B6', 9000);
  expect([pays('P6', 9000, [{ item: 'B6', amount: 9000 }], { ...CUSTOMER, kind: 'received' }), undo(['B6', 'P6']), open('B6', 'P6')]).toEqual([OK, OK, ['9000', '-9000']]);

  chairs('O');
  expect(pays('P7', 649, [{ order: 'O', amount: 649 }])).toEqual(OK);
  expect(receive([['O', 1, 10]])).toEqual(OK);
  const bill = billed('O', { number: 'SEVEN', paper: 649 });
  expect([undo([bill, 'P7/O']), open(bill, 'P7/O')]).toEqual([forTheChief(66), ['0', '0']]);

  owe('B8', 1000);
  expect(pays('P8', 995, [{ item: 'B8', amount: 995, writeOff: 5, reason: 'bank charge' }])).toEqual(OK);
  expect([open('B8'), undoWriteOff('B8'), open('B8')]).toEqual([['0'], OK, ['5']]);

  owe('B9', 500);
  credited('C9', 120, 'purchase');
  expect(pays('P9', 380, [{ item: 'B9', amount: 500 }, { item: 'C9', amount: 120 }])).toEqual(OK);
  expect(open('B9', 'C9', 'P9')).toEqual(['0', '0', '0']);
  expect([undo(['B9', 'C9']), open('B9', 'C9')]).toEqual([OK, ['120', '-120']]);
  expect(undo(['B9', 'P9'])).toEqual(forTheChief(66));

  settings(null);
  expect([undo(['B1', 'P1']), open('B1', 'P1')]).toEqual([OK, ['9000', '-9000']]);
  settings(0);
  expect(undo(['C5', 'P5'])).toEqual(forTheChief(66));
});

it('EX-03-238 who writes off money that a payment took out', () => {
  const deposit = 'P1/O';
  chairs('O');
  expect([pays('P1', 649, [{ order: 'O', amount: 649 }]), open(deposit)]).toEqual([OK, ['-649']]);
  expect(receive([['O', 1, 10]])).toEqual(OK);
  const bill = billed('O', { number: 'TWO', paper: 649, useDeposits: false });
  expect([pays('P2', 649, [{ item: bill, amount: 649 }]), open(bill, deposit)]).toEqual([OK, ['0', '-649']]);
  expect([writesOff([deposit]), open(deposit)]).toEqual([forTheChief(64), ['-649']]);

  owe('B4', 700);
  const isOpen = () => expect(open('B4', deposit)).toEqual(['700', '-649']);
  expect(writesOff(['B4', deposit])).toEqual(forTheChief(64));
  isOpen();
  expect(pays('P5', 100, [{ item: 'B4', amount: 700 }, { item: deposit, amount: 600, writeOff: 49, reason: 'bank charge' }])).toEqual(forTheChief(64));
  isOpen();
  expect([writesOff([deposit], CHIEF), open(deposit)]).toEqual([OK, ['0']]);
  expect([undoWriteOff(deposit), open(deposit)]).toEqual([OK, ['-649']]);

  expect(pays('P8', 634, [{ item: deposit, amount: 634, writeOff: 15, reason: 'bank charge' }], { kind: 'received back' })).toEqual(forTheChief(64));
  expect(open(deposit)).toEqual(['-649']);
  expect(model.money.postPayment('P8', CHIEF)).toEqual(OK);
  expect(open(deposit, 'P8')).toEqual(['0', '0']);

  owe('B10', 1000);
  expect([pays('P10', 995, [{ item: 'B10', amount: 995, writeOff: 5, reason: 'bank charge' }]), open('B10')]).toEqual([OK, ['0']]);

  const approved = (id: string) => expect([model.money.approvePayment(id, CHIEF), model.money.postPayment(id, ACCOUNTS)]).toEqual([{ ...OK, approved: expect.anything() }, OK]);
  expect(pays('P11', 500, [])).toMatchObject({ ok: false, rule: 95 });
  approved('P11');
  expect([open('P11'), writesOff(['P11']), open('P11')]).toEqual([['-500'], forTheChief(64), ['-500']]);

  credited('C12', 100);
  expect(pays('P12', 105, [{ item: 'C12', amount: 100 }], { ...CUSTOMER, kind: 'paid back' })).toMatchObject({ ok: false, rule: 95 });
  approved('P12');
  expect([open('C12', 'P12'), writesOff(['P12'])]).toEqual([['0', '5'], forTheChief(64)]);

  owes('B13', 100);
  expect(pays('P13', 105, [{ item: 'B13', amount: 100 }], { ...CUSTOMER, kind: 'received' })).toEqual(OK);
  expect([open('P13'), writesOff(['P13']), open('P13')]).toEqual([['-5'], OK, ['0']]);

  settings(0);
  expect(writesOff(['P11'])).toEqual(forTheChief(64));
  settings(null);
  expect([writesOff(['P11']), open('P11')]).toEqual([OK, ['0']]);
});

it('rule 64: without a write-off Accounts enters what comes back', () => {
  chairs('O');
  expect(pays('P', 649, [{ order: 'O', amount: 649 }])).toEqual(OK);
  expect(pays('Q', 634, [{ item: 'P/O', amount: 634 }], { kind: 'received back' })).toEqual(OK);
  expect(open('P/O')).toEqual(['-15']);
});
