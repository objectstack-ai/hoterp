import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx, Row } from '../context.js';
import { rowsNaming } from '../money/goods-days.js';
import { rowsById } from '../records.js';
import { takeBackMovement } from '../stock/reverse-movement.js';
import { answerDraft, correct, costEntriesOn, insertDraft, leftSinceThen, NOT_CORRECTED, refuseHeld, taken, type Reversed } from './correcting.js';

/** What a person enters on a movement and on its line. The base quantity comes with it as it was: Post compares what the unit holds now. */
export const MOVEMENT_FIELDS = ['movement_type', 'reason', 'from_warehouse', 'to_warehouse', 'supplier', 'customer', 'party_document_number', 'equipment', 'maintenance_job', 'note'] as const;
export const MOVEMENT_LINE_FIELDS = ['line_number', 'item', 'batch', 'quantity', 'unit', 'unit_cost', 'base_units_per_unit', 'base_quantity', 'shelf', 'to_shelf', 'shelf_place'] as const;

/** Goods that a supplier billed, or that were settled outside, would be billed on the new movement once more, while the first bill names the old one. */
const refuseBilled = async (ctx: Ctx, { original, lines }: Reversed) => {
  if (original.reason !== 'purchase' || !lines.some(({ billed_quantity }) => Number(billed_quantity))) return;
  const naming = await rowsNaming(ctx, 'erp_purchase_bill_line', 'movement_line', lines.map(({ id }) => id as string), ['purchase_bill']);
  const bills = [...(await rowsById(ctx, 'erp_purchase_bill', naming.map((line) => line.purchase_bill), ['bill_number', 'status', 'kind'])).values()].filter(({ status, kind }) => status === 'posted' && kind !== 'credit');
  throw { code: NOT_CORRECTED, reason: 'billed', params: { document: original.movement_number, bills: bills.map(({ bill_number }) => bill_number as string).sort().join(', ') } };
};

/** The button **Correct** of a movement. */
export const correctMovement = (input: { date?: string }, ctx: ActionContext<'erp_stock_movement', unknown>) => {
  const object = 'erp_stock_movement' as const;
  return correct(ctx, { object, dated: 'movement_date', capabilities: ['erp_reverse_movement', 'erp_enter_stock'], wanted: input.date }, (movement_date) =>
    takeBackMovement({ movement_date }, ctx, async (done) => {
      await refuseHeld(ctx, done, 'movement_number');
      await refuseBilled(ctx, done);
      const left = await leftSinceThen(ctx, done, 'movement_number');
      const { original, lines, date } = done;
      const draft = await insertDraft(ctx, {
        object, field: 'stock_movement', original, header: { ...taken(original, MOVEMENT_FIELDS), movement_date: date }, lines: () => (lines as Row[]).map((line) => taken(line, MOVEMENT_LINE_FIELDS)),
      });
      return answerDraft(object, draft, 'movement_number', done, { ...left, cost_entries: await costEntriesOn(ctx, 'movement_line', lines) });
    }));
};
