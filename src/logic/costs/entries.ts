import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { accountsClosedThrough, refuseClosedAccounts } from '../accounts/closed.js';
import { counted, fromCoins, inCoins, scaled, shared, sum } from '../amounts.js';
import { decimalsOf } from '../currencies.js';
import { mustSeeCosts, rowsOf, type Ctx } from '../context.js';
import { dayOf, dayText, later } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { refuseAll, type Finding } from '../refusals.js';
import { writeAlike } from '../write-each.js';
import { billedLines, leftOf } from './billed.js';
import { NAMES, type Goods } from './cost-entries.js';
import { entriesWith } from './entries-of-bills.js';
import { holdBehind } from './holding.js';
import { costsOfLines } from './order-costs.js';
import { inParts, inWords, rowsBy, sortedBy } from './reading.js';
import { costInForce, goneOn, keeps, type CameIn, type OrderCost } from './receipt-costs.js';
import { cameWith, valueConversionLines, valueCountLines, valueMovementLines, valueOrderLines, type Source } from './value-rows.js';

/**
 * Posting and reversing a cost entry: rules 75 and 76 of docs/stages/03/design.md, in the order of writes of *How it is posted*: the entry, the documents behind it, and once they are held everything is read again and
 * checked; then the shares, and the value rows. What the goods are worth is worked out in value-rows.ts: this only says which.
 */
type Entry = AppRecord<'erp_cost_entry'>;
type Line = AppRecord<'erp_cost_entry_line'>;
/** What a line names, with its document. */
interface Named {
  goods: Goods;
  id: string;
  /** The item of these goods, as they are now. */
  item: string | null;
  line: Line;
  document: AppRecord<any>;
  number: string;
  /** Of a receipt for an order. */
  order_line: string | null;
}
const DOCUMENTS = {
  erp_purchase_receipt_line: { object: 'erp_purchase_receipt', field: 'purchase_receipt', number: 'receipt_number' },
  erp_stock_movement_line: { object: 'erp_stock_movement', field: 'stock_movement', number: 'movement_number' },
  erp_stock_count_line: { object: 'erp_stock_count', field: 'stocktake', number: 'count_number' },
  erp_conversion_line: { object: 'erp_conversion', field: 'conversion', number: 'conversion_number' },
} as const;
const GOODS = Object.keys(NAMES) as Goods[];
const LATER = '9999-12-31';

const mayPost = (ctx: { user?: { systemPermissions?: string[] } | null }, kind: unknown) => {
  // Who may post one depends on its kind.
  if (!(ctx.user!.systemPermissions ?? []).includes(kind === 'set_cost' ? 'erp_set_costs' : 'erp_enter_money')) throw { code: 'NOT_ALLOWED' };
};
const linesOf = async (ctx: Ctx, entry: string) =>
  sortedBy(await rowsBy(ctx, 'erp_cost_entry_line', 'cost_entry', [entry], ['cost_entry', 'line_number', 'receipt_line', 'movement_line', 'count_line', 'conversion_line', 'item', 'unit_cost', 'share']), (line) => Number(line.line_number));

