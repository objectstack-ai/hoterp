import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { HOLD_REASONS } from '../../objects/hold-reasons.js';
import { rowsOf, type Ctx } from '../context.js';

/**
 * The one function that makes a hold: *Hold Goods* (rule 212 of docs/stages/06-quality/design.md) and Finish of an inspection (rule 207) call it.
 *
 * It writes the hold and nothing else. That the goods are held is `held` on the row that the caller hands `postRows`, and this runs in its `check`, when the balance is written.
 */

/** An inspection, or a row of what is on hand. */
type GoodsToHold = Pick<AppRecord<'erp_inspection'>, 'item' | 'warehouse' | 'organization_id'> & Partial<Omit<AppRecord<'erp_inspection'>, 'item' | 'warehouse' | 'organization_id'>>;

/**
 * Rule 220: whoever is responsible for the plan of the inspection. For goods that were put aside by hand, for the plan of the item when it is received, else when it is made,
 * else the keeper of the warehouse. Null for somebody who has left the company or is banned, as in rule 25: then the notice goes to the administrators.
 */
const responsibleFor = async (ctx: Ctx, { item, warehouse, plan, organization_id }: GoodsToHold, inspection: string | null) => {
  const ofItem = inspection ? null : (await ctx.api.object('erp_item').findOne({ where: { id: item } }))!;
  const inspected_by = ofItem ? ofItem.inspect_when_received || ofItem.inspect_when_made : plan;
  const meant = inspected_by
    ? (await ctx.api.object('erp_inspection_plan').findOne({ where: { id: inspected_by } }))!.responsible
    : (await ctx.api.object('erp_warehouse').findOne({ where: { id: warehouse! } }))!.keeper;
  if (!meant) return null;
  const user = await rowsOf(ctx, 'sys_user').findOne({ where: { id: meant }, fields: ['id', 'banned'] });
  const members = await rowsOf(ctx, 'sys_member').find({ where: { user_id: meant }, fields: ['user_id', 'organization_id'] });
  return user && !user.banned && members.some((member) => member.organization_id === organization_id) ? meant : null;
};

export const makeHold = async (ctx: Ctx, { goods, quantity, reason, what_is_wrong, pictures, inspection = null }: {
    /** Where the goods and what is known of them come from: the inspection as `takeInspection` answered it, or a row of what is on hand. */
    goods: GoodsToHold;
    /** In the base unit. The caller has checked it. */
    quantity: number;
    /** What a person chose. The platform does not look at the options of a dialog's field, so another text is refused here (HOLD_REASON_NOT_POSSIBLE). */
    reason?: string | null;
    what_is_wrong?: string | null;
    /** The ids of files, in the order they are to be shown. */
    pictures?: string[] | null;
    /** The inspection that rejected the goods, or null for what was put aside by hand. */
    inspection?: string | null;
  }): Promise<{ id: string; hold_number: string | null }> => {
  if (!HOLD_REASONS.some(({ value }) => value === reason)) throw { code: 'HOLD_REASON_NOT_POSSIBLE' };
  const kept = Object.fromEntries(([
    'item', 'warehouse', 'batch', 'shelf', 'unit', 'supplier', 'work_order', 'operation', 'where_they_stand',
    'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number',
  ] as const).map((field) => [field, goods[field] ?? null]));
  const { id, hold_number } = await ctx.api.object('erp_hold').insert({
    ...kept, kind: goods.operation ? 'pieces' : 'goods', status: 'open', quantity, left_quantity: quantity, not_ok_quantity: quantity,
    reason, what_is_wrong: String(what_is_wrong ?? '').trim() || null, pictures: pictures?.length ? pictures : null, inspection, responsible: await responsibleFor(ctx, goods, inspection),
  } as AppRecordWrite<'erp_hold'>);
  return { id, hold_number };
};
