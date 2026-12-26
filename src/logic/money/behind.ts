import { rowsOf, type Ctx, type Row } from '../context.js';
import { billedOf, takeOrders, type OrderObject, type OrderStatus } from '../goods/orders.js';
import { fromWhole, whole } from '../quantities.js';
import { rowsById } from '../records.js';
import { plainToBill, toBillOn } from './to-bill.js';

/**
 * Steps 2 to 4 of *How it is posted* in docs/stages/03/design.md.
 *
 * The steps, for whatever posts, reverses or matches something of bills and payments:
 *
 * ```ts
 * await ctx.api.transaction(async () => {
 *   if (!(await takeDocument(ctx, 'erp_sales_bill', id, 'draft', 'posted'))) …                 // 1. the document's own status
 *   const behind = await takeBehind(ctx, { bills, movements, orders, supplier });              // 2. the documents behind it
 *   …                                                                                          //    read the document and its lines again and check them
 *   const items = await takeOpenItems(ctx, 'erp_receivable', ids);                             // 3. open items by id; then work out what each keeps
 *   for (…) await writeOpen(ctx, 'erp_receivable', items.get(id), open_amount);                //    new ones are inserted
 *   await writeBilled(ctx, 'erp_sales_order_line', changes);                                   // 4. billed, and then the entries
 * }, { require: true });
 * ```
 *
 * If the action needs another open item than it has read at first, it starts again from step 1: throw out of the transaction and run it anew.
 *
 * ⛔ Nothing here is taken in another order, or two people who work with the same bills, orders and customers block each other.
 */
export type OpenItemObject = 'erp_receivable' | 'erp_payable';
/** What an open item was settled with, with the sign of its amount. The page of a bill shows it. */
export interface Settled {
  paid_amount: number;
  credited_amount: number;
  written_off_amount: number;
  payment_state: string | null;
}

const numberOf = (record: Row) => String(record.source_document_number ?? record.bill_number ?? record.receipt_number ?? record.movement_number ?? record.code ?? '');
/** By a write that changes nothing. It waits for whoever holds the record, so the record is read after it. */
const holdEach = async (ctx: Ctx, object: string, ids: (string | null | undefined)[] | undefined, field: string) => {
  const held = new Map<string, Row>();
  for (const id of [...new Set((ids ?? []).filter((one): one is string => Boolean(one)))].sort()) {
    for (let tries = 1; ; tries++) {
      const record = (await rowsOf(ctx, object).findOne({ where: { id } })) as Row | null;
      if (!record) break;
      const as = { [field]: record[field] ?? null };
      if ((await rowsOf(ctx, object).update(as, { multi: true, where: { id, ...as } })) === 1) {
        held.set(id, (await rowsOf(ctx, object).findOne({ where: { id } })) as Row);
        break;
      }
      // Someone else was faster and changed it.
      if (tries === 100) throw { code: 'MONEY_BUSY', params: { document: numberOf(record) } };
    }
  }
  return held;
};

/**
 * Step 2: holds the documents behind a bill, a credit or a cost entry until the transaction ends, each by a write that changes nothing: the bills that it credits, then receipts,
 * then movements, purchase orders, sales orders, each kind by id, and the customer or supplier last, so that the number on a supplier's paper, and that of an *opening* item, is looked up by
 * one at a time. Answers every kind by id, as the records are once they are held. What does not exist any more is not in the answer. `orders` is what `takeOrders` takes and answers: `ready` says whether the state is one that was wanted.
 */
export const takeBehind = async (ctx: Ctx, { bills, receipts, movements, orders, customer, supplier }: {
  bills?: { object: 'erp_sales_bill' | 'erp_purchase_bill'; ids: string[] };
  receipts?: string[];
  movements?: string[];
  orders?: { object: OrderObject; ids: string[]; states?: OrderStatus[] }[];
  customer?: string | null;
  supplier?: string | null;
}) => {
  const taken = {
    bills: bills ? await holdEach(ctx, bills.object, bills.ids, 'status') : new Map<string, Row>(),
    receipts: await holdEach(ctx, 'erp_purchase_receipt', receipts, 'status'),
    movements: await holdEach(ctx, 'erp_stock_movement', movements, 'status'),
    orders: await takeOrders(ctx, orders ?? []),
  };
  return {
    ...taken,
    customer: (await holdEach(ctx, 'erp_customer', [customer], 'code')).get(customer!),
    supplier: (await holdEach(ctx, 'erp_supplier', [supplier], 'code')).get(supplier!),
  };
};

/**
 * Step 3: holds open items until the transaction ends, by id, each by a write on condition that its open amount is still the one read. Answers them by id as they are then. Whoever
 * needs what is open on them reads it here and not before.
 */
export const takeOpenItems = (ctx: Ctx, object: OpenItemObject, ids: string[]) => holdEach(ctx, object, ids, 'open_amount');
/** What is left of an open item that this transaction holds, and what the rest was `settled` with. It writes nothing when all is as it was, and `item` has the new values afterwards. */
export const writeOpen = async (ctx: Ctx, object: OpenItemObject, item: Row, open_amount: number, settled: Partial<Settled> = {}) => {
  const now = { open_amount, ...settled };
  const same = (field: string, value: unknown) => (field === 'payment_state' ? (item[field] ?? null) === value : Number(item[field] ?? 0) === value);
  if (Object.entries(now).every(([field, value]) => same(field, value))) return;
  await rowsOf(ctx, object).update({ id: item.id, ...now });
  Object.assign(item, now);
};

/**
 * Step 4: *billed* on goods lines, by id, and with it what is to bill and to credit, and how far each order is billed. `changes` has for each line the quantity in its base unit that comes to
 * *billed*, below zero for what is credited. The orders or movements of the lines are held. Answers the lines as they are then. Whether the quantities are possible is checked before.
 */
export const writeBilled = async (ctx: Ctx, object: 'erp_sales_order_line' | 'erp_purchase_order_line' | 'erp_stock_movement_line', changes: Map<string, number>) => {
  const Line = rowsOf(ctx, object);
  const lines = await rowsById(ctx, object, [...changes.keys()].sort());
  const document = object.slice('erp_'.length, -'_line'.length);
  const documents = [...new Set([...lines.values()].map((line) => line[document] as string))].sort();
  const movements = document === 'stock_movement' ? await rowsById(ctx, 'erp_stock_movement', documents) : undefined;
  for (const [id, line] of lines) {
    line.billed_quantity = fromWhole(whole(line.billed_quantity ?? 0) + whole(changes.get(id)));
    const written = { billed_quantity: line.billed_quantity, ...(movements ? plainToBill(line, movements.get(line[document])!) : toBillOn(line)) };
    await Line.update({ id, ...written });
    Object.assign(line, written);
  }
  if (movements) return lines;
  for (const id of documents) {
    const all = await Line.find({ where: { [document]: id }, fields: ['id', 'ordered_quantity', 'billed_quantity'], limit: 5000 });
    await rowsOf(ctx, 'erp_' + document).update({ billed: billedOf(all) }, { multi: true, where: { id } });
  }
  return lines;
};