/** Reads what the lines name, and the documents of that. Those that name nothing are not among them. */
const namedBy = async (ctx: Ctx, lines: Line[]): Promise<Named[]> => {
  const named: Named[] = [];
  for (const goods of GOODS) {
    const { object, field, number } = DOCUMENTS[goods];
    const own = lines.filter((line) => line[NAMES[goods]]);
    if (!own.length) continue;
    const there = new Map((await rowsBy(ctx, goods, 'id', own.map((line) => line[NAMES[goods]]!), [field, 'item', ...(goods === 'erp_purchase_receipt_line' ? ['order_line'] : [])] as never[])).map((row: any) => [row.id, row]));
    const documents = new Map((await rowsBy(ctx, object, 'id', [...there.values()].map((row) => row[field]), [number, 'status'] as never[])).map((row: any) => [row.id, row]));
    named.push(...own.map((line) => {
      const row = there.get(line[NAMES[goods]]!)!;
      const document = documents.get(row[field])!;
      return { goods, id: row.id, item: row.item ?? null, line, document, number: document[number], order_line: row.order_line ?? null };
    }));
  }
  return named;
};
const holdNamed = async (ctx: Ctx, entry: Entry, named: Named[], bill?: string) => {
  const of = (goods: Goods) => named.filter((some) => some.goods === goods).map((some) => some.document.id);
  const orders = await rowsBy(ctx, 'erp_purchase_order_line', 'id', named.flatMap(({ order_line }) => (order_line ? [order_line] : [])), ['purchase_order']);
  await holdBehind(ctx, entry.entry_number!, {
    erp_purchase_bill: bill ? [bill] : [], erp_purchase_receipt: of('erp_purchase_receipt_line'), erp_stock_movement: of('erp_stock_movement_line'), erp_stock_count: of('erp_stock_count_line'), erp_conversion: [...of('erp_conversion_line'), ...(entry.conversion ? [entry.conversion] : [])],
    erp_purchase_order: orders.map((line) => line.purchase_order),
  });
};

/** Brings the value rows of the goods to where they belong. */
const valueNamed = async (ctx: Ctx, named: Named[], entry: { id: string; entry_number?: string | null; posted_at: string }, lines: Line[], organization: Organization) => {
  const byGoods = new Map(lines.map((line) => [GOODS.map((goods) => line[NAMES[goods]]).find(Boolean), line]));
  const source: Source = {
    posted_at: entry.posted_at, posted_by: (ctx as { user?: { id?: string } }).user?.id ?? null,
    of: (goods, came) => ({ object: 'erp_cost_entry', record: entry.id, number: entry.entry_number!, line: byGoods.get(came) ?? byGoods.get(goods) }),
  };
  const of = (goods: Goods) => named.filter((some) => some.goods === goods);
  await valueOrderLines(ctx, [...new Set(of('erp_purchase_receipt_line').map(({ order_line }) => order_line!))], source, organization);
  await valueMovementLines(ctx, of('erp_stock_movement_line').map(({ id }) => id), source, organization);
  await valueCountLines(ctx, of('erp_stock_count_line').map(({ id }) => id), source, organization);
  await valueConversionLines(ctx, of('erp_conversion_line').map(({ id }) => id), source, organization);
};

/** Takes the entry with the status that it must have, and answers it as it is then. */
const takeEntry = async (ctx: Ctx, id: string, from: 'draft' | 'posted', to: 'posted' | 'reversed') => {
  const taken = await ctx.api.object('erp_cost_entry').update({ status: to }, { multi: true, where: { id, status: from } });
  const entry = await ctx.api.object('erp_cost_entry').findOne({ where: { id } });
  if (!entry) throw { code: 'DOCUMENT_NOT_FOUND' };
  return { entry, taken: taken === 1 };
};
const refuseDate = async (ctx: Ctx, date: string, today: string, organization: Organization) => {
  if (date > today) throw { code: 'DATE_IN_FUTURE', params: { date, today } };
  await refuseClosedAccounts(ctx, date, organization);
};

/**
 * Whether there is a day on which a set cost can count: the line keeps something at the end of it, its accounts are not closed, and the order line has no price (rule 75). That changes only on the days that are looked at
 * here. ⛔ Not for what is billed: nothing is refused for that.
 */
const countsOnADay = (goods: CameIn, prices: OrderCost[], closed: string | null) => {
  const days = [...[goods, ...goods.returns].flatMap(({ day, reversed }) => [day, ...(reversed ? [reversed] : [])]), ...prices.map(({ from }) => from), ...(closed ? [later(closed, 1)] : [])];
  return days.some((day) => (!closed || day > closed) && keeps(goods, day) > 0n && costInForce(prices, day)?.amount == null);
};

