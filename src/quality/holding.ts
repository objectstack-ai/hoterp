import { HOLD_REASONS } from '../objects/hold.object.js';

/**
 * The one text that makes a hold: *Hold Goods* (rule 212 of docs/stages/06-quality/design.md) and Finish of an inspection (rule 207) call it. The source text goes behind the
 * posting routine. ⛔ Never copy it by hand.
 *
 * It writes the hold and nothing else. That the goods are held is `held` on the row that the caller hands `postRows`, and this runs in its `check`, when the balance is written.
 */
export interface Holding {
  makeHold(hold: {
    /** Where the goods and what is known of them come from: the inspection as `takeInspection` answered it, or a row of what is on hand. */
    goods: Record<string, unknown>;
    /** In the base unit. The caller has checked it. */
    quantity: number;
    /** What a person chose. The platform does not look at the options of a dialog's field, so another text is refused here (HOLD_REASON_NOT_POSSIBLE). */
    reason: string;
    what_is_wrong?: string | null;
    /** The ids of files, in the order they are to be shown. */
    pictures?: string[] | null;
    /** The inspection that rejected the goods, or null for what was put aside by hand. */
    inspection?: string | null;
  }): Promise<{ id: string; hold_number: string }>;
}

export const HOLDING = `
/**
 * Rule 220: whoever is responsible for the plan of the inspection. For goods that were put aside by hand, for the plan of the item when it is received, else when it is made,
 * else the keeper of the warehouse. Null for somebody who has left the company or is banned, as in rule 25: then the notice goes to the administrators.
 */
const responsibleFor = async ({ item, warehouse, plan, organization_id }, inspection) => {
  const read = (object, id) => ctx.api.object(object).findOne({ where: { id } });
  const ofItem = inspection ? {} : await read('erp_item', item);
  const inspected_by = inspection ? plan : ofItem.inspect_when_received || ofItem.inspect_when_made;
  const meant = inspected_by ? (await read('erp_inspection_plan', inspected_by)).responsible : (await read('erp_warehouse', warehouse)).keeper;
  if (!meant) return null;
  const user = await ctx.api.object('sys_user').findOne({ where: { id: meant }, fields: ['id', 'banned'] });
  const members = await ctx.api.object('sys_member').find({ where: { user_id: meant }, fields: ['user_id', 'organization_id'] });
  return user && !user.banned && members.some((member) => member.organization_id === organization_id) ? meant : null;
};
const makeHold = async ({ goods, quantity, reason, what_is_wrong, pictures, inspection = null }) => {
  if (!${JSON.stringify(HOLD_REASONS.map(({ value }) => value))}.includes(reason)) throw { code: 'HOLD_REASON_NOT_POSSIBLE' };
  const kept = Object.fromEntries([
    'item', 'warehouse', 'batch', 'unit', 'supplier', 'work_order', 'operation', 'where_they_stand',
    'source_object', 'source_record', 'source_line', 'source_line_number', 'source_document_number',
  ].map((field) => [field, goods[field] ?? null]));
  const { id, hold_number } = await ctx.api.object('erp_hold').insert({
    ...kept, kind: goods.operation ? 'pieces' : 'goods', status: 'open', quantity, left_quantity: quantity, not_ok_quantity: quantity,
    reason, what_is_wrong: String(what_is_wrong ?? '').trim() || null, pictures: pictures?.length ? pictures : null, inspection, responsible: await responsibleFor(goods, inspection),
  });
  return { id, hold_number };
};
`;
