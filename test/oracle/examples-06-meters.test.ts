/** The worked examples of part 6E-2 of docs/stages/06-equipment/examples.md, by their numbers: maintenance by meter. Those from 68 on are in `examples-06-skipped.test.ts`. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Person, WorkshopSet } from './maintenance';
import {
  beginWithMeters, cancelled, changePlan, check, DANA, done, EMPLOYEE, makeNow, nextDue, nextDueAt, noticesTo, OK, plan, planByRun, read, readingOf, refusedBy,
  shown, T, tryPlanByRun, tryRead, workshop,
} from './maintenance-bench';

beforeEach(() => beginWithMeters());

const yes = expect.objectContaining(OK);
const REPLACED = expect.objectContaining({ ok: true, readings: [expect.any(String), expect.any(String)] });
/** The runs of a machine's readings, in order. */
const runs = (equipment: string) => workshop.readings(equipment).map(({ run }) => run);

describe('when something is due, by meter', () => {
  it('EX-06-14 by run', () => {
    planByRun('P', 500, { firstDueAt: 1200, runBefore: 50 });
    read('SAW', 1149, T(-10));
    expect(check()).toEqual([]);
    read('SAW', 1150, T(-9));
    const [id, ...others] = check();
    expect(others).toEqual([]);
    expect(workshop.job(id)).toMatchObject({ due: null, dueAt: '1200', plannedFor: T(), overdue: false });
    done(id, T(), { reading: 1230 });
    expect(workshop.job(id).reading).toBe('1230');
    expect([nextDue('P'), nextDueAt('P')]).toEqual([null, '1730']);
  });

  it('EX-06-15 time or run, whichever is first', () => {
    planByRun('P', 500, { firstDueAt: 1500, every: 180, unit: 'days', firstDue: T(100) });
    read('SAW', 1480, T(-1));
    expect(check()).toEqual([]);
    read('SAW', 1500);
    const [id] = check();
    expect(workshop.job(id)).toMatchObject({ due: T(100), dueAt: '1500', plannedFor: T(), overdue: false });
    read('SAW', 1500.5);
    expect(check()).toEqual([]);
    expect(workshop.job(id).overdue).toBe(true);
    done(id, T(), { reading: 1500.5 });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(180), '2000.5']);
  });

  it('EX-06-16 no first run given', () => {
    read('SAW', 830);
    planByRun('P', 250);
    expect(nextDueAt('P')).toBe('1080');
  });

  it('EX-06-17 what a plan may look like, the rows that say hours', () => {
    const refused = refusedBy(155);
    expect(tryPlanByRun('P', 500, { firstDueAt: 500, countedFrom: 'fixed dates' })).toEqual(refused);
    expect(tryPlanByRun('P', 500, { firstDueAt: 500, equipment: 'LIFT' })).toEqual(refused);
    expect(tryPlanByRun('P', 250)).toEqual(refused);
    expect(workshop.plans()).toEqual([]);
    expect(tryPlanByRun('P', 250, { firstDueAt: 400 })).toEqual(OK);
    expect(tryPlanByRun('Q', 500, { firstDueAt: 500, runBefore: 499.99 })).toEqual(OK);
    expect(tryPlanByRun('R', 500, { firstDueAt: 500, runBefore: 500 })).toEqual(refused);
  });

  it.each([[1160, '1700'], [1230, '1730']])('EX-06-20 a job cancelled at a run of %d', (run, next) => {
    planByRun('P', 500, { firstDueAt: 1200, runBefore: 50 });
    read('SAW', 1150, T(-3));
    const [id] = check();
    expect(workshop.job(id).dueAt).toBe('1200');
    read('SAW', run);
    cancelled(id);
    expect(nextDueAt('P')).toBe(next);
  });
});

