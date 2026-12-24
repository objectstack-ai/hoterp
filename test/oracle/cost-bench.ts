/** Short ways to write what the examples of cost need. They work on the model of `bench.ts`, which `begin` replaces with one that has costs. */
import { expect } from 'vitest';
import { beginWith, model, move, OK, T } from './bench';
import type { AddedCost, Decimal, Goods, Movement, PlainBill, SetCost } from './model';

export const begin = (costs = true) => {
  beginWith({ billing: true, costs });
  expect(model.saveSupplier({ code: 'HOLZ', currency: 'EUR' })).toEqual(OK);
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

type BillRest = Partial<Omit<PlainBill, 'id' | 'lines'>>;
const headOf = ({ side = 'purchase', kind = 'bill', date = T(), partner = side === 'sales' ? 'NORTH' : 'MILL', currency = 'USD' }: BillRest) => ({ side, kind, date, partner, currency });
/** Posts a bill, and gives nothing back. A credit names the line of a bill that it corrects. */
export const billed = (id: string, lines: PlainBill['lines'], rest: BillRest = {}) => expect(model.plainBills.post({ id, ...headOf(rest), lines })).toEqual(OK);
export const credit = (id: string, lines: (Omit<PlainBill['lines'][number], 'credits'> & { bill: string; line?: number })[], rest: BillRest = {}) =>
  model.plainBills.post({ id, ...headOf({ ...rest, kind: 'credit' }), lines: lines.map(({ bill, line = 1, ...more }) => ({ ...more, credits: { bill, line } })) });
export const credited = (...given: Parameters<typeof credit>) => expect(credit(...given)).toEqual(OK);
export const billReversed = (id: string, date = T()) => expect(model.plainBills.reverse(id, `${id} reversed`, date)).toEqual(OK);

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