/** What is wrong with the goods of an entry, line by line. `came` are the goods that did come in with them. */
const wrongGoods = async (ctx: Ctx, entry: Entry, lines: Line[], named: Named[], came: Map<string, CameIn>, codes: Map<string, string>, stored: Map<string, string | null>): Promise<Finding[]> => {
  const [set, date] = [entry.kind === 'set_cost', dayText(entry.entry_date)];
  const costs = set ? await costsOfLines(ctx, named.flatMap(({ order_line }) => (order_line ? [order_line] : []))) : new Map<string, OrderCost[]>();
  const orders = new Map((await rowsBy(ctx, 'erp_purchase_order_line', 'id', costs.keys(), ['purchase_order'])).map((line) => [line.id, line.purchase_order]));
  const numbers = new Map((await rowsBy(ctx, 'erp_purchase_order', 'id', orders.values(), ['order_number'])).map((order) => [order.id, order.order_number!]));
  const closed = set ? await accountsClosedThrough(ctx, entry.organization_id) : null;
  const first = new Map<string, Line>();
  return lines.flatMap((line): Finding[] => {
    const found = (reason: string, params: Record<string, string> = {}) => [{ reason, params: { line: String(line.line_number), ...params } }];
    const own = named.filter((some) => some.line.id === line.id);
    if (!own.length) return found('names_nothing');
    if (own.length > 1) return found('names_two');
    const [{ id, goods, document, number: receipt, order_line }] = own;
    const about = { goods: codes.get(line.item!) ?? '', receipt };
    if (first.has(id)) return found('twice', { other_line: String(first.get(id)!.line_number) });
    first.set(id, line);
    if (!set && goods === 'erp_stock_count_line') return found('found', about);
    if (document.status === 'draft') return found('not_posted', about);
    if (document.status === 'reversal') return found('of_reversal', about);
    const some = came.get(id);
    if (!some) return found('nothing_in', about);
    // An added cost is shared by what the lines keep when it is posted (rule 76). A set cost holds on each day on which its line keeps something (rule 75), so it is refused only when that is no day from its date on.
    const gone = goneOn(some);
    if (gone && !set) return found('goods_gone', about);
    const prices = (order_line && costs.get(order_line)) || [];
    const priced = costInForce(prices, date)?.amount != null;
    if (gone) {
      const can_count = countsOnADay(some, prices, closed);
      // A price on the date of the entry is refused below, with the advice to correct it on the order. ⛔ Not when the cost can count on no day at all: a Confirm counts from its own day, and by then the goods were gone.
      if (date >= gone.day || !gone.were_here || (priced && !can_count)) return found(can_count ? 'gone_by_then' : 'gone_for_good', { ...about, date: gone.day });
    }
    if (!set) return line.unit_cost == null ? [] : found('cost_typed');
    if (line.unit_cost == null) return found('cost_missing');
    // The cost was typed for the item that the line said. ⛔ Not when that is the item that came in, or what the goods still say: then a receipt line names a wrong item (#768), and to save the line again would change nothing.
    const typed = stored.get(line.id);
    if (typed && typed !== some.item && typed !== own[0].item) return found('other_item', { ...about, goods: codes.get(typed) ?? '', other_goods: about.goods });
    // While the order line has a price on the date of the entry, that holds and a set cost does not (rule 75). ⛔ Also when the goods came later, and the price was gone by then.
    if (priced) return found('ordered_price', { ...about, order: numbers.get(orders.get(order_line!)!)! });
    return [];
  });
};

/** An amount that somebody enters is never rounded: with more decimals than the currency has it is refused (*Words used here*). */
export const tooPrecise = (amount: unknown, currency: string): Finding | null => {
  if (amount == null || scaled(amount, 9) === scaled(fromCoins(inCoins(amount, currency), currency), 9)) return null;
  const decimals = decimalsOf(currency);
  return { reason: decimals ? 'amount_decimals' : 'amount_whole', params: { amount: String(Number(amount)), currency, decimals: String(decimals) } };
};

