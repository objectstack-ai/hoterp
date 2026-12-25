/** What must hold of readings and of what is due by them, for `maintenance-holds.ts`, which says when each is looked at. */
import { addDays, dayAt, numberOf } from './calendar';
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Job, Reading } from './maintenance';
import { lastThatCounts, list, type Named, type WorkshopBooks } from './maintenance-holds';
import type { Day } from './stock';

/** Runs and values are text or `null`, never left out: `0` says something else than nothing. */
export interface MeterBooks extends WorkshopBooks {
  equipment: (WorkshopBooks['equipment'][number] & { meter: string | null; value: string | null; run: string | null; readOn: Day | null })[];
  plans: (WorkshopBooks['plans'][number] & { run: string | null; firstDueAt: string | null; runBefore: string | null; nextDueAt: string | null })[];
  /** `skippedAt`: the run from which a job that was cancelled when due counts. `reading`: *reading at the end*. */
  jobs: (WorkshopBooks['jobs'][number] & Pick<Job, 'dueAt' | 'skippedOn' | 'skippedAt' | 'reading'>)[];
  /** `entered` counts up in the order of entry. */
  readings: (Omit<Reading, 'id' | 'by'> & { id: Named; entered: number })[];
}
type BookReading = MeterBooks['readings'][number];

export const withMeters = (books: WorkshopBooks | MeterBooks): books is MeterBooks => 'readings' in books;

const size = (number: string) => parseDecimal(number)!;
const same = (a: string | null, b: string | null) => (a === null || b === null ? a === b : size(a) === size(b));
const highest = (...runs: (string | null)[]) => runs.filter((run) => run !== null).sort((a, b) => Number(size(a) - size(b))).at(-1) ?? null;
const inOrder = ({ readings }: MeterBooks, equipment: string) =>
  readings.filter((one) => one.equipment === equipment).sort((a, b) => (a.day === b.day ? a.entered - b.entered : a.day < b.day ? -1 : 1));
const runOf = (books: MeterBooks, equipment: string) => books.equipment.find(({ code }) => code === equipment)?.run ?? null;

/** Rule 159, by the run alone. */
export const isDueByRun = (books: MeterBooks, id: string): boolean => {
  const { equipment, nextDueAt, runBefore } = books.plans.find((plan) => plan.id === id)!;
  const run = runOf(books, equipment);
  return run !== null && nextDueAt !== null && size(run) >= size(nextDueAt) - size(runBefore ?? '0');
};
/** Rule 160, by the run alone. */
export const isPastItsRun = (books: MeterBooks, id: string): boolean => {
  const { equipment, dueAt } = books.jobs.find((job) => job.id === id)!;
  const run = runOf(books, equipment);
  return run !== null && dueAt !== null && size(run) > size(dueAt);
};

