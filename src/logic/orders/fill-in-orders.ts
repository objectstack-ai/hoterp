import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Row } from '../context.js';
import { inChunks, rowsById } from '../records.js';

const LINES = [
  { object: 'erp_purchase_receipt', document: 'purchase_receipt', order: 'purchase_order' },
  { object: 'erp_delivery', document: 'delivery', order: 'sales_order' },
  { object: 'erp_purchase_bill', document: 'purchase_bill', order: 'purchase_order' },
  { object: 'erp_sales_bill', document: 'sales_bill', order: 'sales_order' },
];

/**
 * The tabs of an order show its receipts, deliveries and bills by what stands on their lines: the order, and the status of the document (`orderOfLine` and `ofDocument` in src/objects/order-lines.ts). Lines from before those
 * fields have neither, because the platform adds a new column empty. This job finds them after an upgrade and writes both.
 *
 * It holds no document while it reads and writes, though the database holds the lines of one write until that write is done. An order line stays on its order, so whoever writes the order writes the same one; a draft may be given another order line meanwhile, and then the line is passed over. The status is written on
 * condition that there is none yet: whoever posts or reverses the document meanwhile has written the newer one, and that stays.
 *
 * It also marks the lines of purchase orders and then of receipts that are for outside work (`outside_work`), on condition that there is no mark yet.
 * ⛔ One line in each write: Confirm writes the lines of its order one by one, and a write of several lines would wait for one of them while it holds another that Confirm wants.
 */
export const fillInOrders = async (ctx: JobContext) => {
  const started = Date.now();
  /** Goes through the lines without a `field` by id, and writes what `valueOf` finds to all that get the same. False when the time is over: the next run goes on from there. */
  const fillIn = async (object: string, field: string, from: string, where: Record<string, unknown>, valuesOf: (ids: string[]) => Promise<(id: string) => unknown>, atOnce = 100) => {
    const Line = rowsOf(ctx, object);
    for (let last = ''; ;) {
      const lines = (await Line.find({ where: { ...where, [field]: null, id: { $gt: last } }, fields: ['id', from], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[];
      const valueOf = await valuesOf(lines.map((line) => line[from]));
      const same = new Map<unknown, Row[]>();
      for (const line of lines) {
        const value = valueOf(line[from]);
        if (value) same.set(value, [...(same.get(value) ?? []), line]);
      }
      for (const [value, all] of same)
        for (const some of inChunks(all, atOnce)) {
          if (Date.now() - started > 480_000) return false;
          await Line.update({ [field]: value }, { multi: true, where: { ...where, id: { $in: some.map(({ id }) => id) }, [from]: { $in: [...new Set(some.map((line) => line[from]))] }, [field]: null } });
        }
      if (lines.length < 1000) return true;
      last = lines[lines.length - 1].id;
    }
  };
  for (const { object, document, order } of LINES) {
    const orders = async (ids: string[]) => {
      const named = await rowsById(ctx, `erp_${order}_line`, ids, [order]);
      return (id: string) => named.get(id)?.[order];
    };
    const statuses = async (ids: string[]) => {
      const documents = await rowsById(ctx, object, ids, ['status']);
      return (id: string) => documents.get(id)?.status;
    };
    if (!(await fillIn(`${object}_line`, order, 'order_line', { order_line: { $ne: null } }, orders))) return;
    if (!(await fillIn(`${object}_line`, 'document_status', document, {}, statuses))) return;
  }
  // The mark of outside work, by which the fields of outside work show. A line whose operation was deleted after its order was cancelled still says what was to be done.
  const outside = { $or: [{ work_order_operation: { $ne: null } }, { work_to_do: { $ne: null } }] };
  const marked = async () => () => true;
  if (!(await fillIn('erp_purchase_order_line', 'outside_work', 'purchase_order', outside, marked, 1))) return;
  await fillIn('erp_purchase_receipt_line', 'outside_work', 'order_line', { order_line: { outside_work: true } }, marked, 1);
};
