/**
 * What stages 1 and 2 keep fixed once an item is made or a warehouse is worked from: *What changes in stages 1 and 2* of docs/stages/04/design.md. Each text
 * stands in the hook of the rule it adds to, src/hooks/item.hook.ts and src/hooks/warehouse.hook.ts, and only its card writes in it. ⛔ Never copy them by hand.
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
/** Rules 4 and 50, **card 5**: nor once a work order names it, whatever its state. */
export const keptOnWorkOrders = `
      // Still to come, by card 5: ITEM_IS_MADE for an item of a work order.
`;
/** Rule 11, **card 5**: a warehouse that a live work order names stays active. `id` is its id and `code` its code. */
export const warehouseOfWorkOrders = `
      // Still to come, by card 5: WAREHOUSE_HAS_ORDERS for a live work order that takes from the warehouse or brings into it.
`;
