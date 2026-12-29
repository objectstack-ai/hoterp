/**
 * The readings of meters, rules 152 to 154 of docs/stages/06-equipment/design.md, for `maintenance.ts`. What is due by them is worked
 * out there. Nothing here looks at who does something, or whether the machine rests.
 */
import { numberOf } from './calendar';
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Broken, Day, Decimal } from './stock';

export interface Reading {
  id: string;
  equipment: string;
  day: Day;
  value: string;
  run: string;
  carried: string;
  /** The first one of a new meter. The reading before it is the last one of the old meter, and the two belong together. */
  newMeter: boolean;
  /** The done job whose Finish wrote it. */
  job: string | null;
  by: string;
}
interface StoredReading extends Omit<Reading, 'value' | 'run' | 'carried'> { value: bigint; carried: bigint }
export interface NewReading { equipment: string; day: Day; value: Decimal; by: string; job?: string | null }
type Refuse = (rule: Broken, says: string) => never;

const HUNDREDTH = 10n ** BigInt(PLACES - 2);
const HOURS_A_DAY = 24n * 10n ** BigInt(PLACES);
const runOf = ({ value, carried }: StoredReading) => value + carried;
const show = (one: StoredReading): Reading => ({ ...one, value: formatDecimal(one.value), carried: formatDecimal(one.carried), run: formatDecimal(runOf(one)) });

/** A number of a meter: zero or more, with at most 2 decimals. */
export function meterNumber(given: Decimal, rule: Broken, what: string, refuse: Refuse): bigint {
  const size = parseDecimal(given);
  if (size === null || size < 0n || size % HUNDREDTH !== 0n) return refuse(rule, `Not ${what} of zero or more with at most 2 decimals: ${given}`);
  return size;
}

