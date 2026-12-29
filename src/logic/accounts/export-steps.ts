import type { JobContext } from '@objectstack/spec/system';
import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { ofCompany, type Export, type Step } from './collecting.js';

/** What making an export and taking it back have in common: export.ts says how both work. ⛔ Neither imports the other: the bundle of a button or a job may have 128 KB, and making one nearly fills it. */
export const [ACTION_TIME, JOB_TIME] = [8_000, 8 * 60_000];

/** An export as it was found, and how its work goes in steps. Each holds the export, so that nobody else works on it meanwhile. */
export const working = (ctx: Ctx, found: AppRecord<'erp_accounting_export'>, until: number) => {
  const { id, status } = found;
  const Exports = ctx.api.object('erp_accounting_export');
  const made: Export = { id, through: dayText(found.through), organization_id: found.organization_id, created_at: String(found.created_at) };
  const stepWhile = (isStill: { collected_at?: null }): Step => (work) => ctx.api.transaction(async () => {
    if ((await Exports.update({ status, failure: null }, { multi: true, where: { id, status, ...isStill } })) !== 1) return false;
    await work();
    return true;
  }, { require: true });
  const step = stepWhile({});
  const finish = (values: { status: 'made' } | { status: 'taken_back'; clearing: true; closings: null } | { clearing: null }) => step(() => Exports.update({ ...values, busy: null }, { multi: true, where: { id, status } }));
  return { made, step, stepWhile, finish, isTime: () => Date.now() < until };
};
/** Does what is left to do on an export, until the time is over. Answers whether it is made or taken back. */
export type WorkOn = (ctx: Ctx, id: string, until: number) => Promise<boolean>;

/** Does that, and writes on the export what stopped it. */
export const workOnNoting = async (workOn: WorkOn, ctx: Ctx, id: string, until: number): Promise<boolean> => {
  try {
    return await workOn(ctx, id, until);
  } catch (error) {
    // Not on one that another server has finished meanwhile. When this cannot be written either, the first error says more.
    await ctx.api.object('erp_accounting_export').update({ failure: textOf(error).slice(0, 1000) }, { multi: true, where: { id, $or: [{ busy: true }, { clearing: true }] } }).catch(() => {});
    throw error;
  }
};
export const textOf = (error: unknown) => String((error as Error | undefined)?.message || (error as { code?: string } | undefined)?.code || error);

/** Whether the unique index of `busy` refused it. */
export const isDuplicate = (error: unknown) => (error as { code?: string } | undefined)?.code === 'DUPLICATE_RECORD';
export const refuseBusy = async (ctx: Ctx, organization: { organization_id: Export['organization_id'] }): Promise<never> => {
  const busy = await ctx.api.object('erp_accounting_export').findOne({ where: { ...ofCompany(organization), busy: true } });
  throw busy ? { code: 'EXPORT_BUSY', reason: busy.failure && busy.status === 'making' ? 'stopped' : busy.status, params: { export: busy.export_number } } : { code: 'EXPORT_BUSY' };
};

/** What a job does every minute with those of the exports that the condition selects. One that a button may still be working on waits for the next run. */
export const workOnAll = async (ctx: JobContext, workOn: WorkOn, where: object) => {
  const until = Date.now() + JOB_TIME;
  let failure: unknown;
  for (const { id, export_number, updated_at } of await ctx.api.object('erp_accounting_export').find({ where, orderBy: [{ field: 'export_number', order: 'asc' }], limit: 1000 })) {
    if (Date.now() - new Date(updated_at!).getTime() < 30_000) continue;
    try {
      await workOnNoting(workOn, ctx, id, until);
    } catch (error) {
      ctx.log.error(`The export ${export_number} could not be finished: ${textOf(error)}`);
      failure ??= error;
    }
  }
  if (failure) throw failure;
};
