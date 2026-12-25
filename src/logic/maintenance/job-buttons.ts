import type { AppObjectName } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { dayText } from '../days.js';
import { takeJob, takeMachine, takePlan } from '../locks.js';
import type { Ctx } from '../context.js';
import { whenNext } from './due.js';
import { machineOf, type Job, type Machine, type Plan } from './machines.js';
import { beginStandstill, endStandstill, type Begins } from './standstills.js';

/**
 * What the buttons of a maintenance job, and Report a Fault, have in common. An action has the system's rights. So `pressedBy` checks for the caller that they
 * may see the record, which the platform read as the caller for `ctx.record`, and that they hold the capability.
 *
 * `takeOwn` takes the rows in the order of src/logic/locks.ts. The machine of a job never changes, so it is known before anything is taken.
 * ⛔ Nothing here names the cost of a job: whoever may not see it would get 404.
 */
type Pressed = Pick<ActionContext<AppObjectName>, 'user' | 'record' | 'recordLoadDenied'>;
export const callerMay = (ctx: Pick<Pressed, 'user'>, capability: string) => (ctx.user.systemPermissions ?? []).includes(capability);
export const pressedBy = (ctx: Pressed, capability?: string) => {
  if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (capability && !callerMay(ctx, capability)) throw { code: 'NOT_ALLOWED' };
};
export const isEmpty = (value: unknown) => value == null || !String(value).trim();

export const takeOwn = async (ctx: ActionContext<'erp_maintenance_job', unknown>) => {
  const machine = await takeMachine(ctx, ctx.record.equipment);
  const job = await takeJob(ctx, ctx.recordId);
  if (!machine || !job) throw { code: 'DOCUMENT_NOT_FOUND' };
  const plan = job.plan ? await takePlan(ctx, job.plan) : null;
  return { machine, job, plan, today: dayText(job.today) };
};

/** For a button of an unfinished job. */
export const refuseClosed = (job: Job) => {
  if (job.status === 'done') throw { code: 'JOB_ALREADY_DONE', params: { job: job.job_number } };
  if (job.status === 'cancelled') throw { code: 'JOB_IS_CANCELLED', params: { job: job.job_number } };
};
/** Rules 156 to 158, for a button that closes a job or opens it again, once the job says what it says now. */
export const planCountsOn = async (ctx: Ctx, plan: Plan | null) => {
  if (plan) await ctx.api.object('erp_maintenance_plan').update({ id: plan.id, ...(await whenNext(ctx, plan)) });
};
/** Rule 169, for a report and for Start. ⛔ Before a job is inserted, because it can refuse. `ofJob` then names the job on what was begun. */
export const standsStillFrom = async (ctx: Ctx, machine: Machine, how: Begins) => {
  const { id, begun } = await beginStandstill(ctx, machine, how);
  return {
    ofJob: async (maintenance_job: string) => {
      if (begun) await ctx.api.object('erp_equipment_standstill').update({ id, maintenance_job });
    },
  };
};

/** The answers of src/maintenance/runs-again.ts. */
export interface RunsAgain {
  runs_again?: boolean | null;
  runs_since?: string | null;
}
/** Rule 170, for Finish and Cancel. The answer counts only while the machine stands still. */
export const endsWith = async (ctx: Ctx & { input: RunsAgain }, machine: Machine, doneOn: string, today: string) => {
  const { runs_again, runs_since } = ctx.input;
  if (runs_since && !runs_again) throw { code: 'TIME_WITHOUT_ANSWER', reason: 'runs_again', params: { machine: machineOf(machine) } };
  if (!runs_again || !machine.standing_still_since) return;
  if (!runs_since && doneOn < today) throw { code: 'RUNS_SINCE_MISSING', params: { machine: machineOf(machine), date: doneOn } };
  await endStandstill(ctx, machine, runs_since);
};
