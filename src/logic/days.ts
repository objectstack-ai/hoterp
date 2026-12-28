/** The same as the text `DAYS` of src/posting/days.ts, which the planning run still needs. test/shared-code.test.ts holds the two together. */

const calendars = new Map<string, Intl.DateTimeFormat>();
/**
 * Which day a moment was where the company is: '2026-12-23T23:30:00Z' is '2026-12-24' in Berlin. For the day it is now, an action may as well read a formula field
 * with `today()`. In a job that gives the day in UTC, so a job uses `dayOf(ctx, new Date())`.
 */
export const dayOf = (ctx: { timezone: string }, moment: string | number | Date) => {
  const timeZone = ctx.timezone || 'UTC';
  let calendar = calendars.get(timeZone);
  if (!calendar) calendars.set(timeZone, (calendar = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })));
  return calendar.format(new Date(moment));
};

/** So many calendar days after a day, both as YYYY-MM-DD. */
export const later = (day: string, days: number) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);

/** YYYY-MM-DD of a date, which a read may answer with a time behind it. */
export const dayText = (day: unknown) => String(day).slice(0, 10);
/** Whether a text is a day there is, as YYYY-MM-DD: 2026-02-30 is none. */
export const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) && new Date(`${text}T00:00:00Z`).toISOString().startsWith(text);

const clocks = new Map<string, Intl.DateTimeFormat>();
/** How messages name a moment: '2026-12-23T23:30:00Z' is '2026-12-24 00:30' in Berlin. */
export const clock = (ctx: { timezone: string }, moment: string | number | Date) => {
  const timeZone = ctx.timezone || 'UTC';
  let minutes = clocks.get(timeZone);
  if (!minutes)
    clocks.set(timeZone, (minutes = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    })));
  return minutes.format(new Date(moment)).replace(',', '');
};