export function amissByMeter(books: MeterBooks): string[] {
  const { found, say } = list();
  const today = dayAt(books.now, books.timeZone);

  for (const { code, meter, value, run, readOn } of books.equipment) {
    const readings = inOrder(books, code);
    const newest = readings.at(-1);
    say(meter !== null || readings.length === 0, `rule 152: ${code} has readings and no meter`);
    say(same(value, newest?.value ?? null) && same(run, newest?.run ?? null) && readOn === (newest?.day ?? null),
      `rule 154: ${code} shows ${value}, run ${run}, of ${readOn}, and its newest reading is ${newest?.value}, run ${newest?.run}, of ${newest?.day}`);
    readings.forEach((one, index) => {
      const before = readings[index - 1] as BookReading | undefined;
      const what = `reading ${one.id} of ${code}`;
      say(size(one.value) >= 0n && size(one.value) % 10n ** BigInt(PLACES - 2) === 0n, `rule 152: ${what} is ${one.value}`);
      say(one.day <= today, `rule 152: ${what} is later than today`);
      say(!before || size(one.run) >= size(before.run), `rule 152: ${what} has the run ${one.run}, below ${before?.run} before it`);
      say(size(one.run) === size(one.value) + size(one.carried), `rule 153: ${what} has the run ${one.run}, with ${one.value} and ${one.carried} carried over`);
      if (one.newMeter) {
        say(before?.day === one.day && same(before.run, one.run) && before.job === null && one.job === null, `rule 153: ${what} begins a new meter, and the old one did not end there`);
      } else say(same(one.carried, before?.carried ?? '0'), `rule 153: ${what} carries over ${one.carried}, and the one before it ${before?.carried}`);
    });
  }
  for (const { id, equipment } of books.readings) say(books.equipment.some(({ code }) => code === equipment), `reading ${id} is for ${equipment}, which is gone`);

  const written = new Map<string, BookReading[]>();
  for (const one of books.readings) if (one.job !== null) written.set(one.job, [...(written.get(one.job) ?? []), one]);
  for (const job of books.jobs) {
    const own = written.get(job.id) ?? [];
    say(own.length < 2, `rule 164: ${job.id} wrote ${own.length} readings`);
    say(same(job.reading, own[0]?.value ?? null), `rule 154: ${job.id} says ${job.reading}, and its reading ${own[0]?.value}`);
    say(own.every(({ equipment, day }) => job.status === 'done' && equipment === job.equipment && day === job.doneOn), `rule 164: the reading of ${job.id} is not of its machine and of the day it was done`);
    say(job.plan !== null || job.dueAt === null, `${job.id} has no plan and is due at ${job.dueAt}`);
    say(job.skippedAt === null || job.skippedOn !== null, `rule 157: ${job.id} skipped at ${job.skippedAt} and on no day`);
  }

  for (const { id, equipment, every, countedFrom, run, firstDueAt, runBefore, nextDueAt } of books.plans) {
    if (run === null) {
      say(every !== null, `rule 155: ${id} has neither a time nor a run`);
      say(nextDueAt === null, `rule 155: ${id} has no run and is next due at ${nextDueAt}`);
      continue;
    }
    say(books.equipment.find(({ code }) => code === equipment)?.meter !== null, `rule 155: ${id} goes by a run, and ${equipment} has no meter`);
    say(countedFrom === 'when it was done', `rule 155: ${id} goes by a run and has fixed dates`);
    say(size(run) > 0n && size(runBefore ?? '0') < size(run), `rule 155: ${id} is made ${runBefore} before, every ${run}`);
    const last = lastThatCounts(books, id) as MeterBooks['jobs'][number] | undefined;
    const from = last && (last.status === 'done' ? (written.get(last.id)?.[0].run ?? null) : last.skippedAt);
    const wrong = `rule 156: ${id} is next due at ${nextDueAt}, after ${last?.id}`;
    if (from == null && last?.status === 'done') {
      // The newest reading at the moment at which it was worked out: which one that was is not to be seen any more.
      say(nextDueAt !== null, wrong);
    } else say(same(nextDueAt, from == null ? firstDueAt : formatDecimal(size(from) + size(run))), wrong);
  }
  return found;
}