/** The amount of an added cost, in coins: what was entered, or the cost of the line of a supplier's bill (rule 76). Adds to `found` what is wrong with it. */
const amountOf = async (ctx: Ctx, entry: Entry, currency: string, found: Finding[]): Promise<bigint> => {
  const entered = entry.amount == null ? null : inCoins(entry.amount, currency);
  const precise = tooPrecise(entry.amount, currency);
  if (precise) { found.push(precise); return 0n; }
  if (!entry.purchase_bill_line) {
    if (entered === null || entered <= 0n) found.push({ reason: 'amount_missing' });
    return entered ?? 0n;
  }
  const date = dayText(entry.entry_date);
  const line = (await ctx.api.object('erp_purchase_bill_line').findOne({ where: { id: entry.purchase_bill_line } }))!;
  const bill = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: line.purchase_bill } }))!;
  const about = { bill: bill.bill_number!, bill_line: String(line.line_number) };
  const refuse = (reason: string, params: Record<string, string> = {}) => { found.push({ reason, params: { ...about, ...params } }); return 0n; };
  if (bill.status !== 'posted' || bill.kind !== 'bill') return refuse('bill_not_in_force');
  const item = line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item }, fields: ['id', 'code', 'kind'] }) : null;
  if (item && item.kind !== 'service') return refuse('bill_goods', { goods: item.code! });
  if (dayText(bill.bill_date) > date) return refuse('bill_later', { date: dayText(bill.bill_date) });
  const { inForce, reversed } = await entriesWith(ctx, [line.id], entry.id);
  if (inForce.length) return refuse('bill_used', { other: inForce[0].number });
  const [last] = reversed.filter(({ until }) => until > date);
  if (last) return refuse('bill_used_then', { other: last.number, date: last.until });
  const { cost } = leftOf((await billedLines(ctx, 'id', [line.id], currency)).get(line.id)![0], LATER);
  if (cost <= 0n) return refuse('bill_nothing_left');
  if (entered !== null && entered !== cost) return refuse('bill_amount', { cost: inWords(cost, currency), amount: inWords(entered, currency) });
  return cost;
};

/** The share of each line, in line order: by what its goods are worth in rows of the kind *price*, or by how many the line still keeps. */
const sharesOf = async (ctx: Ctx, entry: Entry, amount: bigint, came: CameIn[], currency: string) => {
  const kept = came.map((some) => keeps(some, LATER));
  if (entry.spread === 'by_quantity') return shared(amount, kept);
  const rows = await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', came.map(({ ledger }) => ledger), ['stock_ledger', 'amount'], { kind: 'price' });
  const worth = came.map(({ ledger }) => sum(rows.filter((row) => row.stock_ledger === ledger).map((row) => inCoins(row.amount, currency))));
  return shared(amount, worth.every((value) => value === 0n) ? kept : worth);
};

/** Rule 368 of docs/stages/07/design.md: the lines of an entry that names a conversion, one for each that came in, with the amount shared as the conversion shares its cost. ⛔ The conversion is held. */
const linesOfConversion = async (ctx: Ctx, entry: string, conversion: AppRecord<'erp_conversion'>, amount: bigint, currency: string) => {
  const came = sortedBy(await rowsBy(ctx, 'erp_conversion_line', 'conversion', [conversion.id], ['line_number', 'item', 'base_quantity', 'share'], { side: 'in' }), (line) => Number(line.line_number));
  const shares = shared(amount, came.map((line) => counted(conversion.share_by === 'shares' ? line.share : line.base_quantity)));
  const lines: Line[] = [];
  for (const some of inParts(came.map(({ id, item }, i) => ({ cost_entry: entry, line_number: i + 1, conversion_line: id, item, share: fromCoins(shares[i], currency) })), 100))
    lines.push(...((await rowsOf(ctx, 'erp_cost_entry_line').insert(some as never)) as unknown as Line[]));
  await ctx.api.object('erp_cost_entry').update({ id: entry, last_line_number: lines.length });
  return lines;
};

