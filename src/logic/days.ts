/** The same as the text `DAYS` of src/posting/days.ts, which the bodies that are still texts need. test/shared-code.test.ts holds the two together. */

let calendar: Intl.DateTimeFormat | undefined;
/**
 * Which day a moment was where the company is: '2026-12-23T23:30:00Z' is '2026-12-24' in Berlin. For the day it is now, an action may as well read a formula field
 * with `today()`. In a job that gives the day in UTC, so a job uses `dayOf(ctx, new Date())`.
 */
export const dayOf = (ctx: { timezone: string }, moment: string | number | Date) => {
  calendar ??= new Intl.DateTimeFormat('en-CA', { timeZone: ctx.timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  return calendar.format(new Date(moment));
};

/** So many calendar days after a day, both as YYYY-MM-DD. */
export const later = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** YYYY-MM-DD of a date, which a read may answer with a time behind it. */
export const dayText = (day: unknown) => String(day).slice(0, 10);

let minutes: Intl.DateTimeFormat | undefined;
/** How messages name a moment: '2026-12-23T23:30:00Z' is '2026-12-24 00:30' in Berlin. */
export const clock = (ctx: { timezone: string }, moment: string | number | Date) => {
  minutes ??= new Intl.DateTimeFormat('en-CA', {
    timeZone: ctx.timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  return minutes.format(new Date(moment)).replace(',', '');
};
