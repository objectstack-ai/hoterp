import { DUE } from './due.js';
import { LOCKS } from './locks.js';
import { STANDSTILLS } from './standstills.js';

/** What the buttons of rules 162 to 167 can refuse because of what they have in common. */
export const JOB_BUTTON_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY'] as const;
/** What a button that begins or ends a standstill passes on from its hook (rule 169, `standstills.ts`). */
export const STANDSTILL_REFUSALS = ['STANDSTILL_OVERLAPS', 'STANDSTILL_IN_FUTURE', 'STANDSTILL_WITHOUT_LENGTH'] as const;

/**
 * What the buttons of a maintenance job, and Report a Fault, have in common. An action body has the system's rights. So `pressedBy` checks for the caller that they
 * may see the record, which the platform read as the caller for `ctx.record`, and that they hold the capability.
 *
 * `takeOwn` takes the rows in the order of `locks.ts`. The machine of a job never changes, so it is known before anything is taken.
 * ⛔ No text here names the cost of a job: whoever may not see it would get 404.
 */
const JOB_BUTTON = `
const Jobs = ctx.api.object('erp_maintenance_job');
const callerMay = (capability) => (ctx.user.systemPermissions ?? []).includes(capability);
const pressedBy = (capability) => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (capability && !callerMay(capability)) throw { code: 'NOT_ALLOWED' };
};
const isEmpty = (value) => value == null || !String(value).trim();
const dayText = (day) => String(day).slice(0, 10);

const takeOwn = async () => {
  const machine = await takeMachine(ctx.record.equipment);
  const job = await takeJob(ctx.recordId);
  if (!machine || !job) throw { code: 'DOCUMENT_NOT_FOUND' };
  const plan = job.plan ? await takePlan(job.plan) : null;
  return { machine, job, plan, today: dayText(job.today) };
};
`;

/** For a button of an unfinished job: `refuseClosed(job)`. */
export const REFUSE_CLOSED = `
const refuseClosed = (job) => {
  if (job.status === 'done') throw { code: 'JOB_ALREADY_DONE', params: { job: job.job_number } };
  if (job.status === 'cancelled') throw { code: 'JOB_IS_CANCELLED', params: { job: job.job_number } };
};
`;
/** Rules 156 to 158, for a button that closes a job or opens it again: `planCountsOn(plan)`, once the job says what it says now. */
export const COUNTS_ON = `${DUE}
const planCountsOn = async (plan) => {
  if (plan) await ctx.api.object('erp_maintenance_plan').update({ id: plan.id, ...(await whenNext(plan)) });
};
`;
/** Rule 169, for a report and for Start: `standsStillFrom`. ⛔ Before a job is inserted, because it can refuse. `ofJob` then names the job on what was begun. */
export const BEGINS_STANDSTILL = `${STANDSTILLS}
const standsStillFrom = async (machine, how) => {
  const { id, begun } = await beginStandstill(machine, how);
  return { ofJob: async (maintenance_job) => { if (begun) await ctx.api.object('erp_equipment_standstill').update({ id, maintenance_job }); } };
};
`;
/** Rule 170, for Finish and Cancel, with the answers of `runs-again.ts`: `endsWith`. The answer counts only while the machine stands still. */
export const ENDS_STANDSTILL = `${STANDSTILLS}
const endsWith = async (machine, doneOn, today) => {
  if (input.runs_since && !input.runs_again) throw { code: 'TIME_WITHOUT_ANSWER', reason: 'runs_again', params: { machine: machineOf(machine) } };
  if (!input.runs_again || !machine.standing_still_since) return;
  if (!input.runs_since && doneOn < today) throw { code: 'RUNS_SINCE_MISSING', params: { machine: machineOf(machine), date: doneOn } };
  await endStandstill(machine, input.runs_since);
};
`;

/**
 * For a button that tells somebody (rule 174). `ctx.text` reads the company's language over a connection of its own, so a body that asks for a text inside its
 * transaction waits for a second one while it holds the first: on a database with one it never ends, and enough people at once use up any number of them
 * (PLATFORM-GAP objectstack-ai/objectstack#45011). ⛔ So take the texts before the transaction, `await ctx.text('title', holes('job'))`, and fill them inside,
 * `filled(title, { job })`.
 */
export const TEXTS_BEFORE = `
const holes = (...names) => Object.fromEntries(names.map((name) => [name, '{{' + name + '}}']));
const filled = (text, values) => text.replace(/{{(\\w+)}}/g, (hole, name) => String(values[name] ?? hole));
`;

/** The body of such a button: its own text, behind the ones it needs. It declares its names in a scope of its own. */
export const jobButtonBody = (source: string, ...needs: string[]) => ({
  language: 'js' as const,
  source: `${LOCKS}${needs.join('')}${JOB_BUTTON}
return (async () => {${source}})();`,
  capabilities: ['api.read', 'api.write', 'api.transaction'] as ('api.read' | 'api.write' | 'api.transaction')[],
  timeoutMs: 30_000,
});
