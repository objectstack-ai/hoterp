/**
 * What stages 1 and 2 keep fixed once an item is made or a warehouse is worked from: *What changes in stages 1 and 2* of docs/stages/04/design.md. Each text
 * stands in the hook of the rule it adds to, src/hooks/item.hook.ts and src/hooks/warehouse.hook.ts. ⛔ Never copy them by hand.
 */

/**
 * Rules 4 and 50: no longer once an activated bill of materials names the item, as its product or on a line. `item` is its id and `code` its code. Only
 * activated bills have lines with a base quantity, and those keep it when the bill is retired.
 *
 * A bill that is activated in the same instant may keep the base unit it found. Release then refuses an order for it, and so does Activate the next version.
 */
export const keptOnBills = `
      {
        const isService = ({ kind }) => kind === 'service'; // without a kind it is from before there were services, and is stock
        const otherKind = isService({ ...previous, ...ctx.input }) !== isService(previous);
        if ((otherKind || keptOtherwise) && (
          (await ctx.api.object('erp_bill_of_materials').findOne({ where: { item, status: { $in: ['active', 'retired'] } }, fields: ['id'] })) ||
          (await ctx.api.object('erp_bill_of_materials_line').findOne({ where: { item, base_quantity: { $gt: 0 } }, fields: ['id'] }))
        )) throw { code: 'ITEM_IS_MADE', ...(otherKind ? { reason: 'kind' } : {}), params: { item: code } };
      }
`;
/** Rules 4 and 50: nor once a work order names it, whatever its state. `previous` and `keptOtherwise` are the hook's, and rule 50 lets it run for another kind too. */
export const keptOnWorkOrders = `
      {
        const isService = ({ kind }) => kind === 'service'; // as above
        const otherKind = isService({ ...previous, ...ctx.input }) !== isService(previous);
        const onWorkOrder = async () =>
          (await ctx.api.object('erp_work_order').findOne({ where: { product: item }, fields: ['id'] })) || (await ctx.api.object('erp_work_order_material').findOne({ where: { item }, fields: ['id'] }));
        if ((keptOtherwise || otherKind) && (await onWorkOrder())) throw { code: 'ITEM_IS_MADE', ...(otherKind ? { reason: 'kind' } : {}), params: { item: code } };
      }
`;
/** Rule 11: a warehouse that a live work order names stays active. `id` is its id and `code` its code. The answer names five orders at most. */
export const warehouseOfWorkOrders = `
      {
        const live = [{ status: 'released' }, { status: 'draft', first_released_at: { $ne: null } }];
        const Order = ctx.api.object('erp_work_order');
        const orderBy = [{ field: 'order_number', order: 'asc' }];
        const found = await Order.find({ where: { $and: [{ $or: live }, { $or: [{ product_warehouse: id }, { material_warehouse: id }] }] }, orderBy, limit: 6 });
        const materials = await ctx.api.object('erp_work_order_material').find({ where: { warehouse: id, $or: live.map((state) => ({ work_order: state })) }, limit: 1000 });
        if (materials.length) found.push(...(await Order.find({ where: { id: { $in: [...new Set(materials.map(({ work_order }) => work_order))] } }, orderBy, limit: 6 })));
        const orders = [...new Set(found.map(({ order_number }) => order_number))].sort();
        if (orders.length) throw { code: 'WAREHOUSE_HAS_ORDERS', params: { warehouse: code, orders: orders.slice(0, 5).join(', ') + (orders.length > 5 ? ', …' : '') } };
      }
`;
