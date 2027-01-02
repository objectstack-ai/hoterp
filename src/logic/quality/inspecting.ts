import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { takeInspectionPlan } from '../locks.js';
import { inChunks } from '../records.js';

/**
 * How inspections are made (rules 203, 208, 209 and 213 of docs/stages/06-quality/design.md), and how a plan is taken for one.
 */

/** What an inspection says of its goods, and takes over from whatever they were before. */
const SAME_GOODS = [
  'item', 'warehouse', 'batch', 'shelf', 'unit', 'supplier', 'customer', 'work_order', 'operation', 'source_object', 'source_record', 'source_line', 'source_line_number',
  'source_document_number', 'where_they_stand',
] as const;

export interface NewInspection {
  /**
   * An inspection, a hold or a balance row. Its item, warehouse, batch and unit, and where it has them, whose goods they are, what they came from and where they stand,
   * are those of the new inspection.
   */
  goods: { [field in (typeof SAME_GOODS)[number]]?: unknown };
  /** In the base unit. */
  quantity: number;
  kind: 'received' | 'returned_by_customer' | 'made' | 'in_stock';
  /** The id of the plan. */
  plan: string;
  /** The hold that sent the goods back to be inspected again. */
  hold?: string | null;
  note?: string | null;
}

/**
 * Makes open inspections and answers their ids, in the same order. It runs inside the caller's transaction, in the `check` of `postRows`, so after the balances. ⛔ It
 * writes no balance: what waits is in the caller's posting row. An action that lets somebody choose the plan calls `activePlan` first.
 */
export const makeInspections = async (ctx: Ctx, wanted: NewInspection[]): Promise<string[]> => {
  const ids: string[] = [];
  const made = wanted.map(({ goods, quantity, kind, plan, hold, note }) => ({
    ...Object.fromEntries(SAME_GOODS.map((field) => [field, goods[field] ?? null])), kind, plan, quantity, hold: hold || null, note: note || null, status: 'open',
  }) as AppRecordWrite<'erp_inspection'>);
  for (const some of inChunks(made, 100)) ids.push(...(await ctx.api.object('erp_inspection').insert(some)).map(({ id }) => id));
  return ids;
};

/**
 * Rule 201: takes a plan that somebody chooses, and refuses one that is not active. So nobody makes it inactive before this transaction ends. Call it before the
 * balances are written.
 */
export const activePlan = async (ctx: Ctx, id: string): Promise<AppRecord<'erp_inspection_plan'>> => {
  const plan = await takeInspectionPlan(ctx, id);
  if (!plan) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!plan.active) throw { code: 'INSPECTION_PLAN_INACTIVE', params: { plan: plan.name } };
  return plan;
};
