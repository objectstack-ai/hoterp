import type { OrderObject, OrderStatus, TakenOrder } from '../posting/orders.js';

/**
 * Steps 2 to 4 of *How it is posted* in docs/stages/03/design.md. The source text goes behind the posting routine (`postingBody`) and `ORDERS`, whose functions it uses.
 * ⛔ Never copy it by hand.
 *
 * The steps, for every body that posts, reverses or matches something of bills and payments:
 *
 * ```ts
 * await ctx.api.transaction(async () => {
 *   if (!(await takeDocument('erp_sales_bill', id, 'draft', 'posted'))) …                      // 1. the document's own status
 *   const behind = await takeBehind({ bills, movements, orders, supplier });                   // 2. the documents behind it
 *   …                                                                                          //    read the document and its lines again and check them
 *   const items = await takeOpenItems('erp_receivable', ids);                                  // 3. open items by id; then work out what each keeps
 *   for (…) await writeOpen('erp_receivable', items.get(id), open_amount);                     //    new ones are inserted
 *   await writeBilled('erp_sales_order_line', changes);                                        // 4. billed, and then the entries
 * }, { require: true });
 * ```
 *
 * If the body needs another open item than it has read at first, it starts again from step 1: throw out of the transaction and run it anew.
 *
 * ⛔ Nothing here is taken in another order, or two people who work with the same bills, orders and customers block each other.
 */
export interface Behind {
  /**
   * Step 2: holds the documents behind a bill, a credit or a cost entry until the transaction ends, each by a write that changes nothing: the bills that it credits, then receipts,
   * then movements, purchase orders, sales orders, each kind by id, and the supplier last, so that the number on their paper is looked up by one at a time. Answers every kind by id, as the
   * records are once they are held. What does not exist any more is not in the answer. `orders` is what `takeOrders` takes and answers: `ready` says whether the state is one that was wanted.
   */
  takeBehind(documents: {
    bills?: { object: 'erp_sales_bill' | 'erp_purchase_bill'; ids: string[] };
    receipts?: string[];
    movements?: string[];
    orders?: { object: OrderObject; ids: string[]; states?: OrderStatus[] }[];
    supplier?: string | null;
  }): Promise<{ bills: Held; receipts: Held; movements: Held; orders: Map<string, TakenOrder>; supplier?: Record<string, unknown> }>;
  /**
   * Step 3: holds open items until the transaction ends, by id, each by a write on condition that its open amount is still the one read. Answers them by id as they are then. Whoever
   * needs what is open on them reads it here and not before.
   */
  takeOpenItems(object: OpenItemObject, ids: string[]): Promise<Held>;
  /** What is left of an open item that this transaction holds. It writes nothing when that is as it was, and `item` has the new amount afterwards. */
  writeOpen(object: OpenItemObject, item: Record<string, unknown>, open_amount: number): Promise<void>;
  /**
   * Step 4: *billed* on goods lines, by id, and with it what is to bill and to credit, and how far each order is billed. `changes` has for each line the quantity in its base unit that comes to
   * *billed*, below zero for what is credited. The orders or movements of the lines are held. Answers the lines as they are then. Whether the quantities are possible is checked before.
   */
  writeBilled(object: `${OrderObject}_line` | 'erp_stock_movement_line', changes: Map<string, number>): Promise<Held>;
}
export type OpenItemObject = 'erp_receivable' | 'erp_payable';
type Held = Map<string, Record<string, unknown>>;

export const BEHIND = `
/** By a write that changes nothing. It waits for whoever holds the record, so the record is read after it. */
const holdEach = async (object, ids, field) => {
  const held = new Map();
  for (const id of [...new Set((ids ?? []).filter(Boolean))].sort()) {
    for (let tries = 1; ; tries++) {
      const record = await ctx.api.object(object).findOne({ where: { id } });
      if (!record) break;
      const as = { [field]: record[field] ?? null };
      if ((await ctx.api.object(object).update(as, { multi: true, where: { id, ...as } })) === 1) {
        held.set(id, await ctx.api.object(object).findOne({ where: { id } }));
        break;
      }
      // Someone else was faster and changed it.
      if (tries === 100) throw { code: 'MONEY_BUSY', params: { document: numberOf(record) } };
    }
  }
  return held;
};
const numberOf = (record) => String(record.source_document_number ?? record.bill_number ?? record.receipt_number ?? record.movement_number ?? record.code ?? '');
const takeBehind = async ({ bills, receipts, movements, orders, supplier }) => {
  const taken = {
    bills: bills ? await holdEach(bills.object, bills.ids, 'status') : new Map(),
    receipts: await holdEach('erp_purchase_receipt', receipts, 'status'),
    movements: await holdEach('erp_stock_movement', movements, 'status'),
    orders: orders ? await takeOrders(orders) : new Map(),
  };
  return { ...taken, supplier: (await holdEach('erp_supplier', [supplier], 'code')).get(supplier) };
};
const takeOpenItems = (object, ids) => holdEach(object, ids, 'open_amount');
const writeOpen = async (object, item, open_amount) => {
  if (Number(item.open_amount) === open_amount) return;
  await ctx.api.object(object).update({ id: item.id, open_amount });
  item.open_amount = open_amount;
};
const writeBilled = async (object, changes) => {
  const Line = ctx.api.object(object);
  const lines = await byId(object, [...changes.keys()].sort());
  const document = object.slice('erp_'.length, -'_line'.length);
  const documents = [...new Set([...lines.values()].map((line) => line[document]))].sort();
  const movements = document === 'stock_movement' ? await byId('erp_stock_movement', documents) : undefined;
  for (const [id, line] of lines) {
    line.billed_quantity = fromWhole(whole(line.billed_quantity ?? 0) + whole(changes.get(id)));
    const written = { billed_quantity: line.billed_quantity, ...(movements ? plainToBill(line, movements.get(line[document])) : toBillOn(line)) };
    await Line.update({ id, ...written });
    Object.assign(line, written);
  }
  if (movements) return lines;
  for (const id of documents) {
    const all = await Line.find({ where: { [document]: id }, fields: ['id', 'ordered_quantity', 'billed_quantity'], limit: 5000 });
    // As progressOf in orders.ts counts what is delivered.
    const billed = progressOf(all.map((line) => ({ ordered_quantity: line.ordered_quantity, delivered_quantity: line.billed_quantity ?? 0, to_replace_quantity: 0 })));
    await ctx.api.object('erp_' + document).update({ billed }, { multi: true, where: { id } });
  }
  return lines;
};
`;