export const postCostEntry = async (_input: unknown, ctx: ActionContext<'erp_cost_entry'>) => {
  mayPress(ctx, ['erp_enter_money', 'erp_set_costs']);
  mustSeeCosts(ctx);
  mayPost(ctx, ctx.record.kind);
  const today = dayOf(ctx, new Date());
  return ctx.api.transaction(async () => {
    const { entry, taken } = await takeEntry(ctx, ctx.record.id, 'draft', 'posted');
    const { id, entry_number: document, kind, organization_id } = entry;
    if (!taken) throw { code: 'ALREADY_POSTED', params: { document: document! } };
    // Somebody may have changed the kind since the button was shown.
    mayPost(ctx, kind);
    let lines = await linesOf(ctx, id);
    const for_conversion = kind === 'added_cost' ? entry.conversion : null;
    if (!lines.length && !for_conversion) throw { code: 'NO_LINES', params: { document: document! } };
    if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document: document!, lines: String(lines.length) } };
    await refuseDate(ctx, dayText(entry.entry_date), today, organization_id);
    const currency = await companyCurrency(ctx, organization_id);
    if (!currency) refuseAll('COST_ENTRY_NOT_POSTED', [{ reason: 'no_currency' }], { document: document! });

    const bill = kind === 'added_cost' && entry.purchase_bill_line ? (await ctx.api.object('erp_purchase_bill_line').findOne({ where: { id: entry.purchase_bill_line } }))!.purchase_bill : undefined;
    await holdNamed(ctx, entry, await namedBy(ctx, lines), bill);
    let named = await namedBy(ctx, lines);
    const conversion = for_conversion ? await ctx.api.object('erp_conversion').findOne({ where: { id: for_conversion } }) : null;
    const stored = new Map(lines.map(({ id, item }) => [id, item ?? null]));
    const came = new Map<string, CameIn>();
    for (const goods of GOODS) for (const [line, some] of await cameWith(ctx, goods, named.filter((one) => one.goods === goods).map((one) => one.id), currency!)) came.set(line, some);
    // Goods that were a draft when the line was saved can be of another item by now. The value rows take theirs from the stock ledger, and so does the line. What did not come in is not there.
    for (const { id: goods, line, item } of named) line.item = came.get(goods)?.item ?? item;
    const codes = new Map((await rowsBy(ctx, 'erp_item', 'id', [...stored.values(), ...lines.map(({ item }) => item)].flatMap((item) => (item ? [item] : [])), ['code'])).map((item) => [item.id, item.code!]));
    const found = await wrongGoods(ctx, entry, lines, named, came, codes, stored);
    if (conversion && lines.length) found.splice(0, found.length, { reason: 'conversion_and_lines', params: { receipt: conversion.conversion_number! } });
    if (conversion && conversion.status !== 'posted') found.push({ reason: 'conversion_not_in_force', params: { receipt: conversion.conversion_number! } });
    const amount = kind === 'added_cost' ? await amountOf(ctx, entry, currency!, found) : null;
    if (found.length) refuseAll('COST_ENTRY_NOT_POSTED', found, { document: document! });

    const written = new Map<string, { item?: string | null; share?: number }>(named.flatMap(({ line }) => (line.item === stored.get(line.id) ? [] : [[line.id, { item: line.item }]])));
    if (amount !== null && conversion) {
      lines = await linesOfConversion(ctx, id, conversion, amount, currency!);
      named = await namedBy(ctx, lines);
    } else if (amount !== null) {
      const goodsOf = new Map(named.map((one) => [one.line.id, came.get(one.id)!]));
      const shares = await sharesOf(ctx, entry, amount, lines.map((line) => goodsOf.get(line.id)!), currency!);
      for (const [i, { id: line, share }] of lines.entries())
        if (share == null || inCoins(share, currency!) !== shares[i]) written.set(line, { ...written.get(line), share: fromCoins(shares[i], currency!) });
    }
    await writeAlike(ctx, 'erp_cost_entry_line', [...written].map(([line, values]) => ({ id: line, values })));
    const posted_at = new Date().toISOString();
    // What only an added cost has is not shown on the other kind, and somebody may have entered it before they chose that.
    await ctx.api.object('erp_cost_entry').update({ id, posted_at, ...(amount !== null ? { amount: fromCoins(amount, currency!), ...(conversion && { spread: null }) } : { amount: null, purchase_bill_line: null, spread: null, conversion: null }) });
    await valueNamed(ctx, named, { id, entry_number: document, posted_at }, lines, organization_id);
    const until = kind === 'set_cost' ? named.flatMap(({ id: goods, line }) => { const gone = goneOn(came.get(goods)!); return gone ? [{ line, until: later(gone.day, -1) }] : []; }) : [];
    return { id, entry_number: document, ...(until.length && { outcome: 'until_they_went' as const, until: inLineOrder(until, codes) }) };
  }, { require: true });
};
/**
 * The lines of which the goods are gone, each with the last day on which its cost counts. ⛔ All of them: rule 75 wants it for each line. Those of one day are in one row, and lines that follow each other with the same
 * goods are one range, because the message on the screen does not scroll: `1–20 · DESK, 21 · SCREW: 2026-12-24`.
 */
