import { takeWorkOrder } from '../production/work-orders.js';
import { draftsOfHold, notOnDrafts } from './drafts-of-hold.js';
import { deciding, type Decision, type OnHold } from './held-goods.js';

type Rework = Decision & { work_order?: string | null };

/**
 * *Rework*, rule 213 of docs/stages/06-quality/design.md: a draft issue of these goods for a released work order. The goods are held until it is posted, which finds the material of the
 * order that they are for, or adds it (rule 110 of docs/stages/04/design.md), and writes the decision (rule 214).
 *
 * The order is taken before the hold, as whoever posts its issues does. So it is not reopened while the draft is made.
 */
export const reworkHeld = async (input: Rework, ctx: OnHold<Rework>) => {
  const { seen, item, asked, note, today, takeGoods } = await deciding(ctx, input);
  if (seen.operation) throw { code: 'DECISION_NOT_FOR_PIECES', reason: 'rework', params: { hold: seen.hold_number } };
  const order = input.work_order ? await ctx.api.object('erp_work_order').findOne({ where: { id: input.work_order } }) : null;
  if (order?.organization_id !== seen.organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  return ctx.api.transaction(async () => {
    const { hold, left } = await takeGoods(() => takeWorkOrder(ctx, order.id));
    const quantity = notOnDrafts(await draftsOfHold(ctx, hold, item), { hold, item, left, asked });
    const issue = await ctx.api.object('erp_material_issue').insert({ kind: 'issue', work_order: order.id, warehouse: hold.warehouse!, issue_date: today, note, last_line_number: 1 });
    await ctx.api.object('erp_material_issue_line').insert({
      material_issue: issue.id, line_number: 1, item: hold.item, batch: hold.batch, quantity, unit: hold.unit!, base_unit: hold.unit, base_units_per_unit: 1, base_quantity: quantity, hold: hold.id,
    });
    return { id: issue.id, issue_number: issue.issue_number };
  }, { require: true });
};
