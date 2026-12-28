import { beforeEach, describe, expect, it } from 'vitest';
import { bought, change, model, OK, receive, reopen, setLine } from './bench';
import { asSaved, beginMoney, billed, goodwill, open, owes, paper, taxRate } from './money-bench';
import type { Payment, PaymentLine } from './model';
import type { PermissionSet } from './roles';

// The model against EX-03-239, 243 and 244 of docs/stages/03/examples.md, of the eighth batch of additions: what an approval of money in advance holds
// for once more is paid on the order (rule 95), and several matches that are ticked for Undo (rule 66). Each number of an example below is the
// example's, and so is the order of its rows.

beforeEach(() => {
  beginMoney();
  amounts(10_000);
});

const ACCOUNTS: PermissionSet[] = ['accounts'];
const CHIEF: PermissionSet[] = ['accounts manager'];
const amounts = (payments: number | null, bills: number | null = null) => expect(model.money.setApprovalAmounts({ payments, bills }, CHIEF)).toEqual(OK);
const order = (id: string, ...prices: number[]) => bought(id, prices.map((price) => ['DESK', 1, { price }]));
const drafted = (id: string, amount: number | string, lines: PaymentLine[], rest: Partial<Payment> = {}) =>
  expect(model.money.savePayment({ id, kind: 'paid', partner: 'MILL', account: 'BANK', ...rest, amount, lines }, ACCOUNTS)).toEqual(OK);
const posts = (id: string) => model.money.postPayment(id, ACCOUNTS);
/** One line for the whole amount. */
const ahead = (id: string, amount: number | string, order: string) => drafted(id, amount, [{ order, amount }]);
const paysAhead = (...payment: Parameters<typeof ahead>) => {
  ahead(...payment);
  return posts(payment[0]);
};
const changed = (id: string, amount: number, edit: (lines: (PaymentLine & { line: number })[]) => PaymentLine[]) => {
  const { kind, partner, date, account, currency, lines } = model.money.payment(id);
  expect(model.money.savePayment({ id, kind, partner, date, account, currency, amount, lines: edit(lines) }, ACCOUNTS)).toEqual(OK);
};
/** Another amount for the draft and its only line. */
const both = (id: string, amount: number) => changed(id, amount, ([line]) => [{ ...line, amount }]);
const approve = (id: string, by = CHIEF) => model.money.approvePayment(id, by);
/** Pressed by the accounts manager, *Approve* keeps the amount, and of each line by how much it is above what is left on its order. */
const approves = (id: string, amount: string, ...above: string[]) => {
  expect(approve(id)).toEqual(OK);
  expect([state(id), model.money.payment(id).approval]).toEqual(['given', { by: CHIEF, at: expect.any(Number), amount, leftOver: '0', above: above.map((one, index) => ({ line: index + 1, above: one })) }]);
};
/** Refused by rule 95: what is left on the order, by how much the line is above it, and by how much it was. */
const waits = (order: string, left: string, above: string, was?: string) => ({
  ok: false, rule: 95,
  says: expect.stringContaining(`${left} are left to pay in advance on ${order}, so the line is above by ${above}${was === undefined ? '' : `, and by ${was} when it was approved`}`),
});
const state = (id: string) => model.money.payment(id).approvalState;

describe('EX-03-239 an approval, and another payment for the same order after it', () => {
  it('rows 1 to 4: the other payment is reversed', () => {
    order('A', 12_000);
    ahead('P1', 12_000, 'A');
    approves('P1', '12000', '0');
    expect(paysAhead('P2', 9000, 'A')).toEqual(OK);
    expect(state('P1')).toBe('given');
    expect(posts('P1')).toEqual(waits('A', '3000', '9000', '0'));
    expect(state('P1')).toBe('needed');
    expect(model.money.reversePayment('P2', 'R2', { by: CHIEF })).toEqual(OK);
    expect(posts('P1')).toEqual(OK);
    expect(model.money.payment('P1').approval).toMatchObject({ by: CHIEF, amount: '12000', above: [{ line: 1, above: '0' }] });
  });
  it('rows 5 to 7: above from the start, and approved anew', () => {
    order('B', 5000);
    ahead('P5', 5500, 'B');
    approves('P5', '5500', '500');
    expect(paysAhead('P6', 1000, 'B')).toEqual(OK);
    expect(posts('P5')).toEqual(waits('B', '4000', '1500', '500'));
    approves('P5', '5500', '1500');
    expect(posts('P5')).toEqual(OK);
    expect(open('P5/B', 'P6/B')).toEqual(['-5500', '-1000']);
  });
  it('rows 8 and 9: half of it comes and is billed', () => {
    bought('C', [['DESK', 2, { price: 5500 }]]);
    ahead('P8', 11_000, 'C');
    approves('P8', '11000', '0');
    expect(receive([['C', 1, 1]])).toEqual(OK);
    const bill = billed('C', { number: 'EIGHT', paper: 5500 });
    expect(posts('P8')).toEqual(waits('C', '5500', '5500', '0'));
    changed('P8', 11_000, ([line]) => [{ ...line, amount: 5500 }, { item: bill, amount: 5500 }]);
    expect(state('P8')).toBe('given');
    expect(posts('P8')).toEqual(OK);
    expect(model.money.payment('P8').approval).toMatchObject({ amount: '11000' });
  });
  it('rows 10 and 11: what one order has to spare covers no other', () => {
    order('D', 8000);
    order('E', 2000);
    drafted('P10', 6500, [{ order: 'D', amount: 4000 }, { order: 'E', amount: 2500 }]);
    approves('P10', '6500', '0', '500');
    changed('P10', 6000, ([first, second]) => [first, { ...second, amount: 2000 }]);
    expect(paysAhead('P11', 4300, 'D')).toEqual(OK);
    expect(posts('P10')).toEqual(waits('D', '3700', '300', '0'));
  });
  it('row 12: the order is closed', () => {
    order('F', 11_000);
    ahead('P12', 11_000, 'F');
    approves('P12', '11000', '0');
    expect(model.closeOrder('F', ['purchasing'])).toEqual(OK);
    expect(posts('P12')).toEqual(waits('F', '0', '11000', '0'));
  });
});

