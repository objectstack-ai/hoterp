import { expect } from 'vitest';
import { day, type Role } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { addDays } from '../../oracle/calendar';
import { openWorkshop, type PlanOf } from '../workshop';

export const PLAN = 'erp_maintenance_plan';
export const JOB = 'erp_maintenance_job';
export const FIXED = { counted_from: 'fixed_dates' };
/** Today and the days around it, as the examples write them. */
export const T = (days = 0) => day(days);
const dayOf = (value: unknown) => (value == null ? null : String(value).slice(0, 10));

/** The workshop of the examples, in this process, with the maintenance check and what this card's examples say about plans and jobs. */
export const openPlans = async () => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const room = await openWorkshop();
  const engine = room.stack.kernel.getService<any>('objectql');
  const change = async (object: string, id: string, values: Record<string, unknown>, by: Role | User = 'maintenanceManager') => {
    const answer = await room.call(by, 'PATCH', `/data/${object}/${id}`, values);
    expect(answer, answer.message).toMatchObject({ ok: true });
  };
  const one = async (object: string, id: string) => (await room.rows(object, { id }))[0];
  /** Works out *next due* of a plan from its jobs, as they are now: a plan does so when it is saved as due at another day (rule 161), so this changes the day and takes it back. */
  const workOut = async (plan: string) => {
    const first = dayOf((await one(PLAN, plan)).first_due_on)!;
    for (const first_due_on of [addDays(first, 1), first]) await change(PLAN, plan, { first_due_on });
  };
  /** Closes a job as Finish and Cancel do (card 4). */
  const close = async (job: { id: string; plan?: string }, values: Record<string, unknown>) => {
    await room.asSystem(JOB, { id: job.id, ...values });
    if (job.plan) await workOut(job.plan);
  };
  return {
    ...room,
    engine,
    one,
    change,
    workOut,
    /** The hourly check. The job service keeps a failure to its log, so this looks there. Answers the jobs it has made. */
    async check() {
      const before = new Set((await room.rows(JOB)).map(({ id }) => id));
      await room.stack.kernel.getService<any>('job').trigger('erp_check_maintenance');
      const [last] = (await room.rows('sys_job_run', { job_name: 'erp_check_maintenance' })).sort((a, b) => (a.started_at < b.started_at ? 1 : -1));
      expect(last, last?.error).toMatchObject({ status: 'success' });
      return (await room.rows(JOB)).filter(({ id }) => !before.has(id));
    },
    makeNow: (plan: string, by: Role | User = 'technician') => room.press(PLAN, 'erp_make_maintenance_job_now', plan, by),
    finish: (job: { id: string; plan?: string }, done_on: string) => close(job, { status: 'done', done_on, work_done: 'Oiled' }),
    /** Rule 157: whether it was due is asked of the plan as it is now. */
    async cancel(job: { id: string; plan?: string }) {
      const plan = job.plan ? await one(PLAN, job.plan) : undefined;
      const cancelled_when_due = plan !== undefined && T() >= addDays(dayOf(plan.next_due_on)!, -(plan.days_before ?? 0));
      const [due_on] = cancelled_when_due ? [dayOf((await one(JOB, job.id)).due_on)!, dayOf(plan.next_due_on)!].sort() : [];
      const skipped = cancelled_when_due ? { skipped_on: due_on > T() ? due_on : T() } : {};
      await close(job, { status: 'cancelled', cancelled_on: T(), cancelled_when_due, ...skipped, cancellation_reason: 'Not this time' });
    },
    /** What a plan says it is next due, and was last done. */
    async due(plan: string) {
      const { next_due_on, last_done_on } = await one(PLAN, plan);
      return { next: dayOf(next_due_on), last: dayOf(last_done_on) };
    },
    /** The jobs of a plan in the order they were made. */
    jobsOf: async (plan: string) =>
      (await room.rows(JOB, { plan })).sort((a, b) => a.plan_job_number - b.plan_job_number).map((job) => ({
        ...job, plan, id: job.id as string, due_on: dayOf(job.due_on), planned_for: dayOf(job.planned_for), done_on: dayOf(job.done_on),
      }) as { id: string; plan: string; [field: string]: any }),
    ofLift: (plan: Partial<PlanOf> = {}) => room.plan({ machine: 'LIFT', ...plan }),
  };
};
export type Plans = Awaited<ReturnType<typeof openPlans>>;
