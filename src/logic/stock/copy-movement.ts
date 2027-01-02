import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { callerMay } from '../context.js';
import { pressedBy } from '../pressed.js';
import { baseQuantity } from '../quantities.js';
import { inChunks } from '../records.js';

type Line = AppRecord<'erp_stock_movement_line'>;
type NewLine = AppRecordWrite<'erp_stock_movement_line'>;

/**
 * The button *Copy* of a movement. A new draft with the header and the lines of any movement, dated today by the default of the field. It refuses nothing that posting
 * would refuse, because a copy is there to be corrected.
 *
 * It takes over what a line cost only when the caller sees costs.
 */
export const copyMovement = async (_input: unknown, ctx: ActionContext<'erp_stock_movement', unknown>) => {
  pressedBy(ctx, 'erp_enter_stock');
  return ctx.api.transaction(async () => {
    const original = await ctx.api.object('erp_stock_movement').findOne({ where: { id: ctx.recordId! } });
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const lines: Line[] = [];
    for (let page: Line[] = []; ; ) {
      const after = page.length ? page[page.length - 1].line_number! : 0;
      page = await ctx.api.object('erp_stock_movement_line').find({ where: { stock_movement: original.id, line_number: { $gt: after } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
      lines.push(...page);
      if (page.length < 1000) break;
    }

    const items = new Map<string, AppRecord<'erp_item'>>();
    const units = new Map<string, AppRecord<'erp_item_unit'>>();
    for (const some of inChunks([...new Set(lines.map((line) => line.item))], 100)) {
      for (const item of await ctx.api.object('erp_item').find({ where: { id: { $in: some } }, limit: 100 })) items.set(item.id, item);
      for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
    }

    const { movement_type, reason, from_warehouse, to_warehouse, supplier, customer, party_document_number, equipment, maintenance_job, note } = original;
    const copy = await ctx.api.object('erp_stock_movement').insert({
      movement_type, reason, from_warehouse, to_warehouse, supplier, customer, party_document_number, equipment, maintenance_job, note, last_line_number: lines.length,
    });
    const computed: NewLine[] = [];
    const refused: NewLine[] = [];
    for (const [i, line] of lines.entries()) {
      const { item, batch, shelf, to_shelf, shelf_place, quantity, unit } = line;
      const unit_cost = callerMay(ctx, 'erp_see_costs') ? line.unit_cost : null;
      const base = baseQuantity(line, items.get(item!)!, units.get(item + '|' + unit));
      const { base_units_per_unit = null, base_quantity = null } = base;
      (base.refusal ? refused : computed).push({
        stock_movement: copy.id, line_number: i + 1, item, batch, shelf, to_shelf, shelf_place, quantity, unit, unit_cost, base_units_per_unit, base_quantity,
      });
    }
    for (const some of inChunks(computed, 100)) await ctx.api.object('erp_stock_movement_line').insert(some);
    // A line without a base quantity, which posting will refuse, goes through the line hook, and that gives it the number after the last one.
    for (const line of refused) {
      await ctx.api.object('erp_stock_movement').update({ id: copy.id, last_line_number: line.line_number! - 1 });
      // Its shelves without the hook, which looks at them as it does when a person enters them.
      const { shelf, to_shelf, shelf_place, ...rest } = line;
      const { id } = await ctx.api.object('erp_stock_movement_line').insert(rest);
      if (shelf || to_shelf) await ctx.api.object('erp_stock_movement_line').update({ shelf, to_shelf, shelf_place }, { multi: true, where: { id } });
    }
    if (refused.length) await ctx.api.object('erp_stock_movement').update({ id: copy.id, last_line_number: lines.length });
    return { id: copy.id, movement_number: copy.movement_number };
  }, { require: true });
};