describe('EX-03-243 what is left to pay in advance, and an approval over another', () => {
  it('rows 1 and 5: a deposit that something else used up', () => {
    order('H', 5000);
    owes('other', 3000, { side: 'purchase' });
    expect(paysAhead('P1', 3000, 'H')).toEqual(OK);
    expect(model.money.match(['other', 'P1/H'], ACCOUNTS)).toEqual(OK);
    expect(paysAhead('P1b', 5000, 'H')).toEqual(OK);

    order('L', 5000);
    owes('little', 10, { side: 'purchase' });
    expect(paysAhead('P5', 5000, 'L')).toEqual(OK);
    expect(model.money.match(['little', 'P5/L'], ACCOUNTS)).toEqual(OK);
    expect(open('P5/L')).toEqual(['-4990']);
    expect(paysAhead('P5b', 10.01, 'L')).toEqual(waits('L', '10', '0.01'));
  });
  it('rows 2 and 6: an order that is reopened and not confirmed again', () => {
    order('K', 3000, 2000);
    reopen('K');
    expect(change('K', (lines) => lines.slice(0, 1))).toEqual(OK);
    expect(paysAhead('P2', 5000, 'K')).toEqual(waits('K', '3000', '2000'));

    order('M', 3000, 2000);
    reopen('M');
    expect(setLine('M', 2, { price: 1000 })).toEqual(OK);
    expect(change('M', (lines) => [...lines, { item: 'DESK', quantity: 1, price: 4000, warehouse: 'MAIN' }])).toEqual(OK);
    expect(paysAhead('P6', 5000, 'M')).toEqual(OK);
    expect(paysAhead('P6b', 0.01, 'M')).toEqual(waits('M', '0', '0.01'));
  });
  it('rows 3, 4 and 7: an approval over another', () => {
    for (const [id, bill] of [['P3', 'B3'], ['P7', 'B7']]) {
      owes(bill, 12_000, { side: 'purchase' });
      drafted(id, 12_000, [{ item: bill, amount: 12_000 }]);
      approves(id, '12000');
      both(id, 11_000);
    }
    // Nobody has a name here, so somebody with two sets stands for the other accounts manager.
    const another: PermissionSet[] = ['accounts manager', 'purchasing'];
    expect(approve('P3', another)).toEqual(OK);
    expect(model.money.payment('P3').approval).toMatchObject({ by: another, amount: '11000' });
    both('P3', 11_500);
    expect([state('P3'), model.money.payment('P3').approval]).toEqual(['needed', null]);
    both('P7', 11_500);
    expect([state('P7'), model.money.payment('P7').approval]).toMatchObject(['given', { amount: '12000' }]);
  });
  it('the tax of the freight moves because the goods are deleted', () => {
    amounts(10_000, 50);
    taxRate(10);
    bought('O', [['DESK', 1, { price: 99.99, taxRate: 'T10' }]]);
    expect(model.money.saveBill({
      side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B', 165.04),
      lines: [{ goods: { order: 'O', line: 1 }, quantity: 1 }, { category: 'Freight', price: 50.05, taxRate: 'T10' }],
    }, ACCOUNTS)).toEqual(OK);
    expect(model.money.showBill('B').approvalState).toBe('needed');
    expect(model.money.approveBill('B', CHIEF)).toEqual(OK);
    expect(model.money.showBill('B').approval).toMatchObject({ amount: '55.05' });
    const draft = asSaved('B');
    expect(model.money.saveBill({ ...draft, lines: draft.lines!.slice(1) }, ACCOUNTS)).toEqual(OK);
    expect(model.money.showBill('B')).toMatchObject({ approvalState: 'needed', approval: null });
    expect(model.money.approveBill('B', CHIEF)).toEqual(OK);
    expect(model.money.showBill('B').approval).toMatchObject({ amount: '55.06' });
  });
});

