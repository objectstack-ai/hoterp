import { beforeEach, describe, expect, it } from 'vitest';
import { bought, change, confirm, deliver, draftDocument, holds, model, OK, REPLACED, refusedBy, reopen, sell, sendBack, setLine, sold, T } from './bench';
import { beginMoney, billed, credit, figuresOf, opening, paid, taxRate } from './money-bench';
import type { PermissionSet } from './roles';

// The model against EX-03-266 and 267 of docs/stages/03/examples.md, which came with the tenth batch of additions: no delivery before the deposit
// (rule 61a). Each number of an example below is the example's.

beforeEach(beginMoney);

const CHIEF: PermissionSet[] = ['accounts manager'];
const isFirst = (isOn = true) => expect(model.money.setDepositFirst(isOn, CHIEF)).toEqual(OK);
const letThrough = (id = 'A') => model.money.deliverWithoutDeposit(id, CHIEF);
const askAgain = (id = 'A') => model.money.askForDepositAgain(id, CHIEF);
const state = (id = 'A', by?: PermissionSet[]) => model.money.depositState(id, by);
/** Refused by rule 61a: the message names the order, and no amount. */
const waits = (id = 'A') => ({ ok: false, rule: 61, says: expect.stringMatching(new RegExp(`^(?!.*\\d)(?=.*${id})(?=.*not in yet)(?=.*accounts manager lets it through)`)) });
const forOrder = (id: string, amount: number, order = 'A') => paid(id, amount, [{ order, amount }]);
/** The order of EX-03-29: 10 DESK, 2,160.00 with tax, deposit 648.00. */
const order = (id = 'A') => sold(id, [['DESK', 10, { price: 180, taxRate: 'T20' }]], { deposit: 30 });
const orderAgain = (quantity: number) => {
  reopen('A');
  expect(setLine('A', 1, { quantity })).toEqual(OK);
  confirm('A');
};

beforeEach(() => {
  isFirst();
  holds([['DESK', 40]], { date: T(-1) });
  taxRate(20);
  order();
  expect(model.money.orderTotals('A')).toMatchObject({ total: '2160', deposit: '648' });
});

