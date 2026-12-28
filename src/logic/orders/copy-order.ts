import type { ActionContext } from '@objectstack/spec/ui';
import { blanketForLines } from '../blanket/on-order.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../drafts.js';
import { COPIED_WITH_ORDER, taxOnCopy, type OnOrder } from '../money/tax-on-orders.js';
import { copiedLines } from '../outside/ordering.js';
import { byId, inChunks } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { baseUnitsOf } from './line-quantity.js';
import { pressedOn, type OrderButton, type OrderSide } from './order-buttons.js';
import { amountOf, findPrices, totalOf } from './pricing.js';
import { supplierCodes } from './supplier-codes.js';

/** What a copy takes over of the order itself. Its date is today by the default of the field. */
const HEADER = {
  erp_sales_order: ['customer', 'customer_order_number', 'customer_address', 'delivery_address', 'currency', 'warehouse', 'reserve_stock', 'note', ...COPIED_WITH_ORDER.erp_sales_order],
  erp_purchase_order: ['supplier', 'currency', 'warehouse', 'note', ...COPIED_WITH_ORDER.erp_purchase_order],
} as const;

export type Copied = Row & { line_number: number; item: string; quantity: number; unit: string; base_unit: string; price: number | null; discount: number | null };

/** What only a purchase order needs. */
interface OnlyPurchase {
  /** Which lines a copy gets. */
  keeps: typeof copiedLines;
  more(ctx: Ctx, made: Row, copies: Copied[]): Promise<void>;
}

/**
 * Rule 30: a new draft with the lines above zero and their prices, numbered from 1, without line dates, quantities moved or links to other
 * documents. A line without a price gets the one of today, if there is one (rule 28). A line that finds a blanket order gets the agreed price, and one whose original named one and that finds
 * none that of rule 28, without a discount (rules 324 and 327 of docs/stages/07/design.md). It refuses nothing that Confirm would refuse, because a copy is
 * there to be corrected. It takes the payment terms, the tax rates and the deposit too (`taxOnCopy`).
 *
 * The lines come with their numbers, so the line hook passes them by. What it would write is written here: base unit, warehouse, amount and total, and
 * for a purchase order what the supplier calls the item today, which `more` does.
 */
const copy = async (ctx: OrderButton, side: OrderSide, capability: string, purchase?: OnlyPurchase) => {
  const { object, field } = side;
  const id = pressedOn(ctx, capability);
  const Order = rowsOf(ctx, object);
  const Line = rowsOf(ctx, `${object}_line`);
  return ctx.api.transaction(async () => {
    const original = await Order.findOne({ where: { id } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const found: Row[] = [];
    for (let after = 0; ; ) {
      const page = await Line.find({ where: { [field]: id, quantity: { $gt: 0 }, line_number: { $gt: after } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
      found.push(...(page as Row[]));
      if (page.length < 1000) break;
      after = page[page.length - 1].line_number;
    }
    const { kept: lines, answer } = purchase?.keeps(original, found) ?? { kept: found, answer: {} };
    const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
    const header = Object.fromEntries(HEADER[object].map((name) => [name, original[name]]));
    const made = (await Order.insert({ ...header, last_line_number: lines.length })) as Row;
    const copies = lines.map(({ item, description, quantity, unit, price, discount, warehouse }, i) => {
      const { base_unit, kind } = items.get(item)!;
      return {
        [field]: made.id, line_number: i + 1, item, description, quantity, unit, base_unit, price, discount,
        warehouse: warehouse || (kind === 'service' ? null : original.warehouse),
      } as unknown as Copied;
    });
    const units = await unitsOf(ctx, copies.filter((line) => line.unit !== line.base_unit).map((line) => line.item));
    const inUnits = (line: Copied) => ({ ...line, base_units_per_unit: baseUnitsOf(line, items.get(line.item)!, units.get(line.item + '|' + line.unit)) });
    const today = { customer: header.customer, supplier: header.supplier, currency: made.currency, order_date: original.today };
    for (const [i, { blanket_order_line, blanket_order, price, discount }] of (await blanketForLines(ctx, object, today, copies.map(inUnits), items)).entries())
      Object.assign(copies[i], { blanket_order_line, blanket_order }, blanket_order_line || lines[i].blanket_order_line ? { price, discount } : {});
    const unpriced = copies.filter((line) => line.price == null);
    if (unpriced.length) {
      const prices = await findPrices(ctx, object, today, unpriced.map(inUnits));
      for (const [i, line] of unpriced.entries()) line.price = prices[i];
    }
    for (const line of copies) line.amount = amountOf(line, made.currency);
    await purchase?.more(ctx, made, copies);
    const total = totalOf(copies.map((line) => line.amount), made.currency);
    // What the function of ../money/ writes to the order as well.
    const onOrder: OnOrder = {};
    await taxOnCopy(ctx, side, { original, lines, items, made, copies, total, onOrder });
    for (const some of inChunks(copies, 100)) await Line.insert(some);
    await Order.update({ id: made.id, total, ...onOrder });
    return { id: made.id, order_number: made.order_number, ...answer };
  }, { require: true });
};

export const copySalesOrder = (_input: unknown, ctx: ActionContext<'erp_sales_order', unknown>) => copy(ctx, SALES_ORDER, 'erp_keep_sales_orders');
export const copyPurchaseOrder = (_input: unknown, ctx: ActionContext<'erp_purchase_order', unknown>) =>
  copy(ctx, PURCHASE_ORDER, 'erp_keep_purchase_orders', {
    keeps: copiedLines,
    more: async (ctx, made, copies) => {
      const codes = await supplierCodes(ctx, made.supplier, copies.map((line) => line.item));
      for (const line of copies) line.supplier_code = codes.get(line.item) ?? null;
    },
  });
