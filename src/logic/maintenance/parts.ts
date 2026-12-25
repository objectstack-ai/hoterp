import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { isByPerson, type LineHook } from '../context.js';
import { itemOfPart, JOB_PARTS, lineOf, PLAN_PARTS } from './guards.js';

/** Rules 172 and 173 of docs/stages/06-equipment/design.md for the parts of a job and of a plan. */
type PartEvents = 'beforeInsert' | 'beforeUpdate' | 'beforeDelete';

/**
 * After `itemOfPart`: rule 1 for the quantity, of which the object itself refuses the sixth decimal, and a part is a stock item. Whether the item can be handed out in
 * this quantity (rule 2) is seen when its issue is posted.
 */
const refusePart = (line: any, before: any, item: AppRecord<'erp_item'> | null | undefined) => {
  if (!item) return;
  const params = { line: String(line.line_number), item: item.code };
  if (item.kind === 'service' && line.item !== before?.item) throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params };
  if (line.quantity != null && !(Number(line.quantity) > 0)) throw { code: 'QUANTITY_NOT_ABOVE_ZERO', params };
};

/**
 * For the movement whose line a part of that job names, or nothing: whether the part counts as asked for (rule 172). A draft that was pointed at
 * another job, that names none any more or that became a transfer holds it no longer. For the hook of a part and for Ask for Parts.
 */
export const holdsPartOf = (job: string, movement: Pick<AppRecord<'erp_stock_movement'>, 'status' | 'movement_type' | 'maintenance_job'> | null | undefined) =>
  Boolean(movement) && movement!.status !== 'reversed' && movement!.movement_type === 'issue' && movement!.maintenance_job === job;

/**
 * For the hook of a job's part, before insert, update and delete: a part that has been asked for is neither changed nor deleted (PART_ASKED_FOR), any
 * other may be, also one from the plan. ⛔ Its place may change all the same: the grid numbers every row again when one is added, deleted or dragged. Its quantity
 * follows rule 1.
 *
 * It has been asked for while the line it names is there and the movement of that holds it. What a person changes has taken the job by now, and so does Ask for
 * Parts, so nobody asks for a part that is being changed. ⛔ `ctx.input` is not looked at for what changes: the grid may send a field that stays as it is.
 */
export const jobPartSaved = async (ctx: HookContext<'erp_maintenance_job_part', PartEvents>) => {
  const { line, before } = await lineOf(ctx, JOB_PARTS);
  const item = await itemOfPart(ctx, line);
  await refuseAskedFor(ctx, line, before);
  refusePart(line, before, item);
};
const refuseAskedFor = async (ctx: LineHook, line: any, before: any) => {
  const partChanges = ctx.event === 'beforeDelete' || (before && (
    line.item !== before.item || Number(line.quantity) !== Number(before.quantity) || (before.unit && line.unit !== before.unit)));
  if (!isByPerson(ctx) || !partChanges || !before.movement_line) return;
  const asked = await ctx.api.object('erp_stock_movement_line').findOne({ where: { id: before.movement_line } });
  const movement = asked && (await ctx.api.object('erp_stock_movement').findOne({ where: { id: asked.stock_movement } }));
  if (!holdsPartOf(before.maintenance_job, movement)) return;
  const item = await ctx.api.object('erp_item').findOne({ where: { id: before.item } });
  const params = { line: String(Number(before.position) + 1), item: item!.code, document: movement!.movement_number };
  throw { code: 'PART_ASKED_FOR', ...(movement!.status === 'draft' ? {} : { reason: 'handed_out' }), params };
};

/** For the hook of a plan's part: its quantity follows rule 1 too. */
export const planPartSaved = async (ctx: HookContext<'erp_maintenance_plan_part', PartEvents>) => {
  const { line, before } = await lineOf(ctx, PLAN_PARTS);
  refusePart(line, before, await itemOfPart(ctx, line));
};
