import type { AppFieldName, AppObjectName, AppWhere } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from '../context.js';
import { byId, rowsById } from '../records.js';

/**
 * Rule 204 of docs/stages/06-quality/design.md: whose goods they are when some of what is on hand waits or is held. Read last, when a posting is refused anyway.
 *
 * The numbers of the unfinished inspections and of the open holds of these goods, ten of each at most, and the names of
 * whom to ask about them: all as texts. With `source_record` those of the goods that came with this document, or with
 * this line of it, whatever they are (rule 213).
 */
type Goods = { item: string; warehouse: string; batch: string | null; shelf?: string | null } | { warehouse: string; source_record: string; source_line?: string };
export const blockersOf = async (ctx: Ctx, of: Goods) => {
  const { warehouse } = of;
  // Pieces at an operation are in no stock yet, so nobody can take them out of it.
  const goods = 'source_record' in of
    ? { source_record: of.source_record, ...(of.source_line ? { source_line: of.source_line } : {}) }
    : { item: of.item, warehouse, batch: of.batch || null, shelf: of.shelf || null, operation: null };
  const first = <O extends AppObjectName>(object: O, number: AppFieldName<O>, where: AppWhere<O>, more: AppFieldName<O>) => rowsOf(ctx, object).find({
    where: { ...goods, ...where }, orderBy: [{ field: number, order: 'asc' }], fields: ['id', number, more], limit: 11,
  });
  const inspections = await first('erp_inspection', 'inspection_number', { status: { $in: ['open', 'in_progress'] } }, 'plan');
  const holds = await first('erp_hold', 'hold_number', { status: 'open' }, 'responsible');
  const plans = await byId(ctx, 'erp_inspection_plan', inspections.map(({ plan }) => plan), ['responsible']);
  const asked = [...[...plans.values()].map(({ responsible }) => responsible), ...holds.map(({ responsible }) => responsible)];
  // Somebody who has left the company is taken off a hold. Then the keeper of the warehouse knows who decides.
  if (!asked.some(Boolean)) asked.push((await ctx.api.object('erp_warehouse').findOne({ where: { id: warehouse }, fields: ['id', 'keeper'] }))!.keeper);
  const people = await rowsById(ctx, 'sys_user', asked, ['name']);
  const listed = (names: string[]) => [...names.slice(0, 10), ...(names.length > 10 ? ['…'] : [])].join(', ');
  return {
    inspections: listed(inspections.map(({ inspection_number }) => inspection_number)),
    holds: listed(holds.map(({ hold_number }) => hold_number)),
    ask: listed([...people.values()].map(({ name }) => name)),
  };
};
