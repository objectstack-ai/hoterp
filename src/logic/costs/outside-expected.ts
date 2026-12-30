import type { AppRecord } from '@objectstack/spec/data';
import { counted, divided, inCoins, scaled } from '../amounts.js';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayOf, dayText } from '../days.js';
import { rateOn, type Organization } from '../exchange-rates.js';
import { costsOfLines } from './order-costs.js';
import { grouped, rowsBy, sortedBy } from './reading.js';
import { expectedFor } from './receipt-costs.js';

/** What outside work costs a work order, for order-figures.ts: rule 292 of docs/stages/05/design.md. It only reads. */
type Operation = Pick<AppRecord<'erp_work_order_operation'>, 'id' | 'work_order' | 'service' | 'supplier'>;
type Order = Pick<AppRecord<'erp_work_order'>, 'id' | 'to_make_quantity' | 'outside_revision'>;
type Force = { currency: string };

export interface OutsideOfOrder {
  /** What the pieces cost that came back, by the day from which it counts. */
  rows: { day: string; amount: bigint }[];
  /** Some of them have no cost, because their purchase order has no price and no bill came. */
  without_price: boolean;
}
const NONE: OutsideOfOrder = { rows: [], without_price: false };

/** What these orders have cost so far. */
export const outsideOf = async (ctx: Ctx, orders: string[], { currency }: Force): Promise<(order: string) => OutsideOfOrder> => {
  const operations = new Map((await rowsBy(ctx, 'erp_work_order_operation', 'work_order', orders, ['work_order'])).map(({ id, work_order }) => [id, work_order]));
  // Not only operations that a supplier does now: one can be done in the house since.
  const lines = await rowsBy(ctx, 'erp_purchase_order_line', 'work_order_operation', operations.keys(), ['work_order_operation'], { to_bill_quantity: { $gt: 0 } });
  const costs = await costsOfLines(ctx, lines.map(({ id }) => id));
  const without = new Set(lines.filter(({ id }) => costs.get(id)?.at(-1)?.amount == null).map((line) => operations.get(line.work_order_operation!)!));
  const rows = grouped(await rowsBy(ctx, 'erp_outside_cost', 'work_order', orders, ['work_order', 'value_date', 'amount']), (row) => row.work_order);
  return (order) => (rows.has(order) || without.has(order) ? { rows: (rows.get(order) ?? []).map((row) => ({ day: dayText(row.value_date), amount: inCoins(row.amount, currency) })), without_price: without.has(order) } : NONE);
};

/** For each outside operation of these orders the line of a purchase order for it that was confirmed last, whether it is still open or not, with the cost it had. */
const confirmedLast = async (ctx: Ctx, operations: Operation[]) => {
  const lines = await rowsBy(ctx, 'erp_purchase_order_line', 'work_order_operation', operations.map(({ id }) => id), ['work_order_operation', 'purchase_order'], { confirmed: true, ordered_quantity: { $gt: 0 } });
  const cancelled = new Set((await rowsBy(ctx, 'erp_purchase_order', 'id', lines.map((line) => line.purchase_order), [], { status: 'cancelled' })).map(({ id }) => id));
  const counting = lines.filter((line) => !cancelled.has(line.purchase_order));
  const costs = await costsOfLines(ctx, counting.map(({ id }) => id));
  const priced = counting.flatMap(({ id, work_order_operation }) => (costs.has(id) ? [{ id, operation: work_order_operation!, cost: costs.get(id)!.at(-1)! }] : []));
  return new Map(sortedBy(priced, ({ cost }) => cost.at, ({ id }) => id).map(({ operation, cost }) => [operation, cost]));
};

/** What the outside work of these orders is expected to cost, for all pieces that each has to make. What nobody has a price for counts as zero, and is `missing`. */
export const expectedOutside = async (ctx: Ctx, orders: Order[], { currency }: Force, organization: Organization) => {
  const found = new Map(orders.map(({ id }) => [id, { amount: 0n, missing: false }]));
  const operations: Operation[] = await rowsBy(ctx, 'erp_work_order_operation', 'work_order', orders.map(({ id }) => id), ['work_order', 'service', 'supplier'], { service: { $ne: null } });
  if (!operations.length) return found;
  const costs = await confirmedLast(ctx, operations);
  const pieces = new Map(orders.map(({ id, to_make_quantity }) => [id, counted(to_make_quantity ?? 0)]));
  const without: Operation[] = [];
  const add = ({ work_order }: Operation, amount: bigint | null) => {
    const order = found.get(work_order)!;
    if (amount === null) order.missing = true;
    else order.amount += amount;
  };
  for (const operation of operations) {
    const amount = expectedFor(costs.get(operation.id), pieces.get(operation.work_order)!, currency);
    if (amount === null) without.push(operation);
    else add(operation, amount);
  }
  if (!without.length) return found;

  // Rule 28: what the supplier asks for it, for the unit in which outside work is ordered.
  const units = new Map((await rowsBy(ctx, 'erp_item', 'id', without.map(({ service }) => service!), ['base_unit'])).map((item) => [item.id, item.base_unit]));
  const prices = new Map((await rowsBy(ctx, 'erp_supplier_item', 'item', units.keys(), ['item', 'supplier', 'unit', 'price', 'currency'], { price: { $ne: null } }))
    .filter(({ item, unit }) => unit === units.get(item)).map((price) => [`${price.item} ${price.supplier}`, price]));
  const today = dayOf(ctx, new Date());
  const rates = new Map<string, unknown>([[currency, 1]]);
  for (const operation of without) {
    const price = prices.get(`${operation.service} ${operation.supplier}`);
    const theirs = price?.currency ?? currency;
    if (!rates.has(theirs)) rates.set(theirs, await rateOn(ctx, theirs, today, organization));
    const rate = rates.get(theirs);
    add(operation, price?.price == null || rate == null ? null
      : divided(pieces.get(operation.work_order)! * counted(price.price) * 10n ** BigInt(decimalsOf(currency) + 12), 10n ** 10n * scaled(rate, 12)));
  }
  return found;
};

/**
 * *Upgrading*: the purchase orders for outside work of these work orders that a version before this one has confirmed or received. Their lines say nothing about their cost, or pieces came for them and nothing says what those
 * cost: a version in between kept the first and not the second.
 */
export const outsideWithoutCost = async (ctx: Ctx, orders: string[]) => {
  const operations = await rowsBy(ctx, 'erp_work_order_operation', 'work_order', orders, []);
  const lines = await rowsBy(ctx, 'erp_purchase_order_line', 'work_order_operation', operations.map(({ id }) => id), ['purchase_order'], { confirmed: true });
  const ids = lines.map(({ id }) => id);
  const known = new Set((await rowsBy(ctx, 'erp_purchase_order_cost', 'purchase_order_line', ids, ['purchase_order_line'])).map((cost) => cost.purchase_order_line));
  const came = await rowsBy(ctx, 'erp_purchase_receipt_line', 'order_line', ids, ['order_line'], { production_report: { $ne: null } });
  const worth = new Set((await rowsBy(ctx, 'erp_outside_cost', 'receipt_line', came.map(({ id }) => id), ['receipt_line'])).map((row) => row.receipt_line));
  const old = new Set(came.filter(({ id }) => !worth.has(id)).map(({ order_line }) => order_line));
  return [...new Set(lines.filter(({ id }) => !known.has(id) || old.has(id)).map((line) => line.purchase_order))].sort();
};