describe('EX-03-266 no delivery before the deposit', () => {
  const upToRow4 = () => {
    const four = draftDocument('delivery', [['A', 1, 4]]);
    const posts = () => model.postDocument(four, ['clerk']);
    expect(posts()).toEqual(waits());
    paid('M1', 700);
    expect(posts()).toEqual(waits());
    forOrder('M2', 600);
    expect(posts()).toEqual(waits());
    expect(state()).toEqual({ asked: '648', missing: '48', letThrough: null });
    forOrder('M3', 48);
    expect(posts()).toEqual(OK);
    return four;
  };
  it('row by row', () => {
    upToRow4();
    const bill = billed('A');
    expect([figuresOf(bill).total, model.money.open(bill)]).toEqual(['864', '216']);
    expect(deliver([['A', 1, 6]])).toEqual(OK);
  });
  it('the first payment is reversed before the bill', () => {
    const four = upToRow4();
    expect(model.money.reversePayment('M2', 'R')).toEqual(OK);
    expect(model.money.open(billed('A'))).toBe('816');
    expect(deliver([['A', 1, 6]])).toEqual(waits());
    expect(state()).toMatchObject({ missing: '600' });
    expect(model.order('A').lines[0].delivered).toBe('4');
    expect(sendBack(four, [[1, 1]])).toEqual(OK);
  });

  // Points of rule 61a that no row reaches.
  it('it is off at first, and only the accounts manager writes it', () => {
    beginMoney();
    holds([['DESK', 10]]);
    taxRate(20);
    order();
    expect(deliver([['A', 1, 1]])).toEqual(OK);
    expect(model.money.setDepositFirst(true, ['accounts', 'master data', 'sales', 'manager', 'clerk'])).toEqual(refusedBy('role'));
    expect(deliver([['A', 1, 1]])).toEqual(OK);
    // Confirmed before it was on, and asked at the next delivery.
    isFirst();
    expect(deliver([['A', 1, 1]])).toEqual(waits());
    isFirst(false);
    expect(deliver([['A', 1, 1]])).toEqual(OK);
  });
  it('one order of several is enough, and the message names it', () => {
    order('B');
    forOrder('M', 648);
    sold('C', [['DESK', 1, { price: 180 }]]);
    expect(deliver([['A', 1, 1], ['C', 1, 1]])).toEqual(OK);
    expect(deliver([['A', 1, 1], ['B', 1, 1]])).toEqual(waits('B'));
  });
  it('what was paid back or written off, or used by the bill of another order, does not count', () => {
    forOrder('M', 648);
    expect(state()).toMatchObject({ missing: '0' });
    sold('B', [['DESK', 1, { price: 100 }]]);
    expect(deliver([['B', 1, 1]])).toEqual(OK);
    expect(model.money.match([billed('B'), 'M/A'])).toEqual(OK);
    expect(state()).toMatchObject({ missing: '100' });
    expect(model.money.savePayment({ id: 'K', kind: 'paid back', partner: 'NORTH', account: 'BANK', amount: 200, lines: [{ item: 'M/A', amount: 200 }] })).toEqual(OK);
    expect(model.money.postPayment('K')).toEqual(OK);
    expect(state()).toMatchObject({ missing: '300' });
    expect(model.money.writeOff([{ item: 'M/A', amount: 8 }], 'small difference')).toEqual(OK);
    expect(state()).toMatchObject({ missing: '308' });
    expect(deliver([['A', 1, 1]])).toEqual(waits());
    expect(model.money.undo(model.money.matches().at(-1)!.number)).toEqual(OK);
    expect(state()).toMatchObject({ missing: '300' });
  });
  it('an opening amount names no order', () => {
    expect(opening('X', -648)).toEqual(OK);
    expect(deliver([['A', 1, 1]])).toEqual(waits());
  });
  it('a deposit that a bill has used counts on when its goods are credited', () => {
    forOrder('M', 648);
    expect(deliver([['A', 1, 4]])).toEqual(OK);
    const bill = billed('A');
    expect(sendBack(model.documents().at(-1)!, [[1, 4]])).toEqual(OK);
    expect(credit(bill, { quantity: 4 })).toEqual(OK);
    expect(state()).toMatchObject({ missing: '0' });
  });
  it('a replacement is asked like any other delivery, a reversal is not', () => {
    forOrder('M', 648);
    const all = draftDocument('delivery', [['A', 1, 10]]);
    expect(model.postDocument(all)).toEqual(OK);
    expect(sendBack(all, [[1, 2, REPLACED]])).toEqual(OK);
    const other = draftDocument('delivery', [['A', 1, 1]]);
    expect(model.postDocument(other)).toEqual(OK);
    expect(model.money.reversePayment('M', 'R')).toEqual(OK);
    expect(deliver([['A', 1, 1]])).toEqual(waits());
    expect(model.reverseDocument(other, 'V')).toEqual(OK);
  });
  it('the percentage of the last Confirm counts, and none or zero asks for nothing', () => {
    const percent = (deposit: number | null) => {
      reopen('A');
      const { lines, ...head } = model.order('A');
      expect(model.saveOrder({
        id: 'A', kind: 'sales', partner: head.partner, deposit,
        lines: lines.map(({ line, item, quantity, unit, warehouse, price, taxRate }) => ({ line, item, quantity, unit, warehouse: warehouse!, price, taxRate })),
      })).toEqual(OK);
    };
    forOrder('M', 216);
    percent(10);
    // Reopened, the page says what is missing of what it shows.
    expect(state()).toMatchObject({ asked: '216', missing: '0' });
    confirm('A');
    expect(state()).toMatchObject({ asked: '216', missing: '0' });
    for (const none of [0, null]) {
      percent(20);
      confirm('A');
      expect(deliver([['A', 1, 1]])).toEqual(waits());
      percent(none);
      confirm('A');
      expect(state()).toBeNull();
      expect(deliver([['A', 1, 1]])).toEqual(OK);
    }
  });
  it('a reopened order says what is missing of the deposit that its page shows', () => {
    forOrder('M', 200);
    expect(state()).toMatchObject({ asked: '648', missing: '448' });
    reopen('A');
    const typed = (deposit: number | null) => expect(model.saveOrder({ ...model.order('A'), deposit } as never)).toEqual(OK);
    typed(50);
    expect([state(), model.money.orderTotals('A').deposit]).toEqual([{ asked: '1080', missing: '880', letThrough: null }, '1080']);
    typed(5);
    expect(state()).toMatchObject({ asked: '108', missing: '0' });
    typed(null);
    expect(state()).toBeNull();
    typed(30);
    // The quantity counts only once it is confirmed again (rule 61).
    expect(setLine('A', 1, { quantity: 20 })).toEqual(OK);
    expect(state()).toMatchObject({ asked: '648', missing: '448' });
    confirm('A');
    expect(state()).toMatchObject({ asked: '1296', missing: '1096' });
  });
  it('a purchase order is not asked, and goods without an order neither', () => {
    bought('P', [['DESK', 1, { price: 10 }]], { deposit: 50 });
    expect(model.deliver([{ order: 'A', line: 1 }], 'Q')).toMatchObject({ ok: true, made: ['Q-1'] });
    expect(model.receive([{ order: 'P', line: 1 }], 'I')).toMatchObject({ ok: true });
    expect(model.postDocument('I-1')).toEqual(OK);
    expect(state('P')).toBeNull();
    expect(model.save({ id: 'W', type: 'issue', reason: 'sale', from: 'MAIN', partner: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] })).toEqual(OK);
    expect(model.post('W')).toEqual(OK);
  });
  it('Sales, Accounts and the accounts manager read whether it is in, nobody else', () => {
    for (const by of ['sales', 'accounts', 'accounts manager'] as const) expect(state('A', [by])).toMatchObject({ missing: '648' });
    expect(state('A', ['clerk', 'manager', 'purchasing', 'master data', 'employee'])).toBeNull();
    sell('D', [['DESK', 1, { price: 180 }]], { deposit: 30 });
    expect(state('D')).toBeNull();
  });
});