export function createMeters(refuse: Refuse, today: () => Day) {
  /** By machine, in order of their day, and within a day in order of entry. */
  const kept = new Map<string, StoredReading[]>();
  /** Those that a job wrote, by the job. */
  const written = new Map<string, StoredReading>();
  /** Those that were deleted and may come back. */
  const deleted = new Map<string, StoredReading & { unit: string }>();
  let entered = 0;
  const of = (equipment: string) => kept.get(equipment) ?? [];
  const find = (id: string) => [...kept.values()].flat().find((one) => one.id === id);

  /** Rule 152. As the runs never go down in this order, the reading before and the one after say it for all. */
  const checkRun = (run: bigint, day: Day, before: StoredReading | undefined, after: StoredReading | undefined, inHours: boolean) => {
    if (before && run < runOf(before)) refuse(152, `The run was ${formatDecimal(runOf(before))} on ${before.day} already, and not ${formatDecimal(run)} on ${day}`);
    if (after && run > runOf(after)) refuse(152, `The run was only ${formatDecimal(runOf(after))} on ${after.day}, and not ${formatDecimal(run)} on ${day}`);
    if (!inHours) return;
    const mostBetween = (from: Day, to: Day) => BigInt(numberOf(to) - numberOf(from) + 1) * HOURS_A_DAY;
    if (before && run - runOf(before) > mostBetween(before.day, day)) refuse(152, `More than 24 hours a day since ${before.day}`);
    if (after && runOf(after) - run > mostBetween(day, after.day)) refuse(152, `More than 24 hours a day until ${after.day}`);
  };
  /** Checks a new reading, and returns how to write it down. */
  const enter = ({ equipment, day, value, by, job = null }: NewReading, inHours: boolean) => {
    const list = of(equipment);
    const size = meterNumber(value, 152, 'a reading', refuse);
    if (day > today()) refuse(152, `${day} is later than today`);
    const place = list.filter((one) => one.day <= day).length;
    // Rule 153: what is carried over comes from the reading before it.
    const carried = list[place - 1]?.carried ?? 0n;
    checkRun(size + carried, day, list[place - 1], list[place], inHours);
    return () => put(place, { equipment, day, value: size, carried, newMeter: false, job, by });
  };
  const put = (place: number, reading: Omit<StoredReading, 'id'>) => {
    const id = `R${String(++entered).padStart(6, '0')}`;
    const list = of(reading.equipment);
    const added = { id, ...reading };
    kept.set(reading.equipment, [...list.slice(0, place), added, ...list.slice(place)]);
    if (reading.job !== null) written.set(reading.job, added);
    return id;
  };
  const remove = (gone: StoredReading[]) => kept.set(gone[0].equipment, of(gone[0].equipment).filter((one) => !gone.includes(one)));

  return {
    enter,
    /** Rule 153. Both are of today, so they come last. */
    replace: (equipment: string, last: Decimal, first: Decimal, by: string, inHours: boolean): string[] => {
      const begins = meterNumber(first, 152, 'a reading', refuse);
      const old = enter({ equipment, day: today(), value: last, by }, inHours)();
      const run = runOf(of(equipment).at(-1)!);
      return [old, put(of(equipment).length, { equipment, day: today(), value: begins, carried: run - begins, newMeter: true, job: null, by })];
    },
    /** Rule 154. `unit`: of the meter. */
    delete: (id: string, unit: string) => {
      const reading = find(id)!;
      if (reading.job !== null) refuse(154, `${id} was written by ${reading.job}`);
      const list = of(reading.equipment);
      const place = list.indexOf(reading);
      const first = reading.newMeter ? place : list[place + 1]?.newMeter ? place + 1 : null;
      if (first !== null && first < list.length - 1) refuse(154, `There are readings later than the new meter of ${list[first].day}`);
      remove(first === null ? [reading] : [list[first - 1], list[first]]);
      if (first === null) deleted.set(id, { ...reading, unit });
    },
    /** Rule 154: one that was deleted by itself comes back to the place it had, by its day and within a day by its entry. */
    restore: (id: string, unitNow: string) => {
      const { unit, ...reading } = deleted.get(id) ?? refuse(154, `${id} does not come back`);
      if (unit !== unitNow) refuse(154, `${id} is in ${unit}, and the meter shows ${unitNow} by now`);
      const list = of(reading.equipment);
      const place = list.filter((one) => one.day < reading.day || (one.day === reading.day && one.id < id)).length;
      const back = { ...reading, carried: list[place - 1]?.carried ?? 0n };
      checkRun(runOf(back), back.day, list[place - 1], list[place], unit === 'hours');
      kept.set(reading.equipment, [...list.slice(0, place), back, ...list.slice(place)]);
      deleted.delete(id);
    },
    deletedFrom: (id: string) => deleted.get(id)?.equipment ?? refuse(154, `${id} does not come back`),
    /** Rule 154: replaces the value of a reading that a job wrote, and gives by how much its run has changed. */
    correct: (id: string, value: Decimal, inHours: boolean): bigint => {
      const reading = find(id)!;
      if (reading.job === null) refuse(154, `${id} was written by no job: delete it and enter it again`);
      const size = meterNumber(value, 152, 'a reading', refuse);
      const list = of(reading.equipment);
      const place = list.indexOf(reading);
      checkRun(size + reading.carried, reading.day, list[place - 1], list[place + 1], inHours);
      const change = size - reading.value;
      reading.value = size;
      return change;
    },
    /** Rule 167: takes back what Finish wrote. */
    forget: (job: string) => {
      const reading = written.get(job);
      if (!reading) return;
      written.delete(job);
      remove([reading]);
    },
    find: (id: string) => {
      const reading = find(id);
      return reading && show(reading);
    },
    ofJob: (job: string) => {
      const reading = written.get(job);
      return reading && show(reading);
    },
    of: (equipment: string) => of(equipment).map(show),
    /** What the machine shows: its newest reading, or the newest of a day or earlier. */
    newest: (equipment: string, day?: Day) => {
      const reading = of(equipment).filter((one) => day === undefined || one.day <= day).at(-1);
      return reading && show(reading);
    },
  };
}