/** Between two looks with one step between them. */
export function rewrittenByMeter(before: MeterBooks, after: MeterBooks): string[] {
  const { found, say } = list();
  const HOURS_A_DAY = 24n * 10n ** BigInt(PLACES);
  const now = new Map(after.readings.map((one) => [one.id, one]));
  const were = new Map(before.readings.map((one) => [one.id, one]));
  const jobNow = (id: string) => after.jobs.find((job) => job.id === id);
  /** By how much the run of the reading of a job has changed. */
  const changed = new Map<string, bigint>();

  for (const was of before.readings) {
    const one = now.get(was.id);
    const what = `reading ${was.id} of ${was.equipment}`;
    if (!one) {
      say(was.job === null || jobNow(was.job)?.status !== 'done', `rule 154: ${what} is gone, and ${was.job} is still done`);
      const list = inOrder(before, was.equipment);
      say(!was.newMeter || list.at(-1) === was, `rule 154: ${what} began a new meter and is gone, and there were later ones`);
      continue;
    }
    say(one.equipment === was.equipment && one.day === was.day && one.newMeter === was.newMeter && one.job === was.job && same(one.carried, was.carried), `${what} was rewritten`);
    if (same(one.value, was.value)) continue;
    say(was.job !== null, `rule 154: ${what} was changed, and no job wrote it`);
    if (was.job !== null) changed.set(was.job, size(one.run) - size(was.run));
  }

  for (const { code, meter, active } of after.equipment) {
    const readings = inOrder(after, code);
    readings.forEach((one, index) => {
      const was = were.get(one.id);
      if (was && same(was.value, one.value)) return;
      say(was !== undefined || active, `rule 151: reading ${one.id} was entered for ${code}, which is not active`);
      if (meter !== 'hours') return;
      for (const [from, to] of [[readings[index - 1], one], [one, readings[index + 1]]]) {
        if (from && to) say(size(to.run) - size(from.run) <= BigInt(numberOf(to.day) - numberOf(from.day) + 1) * HOURS_A_DAY, `rule 152: more than 24 hours a day from reading ${from.id} to ${to.id} of ${code}`);
      }
    });
  }

  const jobs = new Map(after.jobs.map((job) => [job.id, job]));
  for (const was of before.jobs) {
    const job = jobs.get(was.id);
    if (!job) continue;
    // Rule 161: only a corrected reading of the job from which the plan counts moves it.
    const canMove = changed.size > 0 && was.plan !== null && (was.status === 'open' || was.status === 'in progress');
    const moved = canMove ? (changed.get(lastThatCounts(before, was.plan!)?.id ?? '') ?? 0n) : 0n;
    say(same(job.dueAt, was.dueAt === null ? null : formatDecimal(size(was.dueAt) + moved)), `rule 161: ${was.id} was due at ${was.dueAt} and is due at ${job.dueAt}`);
    say(was.status !== 'cancelled' || job.status !== 'cancelled' || same(job.skippedAt, was.skippedAt), `rule 157: ${was.id} skipped at ${was.skippedAt}, and now at ${job.skippedAt}`);
  }

  const stays = (was: MeterBooks['plans'][number], why: string) => {
    const plan = after.plans.find(({ id }) => id === was.id);
    say(!plan || (plan.nextDue === was.nextDue && same(plan.nextDueAt, was.nextDueAt)), `${why} moved ${was.id} from ${was.nextDue}, ${was.nextDueAt} to ${plan?.nextDue}, ${plan?.nextDueAt}`);
  };
  // Rule 157: a job that is cancelled before it is due skips nothing.
  for (const { id, status, plan: planId, due, dueAt, equipment } of before.jobs) {
    const job = jobs.get(id);
    if (status === 'cancelled' || job?.status !== 'cancelled' || planId === null) continue;
    const plan = before.plans.find((one) => one.id === planId)!;
    const today = dayAt(after.now, after.timeZone);
    const run = runOf(before, equipment);
    const isByDate = plan.nextDue !== null && today >= addDays(plan.nextDue, -plan.daysBefore);
    const isByRun = isDueByRun(before, planId);
    say(job.cancelledWhenDue === (isByDate || isByRun), `rule 157: ${id} was ${job.cancelledWhenDue ? '' : 'not '}due when it was cancelled`);
    if (!job.cancelledWhenDue) {
      stays(plan, `rule 157: ${id}, not due and cancelled,`);
      continue;
    }
    // What was reached counts as due, by the job or by the plan, whichever is earlier. What was not reached starts again from now.
    const day = isByDate ? [due, plan.nextDue].filter((one) => one !== null).sort()[0]! : today;
    const at = isByRun ? [dueAt, plan.nextDueAt].filter((one) => one !== null).sort((a, b) => Number(size(a) - size(b)))[0] : null;
    const skipped = [day > today ? day : today, highest(at, run)];
    say(job.skippedOn === skipped[0] && same(job.skippedAt, skipped[1]), `rule 157: ${id} skipped on ${job.skippedOn} and at ${job.skippedAt}, and not on ${skipped[0]} and at ${skipped[1]}`);
  }
  // Rules 154 and 161: a plan moves with its times and runs, with its jobs and with a corrected reading, and with nothing else.
  const timing = ({ every, unit, countedFrom, firstDue, run, firstDueAt }: MeterBooks['plans'][number]) =>
    JSON.stringify([every, unit, countedFrom, firstDue, ...[run, firstDueAt].map((one) => one && formatDecimal(size(one)))]);
  for (const was of before.plans) {
    const plan = after.plans.find(({ id }) => id === was.id);
    const itsJobsStay = before.jobs.every((job) => job.plan !== was.id || job.status === jobs.get(job.id)?.status);
    if (plan && timing(plan) === timing(was) && itsJobsStay && !changed.has(lastThatCounts(before, was.id)?.id ?? '')) stays(was, 'rules 154 and 161: something else than its times, runs and jobs');
  }
  return found;
}
