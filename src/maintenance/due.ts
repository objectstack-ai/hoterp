import { RUNS } from './meters.js';

/**
 * When something is due: rules 156 to 158 of docs/stages/06-equipment/design.md. One source text for every body that needs it: the hooks of a plan and of a new job,
 * the maintenance check, Finish, Cancel, Reopen, Correct Reading and Make Job Now. ⛔ Never copy it by hand.
 *
 * Its text goes behind `LOCKS`, and brings only the names below and those of `RUNS`. Days are texts, YYYY-MM-DD. A plan has a time, a run or both, so either half of
 * *next due* may be null.
 */
export interface Due {
  /** Rule 158: the day `times` intervals after `day`. It keeps the day of the month, or takes the last one of a shorter month. */
  addTime(day: string, plan: { every: number; every_unit: 'days' | 'weeks' | 'months' | 'years' }, times?: number): string;
  /** Whether the machine has run as far as the plan makes its job. `run` is null for a machine without any reading. */
  isDueByRun(plan: { next_due_run: number | null; run_before: number | null }, run: number | null): boolean;
  /** Rule 159: whether the maintenance check makes a job of the plan on this day and at this run. It does not ask for the plan's or the machine's state. */
  isDue(plan: { next_due_on: string | null; days_before: number | null; next_due_run: number | null; run_before: number | null }, today: string, run: number | null): boolean;
  /**
   * Rule 157: what Cancel writes on a job of the plan, as the plan is before it. A job that is due by neither skips nothing. Of the date and the run, what was reached
   * counts on from when it was due, if that is still to come, and what was not reached starts again now, as after a Finish of today.
   */
  skips(
    plan: { next_due_on: string | null; days_before: number | null; next_due_run: number | null; run_before: number | null }, job: { due_on: string | null; due_run: number | null }, today: string, run: number | null,
  ): { cancelled_when_due: boolean; skipped_on: string | null; skipped_at: number | null };
  /** Rule 156: the last job of the plan, by number, that was done, or that was cancelled when it was due. *Next due* is counted from it. */
  countedFrom(plan: { id: string }): Promise<Record<string, unknown> | undefined>;
  /**
   * Rules 156 and 157: works out `next_due_on`, `next_due_run` and `last_done_on` from the jobs of the plan as they are in the database, so whoever finishes, cancels or
   * reopens a job writes that first. The plan has been taken before. Answers what is to be written on it.
   */
  whenNext(plan: Record<string, unknown>): Promise<{ next_due_on: string | null; next_due_run: number | null; last_done_on: string | null }>;
}
export const DUE = `${RUNS}
const addTime = (day, { every, every_unit }, times = 1) => {
  const [year, month, date] = day.split('-').map(Number);
  const time = Number(every) * times;
  if (every_unit === 'days' || every_unit === 'weeks')
    return new Date(Date.UTC(year, month - 1, date + time * (every_unit === 'weeks' ? 7 : 1))).toISOString().slice(0, 10);
  const months = month - 1 + time * (every_unit === 'years' ? 12 : 1);
  const lastOfMonth = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, months, Math.min(date, lastOfMonth))).toISOString().slice(0, 10);
};
const isDueByRun = ({ next_due_run, run_before }, run) => next_due_run != null && run != null && Number(run) >= minus(next_due_run, run_before || 0);
const isDueByTime = ({ next_due_on, days_before }, today) =>
  next_due_on != null && addTime(String(next_due_on).slice(0, 10), { every: 1, every_unit: 'days' }, -(days_before || 0)) <= today;
const isDue = (plan, today, run) => isDueByTime(plan, today) || isDueByRun(plan, run);
const skips = (plan, job, today, run) => {
  const [byTime, byRun] = [isDueByTime(plan, today), isDueByRun(plan, run)];
  if (!byTime && !byRun) return { cancelled_when_due: false, skipped_on: null, skipped_at: null };
  const [due_on] = [job.due_on, plan.next_due_on].filter((day) => day != null).map((day) => String(day).slice(0, 10)).sort();
  const due_run = Math.min(...[job.due_run, plan.next_due_run].filter((one) => one != null).map(Number));
  return {
    cancelled_when_due: true,
    skipped_on: byTime && due_on > today ? due_on : today,
    skipped_at: run == null ? null : byRun ? Math.max(due_run, Number(run)) : Number(run),
  };
};
const lastJobOf = async (plan, where) =>
  (await ctx.api.object('erp_maintenance_job').find({ where: { plan: plan.id, ...where }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 }))[0];
const countedFrom = (plan) => lastJobOf(plan, { $or: [{ status: 'done' }, { status: 'cancelled', cancelled_when_due: true }] });
const whenNext = async (plan) => {
  const day = (value) => String(value).slice(0, 10);
  const byTime = plan.every != null;
  const byRun = plan.every_run != null;
  const first = byTime ? day(plan.first_due_on) : null;
  const last = await countedFrom(plan);
  if (!last) return { next_due_on: first, next_due_run: byRun ? plan.first_due_run : null, last_done_on: null };
  const done = last.status === 'done' ? last : await lastJobOf(plan, { status: 'done' });
  const last_done_on = done ? day(done.done_on) : null;
  const its = last.due_on ? day(last.due_on) : null;
  const later = (a, b) => (b !== null && b > a ? b : a);
  // One that was cancelled says what it skipped. Before there were meters it did not, and then the later of the day it was cancelled and its due date counts.
  const ended = last.status === 'done' ? day(last.done_on) : last.skipped_on ? day(last.skipped_on) : later(day(last.cancelled_on), its);

  let next_due_run = null;
  if (byRun) {
    // One that was cancelled while nobody had read the meter knows no run, and nothing counts from it.
    const from = last.status === 'cancelled' ? last.skipped_at : (last.end_run ?? (await newestReading(plan.equipment, ended))?.run);
    next_due_run = from == null ? plan.first_due_run : plus(from, plan.every_run);
  }
  if (!byTime) return { next_due_on: null, next_due_run, last_done_on };
  if (plan.counted_from !== 'fixed_dates') return { next_due_on: addTime(ended, plan), next_due_run, last_done_on };

  // The first of the fixed dates after that day, and where the job was done, after its own due date as well. It starts from a number of times that is never too high, because a daily plan may be many years old.
  const passed = last.status === 'done' ? later(ended, its) : ended;
  const longest = { days: 1, weeks: 7, months: 31, years: 366 }[plan.every_unit] * plan.every;
  let times = Math.max(0, Math.floor((Date.parse(passed) - Date.parse(first)) / 86_400_000 / longest));
  while (addTime(first, plan, times) <= passed) times++;
  return { next_due_on: addTime(first, plan, times), next_due_run, last_done_on };
};
`;
