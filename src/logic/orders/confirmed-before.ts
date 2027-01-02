import { isByPerson, rowsOf, type Ctx, type LineHook } from '../context.js';
import type { LineOfDraft, PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { compare } from '../records.js';

/**
 * Rule 31 of docs/stages/02/design.md: what stays on an order that was confirmed before and is a draft again. For the hooks of orders and
 * their lines. What Confirm checks of the rule is in confirm-order.ts. An action changes none of this, and what it writes passes.
 */
type Order = typeof SALES_ORDER | typeof PURCHASE_ORDER;

/**
 * For the hook of an order, after `draftOnly` and `partyOnOrder`: customer or supplier and currency stay once it was confirmed (ORDER_KEEPS_PARTY). An order that was
 * confirmed once is not deleted: other documents may name it, and its number stands for something. That holds for people.
 */
export const keptOnOrder = (ctx: LineHook, before: any, { object, number }: Order) => {
  if (!isByPerson(ctx) || !before?.first_confirmed_at) return;
  if (ctx.event === 'beforeDelete') throw { code: 'ORDER_WAS_CONFIRMED', params: { document: before[number] } };
  const [party, reason] = object === 'erp_sales_order' ? ['customer', {}] : ['supplier', { reason: 'supplier' }];
  for (const field of [party, 'currency'] as string[])
    if (field in ctx.input && (ctx.input[field] || null) !== (before[field] || null))
      throw { code: 'ORDER_KEEPS_PARTY', ...(reason as object), params: { document: before[number] } };
};

/**
 * The lines of purchase orders and requests and the work orders that were for a deleted sales order line lose the link, written here as the system: whoever
 * deletes it may not change those (docs/stages/02/trials.md).
 *
 * One by one, those of an order by their numbers as Confirm writes them, or the two wait for each other. Sorted here and not by the database.
 * Purchase order lines before request lines, and work orders last (*Order of writes*). Called by the hook of a sales order line after `keptOnLine`, so that the hook of the other side does not carry it.
 */
export const loseLinks = async (ctx: Ctx, sales_order_line: string) => {
  for (const document of ['purchase_order', 'purchase_request']) {
    const Named = rowsOf(ctx, `erp_${document}_line`);
    for (let links; !links || links.length === 500; ) {
      links = await Named.find({ where: { sales_order_line }, fields: ['id', document, 'line_number'], limit: 500 });
      links.sort((a, b) => compare(a[document] as string, b[document] as string) || (a.line_number as number) - (b.line_number as number));
      for (const { id } of links) await Named.update({ id: id as string, sales_order_line: null });
    }
  }
  const WorkOrder = ctx.api.object('erp_work_order');
  for (let made; !made || made.length === 500; ) {
    made = await WorkOrder.find({ where: { sales_order_line }, fields: ['id'], limit: 500 });
    for (const { id } of made.sort((a, b) => compare(a.id, b.id))) await WorkOrder.update({ id, sales_order_line: null });
  }
};

/**
 * Whether a bill or credit names this line of an order, whatever its state: rule 31 as stage 3 has it. Refuses with `LINE_IS_NAMED`: `paramsOfLine` answers its parameters but `other`, the number
 * of the bill.
 */
export type BillNamesLine = (ctx: Ctx, order_line: string, paramsOfLine: () => Promise<{ document: any; line: string }>) => Promise<void>;

/**
 * For the hook of an order's line, after `itemOfLine`, so that an emptied warehouse is the order's by then: item and warehouse of a line that was
 * confirmed stay (LINE_KEEPS_ITEM), and a line that a receipt, a delivery or a bill names is not deleted (LINE_IS_NAMED).
 */
export const keptOnLine = async (ctx: LineHook, { line, before }: Pick<LineOfDraft, 'line' | 'before'>, { object, number, field }: Order, billNamesLine: BillNamesLine) => {
  const sales = object === 'erp_sales_order';
  const paramsOfLine = async () => {
    const order = await rowsOf(ctx, object).findOne({ where: { id: line[field] } });
    return { document: order![number], line: String(line.line_number) };
  };
  if (ctx.event === 'beforeUpdate' && before.confirmed && ['item', 'warehouse'].some((one) => (line[one] || null) !== (before[one] || null)))
    throw { code: 'LINE_KEEPS_ITEM', params: await paramsOfLine() };
  if (ctx.event !== 'beforeDelete') return;
  const moved = sales ? { document: 'delivery', number: 'delivery_number' } : { document: 'purchase_receipt', number: 'receipt_number' };
  const naming = await rowsOf(ctx, `erp_${moved.document}_line`).findOne({ where: { order_line: before.id } });
  if (naming) {
    const { [moved.number]: other } = (await rowsOf(ctx, `erp_${moved.document}`).findOne({ where: { id: naming[moved.document] } }))!;
    throw { code: 'LINE_IS_NAMED', ...(sales ? {} : { reason: 'received' }), params: { ...(await paramsOfLine()), other } };
  }
  await billNamesLine(ctx, before.id, paramsOfLine);
};
