import { rowsOf, type Ctx, type Row } from '../context.js';
import { holdDocument, type AnyOrder, type OrderLine, type TakenOrder } from '../goods/orders.js';
import { fromWhole, whole } from '../quantities.js';
import { compare, rowsById } from '../records.js';
import { writeAlike } from '../write-each.js';

/**
 * What order lines take of blanket orders: rules 325 and 326 of docs/stages/07/design.md.
 *
 * Blanket orders are the last documents of step 2 of the *Order of writes*: after the orders, requests and work orders, and before inspections, holds and stock. They are held here by their ids. What
 * is taken and left is read only then, so of two orders that want the last pieces one waits for the other. `write` is for step 5, with the order lines.
 *
 * ⛔ Nothing here names what goods cost, not even in the name of a function: Post and Reverse use this, and the platform takes a button away from whoever may not read a field whose name is in its code.
 */
export type OrderObject = 'erp_sales_order' | 'erp_purchase_order';
/** A line of an order, the blanket order line that counts for it, and what it takes from now on, as a whole number. */
export interface Takes {
  line: OrderLine;
  from: string;
  takes: number;
}
/** Nothing changes for an order line that names none. */
const NOTHING = { async write() {} };

/** Rule 325, for a line of a confirmed order: what it orders less what came back for good. */
export const takesOfLine = ({ ordered_quantity, returned_quantity, to_replace_quantity }: Pick<OrderLine, 'ordered_quantity' | 'returned_quantity' | 'to_replace_quantity'>) =>
  Math.max(0, whole(ordered_quantity) - whole(returned_quantity) + whole(to_replace_quantity));

/** Rule 326, for Confirm of an order: refuses, by what is there once the blanket orders are held. */
export type Check = (more: { from: Row; blanket: Row & { ready: boolean }; more: number; lines: OrderLine[] }[]) => Promise<void>;

/** Holds the blanket orders of which these lines take more or less than before, checks rule 326 when an order is confirmed (at-confirm.ts), and answers how to write what is taken then. */
export const takeBlankets = async (ctx: Ctx, object: OrderObject, lines: Takes[], check?: Check): Promise<{ write(): Promise<void> }> => {
  const blanket = object === 'erp_sales_order' ? 'blanket_sales_order' : 'blanket_purchase_order';
  const LINES = `erp_${blanket}_line`;
  const sums = new Map<string, { more: number; lines: OrderLine[] }>();
  for (const { line, from, takes } of lines) {
    const more = takes - whole(line.takes_quantity ?? 0);
    if (!more) continue;
    const sum = sums.get(from) ?? { more: 0, lines: [] };
    sums.set(from, { more: sum.more + more, lines: [...sum.lines, line] });
  }
  if (!sums.size) return NOTHING;
  const ids = [...sums.keys()];
  const gone = (id: string) => ({ code: 'BLANKET_NOT_ENOUGH', reason: 'gone', params: { line: sums.get(id)!.lines.map((line) => line.line_number).join(', ') } });
  const first = await rowsById(ctx, LINES, ids, [blanket]);
  for (const id of ids) if (!first.has(id)) throw gone(id);
  // Confirm of an order holds one that it takes more of only while that is confirmed. Everything else takes it as it is.
  const wantsMore = new Set(check ? ids.filter((id) => sums.get(id)!.more > 0).map((id) => first.get(id)![blanket] as string) : []);
  const held = new Map<string, Row & { ready: boolean }>();
  for (const id of [...new Set([...first.values()].map((line) => line[blanket] as string))].sort(compare)) held.set(id, await holdDocument(ctx, `erp_${blanket}`, id, wantsMore.has(id) ? ['confirmed'] : undefined));
  const now = await rowsById(ctx, LINES, ids);
  for (const id of ids) if (!now.has(id)) throw gone(id);
  await check?.(ids.filter((id) => sums.get(id)!.more > 0).map((id) => ({ from: now.get(id)!, blanket: held.get(now.get(id)![blanket])!, ...sums.get(id)! })));
  return {
    async write() {
      // All in one call: one by one, 500 take seconds.
      await rowsOf(ctx, LINES).updateEach([...ids].sort(compare).filter((id) => sums.get(id)!.more).map((id) => {
        const line = now.get(id)!;
        const taken = whole(line.taken_quantity) + sums.get(id)!.more;
        const left = held.get(line[blanket])!.status === 'confirmed' ? Math.max(0, whole(line.agreed_quantity) - taken) : 0;
        return { where: { id }, data: { taken_quantity: fromWhole(taken), left_quantity: fromWhole(left) } };
      }));
    },
  };
};

/** For Close and Cancel of an order that is held, with all that they write to it before: a closed order takes what was delivered and kept, and a cancelled one nothing. */
export const takeAtEnd = async (ctx: Ctx, object: OrderObject, id: string, status: 'closed' | 'cancelled') => {
  const named = (await rowsOf(ctx, `${object}_line`).find({ where: { [object.slice('erp_'.length)]: id, confirmed_blanket_order_line: { $ne: null } }, limit: 5000 })) as OrderLine[];
  const lines = named.map((line) => ({ line, from: line.confirmed_blanket_order_line!, takes: status === 'closed' ? keptOf(line) : 0 }));
  const { write } = await takeBlankets(ctx, object, lines);
  const changed = lines.filter(({ line, takes }) => takes !== whole(line.takes_quantity ?? 0));
  await writeAlike(ctx, `${object}_line`, changed.map(({ line, takes }) => ({ id: line.id, values: { takes_quantity: fromWhole(takes) } })));
  await write();
};
/** What was delivered and not sent back. */
const keptOf = ({ delivered_quantity, returned_quantity }: Pick<OrderLine, 'delivered_quantity' | 'returned_quantity'>) => whole(delivered_quantity) - whole(returned_quantity);

/**
 * For goods that move, after `moveOrderLines`, which answers `moved`, and before `writeOrderLines`, which writes what this adds to it. On a closed order the line takes what was delivered and kept. On a
 * confirmed one only the reversal of a return changes something: the line then takes what it orders less what has come back for good, where that is more.
 */
export const takeAtMove = async (ctx: Ctx, object: OrderObject, orders: Map<string, TakenOrder>, moved: { order_line: OrderLine; change: Partial<OrderLine> }[]) => {
  const lines: Takes[] = [];
  for (const { order_line: line, change } of moved) {
    const from = line.confirmed_blanket_order_line;
    if (!from) continue;
    const then = { ...line, ...change };
    const closed = orders.get(line[object.slice('erp_'.length)])!.status === 'closed';
    if (!closed && whole(then.returned_quantity) >= whole(line.returned_quantity)) continue;
    const takes = closed ? keptOf(then) : Math.max(whole(line.takes_quantity ?? 0), takesOfLine(then));
    if (takes === whole(line.takes_quantity ?? 0)) continue;
    change.takes_quantity = fromWhole(takes);
    lines.push({ line, from, takes });
  }
  return takeBlankets(ctx, object, lines);
};
/** The same hold where the quantity is known only later: of a line whose order is closed. */
export const holdForMove = async (ctx: Ctx, object: OrderObject, { status }: AnyOrder, { confirmed_blanket_order_line }: OrderLine) => {
  if (status !== 'closed' || !confirmed_blanket_order_line) return;
  const blanket = object === 'erp_sales_order' ? 'blanket_sales_order' : 'blanket_purchase_order';
  const line = (await rowsById(ctx, `erp_${blanket}_line`, [confirmed_blanket_order_line], [blanket])).get(confirmed_blanket_order_line);
  if (line) await holdDocument(ctx, `erp_${blanket}`, line[blanket]);
};
