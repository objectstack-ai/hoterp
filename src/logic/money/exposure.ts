import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { findPrices } from '../orders/pricing.js';
import { whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { amountOnBill, inCompanyCurrency, priceInUnit, sumOf, taxOn } from './amounts.js';
import { companyCurrency, ratesOn } from './currency.js';
import { amountOfOrdered, asBilled, lastConfirmed, unitsHold } from './goods-lines.js';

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

/** Goods that are to bill or to be delivered yet, or that are on a bill and not with the customer. A group is taxed as one bill: an order, or the plain lines of a customer in a currency. */
interface Group {
  customer: string;
  currency: string;
  /** The amounts by tax rate. */
  taxed: Map<string | null, number[]>;
}

/** How much of the lines of confirmed orders is on bills and not with the customer, with what the bills asked for it. The newest bill first: *Credit* gives it back so (rule 58). */
const billedAbove = async (ctx: Ctx, above: Map<string, number>, currencyOf: (orderLine: string) => string) => {
  const amounts = new Map<string, number>();
  if (!above.size) return amounts;
  const lines: AppRecord<'erp_sales_bill_line'>[] = [];
  for (const some of inChunks([...above.keys()], 100)) lines.push(...(await allOf(ctx, 'erp_sales_bill_line', { order_line: { $in: some } })));
  const bills = await byId(ctx, 'erp_sales_bill', lines.map((line) => line.sales_bill), ['status', 'kind', 'bill_number']);
  const billOf = (line: AppRecord<'erp_sales_bill_line'>) => bills.get(line.sales_bill)!;
  const posted = lines.filter((line) => billOf(line).status === 'posted');
  const credited = new Map<string, number>();
  for (const { credited_line, base_quantity } of posted.filter((line) => billOf(line).kind === 'credit'))
    if (credited_line) credited.set(credited_line, (credited.get(credited_line) ?? 0) + whole(base_quantity ?? 0));
  const newest = posted.filter((line) => billOf(line).kind !== 'credit')
    .sort((a, b) => compare(billOf(b).bill_number!, billOf(a).bill_number!) || compare(b.line_number!, a.line_number!));
  for (const line of newest) {
    const orderLine = line.order_line!;
    const all = whole(line.base_quantity ?? 0);
    const count = Math.min(above.get(orderLine)!, all - (credited.get(line.id) ?? 0));
    if (count <= 0) continue;
    above.set(orderLine, above.get(orderLine)! - count);
    const currency = currencyOf(orderLine);
    // In the unit of the bill where that comes out exactly.
    const each = line.unit === line.base_unit ? 1 : Number(line.base_units_per_unit);
    const { quantity, holds } = asBilled({ ...line, item: line.item!, holds: each }, count, all, new Map([[line.item + '|' + line.unit, each]]));
    amounts.set(orderLine, sumOf([amounts.get(orderLine), amountOnBill({ quantity, price: priceInUnit(Number(line.price ?? 0), each, holds), discount: line.discount }, currency)], currency));
  }
  return amounts;
};

const read = async (ctx: Ctx, customers: string[], toBe?: OrderToBe) => {
  const ofThem = { $in: customers };
  const lines = await allOf(ctx, 'erp_sales_order_line', {
    customer: ofThem, $or: [{ open_quantity: { $gt: 0 } }, { to_bill_quantity: { $gt: 0 } }, { to_credit_quantity: { $gt: 0 } }], ...(toBe ? { sales_order: { $ne: toBe.order.id } } : {}),
  });
  const moved = await allOf(ctx, 'erp_stock_movement_line', { customer: ofThem, to_bill_quantity: { $gt: 0 } });
  const items = await byId(ctx, 'erp_item', moved.map((line) => line.item), ['tax_rate', 'base_unit']);
  // The line of a movement does not say the base unit.
  const plain = moved.map((line) => {
    const { base_unit, tax_rate } = items.get(line.item!)!;
    return { ...line, item: line.item!, base_unit, tax_rate, holds: line.unit === base_unit ? 1 : Number(line.base_units_per_unit) };
  });
  const receivables = await rowsOf(ctx, 'erp_receivable').aggregate({
    where: { customer: ofThem, open_amount: { $ne: 0 } }, groupBy: ['customer', 'currency'], aggregations: [{ function: 'sum', field: 'open_amount', alias: 'amount' }],
  }) as { customer: string; currency: string; amount: number }[];
  return { lines, plain, receivables };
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
  const { lines, plain, receivables } = found;

  const orders = new Map<string, Pick<AppRecord<'erp_sales_order'>, 'id' | 'customer' | 'currency' | 'status'>>(await byId(ctx, 'erp_sales_order', lines.map((line) => line.sales_order), ['customer', 'currency', 'status']));
  if (toBe) orders.set(toBe.order.id, { ...toBe.order, status: 'confirmed' });
  const ordered = [...lines, ...(toBe ? toBe.lines : [])];
  const company = await companyCurrency(ctx);
  const parties = await byId(ctx, 'erp_customer', customers, ['currency', 'tax_rate']);
  const movements = await byId(ctx, 'erp_stock_movement', plain.map((line) => line.stock_movement), ['movement_date']);
  const units = await unitsHold(ctx, [...ordered.map(lastConfirmed), ...plain]);

  const groups = new Map<string, Group>();
  const add = (key: string, customer: string, currency: string, tax_rate: string | null | undefined, amount: number | null) => {
    if (amount == null) return;
    if (!groups.has(key)) groups.set(key, { customer, currency, taxed: new Map() });
    const { taxed } = groups.get(key)!;
    taxed.set(tax_rate || null, [...(taxed.get(tax_rate || null) ?? []), amount]);
  };

  const above = new Map<string, number>();
  for (const line of ordered) {
    const { id: order, customer, currency, status } = orders.get(line.sales_order)!;
    const of = (count: number | null | undefined) => whole(count ?? 0);
    // What is open stays so on an order that was reopened. It counts again when the order is confirmed again.
    const count = of(line.to_bill_quantity) + (status === 'confirmed' ? of(line.open_quantity) : 0);
    const as = lastConfirmed(line);
    if (count > 0) add(order, customer, currency!, as.tax_rate, amountOfOrdered(as, count, of(line.ordered_quantity), units, currency));
    const more = of(line.billed_quantity) - of(line.delivered_quantity) + of(line.returned_quantity);
    if (status === 'confirmed' && more > 0) above.set(line.id, more);
  }
  const byLine = new Map(ordered.map((line) => [line.id, line]));
  const orderOf = (line: string) => orders.get(byLine.get(line)!.sales_order)!;
  for (const [line, amount] of await billedAbove(ctx, above, (id) => orderOf(id).currency!)) {
    const { id, customer, currency } = orderOf(line);
    add(id, customer, currency!, lastConfirmed(byLine.get(line)!).tax_rate, -amount);
  }

  // A plain line has no price. It gets the one that Bill would give it (rule 28), by the date of its movement.
  const priced = new Map<string, { customer: string; currency: string; date: string; lines: { line: (typeof plain)[number]; unit: string; quantity: number; holds: number }[] }>();
  for (const line of plain) {
    const customer = line.customer!;
    const currency = parties.get(customer)!.currency || company;
    const date = dayText(movements.get(line.stock_movement)!.movement_date);
    const key = [customer, currency, date].join('|');
    if (!priced.has(key)) priced.set(key, { customer, currency, date, lines: [] });
    const said = asBilled(line, whole(line.to_bill_quantity ?? 0), whole(line.base_quantity ?? 0), units);
    priced.get(key)!.lines.push({ line, ...said, unit: said.unit! });
  }
  for (const { customer, currency, date, lines: some } of priced.values()) {
    const prices = await findPrices(ctx, 'erp_sales_order', { customer, currency, order_date: date }, some.map(({ line, unit, holds }) => ({ item: line.item, unit, base_unit: line.base_unit, base_units_per_unit: holds })));
    some.forEach(({ line, quantity }, i) =>
      add([customer, currency].join('|'), customer, currency, parties.get(customer)!.tax_rate || line.tax_rate, amountOnBill({ quantity, price: prices[i] }, currency)));
  }

  const percentages = await byId(ctx, 'erp_tax_rate', [...groups.values()].flatMap(({ taxed }) => [...taxed.keys()]), ['percentage']);
  const sums = new Map<string, Map<string, number>>(customers.map((customer) => [customer, new Map()]));
  const count = (customer: string, currency: string, amounts: number[]) => {
    const own = sums.get(customer)!;
    own.set(currency, sumOf([own.get(currency), ...amounts], currency));
  };
  for (const { customer, currency, amount } of receivables) count(customer, currency, [Number(amount)]);
  for (const { customer, currency, taxed } of groups.values())
    for (const [tax_rate, amounts] of taxed) {
      const sum = sumOf(amounts, currency);
      count(customer, currency, [sum, tax_rate ? taxOn(sum, Number(percentages.get(tax_rate)!.percentage), currency) : 0]);
    }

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
