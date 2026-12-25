/** Short ways to write the bills and payments of stage 3, beside those of `bench.ts`. */
import { expect } from 'vitest';
import { beginOn, model, next, OK, sold, start, deliver, T, type Goods as OrderGoods, type Rest } from './bench';
import type { Bill, BillLine } from './bills';
import { savedAgain } from './money-story';
import type { Goods, ModelOptions, Movement, Payment, PaymentLine, Side } from './model';
import type { PermissionSet } from './roles';

/** The company of the worked examples: `bench.ts`, with HOLZ, who bills in EUR, a bank account and what bill lines are for. */
export function startMoney(options: ModelOptions = { billing: true }) {
  const fresh = start(options);
  fresh.saveSupplier({ code: 'HOLZ', currency: 'EUR' });
  fresh.money.saveMoneyAccount({ code: 'BANK', kind: 'bank', currency: 'USD' });
  for (const code of ['Delivery', 'Freight', 'Goodwill']) fresh.money.saveCategory({ code });
  return fresh;
}
export const beginMoney = () => beginOn(startMoney());

/** The tax rate `T20` for 20 percent, and so on. */
export const taxRate = (percent: number | string, isCost = false) => {
  expect(model.money.saveTaxRate({ code: `T${percent}`, percent, isCost })).toEqual(OK);
  return `T${percent}`;
};
export const buys = (currency: string, rates: Record<string, string | number>) => {
  for (const [from, rate] of Object.entries(rates)) expect(model.money.saveExchangeRate({ currency, from, buys: rate })).toEqual(OK);
};

/** Presses *Bill* on orders, movements or lines, and gives the drafts. */
export const pressBill = (...what: (string | Goods)[]): string[] => {
  const first = what[0];
  const id = typeof first === 'string' ? first : 'order' in first ? first.order : first.movement;
  const side: Side = model.orders().includes(id) ? model.order(id).kind : model.movement(id).type === 'issue' ? 'sales' : 'purchase';
  const answer = model.money.bill(side, what, `bill ${next()}`);
  expect(answer).toMatchObject(OK);
  return answer.ok ? answer.made ?? [] : [];
};
export const pressCredit = (...orders: string[]): string[] => {
  const answer = model.money.credit(orders, `credit ${next()}`);
  expect(answer).toMatchObject(OK);
  return answer.ok ? answer.made ?? [] : [];
};

/** A draft as it would be saved again, unchanged. */
export const asSaved = (id: string) => savedAgain(model, id);
/** Saves a draft again with changes. `line` changes its first line. */
export const edit = (id: string, patch: Partial<Bill>, line: Partial<BillLine> = {}) => {
  const [first, ...rest] = asSaved(id).lines!;
  expect(model.money.saveBill({ ...asSaved(id), lines: [{ ...first, ...line }, ...rest], ...patch })).toEqual(OK);
};
/** Presses *Bill* and posts what it makes, on a date. */
export const billed = (what: string | Goods, patch: Partial<Bill> = {}) => {
  const [id] = pressBill(what);
  edit(id, patch);
  expect(model.money.postBill(id)).toEqual(OK);
  return id;
};
/** Saves and posts, and gives the answer to the posting. A supplier's document gets a number and the total it comes to when it has none. */
export const write = (bill: Bill, by?: PermissionSet[]) => {
  expect(model.money.saveBill(bill)).toEqual(OK);
  return model.money.postBill(bill.id, by);
};
/** What was owed before the change-over. It is posted, and gives the answer to that. */
export const opening = (id: string, amount: number | string, rest: Partial<Bill> = {}) => {
  const { side = 'sales' } = rest;
  return write({ id, side, kind: 'opening', ...(side === 'sales' ? { partner: 'NORTH', reference: `old ${id}` } : { partner: 'MILL', number: `old ${id}` }), ...rest, amount });
};
/** What a line without goods costs, posted as a bill. */
export const owes = (id: string, amount: number | string, rest: Partial<Bill> = {}) => {
  const { side = 'sales' } = rest;
  const bill: Bill = {
    id, side, kind: 'bill', partner: side === 'sales' ? 'NORTH' : 'MILL', ...(side === 'sales' ? {} : { number: id, paper: amount }), ...rest,
    lines: [{ category: 'Delivery', price: amount }],
  };
  expect(write(bill)).toEqual(OK);
};
/** A credit that names no bill. */
export const goodwill = (id: string, amount: number | string, rest: Partial<Bill> = {}) =>
  expect(write({ id, side: 'sales', kind: 'credit', partner: 'NORTH', ...rest, lines: [{ category: 'Goodwill', price: amount }] })).toEqual(OK);
/** A credit that names line 1 of a bill, *with quantity* or *price only*. */
export const credit = (bill: string, part: { quantity: number | string } | { amount: number | string }, rest: Partial<Bill> = {}) => {
  const { side, partner, currency } = model.money.showBill(bill);
  const id = rest.id ?? `credit ${next()}`;
  const amount = 'amount' in part ? part.amount : undefined;
  return write({
    side, kind: 'credit', partner, currency, ...(side === 'purchase' ? { number: id, paper: amount } : {}), ...rest, id,
    lines: [{ credits: { bill, line: 1 }, ...part }],
  });
};
/** 10 DESK received without an order from MILL, at a unit cost. Without one, nothing is known of their cost. */
export const boughtPlain = (id: string, unitCost?: number, rest: Partial<Movement> = {}) => {
  expect(model.save({ id, type: 'receipt', reason: 'purchase', to: 'MAIN', partner: 'MILL', ...rest, lines: [{ item: 'DESK', quantity: 10, unitCost, ...rest.lines?.[0] }] })).toEqual(OK);
  expect(model.post(id)).toEqual(OK);
};
/** The supplier's paper: number and total. */
export const paper = (id: string, total: number | string, number = `INV ${next()}`) => ({ id, number, paper: total });

export const pay = (id: string, amount: number | string, lines: PaymentLine[] = [], rest: Partial<Payment> = {}, by?: PermissionSet[]) => {
  const { kind = 'received' } = rest;
  const partner = kind === 'received' || kind === 'paid back' ? 'NORTH' : 'MILL';
  expect(model.money.savePayment({ id, kind, partner, account: 'BANK', ...rest, amount, lines })).toEqual(OK);
  return model.money.postPayment(id, by);
};
export const paid = (...payment: Parameters<typeof pay>) => expect(pay(...payment)).toEqual(OK);

/** An order of NORTH, all of it delivered. */
export const soldAndDelivered = (id: string, lines: OrderGoods[], rest: Rest & { deliveredOn?: string } = {}) => {
  const { deliveredOn = T(), ...order } = rest;
  sold(id, lines, { date: deliveredOn, ...order });
  expect(deliver(lines.map(([, quantity, more], index) => [id, index + 1, quantity, { unit: more?.unit }]), { date: deliveredOn })).toEqual(OK);
};

export const open = (...items: string[]) => items.map((item) => model.money.open(item));
export const owed = (partner = 'NORTH', more?: { currency?: string; through?: string }) => model.money.balance('sales', partner, more);
export const weOwe = (partner = 'MILL', more?: { currency?: string; through?: string }) => model.money.balance('purchase', partner, more);
export const figuresOf = (id: string) => {
  const { net, total, taxes, company } = model.money.showBill(id);
  return { net, tax: taxes.map(({ tax }) => tax), total, company };
};
export const amountsOf = (id: string) => model.money.showBill(id).lines.map(({ quantity, price, amount }) => [quantity, price, amount]);
export const stands = (id: string) => model.money.showBill(id).status;
