/**
 * Which day a moment was where the company is. The source text goes in front of a body that needs it, because a body cannot import.
 *
 * `dayOf('2026-12-23T23:30:00Z')` is '2026-12-24' in Berlin. For the day it is now, an action may as well read a formula field with
 * `today()`. In a job that gives the day in UTC, so a job uses `dayOf(new Date())`.
 */
export const DAYS = `
let calendar;
const dayOf = (moment) => {
  calendar ??= new Intl.DateTimeFormat('en-CA', { timeZone: ctx.timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  return calendar.format(new Date(moment));
};
`;
