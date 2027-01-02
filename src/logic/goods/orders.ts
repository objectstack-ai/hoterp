import { rowsOf, type Ctx, type Row } from '../context.js';
import { whole } from '../quantities.js';
import { rowsById } from '../records.js';

/**
 * Steps 1 and 2 of the *Order of writes* in docs/stages/02/design.md, and reading the lines of the orders that were taken.
 *
 * The steps, for whatever changes an order or moves its goods:
 *
 * ```ts
 * await createMissingBalances(ctx, rows, locks);             // before the transaction, from a first look at the document
 * await ctx.api.transaction(async () => {
 *   if (!(await takeDocument(ctx, 'erp_delivery', id, 'draft', 'posted'))) …   // 1. the document's own status
 *   const orders = await takeOrders(ctx, [{ object: 'erp_sales_order', ids, states: ['confirmed'] }]); // 2. the orders behind it
 *   …                                                       //    read the document, its lines and `orderLines(…)` again and check them
 *   const overtaken = await postRows(ctx, { …, locks, releases, check });      // 3. balances and lock rows, 4. late checks, 5. ledger rows
 * }, { require: true });
 * ```
 *
 * The order lines are written in `check`, which runs after everything is checked and before the ledger rows are written. An action that posts nothing
 * calls `lockStock(ctx, locks, today)` in place of `postRows`, reads what is free, and writes its order lines.
 *
 * ⛔ Nothing here is taken in another order, or two people who work with the same orders and items block each other.
 */

export type OrderObject = 'erp_purchase_order' | 'erp_sales_order' | 'erp_work_order';

/** A work order is released where the others are confirmed, and finished where they are closed. */
export type OrderStatus = 'draft' | 'confirmed' | 'closed' | 'cancelled' | 'released' | 'finished';

/** An order of any of the three kinds. */
export type AnyOrder = Row & { order_number: string; status: OrderStatus; first_confirmed_at?: string | null };
export type TakenOrder = AnyOrder & { ready: boolean };

/** A line of an order to buy or to sell. */
export type OrderLine = Row & {
  line_number: number;
  item: string;
  /** Whose it is, on the line of an order that was confirmed: `customer` or `supplier`. Confirm writes it. */
  customer?: string | null;
  supplier?: string | null;
  warehouse: string | null;
  base_unit: string;
  ordered_quantity: number;
  delivered_quantity: number;
  returned_quantity: number;
  to_replace_quantity: number;
  open_quantity: number;
  /** The line of a blanket order that it is taken from, the one it named when its order was last confirmed, and what it takes (rule 325 of docs/stages/07/design.md). */
  blanket_order_line?: string | null;
  confirmed_blanket_order_line?: string | null;
  takes_quantity?: number | null;
  /** On a sales order only. */
  reserved_quantity?: number;
  /** On a purchase order only: what it was bought for. */
  sales_order_line?: string | null;
  work_order_material?: string | null;
};

/**
 * Step 1: changes the status of a document on condition that it still has the old one. Whoever loses gets false. With the same status twice it
 * changes nothing and still holds the document until the transaction ends: Reserve, Release and Change dates take their order so.
 */
export const takeDocument = async (ctx: Ctx, object: string, id: string, from: string, to: string): Promise<boolean> =>
  (await rowsOf(ctx, object).update({ status: to }, { multi: true, where: { id, status: from } })) === 1;

/**
 * Holds one document until the transaction ends, by a write that changes nothing, and answers it as it is then. One that has none of these `states` is not held, and `ready` is false on it. Without `states` it
 * is held in any.
 */
export const holdDocument = async (ctx: Ctx, object: string, id: string, states?: string[]): Promise<Row & { ready: boolean }> => {
  for (let tries = 1; ; tries++) {
    const document = (await rowsOf(ctx, object).findOne({ where: { id } })) as Row | null;
    if (!document) throw { code: 'DOCUMENT_NOT_FOUND' };
    const ready = !states || states.includes(document.status);
    if (!ready) return { ...document, ready };
    // Read again: another action may have changed it, and not its status, while this one waited.
    if (await takeDocument(ctx, object, id, document.status, document.status)) return { ...((await rowsOf(ctx, object).findOne({ where: { id } })) as Row), ready };
    // Someone else was faster and changed its status.
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: document.order_number } };
  }
};

