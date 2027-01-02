import type { HookContext } from '@objectstack/spec/data';
import type { Saves } from '../context.js';
import { baseQuantityGone, DELIVERY, draftOnly, itemOfOrderLine, lineOfDraft } from '../drafts.js';
import { shelfSavedOnLine, warehouseOfLinesSaved } from '../shelves/shelf-on-line.js';
import { orderLineOfBarcode } from './scanned.js';

/** Rule 8 for the delivery itself: a change saved while someone posts it is either posted or refused, and so is its deletion. */
export const deliverySaved = async (ctx: HookContext<'erp_delivery', 'beforeUpdate' | 'beforeDelete'>) => {
  const { before } = await draftOnly(ctx, DELIVERY);
  await warehouseOfLinesSaved(ctx, before, 'erp_delivery_line', 'delivery');
};

/**
 * Rule 8 for the lines of a delivery, their numbers, the order line from a barcode, the item from the order line, and the address of a delivery made by
 * hand. Post computes the base quantity (rule 33).
 * An import runs this for all its lines before it saves the first, so the first line is known by its number and not by looking for others.
 */
export const deliveryLineSaved = async (ctx: HookContext<'erp_delivery_line', Saves>) => {
  const taken = await lineOfDraft(ctx, DELIVERY);
  if (!taken) return;
  const { line, id } = taken;
  await orderLineOfBarcode(ctx, taken, DELIVERY);
  const named = await itemOfOrderLine(ctx, line, 'erp_sales_order');
  baseQuantityGone(ctx, taken);
  if (ctx.event !== 'beforeDelete' && (!ctx.previous || 'shelf' in ctx.input)) {
    const delivery = await ctx.api.object('erp_delivery').findOne({ where: { id }, fields: ['id', 'warehouse', 'kind'] });
    if (delivery) await shelfSavedOnLine(ctx, line, { warehouse: delivery.warehouse, comesIn: delivery.kind === 'return' });
  }
  if (ctx.previous || !named || line.line_number !== 1) return;
  const { delivery_address } = (await ctx.api.object('erp_delivery').findOne({ where: { id }, fields: ['id', 'delivery_address'] }))!;
  const order = !delivery_address && (await ctx.api.object('erp_sales_order').findOne({ where: { id: named.sales_order }, fields: ['id', 'delivery_address'] }));
  if (order && order.delivery_address) await ctx.api.object('erp_delivery').update({ id, delivery_address: order.delivery_address });
};