describe('EX-03-244 two ticked, and one of them refused', () => {
  /** The match of two open items that is in force. */
  const matchOf = (...items: string[]) => model.money.matches().find((one) => one.undone === null && one.reason === null && items.every((item) => one.items.includes(item)))!.number;
  const three = () => open('B', 'C', 'P');
  beforeEach(() => {
    owes('B', 500, { side: 'purchase' });
    goodwill('C', 120, { side: 'purchase', partner: 'MILL', ...paper('C', 120) });
    drafted('P', 380, [{ item: 'B', amount: 500 }, { item: 'C', amount: 120 }]);
    expect([posts('P'), three()]).toEqual([OK, ['0', '0', '0']]);
  });
  it.each([['the credit first', ['C', 'P']], ['the payment first', ['P', 'C']]])('%s', (_, order) => {
    const ticked = order.map((item) => matchOf('B', item));
    expect(model.money.undo(ticked, ACCOUNTS)).toMatchObject({ ok: false, rule: 66, notUndone: [{ match: matchOf('B', 'P'), rule: 66, says: expect.stringContaining('the accounts manager') }] });
    expect(three()).toEqual(['0', '0', '0']);
    expect([model.money.undo(ticked, CHIEF), three()]).toEqual([OK, ['500', '-120', '-380']]);
  });
  it('the two entries of one match', () => {
    const one = matchOf('B', 'C');
    expect([model.money.undo([one, one], ACCOUNTS), three()]).toEqual([OK, ['120', '-120', '0']]);
  });

  // Points of rule 66 that no example reaches.
  it('each that is refused is named with its reason, a write-off too', () => {
    owes('D', 100, { side: 'purchase' });
    expect(model.money.writeOff([{ item: 'D' }], 'small difference', CHIEF)).toEqual(OK);
    const off = model.money.matches().at(-1)!.number;
    const ticked = [matchOf('B', 'C'), matchOf('B', 'P'), off];
    expect(model.money.undo(ticked, ACCOUNTS)).toMatchObject({ ok: false, notUndone: [{ match: ticked[1], rule: 66 }, { match: off, rule: 'role' }] });
    expect([three(), open('D')]).toEqual([['0', '0', '0'], ['0']]);
    expect(model.money.undo(ticked, CHIEF)).toEqual(OK);
    // One that is undone already stops the others as well.
    expect(model.money.match(['B', 'C'], ACCOUNTS)).toEqual(OK);
    expect(model.money.undo([matchOf('B', 'C'), off], CHIEF)).toMatchObject({ ok: false, rule: 66, notUndone: [{ match: off }] });
    expect(open('C')).toEqual(['0']);
  });
});

describe('rule 95, where no example goes', () => {
  it('a deposit that is open again, and goods that go back, leave less', () => {
    order('O', 12_000);
    owes('other', 4000, { side: 'purchase' });
    expect(paysAhead('P', 4000, 'O')).toEqual(OK);
    expect(model.money.match(['other', 'P/O'], ACCOUNTS)).toEqual(OK);
    ahead('Q', 12_000, 'O');
    approves('Q', '12000', '0');
    expect(model.money.undo(model.money.matches().at(-1)!.number, CHIEF)).toEqual(OK);
    expect(posts('Q')).toEqual(waits('O', '8000', '4000', '0'));
    // Matched once more, the approval holds as before.
    expect(model.money.match(['other', 'P/O'], ACCOUNTS)).toEqual(OK);
    expect(posts('Q')).toEqual(OK);
  });
  it('the order is made smaller', () => {
    order('O', 12_000);
    ahead('Q', 12_000, 'O');
    approve('Q');
    reopen('O');
    expect(setLine('O', 1, { price: 11_000 })).toEqual(OK);
    expect(model.confirm('O')).toEqual(OK);
    // As of the last save, until it is saved again.
    expect(state('Q')).toBe('given');
    changed('Q', 12_000, (lines) => lines);
    expect(state('Q')).toBe('needed');
    // No save takes the approval off for that.
    expect(model.money.payment('Q').approval).toMatchObject({ amount: '12000' });
    both('Q', 11_000);
    expect([state('Q'), posts('Q')]).toEqual(['given', OK]);
  });
  it('a refused Post says needed only where an approval is what is missing', () => {
    order('O', 12_000);
    ahead('Q', 9000, 'O');
    expect(state('Q')).toBe('not needed');
    amounts(8000);
    expect(model.money.postPayment('Q', ['clerk'])).toMatchObject({ ok: false, rule: 'role' });
    expect(state('Q')).toBe('not needed');
    expect(posts('Q')).toMatchObject({ ok: false, rule: 95 });
    expect(state('Q')).toBe('needed');
    amounts(null, 50);
    owes('small', 40, { side: 'purchase' });
    expect(model.money.saveBill({ side: 'purchase', kind: 'bill', partner: 'MILL', ...paper('B', 45), lines: [{ category: 'Freight', price: 45 }] }, ACCOUNTS)).toEqual(OK);
    amounts(null, 30);
    expect(model.money.showBill('B').approvalState).toBe('not needed');
    expect(model.money.postBill('B', ACCOUNTS)).toMatchObject({ ok: false, rule: 95 });
    expect(model.money.showBill('B').approvalState).toBe('needed');
  });
});
