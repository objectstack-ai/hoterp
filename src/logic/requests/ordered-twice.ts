import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { askedQuantity, inDecimals, upToDecimals, whole } from '../quantities.js';
import { byId, compare } from '../records.js';
import type { Finding } from '../refusals.js';
import { listed } from '../stock/low-levels.js';
import { countedOf, orderLinesNaming, unitsOf, type TakenRequests } from './requests.js';

/** A line of the order as it is, and what Confirm writes on it. */
interface LineAsking {
  line: { line_number?: number | null; purchase_request_line?: string | null; ordered_quantity?: number | null; confirmed?: boolean | null; asks_request_anew?: boolean | null };
  next: { ordered_quantity: number | null };
}
/** `named`: the numbers of all the orders in a finding. */
type Twice = Finding & { named: string[] };
/**
 * Rule 46, for Confirm of the purchase order `id`: other orders count for something in the *ordered* of a request line already, and this one asks for more than they have left of it. Nothing
 * is asked where its lines ask for no more than those of them that were last confirmed for this request line have ordered: a new price or date is no new order.
 *
 * Answers what the refusal ORDERED_TWICE names, one finding for each such request line; none where nothing is asked.
 *
 * ⛔ After `requestedBy`, which holds the requests: of two orders that are confirmed at the same moment the second one reads here what the first has ordered.
 */
export const orderedTwice = async (ctx: Ctx, id: string, { lines, requests }: TakenRequests, asking: LineAsking[]): Promise<Twice[]> => {
  const asks = new Map<string, { now: number; before: number; lines: number[] }>();
  for (const { line, next } of asking) {
    if (!lines.has(line.purchase_request_line!)) continue;
    const { now, before, lines: own } = asks.get(line.purchase_request_line!) ?? { now: 0, before: 0, lines: [] };
    asks.set(line.purchase_request_line!, { now: now + whole(next.ordered_quantity), before: before + (line.confirmed && !line.asks_request_anew ? whole(line.ordered_quantity ?? 0) : 0), lines: [...own, line.line_number!] });
  }
  const more = [...asks].filter(([, { now, before }]) => now > before).map(([asked]) => asked);
  if (!more.length) return [];
  const { naming, orders } = await orderLinesNaming(ctx, more);
  const others = naming.filter((line) => line.purchase_order !== id);
  const over = more.flatMap((asked) => {
    const mine = others.filter((line) => line.purchase_request_line === asked);
    const byOrder = new Map<string, number>();
    for (const line of mine) {
      const counted = countedOf(line, orders.get(line.purchase_order)!.status);
      if (counted > 0) byOrder.set(line.purchase_order, (byOrder.get(line.purchase_order) ?? 0) + counted);
    }
    const ordered = [...byOrder.values()].reduce((sum, count) => sum + count, 0);
    const left = Math.max(0, whole(lines.get(asked)!.base_quantity ?? 0) - ordered);
    return ordered > 0 && asks.get(asked)!.now > left ? [{ line: lines.get(asked)!, byOrder, drafts: mine.filter((one) => !one.confirmed && orders.get(one.purchase_order)!.status === 'draft') }] : [];
  });
  if (!over.length) return [];
  // A draft can have another item than it was asked for, until its own Confirm refuses it.
  const items = await byId(ctx, 'erp_item', [...over.map(({ line }) => line.item), ...over.flatMap(({ drafts }) => drafts.map((line) => line.item))]);
  const units = await unitsOf(ctx, [...items.keys()]);
  const inOrder = over.sort((a, b) => compare(requests.get(a.line.purchase_request)!.request_number!, requests.get(b.line.purchase_request)!.request_number!) || a.line.line_number! - b.line.line_number!);
  return inOrder.map(({ line, byOrder, drafts }): Twice => {
    const item = items.get(line.item!)!;
    const inWords = (count: number) => inDecimals(count, Number(item.decimals));
    const listOf = (counts: [order: string, count: number][]) =>
      listed(counts.map(([order, count]) => ({ order: orders.get(order)!.order_number!, count })).sort((a, b) => compare(a.order, b.order)).map(({ order, count }) => order + ': ' + inWords(count)));
    const byDraft = new Map<string, bigint>();
    for (const one of drafts) {
      const asked = askedQuantity(one, items.get(one.item)!, units.get(one.item + '|' + one.unit));
      if (asked) byDraft.set(one.purchase_order, (byDraft.get(one.purchase_order) ?? 0n) + asked);
    }
    const params = {
      request: requests.get(line.purchase_request)!.request_number!, request_line: String(line.line_number), item: item.code, unit: item.base_unit,
      requested: inWords(whole(line.base_quantity)), quantity: inWords(asks.get(line.id)!.now),
      lines: listed(asks.get(line.id)!.lines.sort((a, b) => a - b).map(String)), orders: listOf([...byOrder]),
    };
    const named = [...new Set([...byOrder.keys(), ...byDraft.keys()])].map((order) => orders.get(order)!.order_number!).sort(compare);
    if (!byDraft.size) return { reason: 'ordered', params, named };
    return { reason: 'with_drafts', params: { ...params, drafts: listOf([...byDraft].map(([order, asked]) => [order, upToDecimals(Number(asked / 100000n), item)])) }, named };
  });
};

/** As many request lines as the message names, and so as many as the order keeps. */
export const MOST_NAMED = 20;

/**
 * What an order that was confirmed anyway keeps of that message: a line of text for each request line, by the order's own lines that are for it, such as `1, 3 · DESK: PO-000001: 10`, and `(+5)` when the message left
 * out five more. They stand by the first of these lines. Without words, because everybody reads it in their own language.
 * ⛔ And without the request: everybody who reads the order reads this, and gets to the request from the line.
 */
export const namedOrders = (found: Finding[], what: 'orders' | 'drafts'): string | null => {
  const has = ({ params }: Finding) => Boolean(params![what]);
  const first = ({ params }: Finding) => Number.parseInt(String(params!.lines), 10);
  const lines = found.slice(0, MOST_NAMED).filter(has).sort((a, b) => first(a) - first(b)).map(({ params }) => `${params!.lines} · ${params!.item}: ${params![what]}`);
  const more = found.slice(MOST_NAMED).filter(has).length;
  return [...lines, ...(more ? [`(+${more})`] : [])].join('\n') || null;
};

/**
 * Rule 348 of docs/stages/07/design.md: with *Confirm Anyway* ticked, what the approver is told of what would have been refused, or null when nothing would. One line for each line of a request, with
 * numbers and codes only: it is stored, and people read it in either language.
 */
export const toldOfTwice = (found: Twice[]) => {
  const lines = found.slice(0, MOST_NAMED).map(({ params, named }) => params!.request + ' · ' + params!.request_line + ' · ' + params!.item + ': ' + named.join(', '));
  return lines.length ? [...lines, ...(found.length > MOST_NAMED ? ['…'] : [])].join('\n') : null;
};
