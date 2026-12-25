import { TO_BILL, type ToBill } from '../money/to-bill.js';

/**
 * Steps 1 and 2 of the *Order of writes* in docs/stages/02/design.md, and reading the lines of the orders that were taken. The source text
 * goes between the posting routine, whose functions it uses, and the action's own source. ⛔ Never copy it by hand.
 *
 * The steps, for every body that changes an order or moves its goods:
 *
 * ```ts
 * await createMissingBalances(rows, locks);                 // before the transaction, from a first look at the document
 * await ctx.api.transaction(async () => {
 *   if (!(await takeDocument('erp_delivery', id, 'draft', 'posted'))) …        // 1. the document's own status
 *   const orders = await takeOrders([{ object: 'erp_sales_order', ids, states: ['confirmed'] }]); // 2. the orders behind it
 *   …                                                       //    read the document, its lines and `orderLines(…)` again and check them
 *   const overtaken = await postRows({ …, locks, releases, check });           // 3. balances and lock rows, 4. late checks, 5. ledger rows
 * }, { require: true });
 * ```
 *
 * The order lines are written in `check`, which runs after everything is checked and before the ledger rows are written. A body that posts nothing
 * calls `lockStock(locks, today)` in place of `postRows`, reads what is free, and writes its order lines.
 *
 * ⛔ Nothing here is taken in another order, or two people who work with the same orders and items block each other.
 */
export interface Orders extends ToBill {
  /**
   * Step 1: changes the status of a document on condition that it still has the old one. Whoever loses gets false. With the same status twice it
   * changes nothing and still holds the document until the transaction ends: Reserve, Release and Change dates take their order so.
   */
  takeDocument(object: string, id: string, from: string, to: string): Promise<boolean>;
  /**
   * Step 2: holds orders until the transaction ends, purchase orders, then sales orders, then work orders, each kind by id. Answers them by id as they are now.
   * `states` is what the action needs. An order in another state is not held, and `ready` is false on it: the action refuses, with the line that
   * names it. Without `states` it is held in any state, as rule 45 needs it.
   */
  takeOrders(wanted: { object: OrderObject; ids: string[]; states?: OrderStatus[] }[]): Promise<Map<string, TakenOrder>>;
  /**
   * The order lines with these ids, by id. Read them after their orders are taken. A draft can name one that was deleted: it is not in the answer then,
   * and the body refuses with ORDER_LINE_GONE.
   */
  orderLines(object: `${OrderObject}_line`, ids: string[]): Promise<Map<string, OrderLine>>;
  /**
   * How far an order is delivered or received, for its field `delivered`. Confirm, Post and Reverse write it, each with all lines of the order as they
   * are then. It does not follow the status. On a line, delivered less *to be replaced* counts, and a service counts like any other.
   */
  progressOf(lines: OrderLine[]): 'nothing' | 'partly' | 'all';
  /** How far it is billed, for its field `billed`, in the same way. Confirm, and whatever changes *billed* on a line, write it. */
  billedOf(lines: Record<string, unknown>[]): 'nothing' | 'partly' | 'all';
  /** What is open on a line, as a whole number, while its order has this status: *Words used here*. */
  openOn(line: OrderLine, order: { status: OrderStatus; first_confirmed_at: string | null }): number;
}

export type OrderObject = 'erp_purchase_order' | 'erp_sales_order' | 'erp_work_order';
/** A work order is released where the others are confirmed, and finished where they are closed. */
export type OrderStatus = 'draft' | 'confirmed' | 'closed' | 'cancelled' | 'released' | 'finished';
export type TakenOrder = Record<string, unknown> & { id: string; order_number: string; status: OrderStatus; ready: boolean };
export type OrderLine = Record<string, unknown> & {
  id: string;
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
  /** On a sales order only. */
  reserved_quantity?: number;
};

export const ORDERS = `${TO_BILL}
const takeDocument = async (object, id, from, to) =>
  (await ctx.api.object(object).update({ status: to }, { multi: true, where: { id, status: from } })) === 1;
const takeOrders = async (wanted) => {
  const taken = new Map();
  for (const object of ['erp_purchase_order', 'erp_sales_order', 'erp_work_order']) {
    const needed = new Map();
    for (const { ids, states } of wanted.filter((orders) => orders.object === object))
      for (const id of ids) needed.set(id, needed.get(id) || states);
    for (const id of [...needed.keys()].sort()) {
      for (let tries = 1; ; tries++) {
        const order = await ctx.api.object(object).findOne({ where: { id } });
        if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
        const states = needed.get(id);
        const ready = !states || states.includes(order.status);
        if (!ready) {
          taken.set(id, { ...order, ready });
          break;
        }
        if (await takeDocument(object, id, order.status, order.status)) {
          // Read again: another action may have changed it, and not its status, while this one waited.
          taken.set(id, { ...(await ctx.api.object(object).findOne({ where: { id } })), ready });
          break;
        }
        // Someone else was faster and changed its status.
        if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: order.order_number } };
      }
    }
  }
  return taken;
};
const orderLines = (object, ids) => byId(object, ids);
const progressOf = (lines) => {
  const gone = (line) => whole(line.delivered_quantity) - whole(line.to_replace_quantity);
  if (!lines.some((line) => gone(line) > 0)) return 'nothing';
  return lines.every((line) => gone(line) >= whole(line.ordered_quantity)) ? 'all' : 'partly';
};
const billedOf = (lines) => progressOf(lines.map(({ ordered_quantity, billed_quantity }) => ({ ordered_quantity, delivered_quantity: billed_quantity ?? 0, to_replace_quantity: 0 })));
const openOn = (line, { status, first_confirmed_at }) => {
  if (status === 'closed' || status === 'cancelled' || (status === 'draft' && !first_confirmed_at)) return 0;
  return Math.max(0, whole(line.ordered_quantity) - whole(line.delivered_quantity) + whole(line.to_replace_quantity));
};
`;
