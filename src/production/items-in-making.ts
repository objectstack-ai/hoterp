/**
 * What stages 1 and 2 keep fixed once an item is made or a warehouse is worked from: *What changes in stages 1 and 2* of docs/stages/04/design.md. Each text
 * stands in the hook of the rule it adds to, src/hooks/item.hook.ts and src/hooks/warehouse.hook.ts, and only its card writes in it. ⛔ Never copy them by hand.
 */

/** Rules 4 and 50, **card 4**: no longer once an activated bill of materials names the item, as its product or on a line. `item` is its id and `code` its code. */
export const keptOnBills = `
      // Still to come, by card 4: ITEM_IS_MADE for an item of an activated bill of materials.
`;
/** Rules 4 and 50, **card 5**: nor once a work order names it, whatever its state. */
export const keptOnWorkOrders = `
      // Still to come, by card 5: ITEM_IS_MADE for an item of a work order.
`;
/** Rule 11, **card 5**: a warehouse that a live work order names stays active. `id` is its id and `code` its code. */
export const warehouseOfWorkOrders = `
      // Still to come, by card 5: WAREHOUSE_HAS_ORDERS for a live work order that takes from the warehouse or brings into it.
`;