describe('the meter', () => {
  it.each([
    [140, 0, false], [150, 0, true], [120, -7, true], [160, -7, false], [99, -11, true], [101, -11, false], [160.123, 0, false], [160, 1, false],
  ])('EX-06-21 the order of readings: %d on T%d', (value, days, isSaved) => {
    read('SAW', 100, T(-10));
    read('SAW', 150, T(-5));
    expect(tryRead('SAW', value, T(days))).toEqual(isSaved ? yes : refusedBy(152));
    if (value === 120) expect(shown('SAW')).toEqual(['150', '150']);
    expect(workshop.readings('SAW')).toHaveLength(isSaved ? 3 : 2);
  });

  it('EX-06-22 a digit too many', () => {
    for (const code of ['SAW', 'VAN']) read(code, 1450, T(-2));
    expect([14_500, 1522.01, 1522].map((value) => tryRead('SAW', value))).toEqual([refusedBy(152), refusedBy(152), yes]);
    expect(tryRead('VAN', 14_500)).toEqual(yes);
  });

  it('EX-06-23 a new meter', () => {
    for (const [first, value, carried] of [[0, 20, '4980'], [3, 23, '4977']] as const) {
      beginWithMeters();
      read('SAW', 4900, T(-10));
      planByRun('P', 1000, { firstDueAt: 5000 });
      expect(workshop.replaceMeter('SAW', { last: 4980, first })).toEqual(REPLACED);
      expect(shown('SAW')).toEqual([String(first), '4980']);
      expect(check()).toEqual([]);
      read('SAW', value);
      expect(shown('SAW')).toEqual([String(value), '5000']);
      expect(workshop.readings('SAW').at(-1)!.carried).toBe(carried);
      expect(check().map((id) => workshop.job(id).dueAt)).toEqual(['5000']);
    }
  });

  it('EX-06-24 taking a replacement back', () => {
    read('SAW', 4900, T(-10));
    planByRun('P', 1000, { firstDueAt: 5000 });
    workshop.replaceMeter('SAW', { last: 4980, first: 0 });
    const [, last, first] = workshop.readings('SAW').map(({ id }) => id);
    const twenty = read('SAW', 20);
    const [job] = check();
    expect(workshop.deleteReading(first)).toEqual(refusedBy(154));
    expect(workshop.deleteReading(last)).toEqual(refusedBy(154));
    expect(workshop.deleteReading(twenty)).toEqual(OK);
    expect(shown('SAW')).toEqual(['0', '4980']);
    expect(workshop.deleteReading(first)).toEqual(OK);
    expect(shown('SAW')).toEqual(['4900', '4900']);
    expect(runs('SAW')).toEqual(['4900']);
    expect(workshop.job(job)).toMatchObject({ status: 'open', dueAt: '5000' });
  });

  it('EX-06-46 dated before a new meter', () => {
    read('SAW', 4900, T(-10));
    workshop.replaceMeter('SAW', { last: 4980, first: 0 });
    read('SAW', 4950, T(-3));
    expect(tryRead('SAW', 5, T(-3))).toEqual(refusedBy(152));
    read('SAW', 10);
    expect(runs('SAW')).toEqual(['4900', '4950', '4980', '4980', '4990']);
  });
});

