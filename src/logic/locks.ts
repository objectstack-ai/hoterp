import type { AppObjectName, AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx } from './context.js';

/**
 * How a row is taken before anybody reads what depends on it (docs/stages/06-equipment/design.md, *Order of writes*).
 *
 * `take` writes a field as it is, on condition that it still is so. That write waits for whoever holds the row, and from then on nobody else changes it before
 * this transaction ends. ⛔ So read the row again only as `take` answers it. Inside a transaction only: a hook runs in that of the write, and an action or
 * a job opens one.
 *
 * The same as the text `LOCKS` of src/maintenance/locks.ts, which the bodies of quality that are still texts need. test/shared-code.test.ts holds the two together.
 */

/** Takes a row and answers it as it is then, or null when it is gone. `field` is the one that decides what may be done: `active` of a machine or a plan, `status` of a job. */
export const take = async <O extends AppObjectName>(ctx: Ctx, object: O, id: string, field: 'active' | 'status'): Promise<AppRecord<O> | null> => {
  const Rows = rowsOf(ctx, object);
  for (let tries = 1; tries <= 100; tries++) {
    const row = await Rows.findOne({ where: { id }, fields: ['id', field] });
    if (!row) return null;
    const taken = await Rows.update({ [field]: row[field] }, { multi: true, where: { id, [field]: row[field] } });
    if (taken === 1) return Rows.findOne({ where: { id } });
  }
  throw { code: 'DOCUMENT_BUSY', params: { document: 'this record' } };
};

/**
 * ⛔ **In this order: machine, job, plan, then all else.** Nobody waits for a machine while holding a job or a plan. Whatever begins or ends a standstill holds the
 * machine and writes to every unfinished job of it, so a Finish that took its job first met it halfway, and the database ended one of the two: 78 of 160 presses
 * (docs/stages/06-equipment/trials.md). The machine of a job or a plan never changes, so read it before anything is taken: an action finds it in `ctx.record`.
 * What a person changes on a job, a step or a part takes the job alone.
 */
export const takeMachine = (ctx: Ctx, id: string) => take(ctx, 'erp_equipment', id, 'active');
export const takeJob = (ctx: Ctx, id: string) => take(ctx, 'erp_maintenance_job', id, 'status');
export const takePlan = (ctx: Ctx, id: string) => take(ctx, 'erp_maintenance_plan', id, 'active');

/** Where inspections come in this order: docs/stages/06-quality/design.md and src/quality/locks.ts. */
export const takeInspectionPlan = (ctx: Ctx, id: string) => take(ctx, 'erp_inspection_plan', id, 'active');
