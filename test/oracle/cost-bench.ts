/** Short ways to write what the examples of cost need. They work on the model of `bench.ts`, which `begin` replaces with one that has costs. */
import { expect } from 'vitest';
import { beginOn, model, move, OK, T } from './bench';
import type { Bill, BillLine } from './bills';
import type { AddedCost, Decimal, Goods, Movement, SetCost } from './model';
import { startMoney } from './money-bench';

export const begin = (costs = true) => {
  beginOn(startMoney({ billing: true, costs }));
};

type Stocked = [item: string, quantity: number, unitCost?: Decimal];
type Rest = Partial<Movement>;
/** "Received at 100.00": a posted receipt with the reason purchase, no order and that unit cost. It names MILL unless told otherwise. */
export const received = (id: string, lines: Stocked[], rest: Rest = {}) => {
  expect(model.save({ id, type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', note: 'As told', ...rest, lines: lines.map(([item, quantity, unitCost]) => ({ item, quantity, unitCost })) })).toEqual(OK);
  expect(model.post(id)).toMatchObject(OK);
};
export const issued = (id: string, lines: [item: string, quantity: number][], rest: Rest = {}) =>
  expect(move('issue', lines, { id, reason: 'own use', note: 'As told', ...rest })).toMatchObject(OK);

/** `of`: an order line, or a line of a movement. */
export const ordered = (order: string, line = 1): Goods => ({ order, line });
export const plain = (movement: string, line = 1): Goods => ({ movement, line });

/** `amount` is the line's, without tax. A sales bill has the order's price; there it is only looked at. */
interface Billed { goods?: Goods; category?: string; quantity?: number; amount: number }
interface Credited { bill: string; line?: number; quantity?: number; amount?: number; forGoodsSentBack?: boolean }
type BillRest = Partial<Pick<Bill, 'side' | 'kind' | 'date' | 'partner' | 'currency'>>;
/** Saves and posts it. A supplier's document gets a number and the total it comes to, and what differs from the order is accepted. */
const postBill = (id: string, { side = 'purchase', kind = 'bill', currency, partner = side === 'sales' ? 'NORTH' : currency === 'EUR' ? 'HOLZ' : 'MILL', ...head }: BillRest, lines: BillLine[]) => {
  const bill: Bill = { id, side, kind, partner, currency, ...head, lines };
  expect(model.money.saveBill(bill)).toEqual(OK);
  if (side === 'purchase' && kind !== 'settled outside') {
    const paper = kind === 'credit' ? lines.reduce((sum, { amount }) => sum + Number(amount), 0) : model.money.showBill(id).total;
    expect(model.money.saveBill({ ...bill, number: id, paper, lines: lines.map((line, index) => ({ ...line, line: index + 1 })) })).toEqual(OK);
    expect(model.money.acceptDifference(id)).toEqual(OK);
  }
  return model.money.postBill(id);
};
export const billed = (id: string, lines: Billed[], rest: BillRest = {}) => {
  const priced = lines.map(({ amount, ...line }) => ({ ...line, ...(rest.side === 'sales' ? {} : { price: amount / (line.quantity ?? 1) }) }));
  expect(postBill(id, rest, priced)).toEqual(OK);
  expect(model.money.showBill(id).lines.map(({ amount }) => Number(amount))).toEqual(lines.map(({ amount }) => amount));
};
/** Each line names the line of a bill that it corrects. */
export const credit = (id: string, lines: Credited[], rest: BillRest = {}) =>
  postBill(id, { ...rest, kind: 'credit' }, lines.map(({ bill, line = 1, ...more }) => ({ ...more, credits: { bill, line } })));
export const credited = (...given: Parameters<typeof credit>) => expect(credit(...given)).toEqual(OK);
export const billReversed = (id: string, date = T()) => expect(model.money.reverseBill(id, `${id} reversed`, { date })).toEqual(OK);

export const setCost = (id: string, document: string, cost: Decimal, { line = 1, ...rest }: Partial<SetCost & { line: number }> = {}) =>
  model.costs.post({ id, kind: 'set cost', lines: [{ document, line, cost }], ...rest });
export const addCost = (id: string, documents: (string | [string, number])[], rest: Partial<AddedCost>) => model.costs.post({
  id, kind: 'added cost', spread: 'by value', ...rest, lines: documents.map((one) => (typeof one === 'string' ? { document: one, line: 1 } : { document: one[0], line: one[1] })),
});

export const worth = (document: string, day?: string) => model.costs.worth(document, day);
export const left = (item = 'DESK', day?: string) => model.costs.onDay(item, day);
export const missing = () => model.costs.missing().map(({ item }) => item);
/** The value rows of a document: day, kind and amount. */
export const valueRows = (document: string) => {
  const rows = model.ledger().filter((row) => row.document === document).map((row) => row.row);
  return model.costs.valueRows().filter(({ row }) => rows.includes(row)).map(({ date, kind, expected, amount }) => [date, expected ? `${kind}, expected` : kind, amount]);
};