describe('jobs and their readings', () => {
  it('EX-06-29 reopened to correct the reading of a done job', () => {
    planByRun('P', 500, { firstDueAt: 1200 });
    read('SAW', 1150, T(-10));
    const id = makeNow('P');
    done(id, T(-1), { reading: 1230 });
    expect(nextDueAt('P')).toBe('1730');
    read('SAW', 1240);
    expect(workshop.reopenJob(id)).toEqual(OK);
    expect(runs('SAW')).toEqual(['1150', '1240']);
    expect(nextDueAt('P')).toBe('1200');
    done(id, T(-1), { reading: 1203 });
    expect(runs('SAW')).toEqual(['1150', '1203', '1240']);
    expect(nextDueAt('P')).toBe('1703');
  });

  it('EX-06-45 a reading typed wrong on a done job', () => {
    read('VAN', 10_000, T(-60));
    planByRun('P', 2000, { equipment: 'VAN', firstDueAt: 12_000 });
    const id = makeNow('P');
    done(id, T(-10), { reading: 123_000 });
    expect(nextDueAt('P')).toBe('125000');
    expect(tryRead('VAN', 13_900)).toEqual(refusedBy(152));
    expect(workshop.correctReading(readingOf(id), 12_300, DANA)).toEqual(OK);
    expect(nextDueAt('P')).toBe('14300');
    expect(workshop.job(id).reading).toBe('12300');
    read('VAN', 13_900);
    expect(check()).toEqual([]);
  });

  it.each([[[[830, -12], [900, -5]], '1080'], [[[900, -5]], '1150']] as const)('EX-06-50 a run for a plan that had none, after %j', (readings, next) => {
    for (const [value, days] of readings) read('SAW', value, T(days));
    plan('P', '30 days', T(-10), { equipment: 'SAW' });
    const [id] = check();
    done(id, T(-10));
    expect(changePlan('P', { run: 250 })).toEqual(OK);
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(20), next]);
    expect(workshop.finishJob(makeNow('P'), { day: T() })).toEqual(refusedBy(164, { missing: ['the reading'] }));
  });

  it('EX-06-52 overdue by mistake', () => {
    planByRun('P', 5000, { equipment: 'VAN', firstDueAt: 20_000, technician: 'Priya' });
    const wrong = read('VAN', 21_000, T(-1));
    const [id] = check();
    expect(workshop.job(id).overdue).toBe(true);
    expect(noticesTo('overdue')).toEqual(['Dana', 'Priya']);
    expect(workshop.deleteReading(wrong)).toEqual(OK);
    read('VAN', 12_000, T(-1));
    expect(check()).toEqual([]);
    expect(workshop.job(id)).toMatchObject({ status: 'open', overdue: false });
    read('VAN', 20_100);
    expect([check(), check()]).toEqual([[], []]);
    expect(workshop.job(id).overdue).toBe(true);
    expect(noticesTo('overdue')).toEqual(['Dana', 'Dana', 'Priya', 'Priya']);
  });

  it('EX-06-58 a corrected reading and a plan changed meanwhile', () => {
    read('VAN', 10_000, T(-60));
    planByRun('P', 2000, { equipment: 'VAN', firstDueAt: 12_000, every: 30, unit: 'days', firstDue: T(-40) });
    const [first] = check();
    done(first, T(-40), { reading: 123_000 });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(-10), '125000']);
    const [second] = check();
    expect(workshop.job(second)).toMatchObject({ due: T(-10), dueAt: '125000' });
    expect(changePlan('P', { run: 5000 })).toEqual(OK);
    expect([nextDueAt('P'), workshop.job(second).dueAt]).toEqual(['128000', '125000']);
    expect(workshop.correctReading(readingOf(first), 12_300)).toEqual(OK);
    expect([nextDueAt('P'), workshop.job(second).dueAt]).toEqual(['17300', '14300']);
    done(second, T(), { reading: 13_900 });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(30), '18900']);
  });
});

it('EX-06-56 copied to other machines', () => {
  workshop.saveEquipment({ code: 'SAW2', responsible: 'Priya', meter: 'hours' });
  read('SAW2', 100);
  planByRun('blade', 250, { firstDueAt: 900, steps: ['Blade', 'Knife'] });
  const byRun = workshop.copyPlan('blade', ['SAW2', 'VAN', 'LIFT'], {}, DANA);
  expect(byRun).toEqual({ ok: true, plans: [expect.any(String)], leftOut: ['VAN', 'LIFT'] });
  const copies = (answer: typeof byRun) => (answer as { plans: string[] }).plans.map((id) => workshop.plan(id));
  expect(copies(byRun)).toEqual([expect.objectContaining({ equipment: 'SAW2', name: 'Service blade', steps: ['Blade', 'Knife'], firstDueAt: '350', nextDueAt: '350' })]);

  plan('clean', '1 months', T(3));
  const byTime = workshop.copyPlan('clean', ['SAW2', 'VAN'], { firstDue: T(10) }, DANA);
  expect(byTime).toMatchObject({ ok: true, leftOut: [] });
  expect(copies(byTime).map((copy) => [copy.equipment, copy.firstDue, copy.nextDue])).toEqual([['SAW2', T(10), T(10)], ['VAN', T(10), T(10)]]);
  expect(nextDue('clean')).toBe(T(3));
});

