import type { ActionContext } from '@objectstack/spec/ui';
import type { JobContext } from '@objectstack/spec/system';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { organizationOf } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { refuseFuture } from '../stock/posting.js';
import { accountsOf } from './account-names.js';
import { collect, ofCompany, setFree, type Export, type Step } from './collecting.js';
import { deleteFiles, writeFiles } from './files.js';
import { makeJournals } from './journal.js';

/**
 * What goes to the accounting software, and taking it back: rules 90 to 92 of docs/stages/03/design.md. Card 15 of stage 3 owns this directory's files for the export.
 *
 * Making an export collects its documents, then their matches and write-offs, then writes its files and makes its cost journals, which go by the accounts that the files have. Taking it back frees them, and then it is taken back; its files are deleted after that, because it takes the
 * database longer than everything else and nobody waits for it. A month of a large company takes longer than an action may run. So the work goes in steps, each in a transaction of its own that holds the export
 * (collecting.ts, journal.ts, files.ts). A button works for some seconds, which is enough for most exports, and the job that looks every minute does the rest, as it does after a server was stopped half way. A step that is done already is found done, and a step that belongs to an earlier part of the work is refused (`stepWhile`), so it does no harm when two servers work on one export.
 *
 * When a step fails, the export keeps its state and says what stopped it (`failure`), and the job tries again every minute. The next step that is done takes that away. One that stopped while it was being made can be taken back.
 *
 * One export at a time is made or taken back: `busy` is true on it, and a unique index lets no second one be so. `clearing` is true on one that is taken back while it still has files.
 */
const BUSY = ['making', 'taking_back'];
const [ACTION_TIME, JOB_TIME] = [8_000, 8 * 60_000];

/** Does what is left to do on an export, until the time is over. Answers whether it is made or taken back. */
const workOn = async (ctx: Ctx, id: string, until: number): Promise<boolean> => {
  const Exports = ctx.api.object('erp_accounting_export');
  const found = await Exports.findOne({ where: { id } });
  if (!found) return true;
  const { status } = found;
  const made: Export = { id, through: dayText(found.through), organization_id: found.organization_id, created_at: String(found.created_at) };
  const isTime = () => Date.now() < until;
  /** Holds the export, so that nobody else works on it meanwhile. */
  const stepWhile = (isStill: { collected_at?: null }): Step => (work) => ctx.api.transaction(async () => {
    if ((await Exports.update({ status, failure: null }, { multi: true, where: { id, status, ...isStill } })) !== 1) return false;
    await work();
    return true;
  }, { require: true });
  const step = stepWhile({});
  const finish = (values: { status: 'made' } | { status: 'taken_back'; clearing: true; closings: null } | { clearing: null }) => step(() => Exports.update({ ...values, busy: null }, { multi: true, where: { id, status } }));

  if (status === 'taking_back') {
    if (!(await setFree(ctx, made, step, isTime)) || !(await finish({ status: 'taken_back', clearing: true, closings: null }))) return false;
    return workOn(ctx, id, until);
  }
  if (status === 'taken_back') {
    if (found.clearing && (await deleteFiles(ctx, made, step, isTime))) await finish({ clearing: null });
    return true;
  }
  if (!BUSY.includes(status!)) return true;
  if (!found.collected_at) {
    // Once another server has found everything and writes the files, what a slower one still brings would be in the export and in no file.
    const collecting = stepWhile({ collected_at: null });
    const collected_at = await collect(ctx, made, collecting, isTime);
    if (!collected_at) return false;
    await collecting(() => Exports.update({ collected_at }, { multi: true, where: { id, status } }));
  }
  const accounts = await accountsOf(ctx, made);
  return (await writeFiles(ctx, made, accounts, step, isTime)) && (await makeJournals(ctx, made, accounts, step, isTime)) && finish({ status: 'made' });
};

