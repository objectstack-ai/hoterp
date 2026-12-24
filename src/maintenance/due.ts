/**
 * When something is due: rules 156 to 158 of docs/stages/06-equipment/design.md. One source text for every body that needs it: the hooks of a plan and of a new job,
 * the maintenance check, Finish, Cancel, Reopen and Make Job Now. ⛔ Never copy it by hand.
 *
 * Its text goes behind `LOCKS`, and brings only the three names below. Days are texts, YYYY-MM-DD.
 */
export interface Due {
  /** Rule 158: the day `times` intervals after `day`. It keeps the day of the month, or takes the last one of a shorter month. */
  addTime(day: string, plan: { every: number; every_unit: 'days' | 'weeks' | 'months' | 'years' }, times?: number): string;
  /** Rule 159: whether the maintenance check makes a job of the plan on this day. It does not ask for the plan's or the machine's state. */
  isDue(plan: { next_due_on: string; days_before: number | null }, today: string): boolean;
  /**
   * Rules 156 and 157: works out `next_due_on` and `last_done_on` from the jobs of the plan as they are in the database, so whoever finishes, cancels or reopens a
   * job writes that first. The plan has been taken before. Answers what is to be written on it.
   */
  whenNext(plan: Record<string, unknown>): Promise<{ next_due_on: string; last_done_on: string | null }>;
}
export const DUE = `
const addTime = (day, { every, every_unit }, times = 1) => {
  const [year, month, date] = day.split('-').map(Number);
  const time = Number(every) * times;
  if (every_unit === 'days' || every_unit === 'weeks')
    return new Date(Date.UTC(year, month - 1, date + time * (every_unit === 'weeks' ? 7 : 1))).toISOString().slice(0, 10);
  const months = month - 1 + time * (every_unit === 'years' ? 12 : 1);
  const lastOfMonth = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, months, Math.min(date, lastOfMonth))).toISOString().slice(0, 10);
};
const isDue = ({ next_due_on, days_before }, today) => addTime(String(next_due_on).slice(0, 10), { every: 1, every_unit: 'days' }, -(days_before || 0)) <= today;
const whenNext = async (plan) => {
  const lastJob = async (where) =>
    (await ctx.api.object('erp_maintenance_job').find({ where: { plan: plan.id, ...where }, orderBy: [{ field: 'plan_job_number', order: 'desc' }], limit: 1 }))[0];
  const day = (value) => String(value).slice(0, 10);
  const first = day(plan.first_due_on);
  const last = await lastJob({ $or: [{ status: 'done' }, { status: 'cancelled', cancelled_when_due: true }] });
  if (!last) return { next_due_on: first, last_done_on: null };
  const done = last.status === 'done' ? last : await lastJob({ status: 'done' });
  const last_done_on = done ? day(done.done_on) : null;

  const its = day(last.due_on);
  // Counted on from the day it was done, or for one that was cancelled from the later of that day and its due date (rule 157).
  let from = day(last.status === 'done' ? last.done_on : last.cancelled_on);
  if (last.status === 'cancelled' && its > from) from = its;
  if (plan.counted_from !== 'fixed_dates') return { next_due_on: addTime(from, plan), last_done_on };

  // The first of the fixed dates after both days. It starts from a number of times that is never too high, because a daily plan may be many years old.
  const after = its > from ? its : from;
  const longest = { days: 1, weeks: 7, months: 31, years: 366 }[plan.every_unit] * plan.every;
  let times = Math.max(0, Math.floor((Date.parse(after) - Date.parse(first)) / 86_400_000 / longest));
  while (addTime(first, plan, times) <= after) times++;
  return { next_due_on: addTime(first, plan, times), last_done_on };
};
`;
