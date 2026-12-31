import type { AppRecord } from '@objectstack/spec/data';
import { counted, fromCoins, fromCounted, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { billedLines, daysOfBill } from './billed.js';
import { costsOfLines, keepFirstCosts } from './order-costs.js';
import { grouped, inParts, moment, rowsBy, sortedBy } from './reading.js';
import { missing, worthForOrder, type CameIn, type Written } from './receipt-costs.js';
import { inForce, type Source } from './value-rows.js';

/**
 * What outside work costs: rule 291 of docs/stages/05/design.md. A receipt line for it is worth what rule 74 of docs/stages/03/design.md gives goods, and its rows are in `erp_outside_cost`, because nothing comes into stock.
 *
 * ⛔ Whoever calls it is inside a transaction and holds the purchase orders of these lines, so that nobody else adds the same rows beside it. The work orders are taken after them, by id.
 */
export type OutsideLine = Pick<AppRecord<'erp_purchase_order_line'>, 'id' | 'item' | 'base_unit' | 'work_order_operation' | 'scrapped_is_paid' | 'confirmed'>;
/** Those of these lines of purchase orders that are for outside work. */
export const outsideLinesOf = async (ctx: Ctx, ids: Iterable<string>): Promise<Map<string, OutsideLine>> =>
  new Map((await rowsBy(ctx, 'erp_purchase_order_line', 'id', ids, ['item', 'base_unit', 'work_order_operation', 'scrapped_is_paid', 'confirmed'], { work_order_operation: { $ne: null } })).map((line) => [line.id, line]));

/** Rule 213 of docs/stages/06-quality/design.md: how many good pieces of these reports a decision scrapped, with the day of it and that on which it was taken back. */
const scrappedSince = async (ctx: Ctx, reports: string[]) => {
  const holds = new Map((await rowsBy(ctx, 'erp_hold', 'source_record', reports, ['source_record'], { work_order: { $ne: null } })).map((hold) => [hold.id, hold.source_record!]));
  const decisions = await rowsBy(ctx, 'erp_hold_decision', 'hold', holds.keys(), ['hold', 'decided_on', 'quantity', 'taken_back', 'updated_at'], { decision: 'scrap', document_record: null });
  // Nobody writes a decision again once it is taken back.
  return grouped(decisions.map(({ hold, decided_on, quantity, taken_back, updated_at }) => (
    { report: holds.get(hold)!, day: dayText(decided_on), quantity: counted(quantity), reversed: taken_back ? dayOf(ctx, updated_at as string) : null })), ({ report }) => report);
};

/** The pieces that receipts brought for these lines, with what each added to *delivered*, in the order in which they were posted. `ledger` is the receipt line. */
export const receivedOutside = async (ctx: Ctx, lines: Map<string, OutsideLine>): Promise<(CameIn & { goods: string })[]> => {
  const received = await rowsBy(ctx, 'erp_purchase_receipt_line', 'order_line', lines.keys(), ['order_line', 'purchase_receipt', 'line_number', 'quantity', 'scrapped_quantity', 'production_report'], { returned_line: null });
  const receipts = new Map((await rowsBy(ctx, 'erp_purchase_receipt', 'id', received.map((line) => line.purchase_receipt), ['receipt_number', 'receipt_date', 'posted_at'], { status: { $in: ['posted', 'reversed'] }, reverses: null })).map((receipt) => [receipt.id, receipt]));
  const reversed = new Map((await rowsBy(ctx, 'erp_purchase_receipt', 'reverses', receipts.keys(), ['reverses', 'receipt_date'])).map((receipt) => [receipt.reverses!, dayText(receipt.receipt_date)]));
  const own = sortedBy(received.filter((line) => receipts.has(line.purchase_receipt)),
    (line) => moment(receipts.get(line.purchase_receipt)!.posted_at), (line) => receipts.get(line.purchase_receipt)!.receipt_number ?? '', (line) => Number(line.line_number));
  // Pieces that are paid also when they are scrapped stay on *delivered*, whenever somebody finds them bad.
  const paid = (order_line: string) => Boolean(lines.get(order_line)!.scrapped_is_paid);
  const since = await scrappedSince(ctx, own.flatMap((line) => (line.production_report && !paid(line.order_line!) ? [line.production_report] : [])));
  return own.map((line) => ({
    ledger: line.id, line: line.id, goods: line.order_line!, item: lines.get(line.order_line!)!.item!, day: dayText(receipts.get(line.purchase_receipt)!.receipt_date),
    // Outside work is always ordered in the base unit, and *base quantity* is not there yet while the receipt is posted.
    quantity: counted(line.quantity ?? 0) + (paid(line.order_line!) ? counted(line.scrapped_quantity ?? 0) : 0n),
    reversed: reversed.get(line.purchase_receipt) ?? null, returns: since.get(line.production_report ?? '') ?? [], set: [], added: [],
  }));
};

/** Takes these work orders, by id, so that the costing job works them out again. `confirmed`: what they are expected to cost can be another now (rule 292). */
export const wakeOrders = async (ctx: Ctx, ids: Iterable<string>, confirmed = false) => {
  const Orders = ctx.api.object('erp_work_order');
  for (const id of [...new Set(ids)].sort()) {
    const { outside_revision } = (await Orders.findOne({ where: { id }, fields: ['id', 'outside_revision'] }))!;
    await Orders.update({ id, outside_revision: (outside_revision ?? 0) + (confirmed ? 1 : 0) });
  }
};
export const ordersOfOperations = async (ctx: Ctx, operations: Iterable<string>) =>
  new Map((await rowsBy(ctx, 'erp_work_order_operation', 'id', operations, ['work_order'])).map(({ id, work_order }) => [id, work_order]));

const days = (goods: CameIn[]) => goods.flatMap((some) => [some, ...some.returns].flatMap(({ day, reversed }) => [day, ...(reversed ? [reversed] : [])]));

/** Rule 291, for everything that came in for these lines of purchase orders. It leaves out those that are not for outside work. `every`: a line of which nothing came yet gets its first cost too. */
export const valueOutsideLines = async (ctx: Ctx, orderLines: string[], source: Source, organization: Organization, every = false) => {
  const lines = await outsideLinesOf(ctx, orderLines);
  const force = lines.size ? await inForce(ctx, organization) : null;
  if (!force) return;
  const { currency } = force;
  const received = await receivedOutside(ctx, lines);
  const goods = grouped(received, (some) => some.goods);
  let costs = await costsOfLines(ctx, lines.keys());
  const without = [...lines.values()].filter(({ id, confirmed }) => !costs.has(id) && (every ? confirmed : goods.has(id))).map(({ id }) => id);
  if (without.length) {
    await keepFirstCosts(ctx, without, currency, organization);
    costs = new Map([...costs, ...(await costsOfLines(ctx, without))]);
  }
  if (!received.length) return;
  const bills = await billedLines(ctx, 'order_line', goods.keys(), currency);
  const written = grouped((await rowsBy(ctx, 'erp_outside_cost', 'receipt_line', received.map(({ ledger }) => ledger), ['receipt_line', 'value_date', 'quantity', 'amount', 'expected'])).map((row): Written => (
    { ledger: row.receipt_line, day: dayText(row.value_date), expected: Boolean(row.expected), quantity: counted(row.quantity), amount: inCoins(row.amount, currency) })), (row) => row.ledger);
  const rows = [...goods].flatMap(([line, own]) => {
    const [cost, billed] = [costs.get(line) ?? [], bills.get(line) ?? []];
    const first = own.map(({ day }) => day).sort()[0];
    const from = [...days(own), ...cost.map((some) => some.from), ...billed.flatMap(daysOfBill)].filter((day) => day >= first);
    return missing(own.map(({ ledger }) => ledger), from, force.open, own.flatMap(({ ledger }) => written.get(ledger) ?? []), (day) => worthForOrder(own, cost, billed, currency, day)).map((row) => ({ ...row, goods: line }));
  });
  if (!rows.length) return;
  const orders = await ordersOfOperations(ctx, new Set([...lines.values()].map((line) => line.work_order_operation!)));
  const numbers = new Map((await rowsBy(ctx, 'erp_work_order', 'id', orders.values(), ['order_number'])).map((order) => [order.id, order.order_number!]));
  await wakeOrders(ctx, rows.map((row) => orders.get(lines.get(row.goods)!.work_order_operation!)!));
  for (const some of inParts(rows, 100))
    await ctx.api.object('erp_outside_cost').insert(some.map((row) => {
      const { item, base_unit, work_order_operation } = lines.get(row.goods)!;
      const { object, record, number, line } = source.of(row.goods, row.ledger);
      const work_order = orders.get(work_order_operation!)!;
      return {
        value_date: row.day, item: item!, work_order, order_number: numbers.get(work_order)!, work_order_operation: work_order_operation!, receipt_line: row.ledger, quantity: fromCounted(row.quantity), unit: base_unit!,
        amount: fromCoins(row.amount, currency), expected: row.expected, source_object: object, source_record: record, source_line: line?.id ?? null, source_line_number: line?.line_number ?? null,
        source_document_number: number, posted_by: source.posted_by, posted_at: source.posted_at,
      };
    }));
};