/**
 * Step 2: holds orders until the transaction ends, purchase orders, then sales orders, then work orders, each kind by id. Answers them by id as they are now.
 * `states` is what the action needs. An order in another state is not held, and `ready` is false on it: the action refuses, with the line that
 * names it. Without `states` it is held in any state, as rule 45 needs it.
 */
export const takeOrders = async (ctx: Ctx, wanted: { object: OrderObject; ids: string[]; states?: OrderStatus[] }[]): Promise<Map<string, TakenOrder>> => {
  const taken = new Map<string, TakenOrder>();
  for (const object of ['erp_purchase_order', 'erp_sales_order', 'erp_work_order']) {
    const needed = new Map<string, OrderStatus[] | undefined>();
    for (const { ids, states } of wanted.filter((orders) => orders.object === object))
      for (const id of ids) needed.set(id, needed.get(id) || states);
    for (const id of [...needed.keys()].sort()) taken.set(id, (await holdDocument(ctx, object, id, needed.get(id))) as TakenOrder);
  }
  return taken;
};

/**
 * The order lines with these ids, by id. Read them after their orders are taken. A draft can name one that was deleted: it is not in the answer then,
 * and the action refuses with ORDER_LINE_GONE.
 */
export const orderLines = (ctx: Ctx, object: `${OrderObject}_line`, ids: (string | null | undefined)[]) => rowsById(ctx, object, ids) as Promise<Map<string, OrderLine>>;

/**
 * How far an order is delivered or received, for its field `delivered`. Confirm, Post, Reverse and the hook of a deleted line write it, each with all lines of the order as they
 * are then. It does not follow the status. On a line, delivered less *to be replaced* counts, and a service counts like any other.
 */
type Progress = Pick<OrderLine, 'ordered_quantity' | 'delivered_quantity' | 'to_replace_quantity'>;
export const progressOf = (lines: Progress[]): 'nothing' | 'partly' | 'all' => {
  const gone = (line: Progress) => whole(line.delivered_quantity) - whole(line.to_replace_quantity);
  if (!lines.some((line) => gone(line) > 0)) return 'nothing';
  return lines.every((line) => gone(line) >= whole(line.ordered_quantity)) ? 'all' : 'partly';
};

/**
 * How far it is billed, for its field `billed`: *Documents* in docs/stages/03/design.md. All of it is when each line has billed what was kept and what is still to come. So whatever changes one of
 * the three on a line writes it: a bill, goods that move, Confirm, Close, Cancel, Reopen and a line that is deleted.
 */
const BILLED_BY = ['delivered_quantity', 'returned_quantity', 'open_quantity', 'billed_quantity'] as const;
export const billedOf = (lines: { [field in (typeof BILLED_BY)[number]]?: number | null }[]): 'nothing' | 'partly' | 'all' => {
  const of = (quantity?: number | null) => whole(quantity ?? 0);
  if (!lines.some((line) => of(line.billed_quantity) > 0)) return 'nothing';
  return lines.every((line) => of(line.billed_quantity) >= of(line.delivered_quantity) - of(line.returned_quantity) + of(line.open_quantity)) ? 'all' : 'partly';
};
/** Writes it. The order is held, and its lines are written. */
export const writeHowFarBilled = async (ctx: Ctx, object: 'erp_sales_order' | 'erp_purchase_order', id: string) => {
  const lines = await rowsOf(ctx, `${object}_line`).find({ where: { [object.slice('erp_'.length)]: id }, fields: ['id', ...BILLED_BY], limit: 5000 });
  await rowsOf(ctx, object).update({ billed: billedOf(lines) }, { multi: true, where: { id } });
};

/** What is open on a line, as a whole number, while its order has this status: *Words used here*. */
export const openOn = (line: Pick<OrderLine, 'ordered_quantity' | 'delivered_quantity' | 'to_replace_quantity'>, { status, first_confirmed_at }: Pick<AnyOrder, 'status' | 'first_confirmed_at'>): number => {
  if (status === 'closed' || status === 'cancelled' || (status === 'draft' && !first_confirmed_at)) return 0;
  return Math.max(0, whole(line.ordered_quantity) - whole(line.delivered_quantity) + whole(line.to_replace_quantity));
};
