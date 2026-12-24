import { UNIT_ENTERED } from '../posting/units-entered.js';

/**
 * What the hooks of a bill of materials do besides rule 8: rules 101 and 103 of docs/stages/04/design.md. Source texts, because a body cannot import. They go
 * behind `draftOnly` and `lineOfDraft` (src/posting/drafts.ts), and use what those leave. **Card 4 writes them**; the skeleton keeps what is stored
 * with a bill. ⛔ Never copy them by hand.
 */

/** Behind `draftOnly(BILL)`: the product's code and base unit, on every save. */
export const billAsSaved = `
      if (ctx.event !== 'beforeDelete') {
        const bill = { ...before, ...ctx.input };
        const product = bill.item && (await ctx.api.object('erp_item').findOne({ where: { id: bill.item } }));
        if (product) Object.assign(ctx.input, { item_code: product.code, base_unit: product.base_unit }); // the platform refuses an item that does not exist
      }
      // Still to come, by card 4: the version of a new bill, and what rule 101 says about the product and the quantity.
`;

/** Behind `lineOfDraft(BILL)`: the item's base unit, which is the unit of a line that names none. Leaves `item`, undefined when the line is deleted. */
export const billLineAsSaved = `${UNIT_ENTERED}
      const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
      if (item) {
        line.unit ||= item.base_unit;
        await refuseUnitEntered(item);
        Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit });
      }
      // Still to come, by card 4: rule 101 for a line, and how it is taken when it does not say.
`;

/** Behind `lineOfDraft(BILL_OPERATIONS)`. */
export const billOperationAsSaved = `
      // Still to come, by card 4: rule 101 for an operation. A line that names a deleted one is refused by the platform.
`;
