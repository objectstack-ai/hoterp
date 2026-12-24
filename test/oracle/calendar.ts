/**
 * Dates of the maintenance rules: days, weeks, months and years counted on, and the organization's clock. The arithmetic is done on
 * whole numbers and not with `Date`, so that it is a second way to the same answer. Only the offset of a time zone is looked up.
 */
import type { Day } from './stock';

export const MINUTE = 60_000;

export type TimeUnit = 'days' | 'weeks' | 'months' | 'years';

const isLeap = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const lengthOf = (year: number, month: number) => (month === 2 ? (isLeap(year) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31);
/** How many days lie before the first of January of a year, from the year 1 on. */
const daysBeforeYear = (year: number) => {
  const past = year - 1;
  return past * 365 + Math.floor(past / 4) - Math.floor(past / 100) + Math.floor(past / 400);
};

const split = (day: Day): [year: number, month: number, date: number] => {
  const parts = /^(\d{4})-(\d\d)-(\d\d)$/.exec(day)?.slice(1).map(Number);
  if (!parts || parts[1] < 1 || parts[1] > 12 || parts[2] < 1 || parts[2] > lengthOf(parts[0], parts[1])) throw new TypeError(`Not a day: ${day}`);
  return parts as [number, number, number];
};
const join = (year: number, month: number, date: number): Day =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;

/** The number of a day, counted from 0001-01-01. */
export const numberOf = (day: Day): number => {
  const [year, month, date] = split(day);
  let days = daysBeforeYear(year) + date - 1;
  for (let earlier = 1; earlier < month; earlier++) days += lengthOf(year, earlier);
  return days;
};
const dayNumbered = (number: number): Day => {
  let year = Math.floor(number / 366) + 1;
  while (daysBeforeYear(year + 1) <= number) year++;
  let left = number - daysBeforeYear(year);
  let month = 1;
  while (left >= lengthOf(year, month)) left -= lengthOf(year, month++);
  return join(year, month, left + 1);
};

export const addDays = (day: Day, days: number): Day => dayNumbered(numberOf(day) + days);
/** Rule 158: the same day of the month, or the last one of a shorter month. */
const addMonths = (day: Day, months: number): Day => {
  const [year, month, date] = split(day);
  const count = year * 12 + month - 1 + months;
  const [newYear, newMonth] = [Math.floor(count / 12), (count % 12) + 1];
  return join(newYear, newMonth, Math.min(date, lengthOf(newYear, newMonth)));
};
export const addTime = (day: Day, count: number, unit: TimeUnit): Day =>
  unit === 'days' ? addDays(day, count) : unit === 'weeks' ? addDays(day, 7 * count) : addMonths(day, unit === 'months' ? count : 12 * count);

// ---- The clock on the wall ----

const formats = new Map<string, Intl.DateTimeFormat>();
/** What a clock in the time zone shows, to the second. */
const wall = (moment: number, timeZone: string) => {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    formats.set(timeZone, format);
  }
  const shown = Object.fromEntries(format.formatToParts(moment).map(({ type, value }) => [type, Number(value)]));
  return { day: join(shown.year, shown.month, shown.day), seconds: shown.hour * 3600 + shown.minute * 60 + shown.second };
};

export const dayAt = (moment: number, timeZone: string): Day => wall(moment, timeZone).day;

const EPOCH = numberOf('1970-01-01');
/**
 * The moment at which a clock in the time zone shows a day and a time, `08:30`. Of a time that comes twice when the clocks go back
 * the first; one that is left out when they go forward is as much later as they are moved.
 */
export function momentAt(day: Day, time: string, timeZone: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  const asIfUtc = ((numberOf(day) - EPOCH) * 1440 + hours * 60 + minutes) * MINUTE;
  const offsetAt = (moment: number) => {
    const shown = wall(moment, timeZone);
    return ((numberOf(shown.day) - EPOCH) * 86_400 + shown.seconds) * 1000 - Math.floor(moment / 1000) * 1000;
  };
  // The offsets of a day before and a day after: the same, unless the clocks are changed between them.
  const [before, after] = [asIfUtc - 1440 * MINUTE, asIfUtc + 1440 * MINUTE].map(offsetAt);
  const candidates = [asIfUtc - before, asIfUtc - after].filter((moment) => moment + offsetAt(moment) === asIfUtc);
  return candidates.length > 0 ? Math.min(...candidates) : asIfUtc - before;
}
