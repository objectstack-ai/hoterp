import type { AppRecord } from '@objectstack/spec/data';
import { counted, fromCoins, inCoins, scaled, taxOfLines } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { rateOn, type Organization } from '../exchange-rates.js';
import { grouped, inParts, moment, rowsBy, sortedBy, textOf } from './reading.js';
import type { OrderCost } from './receipt-costs.js';

/**
 * What the lines of purchase orders are expected to cost: the rows of `erp_purchase_order_cost`, from which rule 74 of docs/stages/03/design.md takes the cost of what is not billed. ⛔ Whoever calls this holds
 * the orders: the status of an order is written first by whoever changes it, posts goods for it or values them.
 */
export type OrderLine = AppRecord<'erp_purchase_order_line'>;
type Order = AppRecord<'erp_purchase_order'>;
export const ORDER_FIELDS = ['order_number', 'currency', 'first_confirmed_at', 'organization_id'] as const;
export const LINE_FIELDS = ['purchase_order', 'line_number', 'amount', 'tax_rate', 'ordered_quantity', 'base_unit', 'delivered_quantity', 'work_order_operation'] as const;

/** With the moment of the Confirm. */
export type KeptCost = OrderCost & { at: number };
/** The rows of these order lines, by line, in the order in which they were confirmed. */
export const costsOfLines = async (ctx: Ctx, lines: Iterable<string>): Promise<Map<string, KeptCost[]>> => {
  const rows = await rowsBy(ctx, 'erp_purchase_order_cost', 'purchase_order_line', lines, ['purchase_order_line', 'valid_from', 'amount', 'currency', 'ordered_quantity', 'exchange_rate', 'confirmed_at']);
  const inOrder = sortedBy(rows, (row) => dayText(row.valid_from), (row) => moment(row.confirmed_at), (row) => row.id);
  return new Map([...grouped(inOrder, (row) => row.purchase_order_line)].map(([line, own]) => [
    line, own.map((row) => ({ from: dayText(row.valid_from), amount: row.amount, currency: row.currency!, ordered: row.ordered_quantity, rate: row.exchange_rate, at: moment(row.confirmed_at) })),
  ]));
};

/** What each of these lines costs, in the currency of the order: its amount and, where its tax rate counts as cost, its share of the tax of that rate. `lines` are all of the order. Null without a price. */
const amountsOf = (lines: OrderLine[], rates: Map<string, AppRecord<'erp_tax_rate'>>, currency: string) => {
  const inOrder = sortedBy(lines, (line) => Number(line.line_number));
  const amounts = inOrder.map((line) => ({ amount: inCoins(line.amount ?? 0, currency), tax_rate: line.tax_rate }));
  const taxes = taxOfLines(amounts, new Map([...rates].map(([id, rate]) => [id, rate.percentage])));
  return new Map(inOrder.map((line, i) => [
    line.id, line.amount == null ? null : fromCoins(amounts[i].amount + (line.tax_rate && rates.get(line.tax_rate)?.counts_as_cost ? taxes[i] : 0n), currency),
  ]));
};

