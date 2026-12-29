import type { ActionContext } from '@objectstack/spec/ui';
import type { JobContext } from '@objectstack/spec/system';
import { mayPress } from '../not-built-yet.js';
import { ofCompany, setFree } from './collecting.js';
import { ACTION_TIME, isDuplicate, refuseBusy, textOf, working, workOnAll, workOnNoting, type WorkOn } from './export-steps.js';
import { deleteFiles } from './deleting.js';

/** Taking an export back: rule 90 of docs/stages/03/design.md. export.ts says how its work goes. */
const takesBack: WorkOn = async (ctx, id, until) => {
  const found = await ctx.api.object('erp_accounting_export').findOne({ where: { id } });
  if (!found) return true;
  const { made, step, finish, isTime } = working(ctx, found, until);
  if (found.status === 'taking_back') {
    if (!(await setFree(ctx, made, step, isTime)) || !(await finish({ status: 'taken_back', clearing: true, closings: null }))) return false;
    return takesBack(ctx, id, until);
  }
  if (found.status === 'taken_back' && found.clearing && (await deleteFiles(ctx, made, step, isTime))) await finish({ clearing: null });
  return true;
};

export const takeExportBack = async (_input: unknown, ctx: ActionContext<'erp_accounting_export'>) => {
  mayPress(ctx, ['erp_manage_money']);
  const until = Date.now() + ACTION_TIME;
  const Exports = ctx.api.object('erp_accounting_export');
  const id = ctx.recordId!;
  const pressed = (await Exports.findOne({ where: { id } }))!;
  const params = { export: pressed.export_number! };
  try {
    await ctx.api.transaction(async () => {
      if ((await Exports.update({ status: 'taking_back', busy: true, failure: null }, { multi: true, where: { id, $or: [{ status: 'made' }, { status: 'making', failure: { $ne: null } }] } })) !== 1) {
        // It is still being made, and has not stopped, or it is being taken back itself.
        if ((await Exports.findOne({ where: { id } }))?.busy) await refuseBusy(ctx, pressed);
        throw { code: 'EXPORT_NOT_MADE', params };
      }
      // Nobody makes another one from here on.
      const [newer] = await Exports.find({
        where: { ...ofCompany(pressed), status: { $ne: 'taken_back' }, export_number: { $gt: pressed.export_number! } }, orderBy: [{ field: 'export_number', order: 'desc' }], fields: ['export_number'], limit: 1,
      });
      if (newer) throw { code: 'EXPORT_NOT_NEWEST', params: { ...params, newest: newer.export_number } };
    }, { require: true });
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    return refuseBusy(ctx, pressed);
  }
  let isDone;
  try {
    isDone = await workOnNoting(takesBack, ctx, id, until);
  } catch (error) {
    ctx.log.error(`The export ${pressed.export_number} stopped while it was taken back: ${textOf(error)}`);
    return { id, export_number: pressed.export_number, status: 'taking_back', outcome: 'stopped' };
  }
  return { id, export_number: pressed.export_number, ...(isDone ? { status: 'taken_back' } : { status: 'taking_back', outcome: 'goes_on' }) };
};

/** Every minute: goes on with one that a button had no time for, or that a server left when it stopped, and deletes the files of those that were taken back. */
export const clearExports = (ctx: JobContext) => workOnAll(ctx, takesBack, { $or: [{ busy: true, status: 'taking_back' }, { clearing: true }] });
