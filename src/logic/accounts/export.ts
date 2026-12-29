import type { ActionContext } from '@objectstack/spec/ui';
import type { JobContext } from '@objectstack/spec/system';
import { mustSeeCosts } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { organizationOf } from '../exchange-rates.js';
import { mayPress } from '../not-built-yet.js';
import { refuseFuture } from '../stock/posting.js';
import { accountsOf } from './account-names.js';
import { collect } from './collecting.js';
import { ACTION_TIME, isDuplicate, refuseBusy, textOf, working, workOnAll, workOnNoting, type WorkOn } from './export-steps.js';
import { writeFiles } from './files.js';
import { makeJournals } from './journal.js';

/**
 * What goes to the accounting software, and taking it back: rules 90 to 92 of docs/stages/03/design.md. Card 15 of stage 3 owns this directory's files for the export.
 *
 * Making an export collects its documents, then their matches and write-offs, then writes its files and makes its cost journals, which go by the accounts that the files have. Taking it back frees them, and then it is taken back; its files are deleted after that (taking-back.ts), because it takes the
 * database longer than everything else and nobody waits for it. A month of a large company takes longer than an action may run. So the work goes in steps, each in a transaction of its own that holds the export
 * (collecting.ts, journal.ts, files.ts). A button works for some seconds, which is enough for most exports, and a job that looks every minute does the rest, as it does after a server was stopped half way. A step that is done already is found done, and a step that belongs to an earlier part of the work is refused (`stepWhile`), so it does no harm when two servers work on one export.
 *
 * When a step fails, the export keeps its state and says what stopped it (`failure`), and the job tries again every minute. The next step that is done takes that away. One that stopped while it was being made can be taken back.
 *
 * One export at a time is made or taken back: `busy` is true on it, and a unique index lets no second one be so. `clearing` is true on one that is taken back while it still has files.
 */
const makes: WorkOn = async (ctx, id, until) => {
  const Exports = ctx.api.object('erp_accounting_export');
  const found = await Exports.findOne({ where: { id } });
  if (found?.status !== 'making') return true;
  const { made, step, stepWhile, finish, isTime } = working(ctx, found, until);
  if (!found.collected_at) {
    // Once another server has found everything and writes the files, what a slower one still brings would be in the export and in no file.
    const collecting = stepWhile({ collected_at: null });
    const collected = await collect(ctx, made, collecting, isTime);
    if (!collected) return false;
    await collecting(() => Exports.update(collected, { multi: true, where: { id, status: 'making' } }));
  }
  const accounts = await accountsOf(ctx, made);
  return (await writeFiles(ctx, made, accounts, step, isTime)) && (await makeJournals(ctx, made, accounts, step, isTime)) && finish({ status: 'made' });
};

export const makeExport = async (input: { through: string; note?: string }, ctx: ActionContext<undefined, { through: string; note?: string }>) => {
  mayPress(ctx, ['erp_enter_money'], 'list');
  mustSeeCosts(ctx);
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
    isDone = await workOnNoting(makes, ctx, made.id, until);
  } catch (error) {
    ctx.log.error(`The export ${made.export_number} stopped: ${textOf(error)}`);
    return { id: made.id, export_number: made.export_number, status: 'making', outcome: 'stopped' };
  }
  if (!isDone) return { id: made.id, export_number: made.export_number, status: 'making', outcome: 'goes_on' };
  // The spreadsheets have a row for everything that is in it, so without a file nothing is.
  const isEmpty = !(await ctx.api.object('erp_export_file').findOne({ where: { accounting_export: made.id }, fields: ['id'] }));
  return { id: made.id, export_number: made.export_number, status: 'made', ...(isEmpty ? { outcome: 'empty' } : {}) };
};

/** Every minute: goes on with an export that a button had no time for, or that a server left when it stopped. */
export const workOnExports = (ctx: JobContext) => workOnAll(ctx, makes, { busy: true, status: 'making' });
