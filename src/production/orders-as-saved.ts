/**
 * What the hooks of a work order do besides rule 8: rules 104, 105 and 107 of docs/stages/04/design.md. Source texts, because a body cannot import. They go
 * behind `draftOnly` and `lineOfDraft` (src/posting/drafts.ts), and use what those leave. **Card 5 writes them**; the skeleton keeps what is stored with an
 * order. ⛔ Never copy them by hand.
 */

/** Behind `draftOnly(WORK_ORDER)`: the product's base unit. An order that was released once is not deleted, by a person. */
export const orderAsSaved = `
      if (ctx.event === 'beforeDelete') {
        if (ctx.user && !ctx.session?.isSystem && before.first_released_at) throw { code: 'WORK_ORDER_WAS_RELEASED', params: { document: before.order_number } };
      } else {
        const order = { ...before, ...ctx.input };
        const product = order.product && (await ctx.api.object('erp_item').findOne({ where: { id: order.product } }));
        if (product) ctx.input.base_unit = product.base_unit; // the platform refuses an item that does not exist
      }
      // Still to come, by card 5: which bill, and that the product stays (104); an inactive warehouse on an order that was released (106); and whether it has
      // changed since then: changed_since_release (115).
`;

/** After an order was saved: copying its bill when it is new (104), and *planned* when its quantity has changed (105). */
export const afterOrderSaved = `
      // Still to come, by card 5: the lines and operations of the bill for a new order, and what is planned.
`;

/** Behind `lineOfDraft(WORK_ORDER_MATERIALS)`: the item's base unit, and the order's warehouse for a material that names none. */
export const materialAsSaved = `
      if (ctx.event !== 'beforeDelete') {
        const item = line.item && (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }));
        if (item) ctx.input.base_unit = line.base_unit = item.base_unit;
        if (!line.warehouse && id) {
          const order = await ctx.api.object('erp_work_order').findOne({ where: { id } });
          if (order?.material_warehouse) ctx.input.warehouse = line.warehouse = order.material_warehouse;
        }
      }
      // Still to come, by card 5: how it is taken when it does not say (101), what is planned (105), and what stays on a released material (107).
`;

/** Behind `lineOfDraft(WORK_ORDER_OPERATIONS)`: what a list of operations shows of the order. */
export const operationAsSaved = `
      if (ctx.event !== 'beforeDelete' && id) {
        const order = await ctx.api.object('erp_work_order').findOne({ where: { id } });
        if (order) Object.assign(ctx.input, { product: order.product, base_unit: order.base_unit, due_on: order.due_on ?? null });
      }
      // Still to come, by card 5: its planned minutes (105), an inactive work center on an order that was released (106), what stays on
      // an operation that has reports (107), and that the order has changed: changed_since_release (115).
`;