const inLineOrder = (gone: { line: Line; until: string }[], codes: Map<string, string>) => {
  const days = new Map<string, { from: number; to: number; code: string }[]>();
  for (const { line, until } of sortedBy(gone, ({ line }) => Number(line.line_number))) {
    const [number, code, own] = [Number(line.line_number), codes.get(line.item!) ?? '', days.get(until) ?? []];
    const last = own[own.length - 1];
    if (last?.code === code && last.to === number - 1) last.to = number;
    else own.push({ from: number, to: number, code });
    days.set(until, own);
  }
  return [...days].map(([until, own]) => `${own.map(({ from, to, code }) => `${from === to ? from : `${from}–${to}`} · ${code}`).join(', ')}: ${until}`).join('\n');
};

export const reverseCostEntry = async ({ entry_date }: { entry_date?: string }, ctx: ActionContext<'erp_cost_entry', { entry_date?: string }>) => {
  mayPress(ctx, ['erp_manage_money']);
  mustSeeCosts(ctx);
  const today = dayOf(ctx, new Date());
  return ctx.api.transaction(async () => {
    const { entry, taken } = await takeEntry(ctx, ctx.record.id, 'posted', 'reversed');
    const document = entry.entry_number!;
    if (!taken) {
      if (entry.status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'cost_entry', params: { document } };
      throw { code: entry.status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
    }
    const [date, document_date] = [entry_date || today, dayText(entry.entry_date)];
    if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
    await refuseDate(ctx, date, today, entry.organization_id);
    const lines = await linesOf(ctx, entry.id);
    const named = await namedBy(ctx, lines);
    const bill = entry.purchase_bill_line ? (await ctx.api.object('erp_purchase_bill_line').findOne({ where: { id: entry.purchase_bill_line } }))!.purchase_bill : undefined;
    await holdNamed(ctx, entry, named, bill);

    const posted_at = new Date().toISOString();
    const { kind, amount, spread, conversion, purchase_bill_line, note, last_line_number } = entry;
    const reversal = await ctx.api.object('erp_cost_entry').insert({ kind, amount, spread, conversion, purchase_bill_line, note, last_line_number, status: 'reversal', reverses: entry.id, entry_date: date, posted_at });
    const copies: Line[] = [];
    for (const some of inParts(lines, 100))
      copies.push(...(await rowsOf(ctx, 'erp_cost_entry_line').insert(some.map(({ line_number, receipt_line, movement_line, count_line, conversion_line, item, unit_cost, share }) => ({
        cost_entry: reversal.id, line_number, receipt_line, movement_line, count_line, conversion_line, item, unit_cost, share,
      })) as never) as unknown as Line[]));
    await valueNamed(ctx, named, { id: reversal.id, entry_number: reversal.entry_number, posted_at }, copies, entry.organization_id);
    return { id: reversal.id, entry_number: reversal.entry_number };
  }, { require: true });
};
