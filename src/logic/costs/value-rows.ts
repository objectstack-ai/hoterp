import type { AppRecord } from '@objectstack/spec/data';
import { accountsClosedThrough, dayAfter } from '../accounts/closed.js';
import { counted, fromCoins, fromCounted, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { billedLines, daysOfBill, type BilledGoods } from './billed.js';
import { entriesAbout, type Goods, type OfEntries } from './cost-entries.js';
import { costsOfLines, keepFirstCosts } from './order-costs.js';
import { grouped, inParts, moment, rowsBy, sortedBy } from './reading.js';
import { addedTo, keeps, missing, worthForOrder, worthOfFound, worthOfPlain, type CameIn, type Written } from './receipt-costs.js';

/**
 * Brings the value rows of the kinds *price* and *added* of what came in to the state of rules 74 to 76 of docs/stages/03/design.md: it reads all documents about the goods, works out what they are worth on each
 * day from which something counts, and adds what is missing. So whoever calls it says only which goods, and not what changed: a receipt, a return, a reversal, Confirm, a supplier's bill and its credit, and a cost
 * entry do, and the costing job for goods that came in before there were value rows.
 *
 * ⛔ Whoever calls it is inside a transaction and holds the purchase orders, the movements or the counts of these goods, so that nobody else adds the same rows beside it.
 */

/** Who brings the rows and when, and the document that each comes from. `goods` is the order line, or the line of the movement or the count, that a row is about, and `came` the line with which the goods came in. */
export interface Source {
  posted_at: string;
  posted_by: string | null;
  of(goods: string, came: string): { object: 'erp_purchase_order' | 'erp_purchase_receipt' | 'erp_stock_movement' | 'erp_purchase_bill' | 'erp_cost_entry' | 'erp_conversion'; record: string; number: string; line?: { id?: string; line_number?: number | null } };
}
type LedgerRow = AppRecord<'erp_stock_ledger'>;
const LEDGER = ['item', 'unit', 'ledger_date', 'quantity', 'reason', 'source_line', 'source_line_number', 'source_document_number', 'posted_at', 'reverses'] as const;

/** The ledger rows of these lines, in the order in which they were posted. A line has one, a service none. */
const ledgerOf = async (ctx: Ctx, object: string, lines: string[]) =>
  sortedBy(await rowsBy(ctx, 'erp_stock_ledger', 'source_line', lines, [...LEDGER], { source_object: object }), (row) => moment(row.posted_at), (row) => row.source_document_number, (row) => Number(row.source_line_number));
const cameIn = (row: LedgerRow, reversed: string | undefined, entries?: OfEntries): CameIn => ({
  ledger: row.id, line: row.source_line, item: row.item, day: dayText(row.ledger_date), quantity: counted(row.quantity), reversed: reversed ?? null, returns: [], ...(entries ?? { set: [], added: [] }),
});
/** Every day from which something about these goods counts, but no bill. */
const daysOf = (goods: CameIn[]) =>
  goods.flatMap((some) => [some, ...some.returns, ...some.set, ...some.added].flatMap(({ day, reversed }) => [day, ...(reversed ? [reversed] : [])]));

/** The company's currency and the first day that is not closed for accounts. Null while no currency is chosen: then nothing has a cost. */
export const inForce = async (ctx: Ctx, organization: Organization) => {
  const currency = await companyCurrency(ctx, organization);
  if (!currency) return null;
  const closed = await accountsClosedThrough(ctx, organization);
  return { currency, open: closed ? dayAfter(closed) : '' };
};

type Kind = 'price' | 'added';
/** The rows of a kind that these ledger rows have already, by ledger row. */
const writtenOf = async (ctx: Ctx, kind: Kind, ledgers: string[], currency: string) => {
  const rows = await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', ledgers, ['stock_ledger', 'value_date', 'quantity', 'amount', 'expected'], { kind });
  return grouped(rows.map((row): Written => ({
    ledger: row.stock_ledger, day: dayText(row.value_date), expected: Boolean(row.expected), quantity: counted(row.quantity), amount: inCoins(row.amount, currency),
  })), (row) => row.ledger);
};
const add = async (ctx: Ctx, kind: Kind, rows: (Written & { goods: string })[], ledger: Map<string, LedgerRow>, source: Source, currency: string) => {
  const { posted_at, posted_by } = source;
  for (const some of inParts(rows, 100))
    await ctx.api.object('erp_value_ledger').insert(some.map(({ goods, day, expected, quantity, amount, ledger: id }) => {
      const { item, unit, ledger_date, source_line } = ledger.get(id)!;
      const { object, record, number, line } = source.of(goods, source_line);
      return {
        value_date: day, item, stock_ledger: id, ledger_date: dayText(ledger_date), quantity: fromCounted(quantity), unit, amount: fromCoins(amount, currency), kind, expected,
        source_object: object, source_record: record, source_line: line?.id ?? null, source_line_number: line?.line_number ?? null, source_document_number: number, posted_by, posted_at,
      };
    }));
};

/**
 * Rule 76, for the same goods as the rows of the kind *price*. Each line of a cost entry says then whether what it was added to is still here: *Added to goods that are gone*. ⛔ On the line and not on the entry: whoever
 * reverses the entry holds that first and waits for the goods, which whoever sends them back holds here.
 */
const writeAdded = async (ctx: Ctx, goods: (CameIn & { goods: string })[], ledger: Map<string, LedgerRow>, source: Source, force: { currency: string; open: string }) => {
  const own = goods.filter(({ added }) => added.length);
  if (!own.length) return;
  const written = await writtenOf(ctx, 'added', own.map((some) => some.ledger), force.currency);
  await add(ctx, 'added', own.flatMap((some) => missing([some.ledger], daysOf([some]), force.open, written.get(some.ledger) ?? [], (day) => [addedTo(some, day)]).map((row) => ({ ...row, goods: some.goods }))), ledger, source, force.currency);
  for (const some of own)
    for (const { id, reversed, goods_gone } of some.added) {
      const gone = !reversed && keeps(some, '9999-12-31') === 0n;
      if (gone !== goods_gone) await ctx.api.object('erp_cost_entry_line').update({ id, goods_gone: gone });
    }
};

/** What came in for these lines of purchase orders, by the line of its receipt and in the order in which it was posted. */
export const receivedFor = async (ctx: Ctx, orderLines: string[], currency: string) => {
  const lines = await rowsBy(ctx, 'erp_purchase_receipt_line', 'order_line', orderLines, ['order_line', 'returned_line']);
  const byId = new Map(lines.map((line) => [line.id, line]));
  // The lines of a return and of a reversal name the order line too, so their rows are here as well.
  const rows = await ledgerOf(ctx, 'erp_purchase_receipt', [...byId.keys()]);
  const reversed = new Map(rows.filter((row) => row.reverses).map((row) => [row.reverses!, dayText(row.ledger_date)]));
  const own = rows.filter((row) => !row.reverses); // what it reverses knows its day
  const [came, returns] = [own.filter((row) => !byId.get(row.source_line)!.returned_line), own.filter((row) => byId.get(row.source_line)!.returned_line)];
  const entries = await entriesAbout(ctx, 'erp_purchase_receipt_line', came.map((row) => row.source_line), currency);
  const receipts = new Map(came.map((row) => [row.source_line, { ...cameIn(row, reversed.get(row.id), entries.get(row.source_line)), goods: byId.get(row.source_line)!.order_line! }]));
  for (const row of returns)
    receipts.get(byId.get(row.source_line)!.returned_line!)!.returns.push({ day: dayText(row.ledger_date), quantity: -counted(row.quantity), reversed: reversed.get(row.id) ?? null });
  return { receipts: [...receipts.values()], ledger: new Map(rows.map((row) => [row.id, row])) };
};
/** What these lines of movements or counts brought in. A transfer brings nothing in (rule 73), and what the reversal of an issue brings back is worth what it left with (rule 79). */
const broughtBy = async (ctx: Ctx, goods: Exclude<Goods, 'erp_purchase_receipt_line'>, lines: string[], currency: string, reversed = new Map<string, string>()) => {
  const rows = (await ledgerOf(ctx, goods.slice(0, -'_line'.length), lines)).filter((row) => Number(row.quantity) > 0 && row.reason !== 'transfer' && !row.reverses);
  const entries = await entriesAbout(ctx, goods, rows.map((row) => row.source_line), currency);
  return { came: rows.map((row) => ({ ...cameIn(row, reversed.get(row.source_line), entries.get(row.source_line)), goods: row.source_line })), ledger: new Map(rows.map((row) => [row.id, row])) };
};
/** By these lines of movements, the day on which the movement was reversed. */
const reversalsOf = async (ctx: Ctx, lines: { id: string; stock_movement: string }[]) => {
  const reversals = await rowsBy(ctx, 'erp_stock_movement', 'reverses', lines.map((line) => line.stock_movement), ['reverses', 'movement_date']);
  const days = new Map(reversals.map((movement) => [movement.reverses!, dayText(movement.movement_date)]));
  return new Map(lines.flatMap(({ id, stock_movement }) => (days.has(stock_movement) ? [[id, days.get(stock_movement)!] as const] : [])));
};
/** By these lines of conversions, the day on which the conversion was reversed. */
const conversionsReversed = async (ctx: Ctx, ids: string[]) => {
  const lines = await rowsBy(ctx, 'erp_conversion_line', 'id', ids, ['conversion']);
  const reversals = await rowsBy(ctx, 'erp_conversion', 'reverses', lines.map((line) => line.conversion), ['reverses', 'conversion_date']);
  const days = new Map(reversals.map((conversion) => [conversion.reverses!, dayText(conversion.conversion_date)]));
  return new Map(lines.flatMap(({ id, conversion }) => (days.has(conversion) ? [[id, days.get(conversion)!] as const] : [])));
};
/** For a cost entry: what came in with these lines, by line. */
export const cameWith = async (ctx: Ctx, goods: Goods, ids: string[], currency: string): Promise<Map<string, CameIn>> => {
  if (!ids.length) return new Map();
  if (goods === 'erp_purchase_receipt_line') {
    const { receipts } = await receivedFor(ctx, (await rowsBy(ctx, goods, 'id', ids, ['order_line'])).map((line) => line.order_line!), currency);
    return new Map(receipts.map((some) => [some.line, some]));
  }
  const reversed = goods === 'erp_conversion_line' ? await conversionsReversed(ctx, ids) : goods === 'erp_stock_movement_line' ? await reversalsOf(ctx, await rowsBy(ctx, goods, 'id', ids, ['stock_movement'])) : undefined;
  return new Map((await broughtBy(ctx, goods, ids, currency, reversed)).came.map((some) => [some.line, some]));
};
const daysOfBills = (bills: BilledGoods[]) => bills.flatMap(daysOfBill);

/** Rule 74, for everything that came in for these lines of purchase orders. */
export const valueOrderLines = async (ctx: Ctx, orderLines: string[], source: Source, organization: Organization) => {
  const force = orderLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const { receipts, ledger } = await receivedFor(ctx, orderLines, force.currency);
  if (!receipts.length) return;
  const goods = grouped(receipts, (some) => some.goods);
  let costs = await costsOfLines(ctx, goods.keys());
  const without = [...goods.keys()].filter((line) => !costs.has(line));
  if (without.length) {
    await keepFirstCosts(ctx, without, force.currency, organization);
    costs = new Map([...costs, ...(await costsOfLines(ctx, without))]);
  }
  const bills = await billedLines(ctx, 'order_line', goods.keys(), force.currency);
  const written = await writtenOf(ctx, 'price', receipts.map((some) => some.ledger), force.currency);
  const rows = [...goods].flatMap(([line, own]) => {
    const [cost, billed] = [costs.get(line) ?? [], bills.get(line) ?? []];
    const days = [...daysOf(own), ...cost.map(({ from }) => from), ...daysOfBills(billed)];
    // A Confirm or a bill before the goods came changes nothing for them.
    const first = own.reduce((earliest, { day }) => (day < earliest ? day : earliest), own[0].day);
    return missing(own.map((some) => some.ledger), days.filter((day) => day >= first), force.open, own.flatMap((some) => written.get(some.ledger) ?? []),
      (day) => worthForOrder(own, cost, billed, force.currency, day)).map((row) => ({ ...row, goods: line }));
  });
  await add(ctx, 'price', rows, ledger, source, force.currency);
  await writeAdded(ctx, receipts, ledger, source, force);
};

/** Rule 75, for these lines of movements that brought goods in without an order. ⛔ Not those of a reversal. */
export const valueMovementLines = async (ctx: Ctx, movementLines: string[], source: Source, organization: Organization) => {
  const force = movementLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const lines = new Map((await rowsBy(ctx, 'erp_stock_movement_line', 'id', movementLines, ['stock_movement', 'quantity', 'unit_cost'])).map((line) => [line.id, line]));
  const movements = new Map((await rowsBy(ctx, 'erp_stock_movement', 'id', [...lines.values()].map((line) => line.stock_movement), ['reason', 'supplier'])).map((movement) => [movement.id, movement]));
  const { came, ledger } = await broughtBy(ctx, 'erp_stock_movement_line', [...lines.keys()], force.currency, await reversalsOf(ctx, [...lines.values()]));
  const bills = await billedLines(ctx, 'movement_line', came.map((some) => some.line), force.currency);
  const written = await writtenOf(ctx, 'price', [...ledger.keys()], force.currency);
  await add(ctx, 'price', came.flatMap((some) => {
    const line = lines.get(some.line)!;
    const { reason, supplier } = movements.get(line.stock_movement)!;
    const billed = bills.get(some.line) ?? [];
    const days = [...daysOf([some]), ...daysOfBills(billed)].filter((day) => day >= some.day);
    return missing([some.ledger], days, force.open, written.get(some.ledger) ?? [], (day) => [
      worthOfPlain(some, { quantity: line.quantity, unit_cost: line.unit_cost, to_be_billed: reason === 'purchase' && Boolean(supplier) }, billed, force.currency, day),
    ]).map((row) => ({ ...row, goods: some.goods }));
  }), ledger, source, force.currency);
  await writeAdded(ctx, came, ledger, source, force);
};

/** Rule 75, for what these lines of counts found: only a cost entry gives it a cost. */
export const valueCountLines = async (ctx: Ctx, countLines: string[], source: Source, organization: Organization) => {
  const force = countLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const { came, ledger } = await broughtBy(ctx, 'erp_stock_count_line', countLines, force.currency);
  const written = await writtenOf(ctx, 'price', [...ledger.keys()], force.currency);
  await add(ctx, 'price', came.flatMap((some) => missing([some.ledger], daysOf([some]), force.open, written.get(some.ledger) ?? [], (day) => [worthOfFound(some, force.currency, day)]).map((row) => ({ ...row, goods: some.goods }))),
    ledger, source, force.currency);
};

/** Rule 368 of docs/stages/07/design.md, for these lines of conversions that brought goods in: only what was added to their cost. What they cost themselves is what went out, and the costing job writes that. */
export const valueConversionLines = async (ctx: Ctx, conversionLines: string[], source: Source, organization: Organization) => {
  const force = conversionLines.length ? await inForce(ctx, organization) : null;
  if (!force) return;
  const { came, ledger } = await broughtBy(ctx, 'erp_conversion_line', conversionLines, force.currency, await conversionsReversed(ctx, conversionLines));
  await writeAdded(ctx, came, ledger, source, force);
};

/** What day it is where the company is. */
export const todayOf = (ctx: Ctx) => dayOf(ctx, new Date());