describe('EX-03-267 let through without the deposit', () => {
  it('row by row', () => {
    expect(letThrough()).toEqual(OK);
    expect(deliver([['A', 1, 4]])).toEqual(OK);
    orderAgain(8);
    expect(model.money.orderTotals('A').deposit).toBe('518.4');
    expect(deliver([['A', 1, 2]])).toEqual(OK);
    orderAgain(12);
    expect(model.money.orderTotals('A').deposit).toBe('777.6');
    expect(deliver([['A', 1, 2]])).toEqual(waits());
    expect(letThrough()).toEqual(OK);
    expect(state()).toMatchObject({ letThrough: { by: CHIEF, deposit: '777.6' } });
    expect(deliver([['A', 1, 2]])).toEqual(OK);
    expect(askAgain()).toEqual(OK);
    expect(deliver([['A', 1, 2]])).toEqual(waits());
    const others: PermissionSet[] = ['sales', 'accounts', 'clerk'];
    expect([model.money.deliverWithoutDeposit('A', others), model.money.askForDepositAgain('A', others)]).toEqual([refusedBy('role'), refusedBy('role')]);
  });

  // Points of rule 61a that no row reaches.
  it('it is held against the deposit that was let through, and not against the one before', () => {
    expect(letThrough()).toEqual(OK);
    orderAgain(8);
    // 648.00 again: no more than what was let through.
    orderAgain(10);
    expect(deliver([['A', 1, 1]])).toEqual(OK);
    orderAgain(11);
    expect(state()).toMatchObject({ letThrough: null });
    orderAgain(10);
    expect(deliver([['A', 1, 1]])).toEqual(waits());
  });
  it('a line that is deleted from a reopened order counts until the next Confirm', () => {
    holds([['SCREW', 10]]);
    sold('B', [['DESK', 10, { price: 180, taxRate: 'T20' }], ['SCREW', 10, { price: 60, taxRate: 'T20' }]], { deposit: 30 });
    expect(state('B')).toMatchObject({ asked: '864' });
    reopen('B');
    expect(change('B', (lines) => lines.slice(0, 1))).toEqual(OK);
    expect(state('B')).toMatchObject({ asked: '864', missing: '864' });
    expect(model.money.orderTotals('B')).toMatchObject({ total: '2160', deposit: '864' });
    confirm('B');
    expect(state('B')).toMatchObject({ asked: '648' });
    expect(model.money.orderTotals('B')).toMatchObject({ deposit: '648' });
  });
  it('it is rounded as any amount', () => {
    sold('B', [['DESK', 1, { price: 100.05 }]], { deposit: 30 });
    forOrder('M', 30.01, 'B');
    expect(state('B')).toMatchObject({ asked: '30.02', missing: '0.01' });
    expect(deliver([['B', 1, 1]])).toEqual(waits('B'));
    forOrder('N', 0.01, 'B');
    expect(deliver([['B', 1, 1]])).toEqual(OK);
  });
  it('it keeps when somebody let it through', () => {
    expect(letThrough()).toEqual(OK);
    expect(new Date(state()!.letThrough!.at).toISOString().slice(0, 10)).toBe(T());
  });
  it('it says so when the deposit is in, and writes nothing', () => {
    forOrder('M', 648);
    expect(letThrough()).toEqual({ ok: true, depositIsIn: true });
    expect(state()).toMatchObject({ letThrough: null });
    expect(askAgain()).toEqual(refusedBy(61));
  });
  it('only on a confirmed order that asks for one, while the switch is on', () => {
    sold('B', [['DESK', 1, { price: 180 }]]);
    expect(letThrough('B')).toEqual(refusedBy(61));
    reopen('A');
    expect(letThrough()).toEqual(refusedBy(61));
    confirm('A');
    isFirst(false);
    expect(letThrough()).toEqual(refusedBy(61));
  });
  it('it is taken back in every state of the order, and goes on while the switch is off', () => {
    expect(letThrough()).toEqual(OK);
    isFirst(false);
    isFirst();
    expect(deliver([['A', 1, 1]])).toEqual(OK);
    reopen('A');
    expect(askAgain()).toEqual(OK);
    confirm('A');
    expect(deliver([['A', 1, 1]])).toEqual(waits());
    expect(letThrough()).toEqual(OK);
    expect(model.closeOrder('A')).toEqual(OK);
    expect(askAgain()).toEqual(OK);
  });
  it('of a cancelled order it is taken back too, and no other button changes such an order (rule 32 of stage 2)', () => {
    expect(letThrough()).toEqual(OK);
    expect(model.money.approveCredit('A', CHIEF)).toEqual(OK);
    expect(model.cancel('A')).toEqual(OK);
    const shown = () => [model.order('A'), model.money.orderTotals('A'), state()];
    const before = shown();
    const refused = [
      model.confirm('A'), model.reopen('A'), model.closeOrder('A'), model.cancel('A'), model.deleteOrder('A'), model.changeDates('A', [1], T(3)), model.reserve('A'),
      model.release('A'), model.requestMissing('A', 'R'), setLine('A', 1, { quantity: 1 }),
      model.money.approveCredit('A', CHIEF), model.money.takeApprovalBack('A', CHIEF), letThrough(),
    ];
    expect(refused.map((answer) => (answer.ok ? 'done' : answer.rule))).toEqual([30, 30, 32, 32, 30, 30, 41, 41, 49, 30, 85, 85, 61]);
    // These take several orders and pass it over.
    model.deliver('A', 'D');
    model.money.bill('sales', ['A'], 'B');
    model.money.settleOutside('sales', ['A'], 'C');
    expect([model.documents(), model.money.bills()]).toEqual([[], []]);
    expect(shown()).toEqual(before);
    expect(model.copyOrder('A', 'E')).toEqual(OK);
    expect(askAgain()).toEqual(OK);
    expect(askAgain()).toEqual(refusedBy(61));
  });
  it('Copy does not take it, and the approval of the credit is another thing', () => {
    expect(letThrough()).toEqual(OK);
    expect(model.copyOrder('A', 'B')).toEqual(OK);
    confirm('B');
    expect(model.order('B').deposit).toBe('30');
    expect(deliver([['B', 1, 1]])).toEqual(waits('B'));
    expect(model.money.approveCredit('B', CHIEF)).toEqual(OK);
    expect(deliver([['B', 1, 1]])).toEqual(waits('B'));
    expect(model.money.setCredit('NORTH', { onHold: true })).toEqual(OK);
    expect(deliver([['A', 1, 1]])).toEqual(refusedBy(85));
  });
});