interface Writing {
  order: Order;
  /** All lines of the order. */
  lines: OrderLine[];
  /** Those that get a row. */
  of: OrderLine[];
  day: string;
  rate: unknown;
  confirmed_at: string;
}
/** Writes a row for each of these lines whose newest one says something else, and for one for outside work each time: which of them was confirmed last says what it is expected to cost (rule 292 of docs/stages/05/design.md). Answers the lines that got one. */
const writeCosts = async (ctx: Ctx, orders: Writing[], company: string, there: Map<string, OrderCost[]>) => {
  const named = new Set(orders.flatMap(({ lines }) => lines.map((line) => line.tax_rate)).filter((rate) => rate != null));
  const rates = new Map((await rowsBy(ctx, 'erp_tax_rate', 'id', named, ['percentage', 'counts_as_cost'])).map((rate) => [rate.id, rate]));
  const rows = orders.flatMap(({ order, lines, of, day, rate, confirmed_at }) => {
    const currency = order.currency || company;
    const amounts = amountsOf(lines, rates, currency);
    return of.flatMap((line) => {
      const amount = amounts.get(line.id) ?? null;
      const newest = there.get(line.id)?.at(-1);
      const same = newest && newest.currency === currency && counted(newest.ordered) === counted(line.ordered_quantity) && scaled(newest.rate, 12) === scaled(rate, 12)
        && (amount === null ? newest.amount == null : newest.amount != null && inCoins(newest.amount, currency) === inCoins(amount, currency));
      if (same && !line.work_order_operation) return [];
      return [{ purchase_order_line: line.id, valid_from: day, amount, currency, ordered_quantity: Number(line.ordered_quantity), unit: line.base_unit!, exchange_rate: Number(rate), confirmed_at }];
    });
  });
  for (const some of inParts(rows, 100)) await ctx.api.object('erp_purchase_order_cost').insert(some);
  return rows.map((row) => row.purchase_order_line);
};

/** Confirm keeps the cost of an order and its exchange rate, dated today. Refused while there is no rate for that day. Answers the lines whose cost it changed. */
export const keepConfirmedCosts = async (ctx: Ctx, order: Order, lines: OrderLine[], company: string, today: string) => {
  const currency = order.currency || company;
  const rate = currency === company ? 1 : await rateOn(ctx, currency, today, order.organization_id);
  if (rate == null) throw { code: 'EXCHANGE_RATE_MISSING', params: { currency, date: today } };
  return writeCosts(ctx, [{ order, lines, of: lines, day: today, rate, confirmed_at: new Date().toISOString() }], company, await costsOfLines(ctx, lines.map((line) => line.id)));
};

/** What these lines cost, and their first costs of those that have none yet and for which goods `came`. */
export const costsWithFirst = async (ctx: Ctx, lines: string[], came: (line: string) => unknown, company: string, organization: Organization) => {
  const costs = await costsOfLines(ctx, lines);
  const without = lines.filter((line) => !costs.has(line) && came(line));
  await keepFirstCosts(ctx, without, company, organization);
  return without.length ? new Map([...costs, ...(await costsOfLines(ctx, without))]) : costs;
};
/**
 * *Upgrading*: an order that was confirmed before costs were kept has no row. It gets one when goods for it are valued, with the price it has now and the rate of the day it was first confirmed, or else the
 * first rate after that day. Without any rate it stays without a cost until there is one.
 */
export const keepFirstCosts = async (ctx: Ctx, without: string[], company: string, organization: Organization) => {
  if (!without.length) return;
  const orderOf = await rowsBy(ctx, 'erp_purchase_order_line', 'id', without, ['purchase_order']);
  const orders = await rowsBy(ctx, 'erp_purchase_order', 'id', orderOf.map((line) => line.purchase_order), [...ORDER_FIELDS]);
  const lines = grouped(await rowsBy(ctx, 'erp_purchase_order_line', 'purchase_order', orders.map(({ id }) => id), [...LINE_FIELDS]), (line) => line.purchase_order);
  const writing: Writing[] = [];
  const known = new Map<string, unknown>();
  for (const order of sortedBy(orders, ({ id }) => id)) {
    const day = dayOf(ctx, order.first_confirmed_at ?? new Date());
    const currency = order.currency || company;
    const key = `${currency} ${day}`;
    if (!known.has(key)) known.set(key, currency === company ? 1 : await rateOn(ctx, currency, day, organization, true));
    const own = lines.get(order.id)!;
    if (known.get(key) != null) writing.push({ order, lines: own, of: own.filter(({ id }) => without.includes(id)), day, rate: known.get(key), confirmed_at: textOf(order.first_confirmed_at ?? undefined) });
  }
  await writeCosts(ctx, writing, company, new Map());
};
