import { beforeEach, describe, expect, it } from 'vitest';
import { model, OK, onDay, T } from './bench';
import { beginMoney, goodwill, opening, owes, paid } from './money-bench';

// The model against EX-03-216 of docs/stages/03/examples.md, which came with the sixth batch of additions, on 27 December: the order of a
// statement on one day (rule 84), and points of the rule that the example does not reach. *Credit Limits* is a screen: only its figures are here.

beforeEach(beginMoney);

const shown = (from = T(-3), to = T()) => {
  const { before, rows, end } = model.money.statement('sales', 'NORTH', { from, to });
  expect(rows.at(-1)?.balance ?? before).toBe(end);
  return rows.map(({ date, document, amount, balance }) => [date, document, amount, balance]);
};
const balances = (from?: string, to?: string) => shown(from, to).map(([, , , balance]) => balance);
const writeOff = (item: string, amount = 10) => {
  expect(model.money.writeOff([{ item, amount }], 'bank charge')).toEqual(OK);
  return model.money.matches().at(-1)!.number;
};
const undo = (match: number) => expect(model.money.undo(match)).toEqual(OK);
const reverseBill = (id: string, as: string, date?: string) => expect(model.money.reverseBill(id, as, { date })).toEqual(OK);
const reversePayment = (id: string, as: string) => expect(model.money.reversePayment(id, as)).toEqual(OK);

describe('EX-03-216 paid on the day of the bill', () => {
  it('bills, credits, payments', () => {
    owes('Z1', 300, { date: T(-3) });
    paid('A1', 300, [], { date: T(-3) });
    paid('A2', 400, [], { date: T(-2) });
    goodwill('C', 50, { date: T(-2) });
    owes('Z2', 200, { date: T(-2) });
    expect(shown()).toEqual([
      [T(-3), 'Z1', '300', '300'], [T(-3), 'A1', '-300', '0'],
      [T(-2), 'Z2', '200', '200'], [T(-2), 'C', '-50', '150'], [T(-2), 'A2', '-400', '-250'],
    ]);
    expect(model.money.exposure('NORTH')).toBe('-250');
  });
  it('a write-off that is undone', () => {
    owes('B', 300);
    undo(writeOff('B'));
    expect(balances()).toEqual(['300', '290', '300']);
  });
  it('a payment that is reversed', () => {
    owes('B', 300, { date: T(-5) });
    paid('M1', 100);
    paid('M2', 50);
    reversePayment('M1', 'A');
    expect(shown().map(([, document, , balance]) => [document, balance])).toEqual([['M1', '200'], ['M2', '150'], ['A', '250']]);
  });
  it('a bill that is reversed, written off before or the same day', () => {
    for (const day of [-2, 0]) {
      beginMoney();
      owes('B', 300, { date: T(-5) });
      onDay(day, () => writeOff('B'));
      reverseBill('B', 'A');
      expect(shown()).toEqual([[T(day), 'B', '-10', '290'], [T(), 'B', '10', '300'], [T(), 'A', '-300', '0']]);
    }
  });
  it('a credit that is reversed, and then its bill', () => {
    owes('B', 300, { date: T(-5) });
    goodwill('C', 50, { date: T(-3) });
    reverseBill('C', 'R1');
    reverseBill('B', 'R2');
    expect(balances()).toEqual(['250', '300', '0']);
  });
});

describe('beyond the example', () => {
  it('an opening item stands with the bills, whatever its number, and its reversal with the reversals', () => {
    paid('A', 20);
    goodwill('B', 5);
    owes('C', 30);
    expect(opening('D', 100)).toEqual(OK);
    owes('E', 40);
    reverseBill('D', 'A-back');
    expect(shown().map(([, document]) => document)).toEqual(['C', 'D', 'E', 'B', 'A', 'A-back']);
  });
  it('write-offs go by the number of their document, each with its Undo directly after it', () => {
    owes('B2', 100, { date: T(-5) });
    owes('B1', 100, { date: T(-5) });
    const old = onDay(-1, () => writeOff('B1', 1));
    const [first, second, other] = [writeOff('B2', 2), writeOff('B2', 3), writeOff('B1', 4)];
    for (const one of [second, first, old, other]) undo(one);
    // The Undo of yesterday's write-off stands with those of its document, in the order written.
    expect(shown(T()).map(([, document, amount]) => [document, amount])).toEqual([
      ['B1', '-4'], ['B1', '4'], ['B1', '1'], ['B2', '-2'], ['B2', '2'], ['B2', '-3'], ['B2', '3'],
    ]);
  });
  it('reversals of bills stand before those of payments, each with the Undos it makes', () => {
    owes('B1', 100, { date: T(-5) });
    owes('B2', 200, { date: T(-5) });
    paid('M', 95, [{ item: 'B1', amount: 95, writeOff: 5, reason: 'bank charge' }], { date: T(-4) });
    onDay(-2, () => writeOff('B2'));
    reversePayment('M', 'R1');
    reverseBill('B2', 'R2');
    expect(shown(T()).map(([, document, amount]) => [document, amount])).toEqual([['B2', '10'], ['R2', '-200'], ['B1', '5'], ['R1', '95']]);
  });
  it('an Undo of today by a reversal with an earlier date stands with the write-offs', () => {
    owes('B', 300, { date: T(-5) });
    onDay(-3, () => writeOff('B'));
    reverseBill('B', 'A', T(-2));
    owes('C', 40);
    expect(shown()).toEqual([[T(-3), 'B', '-10', '290'], [T(-2), 'A', '-300', '-10'], [T(), 'C', '40', '30'], [T(), 'B', '10', '40']]);
  });
});
