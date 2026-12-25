import type { AppRecord } from '@objectstack/spec/data';
import { counted, fromCoins, fromCounted, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { billedGoods } from './billed.js';
import { costsOfLines, keepFirstCosts } from './order-costs.js';
import { grouped, inParts, moment, rowsBy, sortedBy } from './reading.js';
import { missing, worthForOrder, worthOfPlain, type CameIn, type Written } from './receipt-costs.js';
import { setCosts } from './set-costs.js';

/**
 * Brings the value rows of what came in to the state of rules 74 and 75 of docs/stages/03/design.md: it reads all documents about the goods, works out what they are worth on each day from which something
 * counts, and adds what is missing. So whoever calls it says only which goods, and not what changed: a receipt, a return, a reversal and Confirm do, later a bill, a credit and a set cost, and the costing job for
 * goods that came in before there were value rows.
 *
 * ⛔ Whoever calls it is inside a transaction and holds the purchase orders, or the movements, of these goods, so that nobody else adds the same rows beside it.
 */

/** Who brings the rows and when, and the document that each comes from, by the order line or the line of the movement that it is about. */
export interface Source {
  posted_at: string;
  posted_by: string | null;
  of(goods: string): { object: 'erp_purchase_order' | 'erp_purchase_receipt' | 'erp_stock_movement'; record: string; number: string; line?: { id: string; line_number?: number | null } };
}
type LedgerRow = AppRecord<'erp_stock_ledger'>;
const LEDGER = ['item', 'unit', 'ledger_date', 'quantity', 'source_line', 'source_line_number', 'source_document_number', 'posted_at', 'reverses'] as const;

/** The ledger rows of these lines, in the order in which they were posted. A line has one, a service none. */
const ledgerOf = async (ctx: Ctx, object: string, lines: string[]) =>
  sortedBy(await rowsBy(ctx, 'erp_stock_ledger', 'source_line', lines, [...LEDGER], { source_object: object }), (row) => moment(row.posted_at), (row) => row.source_document_number, (row) => Number(row.source_line_number));
const cameIn = (row: LedgerRow, reversed: string | undefined): CameIn => ({
  ledger: row.id, line: row.source_line, day: dayText(row.ledger_date), quantity: counted(row.quantity), reversed: reversed ?? null, returns: [], set: [],
});
/** Every day from which something about these goods counts. */
const daysOf = (goods: CameIn[]) =>
  goods.flatMap((some) => [some, ...some.returns].flatMap(({ day, reversed }) => [day, ...(reversed ? [reversed] : [])]).concat(some.set.flatMap(({ days }) => days)));

/** The company's currency and the first day that is not closed for accounts. Null while no currency is chosen: then nothing has a cost. */
const inForce = async (ctx: Ctx, organization: Organization) => {
  const currency = await companyCurrency(ctx, organization);
  if (!currency) return null;
  const [closing] = await ctx.api.object('erp_accounts_closing').find({
    where: organization ? { organization_id: organization } : {}, orderBy: [{ field: 'created_at', order: 'desc' }], fields: ['closed_through'], limit: 1,
  });
  return { currency, open: closing ? dayAfter(dayText(closing.closed_through)) : '' };
};
const dayAfter = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The rows of the kind *price* that these ledger rows have already, by ledger row. */
const writtenOf = async (ctx: Ctx, ledgers: string[], currency: string) => {
  const rows = await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', ledgers, ['stock_ledger', 'value_date', 'quantity', 'amount', 'expected'], { kind: 'price' });
  return grouped(rows.map((row): Written => ({
    ledger: row.stock_ledger, day: dayText(row.value_date), expected: Boolean(row.expected), quantity: counted(row.quantity), amount: inCoins(row.amount, currency),
  })), (row) => row.ledger);
};
const add = async (ctx: Ctx, rows: (Written & { goods: string })[], ledger: Map<string, LedgerRow>, source: Source, currency: string) => {
  const { posted_at, posted_by } = source;
  for (const some of inParts(rows, 100))
    await ctx.api.object('erp_value_ledger').insert(some.map(({ goods, day, expected, quantity, amount, ledger: id }) => {
      const { item, unit, ledger_date } = ledger.get(id)!;
      const { object, record, number, line } = source.of(goods);
      return {
        value_date: day, item, stock_ledger: id, ledger_date: dayText(ledger_date), quantity: fromCounted(quantity), unit, amount: fromCoins(amount, currency), kind: 'price' as const, expected,
        source_object: object, source_record: record, source_line: line?.id ?? null, source_line_number: line?.line_number ?? null, source_document_number: number, posted_by, posted_at,
      };
    }));
};

/** Rule 74, for everything that came in for these lines of purchase orders. */
export const valueOrderLines = async (ctx: Ctx, orderLines: string[], source: Source, organization: Organization) => {
  const force = orderLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const lines = await rowsBy(ctx, 'erp_purchase_receipt_line', 'order_line', orderLines, ['order_line', 'returned_line']);
  const byId = new Map(lines.map((line) => [line.id, line]));
  // The lines of a return and of a reversal name the order line too, so their rows are here as well.
  const rows = await ledgerOf(ctx, 'erp_purchase_receipt', [...byId.keys()]);
  const reversed = new Map(rows.filter((row) => row.reverses).map((row) => [row.reverses!, dayText(row.ledger_date)]));
  const [receipts, returns] = [new Map<string, CameIn>(), [] as LedgerRow[]];
  for (const row of rows) {
    if (row.reverses) continue; // what it reverses knows its day
    if (byId.get(row.source_line)!.returned_line) returns.push(row);
    else receipts.set(row.source_line, cameIn(row, reversed.get(row.id)));
  }
  for (const row of returns)
    receipts.get(byId.get(row.source_line)!.returned_line!)!.returns.push({ day: dayText(row.ledger_date), quantity: -counted(row.quantity), reversed: reversed.get(row.id) ?? null });
  const came = [...receipts.keys()];
  if (!came.length) return;
  const set = await setCosts(ctx, 'erp_purchase_receipt_line', came);
  for (const some of receipts.values()) some.set = set.get(some.line) ?? [];

  const goods = grouped([...receipts.values()], ({ line }) => byId.get(line)!.order_line!);
  let costs = await costsOfLines(ctx, goods.keys());
  const without = [...goods.keys()].filter((line) => !costs.has(line));
  if (without.length) {
    await keepFirstCosts(ctx, without, force.currency, organization);
    costs = new Map([...costs, ...(await costsOfLines(ctx, without))]);
  }
  const bills = await billedGoods(ctx, 'erp_purchase_order_line', [...goods.keys()]);
  const written = await writtenOf(ctx, [...receipts.values()].map(({ ledger }) => ledger), force.currency);
  const added = [...goods].flatMap(([line, own]) => {
    const [cost, billed] = [costs.get(line) ?? [], bills.get(line) ?? []];
    const days = [...daysOf(own), ...cost.map(({ from }) => from), ...billed.flatMap((bill) => bill.days)];
    // A Confirm before the goods came changes nothing for them.
    const first = own.reduce((earliest, { day }) => (day < earliest ? day : earliest), own[0].day);
    return missing(own.map(({ ledger }) => ledger), days.filter((day) => day >= first), force.open, own.flatMap(({ ledger }) => written.get(ledger) ?? []),
      (day) => worthForOrder(own, cost, billed, force.currency, day)).map((row) => ({ ...row, goods: line }));
  });
  await add(ctx, added, new Map(rows.map((row) => [row.id, row])), source, force.currency);
};

/** Rule 75, for these lines of movements that brought goods in without an order. ⛔ Not those of a reversal. */
export const valueMovementLines = async (ctx: Ctx, movementLines: string[], source: Source, organization: Organization) => {
  const force = movementLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const lines = await rowsBy(ctx, 'erp_stock_movement_line', 'id', movementLines, ['stock_movement', 'quantity', 'unit_cost']);
  const movements = await rowsBy(ctx, 'erp_stock_movement', 'id', lines.map((line) => line.stock_movement), ['reason', 'supplier']);
  const movementOf = new Map(movements.map((movement) => [movement.id, movement]));
  const rows = await ledgerOf(ctx, 'erp_stock_movement', lines.map(({ id }) => id));
  const reversals = await rowsBy(ctx, 'erp_stock_movement', 'reverses', movements.map(({ id }) => id), ['reverses', 'movement_date']);
  const reversed = new Map(reversals.map((movement) => [movement.reverses!, dayText(movement.movement_date)]));
  const [bills, set] = [await billedGoods(ctx, 'erp_stock_movement_line', lines.map(({ id }) => id)), await setCosts(ctx, 'erp_stock_movement_line', lines.map(({ id }) => id))];
  const written = await writtenOf(ctx, rows.map(({ id }) => id), force.currency);
  const byId = new Map(lines.map((line) => [line.id, line]));
  const added = rows.flatMap((row) => {
    const line = byId.get(row.source_line)!;
    const goods = { ...cameIn(row, reversed.get(line.stock_movement)), set: set.get(line.id) ?? [] };
    const { reason, supplier } = movementOf.get(line.stock_movement)!;
    const billed = bills.get(line.id) ?? [];
    return missing([goods.ledger], [...daysOf([goods]), ...billed.flatMap((bill) => bill.days)], force.open, written.get(goods.ledger) ?? [], (day) => [
      worthOfPlain(goods, { quantity: line.quantity, unit_cost: line.unit_cost, to_be_billed: reason === 'purchase' && Boolean(supplier) }, billed, force.currency, day),
    ]).map((some) => ({ ...some, goods: line.id }));
  });
  await add(ctx, added, new Map(rows.map((row) => [row.id, row])), source, force.currency);
};

/** What day it is where the company is. */
export const todayOf = (ctx: Ctx) => dayOf(ctx, new Date());
