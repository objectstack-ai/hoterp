import type { AppRecord } from '@objectstack/spec/data';
import { divided, fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { findPrices } from '../orders/pricing.js';
import { fromWhole, whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { amountOnBill, priceInUnit, sumOf, taxOf, type Taxed } from './amounts.js';
import { inUnitOf } from './billing.js';
import { companyCurrency, inCompanyCurrency, ratesOn } from './currency.js';
import { steady } from './open-items.js';
import { lastConfirmed } from './to-bill.js';

/**
 * What counts against the credit limit of a customer: rule 85 of docs/stages/03/design.md. For Confirm of a sales order, and for the list of customers with a limit.
 *
 * Nothing is locked. Two orders of one customer that are confirmed in the same instant do not see each other, and both may be within the limit: the design accepts that, and nothing else.
 */
type OrderLine = AppRecord<'erp_sales_order_line'>;
type MovedLine = AppRecord<'erp_stock_movement_line'>;

/** An order as it will be once it is confirmed, in place of what is stored of it. */
export interface OrderToBe {
  order: Pick<AppRecord<'erp_sales_order'>, 'id' | 'customer' | 'currency'>;
  lines: OrderLine[];
}
/** What a customer counts with in each currency, with tax. A currency in which that is nothing is left out. */
export type Exposure = { currency: string; amount: number }[];

/** Goods that are to bill or to be delivered yet. A group is taxed together, as one bill would be: what is to bill on an order, what is open on it, or the plain lines of a movement. */
interface Group {
  customer: string;
  currency: string;
  amounts: Taxed[];
}

type BillLine = AppRecord<'erp_sales_bill_line'>;
const coins = (amount: number | null | undefined, currency: string) => inCoins(amount ?? 0, currency);
const count = (line: { base_quantity: number | null }) => BigInt(whole(line.base_quantity ?? 0));

/**
 * What the bills asked for goods of confirmed orders that are billed and not with the customer, but are open again because others are to come, with the tax of the bill: they are in what is owed and in what is open.
 * `above` has how much that is of each order line.
 *
 * It is taken off as *Credit* would give it back (rules 57 and 58): the newest bill first, and of a line of a bill only what the credits before have left of its amount and its tax.
 */
const billedAbove = async (ctx: Ctx, above: Map<string, number>) => {
  const back = new Map<string, number>();
  if (!above.size) return back;
  const naming: BillLine[] = [];
  for (const some of inChunks([...above.keys()], 100))
    naming.push(...(await allOf(ctx, 'erp_sales_bill_line', { order_line: { $in: some } }, ['sales_bill', 'order_line', 'credited_line', 'line_number', 'base_quantity', 'amount', 'tax', 'price_only'])));
  const bills = await byId(ctx, 'erp_sales_bill', naming.map((line) => line.sales_bill), ['status', 'kind', 'bill_number', 'currency']);
  const posted = naming.filter((line) => bills.get(line.sales_bill)!.status === 'posted');
  const billed: BillLine[] = [];
  const credits = new Map<string, BillLine[]>();
  for (const line of posted) {
    if (bills.get(line.sales_bill)!.kind !== 'credit') billed.push(line);
    else if (line.credited_line) credits.set(line.credited_line, [...(credits.get(line.credited_line) ?? []), line]);
  }

  // The tax of a line is its share of the tax on its bill, so that takes all lines of the bill. Ten bills have 5,000 lines at most.
  const taxes = new Map<string, number>(billed.map((line) => [line.id, 0]));
  for (const some of inChunks([...new Set(billed.map((line) => line.sales_bill))], 10)) {
    const lines = await allOf(ctx, 'erp_sales_bill_line', { sales_bill: { $in: some } }, ['sales_bill', 'line_number', 'amount', 'tax_rate']);
    const rows = await allOf(ctx, 'erp_sales_bill_tax', { sales_bill: { $in: some } }, ['sales_bill', 'tax_rate', 'percentage']);
    for (const bill of some) {
      const own = lines.filter((line) => line.sales_bill === bill).sort((a, b) => a.line_number! - b.line_number!);
      const percentages = new Map(rows.filter((row) => row.sales_bill === bill).map((row) => [row.tax_rate, Number(row.percentage)]));
      taxOf(own, percentages, bills.get(bill)!.currency!).ofLines.forEach((tax, i) => { if (taxes.has(own[i].id)) taxes.set(own[i].id, tax); });
    }
  }
  billed.sort((a, b) => compare(bills.get(b.sales_bill)!.bill_number!, bills.get(a.sales_bill)!.bill_number!) || b.line_number! - a.line_number!);
  for (const line of billed) {
    const orderLine = line.order_line!;
    const currency = bills.get(line.sales_bill)!.currency!;
    const left = { amount: coins(line.amount, currency), tax: coins(taxes.get(line.id), currency), quantity: count(line) };
    for (const credit of credits.get(line.id) ?? []) {
      left.amount -= coins(credit.amount, currency);
      left.tax -= coins(credit.tax, currency);
      if (!credit.price_only) left.quantity -= count(credit);
    }
    const goods = BigInt(above.get(orderLine)!);
    const quantity = goods < left.quantity ? goods : left.quantity;
    if (quantity <= 0n) continue;
    above.set(orderLine, Number(goods - quantity));
    const amount = divided(left.amount * quantity, left.quantity);
    const tax = left.amount > 0n ? divided(left.tax * amount, left.amount) : 0n;
    back.set(orderLine, sumOf([back.get(orderLine), fromCoins(amount + tax, currency)], currency));
  }
  return back;
};

/** So many lines are in memory at a time. ⛔ Not all of a customer: a function has 32 MB (rule 8 of AGENTS.md), and that is about 10,000 lines. */
const PAGE = 2000;
/** Calls `each` with the lines of whole documents, some documents at a time, because the lines of one are taxed together. A document has 500 lines at most (rule 10), so a page always has a whole one. */
const byDocument = async <Line extends OrderLine | MovedLine>(read: (after: string) => Promise<Pick<Line, 'id'>[]>, of: keyof Line, each: (lines: Line[]) => Promise<void>) => {
  for (let after = ''; ; ) {
    const page = (await read(after)) as Line[];
    if (page.length < PAGE) return each(page);
    // The rest of its last document may be on the next page, which begins with it again.
    const last = page[page.length - 1][of];
    const complete = page.filter((line) => line[of] !== last);
    await each(complete);
    after = complete[complete.length - 1][of] as string;
  }
};

const ORDERED = [
  'sales_order', 'line_number', 'item', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'unit_changed', 'price', 'discount', 'tax_rate',
  'confirmed_quantity', 'confirmed_unit', 'confirmed_price', 'confirmed_discount', 'confirmed_tax_rate',
  'to_bill_quantity', 'open_quantity', 'billed_quantity', 'delivered_quantity', 'returned_quantity',
] as const;
const MOVED = ['stock_movement', 'customer', 'line_number', 'item', 'quantity', 'unit', 'base_units_per_unit', 'to_bill_quantity'] as const;

/** Adds to the sum of a customer in a currency. */
type Owes = (customer: string, currency: string, amounts: (number | null)[]) => void;
/** Adds each group up with its tax. */
const addGroups = async (ctx: Ctx, groups: Iterable<Group>, owes: Owes) => {
  const all = [...groups];
  const rates = await byId(ctx, 'erp_tax_rate', all.flatMap(({ amounts }) => amounts.map(({ tax_rate }) => tax_rate)), ['percentage']);
  const percentages = new Map([...rates].map(([id, { percentage }]) => [id, Number(percentage)]));
  for (const { customer, currency, amounts } of all) owes(customer, currency, [...amounts.map(({ amount }) => amount), ...taxOf(amounts, percentages, currency).rows.map(({ tax }) => tax)]);
};
const inGroups = () => {
  const groups = new Map<string, Group>();
  const add = (key: string, customer: string, currency: string, tax_rate: string | null | undefined, amount: number | null) => {
    if (amount == null) return;
    if (!groups.has(key)) groups.set(key, { customer, currency, amounts: [] });
    groups.get(key)!.amounts.push({ amount, tax_rate });
  };
  return { groups, add };
};
/** The items of these lines. */
const itemsOf = (ctx: Ctx, lines: { item?: string | null }[]) => byId(ctx, 'erp_item', lines.map((line) => line.item), ['code', 'base_unit', 'decimals', 'tax_rate']);

/** What is to bill and what is open on these lines of orders, less what was billed and is open again. */
const addOrdered = async (ctx: Ctx, lines: OrderLine[], orders: Map<string, Pick<AppRecord<'erp_sales_order'>, 'id' | 'customer' | 'currency' | 'status'>>, owes: Owes) => {
  const as = lines.map((line) => lastConfirmed(line));
  // Most lines are in the base unit of their item, which stays while an order names it. Then neither the item nor its units are needed.
  const inBaseUnit = (line: Pick<OrderLine, 'unit' | 'base_unit'>) => !line.unit || line.unit === line.base_unit;
  const others = as.filter((line) => !inBaseUnit(line));
  const items = await itemsOf(ctx, others);
  const units = await unitsOf(ctx, others.map((line) => line.item));
  const { groups, add } = inGroups();
  const above = new Map<string, number>();
  const orderOf = new Map(lines.map((line) => [line.id, orders.get(line.sales_order)!]));
  for (const line of as) {
    const { id: order, customer, currency, status } = orderOf.get(line.id)!;
    const of = (count: number | null | undefined) => whole(count ?? 0);
    // What is open stays so on an order that was reopened. It counts again when the order is confirmed again.
    const parts = { to_bill: of(line.to_bill_quantity), open: status === 'confirmed' ? of(line.open_quantity) : 0 };
    if (line.price != null && line.holds != null) for (const [part, count] of Object.entries(parts)) {
      if (count <= 0) continue;
      // What *Bill* asks for this much of the line.
      const said = inBaseUnit(line) ? { quantity: fromWhole(count), base_units_per_unit: 1 } : inUnitOf(line, count, items.get(line.item)!, units, line.holds);
      add(`${order} ${part}`, customer, currency!, line.tax_rate, amountOnBill({ quantity: said.quantity, price: priceInUnit(Number(line.price), line.holds, said.base_units_per_unit), discount: line.discount }, currency!));
    }
    // Where nothing is open, no replacement is counted twice, and what is owed is owed until it is credited.
    const more = Math.min(of(line.billed_quantity) - of(line.delivered_quantity) + of(line.returned_quantity), of(line.open_quantity));
    if (status === 'confirmed' && more > 0) above.set(line.id, more);
  }
  for (const [line, amount] of await billedAbove(ctx, above)) owes(orderOf.get(line)!.customer, orderOf.get(line)!.currency!, [-amount]);
  await addGroups(ctx, groups.values(), owes);
};

/** What is to bill on these plain lines of movements. They have no price. Each gets the one that Bill would give it (rule 28), by the date of its movement. */
const addMoved = async (ctx: Ctx, lines: MovedLine[], company: string, owes: Owes) => {
  const parties = await byId(ctx, 'erp_customer', lines.map((line) => line.customer), ['currency', 'tax_rate']);
  const movements = await byId(ctx, 'erp_stock_movement', lines.map((line) => line.stock_movement), ['movement_date']);
  const items = await itemsOf(ctx, lines);
  const units = await unitsOf(ctx, lines.filter(({ item, unit }) => unit && unit !== items.get(item!)!.base_unit).map(({ item }) => item!));
  const { groups, add } = inGroups();
  const priced = new Map<string, { customer: string; currency: string; date: string; lines: { line: MovedLine; quantity: number; asked: Parameters<typeof findPrices>[3][number] }[] }>();
  for (const line of lines) {
    const customer = line.customer!;
    const currency = parties.get(customer)!.currency || company;
    const date = dayText(movements.get(line.stock_movement)!.movement_date);
    const key = [customer, currency, date].join('|');
    if (!priced.has(key)) priced.set(key, { customer, currency, date, lines: [] });
    const item = items.get(line.item!)!;
    const { quantity, ...said } = inUnitOf(line, whole(line.to_bill_quantity ?? 0), item, units, line.base_units_per_unit);
    priced.get(key)!.lines.push({ line, quantity, asked: { item: item.id, base_unit: item.base_unit!, ...said } });
  }
  for (const { customer, currency, date, lines: some } of priced.values()) {
    const prices = await findPrices(ctx, 'erp_sales_order', { customer, currency, order_date: date }, some.map(({ asked }) => asked));
    some.forEach(({ line, quantity }, i) =>
      add(line.stock_movement, customer, currency, parties.get(customer)!.tax_rate || items.get(line.item!)!.tax_rate, amountOnBill({ quantity, price: prices[i] }, currency)));
  }
  await addGroups(ctx, groups.values(), owes);
};

/** What each of these customers counts with. */
export const exposureOf = async (ctx: Ctx, customers: string[], toBe?: OrderToBe): Promise<Map<string, Exposure>> => {
  const ofThem = { $in: customers };
  const company = await companyCurrency(ctx);
  // A bill takes from what is to bill and adds to what is owed. Whoever reads the one before it and the other after it counts both, or neither.
  const sums = await steady(ctx, 'sales', { receivable: { customer: ofThem } }, async () => {
    const found = new Map<string, Map<string, number>>(customers.map((customer) => [customer, new Map()]));
    const owes: Owes = (customer, currency, amounts) => {
      const own = found.get(customer)!;
      own.set(currency, sumOf([own.get(currency), ...amounts], currency));
    };
    await byDocument<OrderLine>(
      (after) => rowsOf(ctx, 'erp_sales_order_line').find({
        where: {
          customer: ofThem, $or: [{ open_quantity: { $gt: 0 } }, { to_bill_quantity: { $gt: 0 } }, { to_credit_quantity: { $gt: 0 } }], sales_order: { $gt: after, ...(toBe ? { $ne: toBe.order.id } : {}) },
        }, fields: ['id', ...ORDERED], orderBy: [{ field: 'sales_order', order: 'asc' }], limit: PAGE,
      }), 'sales_order',
      async (lines) => addOrdered(ctx, lines, await byId(ctx, 'erp_sales_order', lines.map((line) => line.sales_order), ['customer', 'currency', 'status']), owes),
    );
    if (toBe) await addOrdered(ctx, toBe.lines, new Map([[toBe.order.id, { ...toBe.order, status: 'confirmed' }]]), owes);
    await byDocument<MovedLine>(
      (after) => rowsOf(ctx, 'erp_stock_movement_line').find({
        where: { customer: ofThem, to_bill_quantity: { $gt: 0 }, stock_movement: { $gt: after } }, fields: ['id', ...MOVED], orderBy: [{ field: 'stock_movement', order: 'asc' }], limit: PAGE,
      }), 'stock_movement',
      (lines) => addMoved(ctx, lines, company, owes),
    );
    for (const { customer, currency, amount } of await rowsOf(ctx, 'erp_receivable').aggregate({
      where: { customer: ofThem, open_amount: { $ne: 0 } }, groupBy: ['customer', 'currency'], aggregations: [{ function: 'sum', field: 'open_amount', alias: 'amount' }],
    }) as { customer: string; currency: string; amount: number }[]) owes(customer, currency, [Number(amount)]);
    return found;
  });
  return new Map([...sums].map(([customer, own]) => [
    customer, [...own].map(([currency, amount]) => ({ currency, amount })).filter(({ amount }) => amount !== 0).sort((a, b) => compare(a.currency, b.currency)),
  ]));
};

/** The same in the currency of the company: each sum is converted once, at the rate in force on the day, and rounded. `missing` is the first currency that has none. */
export const inCompany = async (ctx: Ctx, exposures: Exposure[], company: string, date: string): Promise<{ owed: number; missing?: string }[]> => {
  const rates = await ratesOn(ctx, company, exposures.flat().map(({ currency }) => currency), date);
  return exposures.map((sums) => ({
    owed: sumOf(sums.map(({ currency, amount }) => (rates.has(currency) ? inCompanyCurrency(amount, currency, rates.get(currency)!, company) : 0)), company),
    missing: sums.find(({ currency }) => !rates.has(currency))?.currency,
  }));
};