/** Does that, and writes on the export what stopped it. */
const workOnNoting = async (ctx: Ctx, id: string, until: number): Promise<boolean> => {
  try {
    return await workOn(ctx, id, until);
  } catch (error) {
    // Not on one that another server has finished meanwhile. When this cannot be written either, the first error says more.
    await ctx.api.object('erp_accounting_export').update({ failure: textOf(error).slice(0, 1000) }, { multi: true, where: { id, $or: [{ busy: true }, { clearing: true }] } }).catch(() => {});
    throw error;
  }
};
const textOf = (error: unknown) => String((error as Error | undefined)?.message || (error as { code?: string } | undefined)?.code || error);

/** Whether the unique index of `busy` refused it. */
const isDuplicate = (error: unknown) => (error as { code?: string } | undefined)?.code === 'DUPLICATE_RECORD';
const refuseBusy = async (ctx: Ctx, organization: { organization_id: Export['organization_id'] }): Promise<never> => {
  const busy = await ctx.api.object('erp_accounting_export').findOne({ where: { ...ofCompany(organization), busy: true } });
  throw busy ? { code: 'EXPORT_BUSY', reason: busy.failure && busy.status === 'making' ? 'stopped' : busy.status, params: { export: busy.export_number } } : { code: 'EXPORT_BUSY' };
};

export const makeExport = async (input: { through: string; note?: string }, ctx: ActionContext<undefined, { through: string; note?: string }>) => {
  mayPress(ctx, ['erp_enter_money'], 'list');
  const until = Date.now() + ACTION_TIME;
  const through = dayText(input.through);
  refuseFuture(through, dayOf(ctx, Date.now()));
  const company = { organization_id: organizationOf(ctx) };
  let made;
  try {
    made = await ctx.api.object('erp_accounting_export').insert({ through, note: input.note || null, status: 'making', busy: true });
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    return refuseBusy(ctx, company);
  }
  let isDone;
  try {
    isDone = await workOnNoting(ctx, made.id, until);
  } catch (error) {
    ctx.log.error(`The export ${made.export_number} stopped: ${textOf(error)}`);
    return { id: made.id, export_number: made.export_number, status: 'making', outcome: 'stopped' };
  }
  if (!isDone) return { id: made.id, export_number: made.export_number, status: 'making', outcome: 'goes_on' };
  // The spreadsheets have a row for everything that is in it, so without a file nothing is.
  const isEmpty = !(await ctx.api.object('erp_export_file').findOne({ where: { accounting_export: made.id }, fields: ['id'] }));
  return { id: made.id, export_number: made.export_number, status: 'made', ...(isEmpty ? { outcome: 'empty' } : {}) };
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
    isDone = await workOnNoting(ctx, id, until);
  } catch (error) {
    ctx.log.error(`The export ${pressed.export_number} stopped while it was taken back: ${textOf(error)}`);
    return { id, export_number: pressed.export_number, status: 'taking_back', outcome: 'stopped' };
  }
  return { id, export_number: pressed.export_number, ...(isDone ? { status: 'taken_back' } : { status: 'taking_back', outcome: 'goes_on' }) };
};

/** Every minute: goes on with the exports that a button had no time for, or that a server left when it stopped, and deletes the files of those that were taken back. One that a button may still be working on waits for the next run. */
export const workOnExports = async (ctx: JobContext) => {
  const until = Date.now() + JOB_TIME;
  let failure: unknown;
  for (const { id, export_number, updated_at } of await ctx.api.object('erp_accounting_export').find({ where: { $or: [{ busy: true }, { clearing: true }] }, orderBy: [{ field: 'export_number', order: 'asc' }], limit: 1000 })) {
    if (Date.now() - new Date(updated_at!).getTime() < 30_000) continue;
    try {
      await workOnNoting(ctx, id, until);
    } catch (error) {
      ctx.log.error(`The export ${export_number} could not be finished: ${textOf(error)}`);
      failure ??= error;
    }
  }
  if (failure) throw failure;
};
