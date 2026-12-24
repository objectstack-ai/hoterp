/**
 * When something is due: rules 156 to 158 of docs/stages/06-equipment/design.md. One source text for every body that needs it: the hooks of a plan and of a new job,
 * the maintenance check, Finish, Cancel, Reopen and Make Job Now. ⛔ Never copy it by hand.
 *
 * **Card 3 writes these functions**, with these signatures or with others it says why. The text goes behind `LOCKS`. Days are texts, YYYY-MM-DD.
 */
export interface Due {
  /** Rule 158: the day `times` intervals after `day`. It keeps the day of the month, or takes the last one of a shorter month. */
  addTime(day: string, plan: { every: number; every_unit: 'days' | 'weeks' | 'months' | 'years' }, times?: number): string;
  /** Rule 159: whether the maintenance check makes a job of the plan on this day. It does not ask for the plan's or the machine's state. */
  isDue(plan: { next_due_on: string; days_before: number | null }, today: string): boolean;
  /** Rules 156 and 157: works out `next_due_on` and `last_done_on` from the plan's jobs. The plan has been taken before. Answers what is to be written. */
  whenNext(plan: Record<string, unknown>): Promise<{ next_due_on: string; last_done_on: string | null }>;
}
export const DUE = `
const addTime = (day, plan, times = 1) => { throw { code: 'NOT_BUILT_YET' }; };
const isDue = (plan, today) => { throw { code: 'NOT_BUILT_YET' }; };
const whenNext = async (plan) => { throw { code: 'NOT_BUILT_YET' }; };
`;