it('EX-06-44 the role table, the attempts about a reading or a meter', () => {
  const with_ = (user: string, ...sets: WorkshopSet[]): Person => ({ user, sets });
  const [employee, technician, manager] = [EMPLOYEE, with_('Someone', 'technician'), with_('Else', 'maintenance manager')];
  const no = refusedBy('role');
  const employees = read('SAW', 10, T(), employee);
  expect(workshop.deleteReading(employees, employee)).toEqual(no);
  expect(workshop.deleteReading(employees, technician)).toEqual(no);
  expect(workshop.deleteReading(read('SAW', 11, T(), technician), technician)).toEqual(OK);

  planByRun('P', 500);
  const job = makeNow('P');
  done(job, T(), { reading: 12 });
  expect(workshop.replaceMeter('SAW', { last: 12, first: 0 }, technician)).toEqual(no);
  expect(workshop.correctReading(readingOf(job), 11, technician)).toEqual(no);
  expect(workshop.correctReading(readingOf(job), 11, manager)).toEqual(OK);
  expect(workshop.replaceMeter('SAW', { last: 12, first: 0 }, manager)).toEqual(REPLACED);
});

describe('a reading comes back from the recycle bin', () => {
  const shows = () => shown('VAN')[0];
  it('EX-06-98 a reading comes back', () => {
    read('VAN', 500, T(-5));
    const wrong = read('VAN', 900);
    expect(workshop.deleteReading(wrong)).toEqual(OK);
    const right = read('VAN', 705);
    expect(workshop.restoreReading(wrong)).toEqual(refusedBy(152));
    expect(runs('VAN')).toEqual(['500', '705']);
    expect(workshop.deleteReading(right)).toEqual(OK);
    expect(workshop.restoreReading(wrong)).toEqual(OK);
    expect([runs('VAN'), shows()]).toEqual([['500', '900'], '900']);
    // The other one had its place after it.
    expect(workshop.restoreReading(right)).toEqual(refusedBy(152));
  });

  it('comes back to the place it had within its day', () => {
    const [first] = [read('VAN', 500), read('VAN', 600)];
    expect(workshop.deleteReading(first)).toEqual(OK);
    expect(workshop.restoreReading(first)).toEqual(OK);
    expect([runs('VAN'), shows()]).toEqual([['500', '600'], '600']);
    expect(workshop.restoreReading(first)).toEqual(refusedBy(154));
  });

  it('carries over what the reading before it does by now', () => {
    read('VAN', 500, T(-1));
    const replaced = workshop.replaceMeter('VAN', { last: 500, first: 0 });
    const [old] = replaced.ok ? replaced.readings! : [];
    const later = read('VAN', 600);
    expect(runs('VAN').at(-1)).toBe('1100');
    expect(workshop.deleteReading(later)).toEqual(OK);
    expect(workshop.deleteReading(old)).toEqual(OK);
    expect(workshop.restoreReading(later)).toEqual(OK);
    expect(runs('VAN')).toEqual(['500', '600']);
  });

  it('never comes back when a job or a replacement wrote it, or in another unit', () => {
    read('SAW', 10);
    planByRun('P', 500);
    const job = makeNow('P');
    done(job, T(), { reading: 12 });
    const ofJob = readingOf(job);
    expect(workshop.reopenJob(job)).toMatchObject(OK);
    expect(workshop.restoreReading(ofJob)).toEqual(refusedBy(154));
    const replaced = workshop.replaceMeter('SAW', { last: 20, first: 0 });
    const [old] = replaced.ok ? replaced.readings! : [];
    expect(workshop.deleteReading(old)).toEqual(OK);
    expect(workshop.restoreReading(old)).toEqual(refusedBy(154));
    const reading = read('VAN', 5);
    expect(workshop.deleteReading(reading)).toEqual(OK);
    expect(workshop.saveEquipment({ ...workshop.equipment('VAN'), meter: 'miles' })).toEqual(OK);
    expect(workshop.restoreReading(reading)).toEqual(refusedBy(154));
  });
});
