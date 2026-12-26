import type { AppRecord } from '@objectstack/spec/data';
import { divided, fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { findPrices } from '../orders/pricing.js';
import { whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { amountOnBill, priceInUnit, sumOf, taxOf, type Taxed } from './amounts.js';
import { inUnitOf } from './billing.js';
import { companyCurrency, inCompanyCurrency, ratesOn } from './currency.js';
import { lastConfirmed } from './to-bill.js';

/**
 * What counts against the credit limit of a customer: rule 85 of docs/stages/03/design.md. For Confirm of a sales order, and for the list of customers with a limit.
 *
 * Nothing is locked. Two orders of one customer that are confirmed in the same instant do not see each other, and both may be within the limit: the design accepts that, and nothing else.
 */
type OrderLine = AppRecord<'erp_sales_order_line'>;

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
  for (const some of inChunks([...above.keys()], 100)) naming.push(...(await allOf(ctx, 'erp_sales_bill_line', { order_line: { $in: some } })));
  const bills = await byId(ctx, 'erp_sales_bill', naming.map((line) => line.sales_bill), ['status', 'kind', 'bill_number', 'currency']);
  const posted = naming.filter((line) => bills.get(line.sales_bill)!.status === 'posted');
  const isCredit = (line: BillLine) => bills.get(line.sales_bill)!.kind === 'credit';
  const billed = posted.filter((line) => !isCredit(line));

  // The tax of a line is its share of the tax on its bill, so that takes all lines of the bill.
  const taxes = new Map<string, number>();
  for (const some of inChunks([...new Set(billed.map((line) => line.sales_bill))], 100)) {
    const lines = await allOf(ctx, 'erp_sales_bill_line', { sales_bill: { $in: some } }, ['sales_bill', 'line_number', 'amount', 'tax_rate']);
    const rows = await allOf(ctx, 'erp_sales_bill_tax', { sales_bill: { $in: some } }, ['sales_bill', 'tax_rate', 'percentage']);
    for (const bill of some) {
      const own = lines.filter((line) => line.sales_bill === bill).sort((a, b) => a.line_number! - b.line_number!);
      const percentages = new Map(rows.filter((row) => row.sales_bill === bill).map((row) => [row.tax_rate, Number(row.percentage)]));
      taxOf(own, percentages, bills.get(bill)!.currency!).ofLines.forEach((tax, i) => taxes.set(own[i].id, tax));
    }
  }
  billed.sort((a, b) => compare(bills.get(b.sales_bill)!.bill_number!, bills.get(a.sales_bill)!.bill_number!) || b.line_number! - a.line_number!);
  for (const line of billed) {
    const orderLine = line.order_line!;
    const currency = bills.get(line.sales_bill)!.currency!;
    const left = { amount: coins(line.amount, currency), tax: coins(taxes.get(line.id), currency), quantity: count(line) };
    for (const credit of posted.filter((one) => isCredit(one) && one.credited_line === line.id)) {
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

const read = async (ctx: Ctx, customers: string[], toBe?: OrderToBe) => {
  const ofThem = { $in: customers };
  const lines = await allOf(ctx, 'erp_sales_order_line', {
    customer: ofThem, $or: [{ open_quantity: { $gt: 0 } }, { to_bill_quantity: { $gt: 0 } }, { to_credit_quantity: { $gt: 0 } }], ...(toBe ? { sales_order: { $ne: toBe.order.id } } : {}),
  });
  const moved = await allOf(ctx, 'erp_stock_movement_line', { customer: ofThem, to_bill_quantity: { $gt: 0 } });
  const receivables = await rowsOf(ctx, 'erp_receivable').aggregate({
    where: { customer: ofThem, open_amount: { $ne: 0 } }, groupBy: ['customer', 'currency'], aggregations: [{ function: 'sum', field: 'open_amount', alias: 'amount' }],
  }) as { customer: string; currency: string; amount: number }[];
  return { lines, moved, receivables };
};

/** What each of these customers counts with. */
export const exposureOf = async (ctx: Ctx, customers: string[], toBe?: OrderToBe): Promise<Map<string, Exposure>> => {
  // A bill takes from what is to bill and adds to what is owed. Whoever reads the one before it and the other after it counts both, or neither. So all is read again when something was posted meanwhile.
  const posted = () => rowsOf(ctx, 'erp_receivable_entry').count({ where: { receivable: { customer: { $in: customers } } } });
  let before = await posted();
  let found = await read(ctx, customers, toBe);
  for (let tries = 1; tries < 5; tries++) {
    const after = await posted();
    if (after === before) break;
    before = after;
    found = await read(ctx, customers, toBe);
  }
  const { lines, moved, receivables } = found;

  const orders = new Map<string, Pick<AppRecord<'erp_sales_order'>, 'id' | 'customer' | 'currency' | 'status'>>(await byId(ctx, 'erp_sales_order', lines.map((line) => line.sales_order), ['customer', 'currency', 'status']));
  if (toBe) orders.set(toBe.order.id, { ...toBe.order, status: 'confirmed' });
  const ordered = [...lines, ...(toBe ? toBe.lines : [])];
  const company = await companyCurrency(ctx);
  const parties = await byId(ctx, 'erp_customer', customers, ['currency', 'tax_rate']);
  const movements = await byId(ctx, 'erp_stock_movement', moved.map((line) => line.stock_movement), ['movement_date']);
  const items = await byId(ctx, 'erp_item', [...ordered, ...moved].map((line) => line.item));
  // Nothing is read when every line is in the base unit of its item.
  const units = await unitsOf(ctx, [...ordered.map((line) => lastConfirmed(line)), ...(moved as Row[])].filter(({ item, unit }) => unit && unit !== items.get(item)!.base_unit).map(({ item }) => item));

  const groups = new Map<string, Group>();
  const add = (key: string, customer: string, currency: string, tax_rate: string | null | undefined, amount: number | null) => {
    if (amount == null) return;
    if (!groups.has(key)) groups.set(key, { customer, currency, amounts: [] });
    groups.get(key)!.amounts.push({ amount, tax_rate });
  };

  const above = new Map<string, number>();
  for (const line of ordered) {
    const { id: order, customer, currency, status } = orders.get(line.sales_order)!;
    const of = (count: number | null | undefined) => whole(count ?? 0);
    // What is open stays so on an order that was reopened. It counts again when the order is confirmed again.
    const parts = { to_bill: of(line.to_bill_quantity), open: status === 'confirmed' ? of(line.open_quantity) : 0 };
    const as = lastConfirmed(line);
    if (as.price != null && as.holds != null) for (const [part, count] of Object.entries(parts)) {
      if (count <= 0) continue;
      // What *Bill* asks for this much of the line.
      const said = inUnitOf(as, count, items.get(line.item)!, units, as.holds);
      add(`${order} ${part}`, customer, currency!, as.tax_rate, amountOnBill({ quantity: said.quantity, price: priceInUnit(Number(as.price), as.holds, said.base_units_per_unit), discount: as.discount }, currency!));
    }
    // Where nothing is open, no replacement is counted twice, and what is owed is owed until it is credited.
    const more = Math.min(of(line.billed_quantity) - of(line.delivered_quantity) + of(line.returned_quantity), of(line.open_quantity));
    if (status === 'confirmed' && more > 0) above.set(line.id, more);
  }
  const byLine = new Map(ordered.map((line) => [line.id, line]));
  const orderOf = (line: string) => orders.get(byLine.get(line)!.sales_order)!;

  // A plain line has no price. It gets the one that Bill would give it (rule 28), by the date of its movement.
  const priced = new Map<string, { customer: string; currency: string; date: string; lines: { line: (typeof moved)[number]; quantity: number; asked: Parameters<typeof findPrices>[3][number] }[] }>();
  for (const line of moved) {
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

  const rates = await byId(ctx, 'erp_tax_rate', [...groups.values()].flatMap(({ amounts }) => amounts.map(({ tax_rate }) => tax_rate)), ['percentage']);
  const percentages = new Map([...rates].map(([id, { percentage }]) => [id, Number(percentage)]));
  const sums = new Map<string, Map<string, number>>(customers.map((customer) => [customer, new Map()]));
  const owes = (customer: string, currency: string, amounts: number[]) => {
    const own = sums.get(customer)!;
    own.set(currency, sumOf([own.get(currency), ...amounts], currency));
  };
  for (const { customer, currency, amount } of receivables) owes(customer, currency, [Number(amount)]);
  for (const [line, amount] of await billedAbove(ctx, above)) owes(orderOf(line).customer, orderOf(line).currency!, [-amount]);
  for (const { customer, currency, amounts } of groups.values())
    owes(customer, currency, [...amounts.map(({ amount }) => amount ?? 0), ...taxOf(amounts, percentages, currency).rows.map(({ tax }) => tax)]);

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
