import { UNIT_ENTERED } from '../posting/units-entered.js';

/** Behind `draftOnly(MATERIAL_ISSUE)`, when a draft issue or return is saved. **Card 6 writes it.** */
export const issueAsSaved = `
      // Still to come, by card 6: only for an order that was released at least once and is not cancelled (110).
`;

/**
 * What the hook of an issue's line does besides rule 8. It goes behind `lineOfDraft(MATERIAL_ISSUE)` (src/posting/drafts.ts). **Card 6 writes it**: the barcode, as
 * on the line of a stock movement, and rule 110. ⛔ Never copy it by hand.
 *
 * The item of a line that names a material is that material's, and the item's base unit is the unit of a line that names none.
 */
export const issueLineAsSaved = `${UNIT_ENTERED}
      const material = ctx.event !== 'beforeDelete' && line.material ? await ctx.api.object('erp_work_order_material').findOne({ where: { id: line.material } }) : undefined;
      if (material && !line.item) ctx.input.item = line.item = material.item;
      const item = ctx.event !== 'beforeDelete' && line.item ? await ctx.api.object('erp_item').findOne({ where: { id: line.item } }) : undefined;
      if (item) {
        line.unit ||= item.base_unit;
        await refuseUnitEntered(item);
        Object.assign(ctx.input, { base_unit: item.base_unit, unit: line.unit });
      }
      // Still to come, by card 6: the barcode, and a material that is not of this order or not of this item.
`;
