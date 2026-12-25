import type { Ctx } from '../context.js';

/**
 * Rules 4 and 50: whether an activated bill of materials names the item, as its product, on a line, or as the service of an operation (rule 279 of stage 5). Only
 * activated bills have lines with a base quantity, and those keep it when the bill is retired.
 *
 * A bill that is activated in the same instant may keep the base unit it found. Release then refuses an order for it, and so does Activate the next version.
 */
export const isOnBills = async (ctx: Ctx, item: string) => Boolean(
  (await ctx.api.object('erp_bill_of_materials').findOne({ where: { item, status: { $in: ['active', 'retired'] } }, fields: ['id'] })) ||
  (await ctx.api.object('erp_bill_of_materials_line').findOne({ where: { item, base_quantity: { $gt: 0 } }, fields: ['id'] })) ||
  (await ctx.api.object('erp_bill_of_materials_operation').findOne({ where: { service: item, bill: { status: { $in: ['active', 'retired'] } } }, fields: ['id'] })),
);

/** Rules 4 and 50: whether a work order names it, whatever its state. */
export const isOnWorkOrders = async (ctx: Ctx, item: string) => Boolean(
  (await ctx.api.object('erp_work_order').findOne({ where: { product: item }, fields: ['id'] })) ||
  (await ctx.api.object('erp_work_order_material').findOne({ where: { item }, fields: ['id'] })) ||
  (await ctx.api.object('erp_work_order_operation').findOne({ where: { service: item }, fields: ['id'] })),
);

/** Rule 11: a warehouse that a live work order names stays active. The refusal names five orders at most. */
export const refuseWarehouseOfWorkOrders = async (ctx: Ctx, { id, code }: { id: string; code: string }) => {
  const live = [{ status: 'released' as const }, { status: 'draft' as const, first_released_at: { $ne: null } }];
  const Order = ctx.api.object('erp_work_order');
  const orderBy = [{ field: 'order_number' as const, order: 'asc' as const }];
  const found = await Order.find({ where: { $and: [{ $or: live }, { $or: [{ product_warehouse: id }, { material_warehouse: id }] }] }, orderBy, limit: 6 });
  const materials = await ctx.api.object('erp_work_order_material').find({ where: { warehouse: id, $or: live.map((state) => ({ work_order: state })) }, limit: 1000 });
  if (materials.length) found.push(...(await Order.find({ where: { id: { $in: [...new Set(materials.map(({ work_order }) => work_order))] } }, orderBy, limit: 6 })));
  const orders = [...new Set(found.map(({ order_number }) => order_number!))].sort();
  if (orders.length) throw { code: 'WAREHOUSE_HAS_ORDERS', params: { warehouse: code, orders: orders.slice(0, 5).join(', ') + (orders.length > 5 ? ', …' : '') } };
};
