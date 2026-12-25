/** Points of rules 151 to 167 about meters that no worked example reaches, and what `maintenance-holds.ts` finds of them. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Plan, WorkshopAnswer } from './maintenance';
import {
  beginWithMeters, cancelled, changePlan, check, CLERK, clockNow, DANA, done, EMPLOYEE, inEveryOrder, makeNow, newWorkshop, nextDue, nextDueAt, OK, plan, planByRun,
  PRIYA, read, readingOf, refusedBy, report, shown, T, TECHNICIAN, tryPlanByRun, tryRead, using, workshop,
} from './maintenance-bench';
import { amiss, amissAfterCheck, rewritten, workshopBooksOf, type MeterBooks } from './maintenance-holds';

beforeEach(() => beginWithMeters());

const DONE = expect.objectContaining(OK);
const saw = (more = {}) => workshop.saveEquipment({ code: 'SAW', responsible: 'Dana', meter: 'hours', ...more });
const replace = (equipment: string, last: number, first: number) => workshop.replaceMeter(equipment, { last, first });
const all = (equipment = 'SAW') => workshop.readings(equipment).map(({ value, run }) => [value, run]);
const books = () => workshopBooksOf(workshop, clockNow());

describe('readings', () => {
  it('rule 151: a machine that rests takes none, and no new meter', () => {
    const first = read('SAW', 10, T(-1));
    expect(saw({ active: false })).toEqual(OK);
    expect(tryRead('SAW', 12)).toEqual(refusedBy(151));
    expect(replace('SAW', 12, 0)).toEqual(refusedBy(151));
    // It can still be deleted with everything that names it.
    expect(workshop.deleteReading(first)).toEqual(OK);
    expect(workshop.deleteEquipment('SAW')).toEqual(OK);
  });

  it('rule 151: the unit stays once there is a reading or a plan with a run', () => {
    expect(saw({ meter: 'pieces' })).toEqual(OK);
    expect(saw({ meter: undefined })).toEqual(OK);
    expect(saw()).toEqual(OK);
    planByRun('P', 100, { firstDueAt: 50 });
    for (const meter of ['pieces', undefined]) expect(saw({ meter })).toEqual(refusedBy(151));
    expect(saw({ responsible: 'Priya' })).toEqual(OK);
    expect(changePlan('P', { run: undefined, every: 1, unit: 'days', firstDue: T() })).toEqual(OK);
    expect(saw({ meter: 'pieces' })).toEqual(OK);
    const id = read('SAW', 5);
    expect(saw()).toEqual(refusedBy(151));
    expect(workshop.deleteEquipment('SAW')).toEqual(refusedBy('document'));
    workshop.deleteReading(id);
    expect(saw()).toEqual(OK);
  });

  it('rule 152: only a machine with a meter has any, and none is below zero', () => {
    expect(tryRead('LIFT', 10)).toEqual(refusedBy(152));
    expect(replace('LIFT', 10, 0)).toEqual(refusedBy(152));
    expect(workshop.finishJob(report('LIFT'), { workDone: 'Oiled', reading: 10 })).toEqual(refusedBy(152));
    expect(tryRead('SAW', -1)).toEqual(refusedBy(152));
    expect(workshop.equipment('SAW')).toMatchObject({ value: null, run: null, readOn: null });
    expect(tryRead('SAW', 0)).toEqual(DONE);
    expect(workshop.equipment('SAW')).toMatchObject({ value: '0', run: '0', readOn: T() });
  });

  it('rule 152: the first one is compared with nothing, and within a day the order is that of entry', () => {
    read('SAW', 99_999.99, T(-3));
    expect(tryRead('SAW', 99_999.98, T(-3))).toEqual(refusedBy(152));
    read('SAW', 100_000, T(-3));
    read('SAW', 99_999.99, T(-4));
    read('SAW', 100_000, T(-3));
    expect(all().map(([value]) => value)).toEqual(['99999.99', '99999.99', '100000', '100000']);
    expect(workshop.readings('SAW').map(({ day }) => day)).toEqual([T(-4), T(-3), T(-3), T(-3)]);
  });

  it('rule 152: not more than 24 hours a day, both days counted, before it and after it', () => {
    read('SAW', 100, T(-10));
    expect(tryRead('SAW', 124.01, T(-10))).toEqual(refusedBy(152));
    expect(tryRead('SAW', 148.01, T(-9))).toEqual(refusedBy(152));
    read('SAW', 148, T(-9));
    read('SAW', 300, T(-2));
    // 300 of T−2 allows no less than 228 on T−4.
    expect(tryRead('SAW', 227.99, T(-4))).toEqual(refusedBy(152));
    read('SAW', 228, T(-4));
    // Pieces and kilometres have no such limit.
    read('VAN', 1, T(-1));
    read('VAN', 1_000_000, T(-1));
  });

  it('rule 153: one new meter after another, one that begins higher, and one on a machine without a reading', () => {
    expect(replace('SAW', 700, 500)).toEqual(DONE);
    read('SAW', 510);
    expect(replace('SAW', 512, 0.5)).toEqual(DONE);
    read('SAW', 3);
    expect(all()).toEqual([['700', '700'], ['500', '700'], ['510', '710'], ['512', '712'], ['0.5', '712'], ['3', '714.5']]);
    expect(workshop.readings('SAW').map(({ carried, newMeter }) => [carried, newMeter])).toEqual([
      ['0', false], ['200', true], ['200', false], ['200', false], ['711.5', true], ['711.5', false],
    ]);
    // Before both: the first meter.
    read('SAW', 690, T(-1));
    expect(all()[0]).toEqual(['690', '690']);
    replace('VAN', 10, 900);
    expect(shown('VAN')).toEqual(['900', '10']);
    read('VAN', 905);
    expect(shown('VAN')).toEqual(['905', '15']);
  });

  it('rule 153: a last value below what was read, or a first one that is no reading, writes neither', () => {
    read('SAW', 100, T(-1));
    for (const [last, first] of [[99, 0], [149, 0], [110, -1], [110, 0.123]]) expect(replace('SAW', last, first)).toEqual(refusedBy(152));
    expect(all()).toEqual([['100', '100']]);
  });

  it('rule 153: work done before the day of a new meter is read on the old one', () => {
    read('SAW', 100, T(-5));
    planByRun('P', 50, { firstDueAt: 110 });
    const id = makeNow('P');
    replace('SAW', 130, 0);
    expect(workshop.finishJob(id, { day: T(-2), reading: 5 })).toEqual(refusedBy(152));
    done(id, T(-2), { reading: 120 });
    expect(nextDueAt('P')).toBe('170');
    // What the meter of today shows then stands beside it.
    expect(workshop.meterAt('SAW', nextDueAt('P')!)).toBe('40');
  });

  it('rule 154: any reading that no job wrote can go, also one between others, and the machine shows its newest again', () => {
    const [a, b, c] = [read('SAW', 10, T(-3)), read('SAW', 20, T(-2)), read('SAW', 30, T(-1))];
    expect(workshop.deleteReading(b)).toEqual(OK);
    expect(shown('SAW')).toEqual(['30', '30']);
    expect(workshop.deleteReading(c)).toEqual(OK);
    expect(workshop.equipment('SAW')).toMatchObject({ value: '10', run: '10', readOn: T(-3) });
    expect(workshop.deleteReading(a)).toEqual(OK);
    expect(workshop.equipment('SAW')).toMatchObject({ value: null, run: null, readOn: null });
  });

  it('rule 154: one that a done job wrote is corrected and not deleted, and every other one the other way round', () => {
    const own = read('SAW', 10, T(-3));
    const id = report('SAW');
    done(id, T(), { workDone: 'Oiled', reading: 20 });
    expect(workshop.deleteReading(readingOf(id))).toEqual(refusedBy(154));
    expect(workshop.correctReading(own, 11)).toEqual(refusedBy(154));
    replace('SAW', 25, 0);
    const [, , last, first] = workshop.readings('SAW').map((one) => one.id);
    for (const one of [last, first]) expect(workshop.correctReading(one, 25)).toEqual(refusedBy(154));
    for (const value of [9.99, 25.01, 12.345]) expect(workshop.correctReading(readingOf(id), value)).toEqual(refusedBy(152));
    expect(workshop.job(id).reading).toBe('20');
    for (const value of [10, 25]) expect(workshop.correctReading(readingOf(id), value)).toEqual(OK);
    expect(workshop.job(id)).toMatchObject({ status: 'done', reading: '25' });
    expect(all()).toEqual([['10', '10'], ['25', '25'], ['25', '25'], ['0', '25']]);
  });

  it('rule 154: a correction after a new meter is a value of the new one', () => {
    replace('SAW', 700, 0);
    planByRun('P', 50);
    const id = makeNow('P');
    done(id, T(), { reading: 12 });
    expect(nextDueAt('P')).toBe('762');
    expect(workshop.correctReading(readingOf(id), 712)).toEqual(refusedBy(152));
    expect(workshop.correctReading(readingOf(id), 1)).toEqual(OK);
    expect([shown('SAW'), nextDueAt('P')]).toEqual([['1', '701'], '751']);
  });

  it('rule 154: a correction keeps to 24 hours a day', () => {
    read('SAW', 10, T(-1));
    const id = report('SAW');
    done(id, T(), { workDone: 'Oiled', reading: 20 });
    expect(workshop.correctReading(readingOf(id), 58.01)).toEqual(refusedBy(152));
    expect(workshop.correctReading(readingOf(id), 58)).toEqual(OK);
  });

  it('who may do what with readings, beyond the worked example', () => {
    const no = refusedBy('role');
    expect(tryRead('SAW', 1, T(), CLERK)).toEqual(no);
    const own = read('SAW', 1, T(), PRIYA);
    expect(workshop.deleteReading(own, TECHNICIAN)).toEqual(no);
    expect(workshop.deleteReading(own, DANA)).toEqual(OK);
    planByRun('P', 10, { firstDueAt: 5 });
    for (const by of [EMPLOYEE, PRIYA]) expect(workshop.copyPlan('P', ['VAN'], {}, by)).toEqual(no);
  });
});

describe('when something is due, by meter', () => {
  it('rule 155: a run above zero and a run before of zero or more, with at most 2 decimals', () => {
    const refused = refusedBy(155);
    for (const run of [0, -5, 0.001]) expect(tryPlanByRun('P', run, { firstDueAt: 5 })).toEqual(refused);
    for (const wrong of [{ firstDueAt: -1 }, { firstDueAt: 0.001 }, { runBefore: -1 }, { runBefore: 0.001 }]) expect(tryPlanByRun('P', 5, { firstDueAt: 5, ...wrong })).toEqual(refused);
    // With both, each keeps to its own rule.
    expect(tryPlanByRun('P', 5, { firstDueAt: 5, every: 1, unit: 'weeks' })).toEqual(refused);
    expect(tryPlanByRun('P', 5, { firstDueAt: 5, every: 1, unit: 'weeks', firstDue: T(), daysBefore: 7 })).toEqual(refused);
    expect(tryPlanByRun('P', 5, { firstDueAt: 5, every: 1, unit: 'weeks', firstDue: T(), countedFrom: 'fixed dates' })).toEqual(refused);
    expect(tryPlanByRun('P', 0.01, { firstDueAt: 0, every: 1, unit: 'weeks', firstDue: T(), daysBefore: 6 })).toEqual(OK);
  });

  it('rule 155: *first due at* left empty is the run at the moment at which the plan is saved', () => {
    read('SAW', 100, T(-1));
    planByRun('P', 50);
    read('SAW', 110);
    expect(nextDueAt('P')).toBe('150');
    expect(changePlan('P', { run: 60 })).toEqual(OK);
    expect(nextDueAt('P')).toBe('150');
    expect(changePlan('P', { firstDueAt: undefined })).toEqual(OK);
    expect(nextDueAt('P')).toBe('170');
  });

  it('rule 159: a machine without any reading has reached no run', () => {
    planByRun('P', 50, { firstDueAt: 0 });
    expect(check()).toEqual([]);
    read('SAW', 0);
    expect(check()).toHaveLength(1);
  });

  it('rule 159: planned for the due date only while the run is not what makes it due', () => {
    const both = { every: 30, unit: 'days', firstDue: T(5), daysBefore: 7, firstDueAt: 100, runBefore: 10 } as const;
    read('SAW', 89.99, T(-1));
    planByRun('byDate', 50, both);
    const [byDate] = check();
    expect(workshop.job(byDate)).toMatchObject({ due: T(5), dueAt: '100', plannedFor: T(5) });
    read('SAW', 90);
    planByRun('byRun', 50, both);
    expect(check().map((id) => workshop.job(id).plannedFor)).toEqual([T()]);
    // Make Job Now, long before either.
    planByRun('early', 50, { firstDueAt: 1000 });
    expect(workshop.job(makeNow('early'))).toMatchObject({ due: null, dueAt: '1000', plannedFor: T() });
  });

  it('rule 156: without a reading of its own, the newest one of the day the job was done or earlier', () => {
    read('SAW', 100, T(-9));
    read('SAW', 120, T(-6));
    read('SAW', 130, T(-4));
    plan('P', '30 days', T(-5), { equipment: 'SAW' });
    done(check()[0], T(-5));
    expect(changePlan('P', { run: 50, firstDueAt: 900 })).toEqual(OK);
    expect(nextDueAt('P')).toBe('170');
  });

  it('rule 154: readings that no job wrote move no plan, until it is worked out again', () => {
    const late = read('SAW', 120, T(-6));
    plan('P', '30 days', T(-5), { equipment: 'SAW' });
    done(check()[0], T(-5));
    changePlan('P', { run: 50 });
    expect(nextDueAt('P')).toBe('170');
    read('SAW', 125, T(-5));
    expect(nextDueAt('P')).toBe('170');
    // Rule 161: nor does a change of anything else than the plan's times and runs.
    const before = books();
    expect(changePlan('P', { name: 'Look at it', steps: ['Look'], parts: [], technician: 'Tom', active: false, daysBefore: 2, runBefore: 5, countedFrom: 'when it was done' })).toEqual(OK);
    expect(rewritten(before, books())).toEqual([]);
    expect(nextDueAt('P')).toBe('170');
    workshop.deleteReading(late);
    expect(nextDueAt('P')).toBe('170');
  });

  it.each<[string, Partial<Plan>, string]>([
    ['time', { every: 31 }, T(26)], ['unit', { unit: 'weeks' }, T(205)], ['first due date', { firstDue: T(-4) }, T(25)],
    ['run', { run: 51 }, T(25)], ['first due run', { firstDueAt: 999 }, T(25)],
  ])('rule 161: a change of the %s works it out again, both the date and the run', (_, patch, next) => {
    read('SAW', 120, T(-6));
    plan('P', '30 days', T(-5), { equipment: 'SAW' });
    done(check()[0], T(-5));
    changePlan('P', { run: 50 });
    read('SAW', 125, T(-5));
    expect(changePlan('P', patch)).toEqual(OK);
    expect([nextDue('P'), nextDueAt('P')]).toEqual([next, patch.run ? '176' : '175']);
  });

  it('rule 155: an empty *first due at* is filled in when the plan is saved, and stays', () => {
    read('SAW', 80, T(-1));
    planByRun('P', 50);
    read('SAW', 95);
    expect(changePlan('P', { run: 60 })).toEqual(OK);
    expect(workshop.plan('P')).toMatchObject({ firstDueAt: '130', nextDueAt: '130' });
    expect(changePlan('P', { firstDueAt: undefined })).toEqual(OK);
    expect(workshop.plan('P')).toMatchObject({ firstDueAt: '155', nextDueAt: '155' });
  });

  it('rule 157: of a job that is due by one of the two and cancelled, the other one starts again from now', () => {
    planByRun('P', 50, { every: 180, unit: 'days', firstDue: T(100), firstDueAt: 100 });
    read('SAW', 104);
    cancelled(check()[0]);
    // The run is higher than *due at*, and the date was not reached.
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(180), '154']);
    beginWithMeters();
    planByRun('P', 50, { every: 180, unit: 'days', firstDue: T(-3), firstDueAt: 100 });
    read('SAW', 60);
    cancelled(check()[0]);
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(180), '110']);
    beginWithMeters();
    planByRun('P', 50, { every: 180, unit: 'days', firstDue: T(3), daysBefore: 3, firstDueAt: 100, runBefore: 10 });
    read('SAW', 90);
    const [both] = check();
    cancelled(both);
    expect(workshop.job(both)).toMatchObject({ cancelledWhenDue: true, skippedOn: T(3), skippedAt: '100' });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(183), '150']);
  });

  it('rule 157: what was reached counts by the job or by the plan, whichever is earlier', () => {
    read('SAW', 80);
    const both = { every: 90, unit: 'days', firstDue: T(57), firstDueAt: 300 } as const;
    const cases: [Partial<Plan>, skipped: [string, string], next: [string, string]][] = [
      // The plan is due earlier by now: before today, and between today and the *due on* of the job.
      [{ every: 30, firstDue: T(-3) }, [T(), '80'], [T(30), '280']],
      [{ firstDue: T(5), daysBefore: 5 }, [T(5), '80'], [T(95), '280']],
      [{ firstDueAt: 70 }, [T(), '80'], [T(90), '280']],
      [{ firstDueAt: 95, runBefore: 15 }, [T(), '95'], [T(90), '295']],
      // It is due later, and yet already.
      [{ firstDue: T(60), daysBefore: 60 }, [T(57), '80'], [T(147), '280']],
      [{ firstDueAt: 270, runBefore: 190 }, [T(), '270'], [T(90), '470']],
      [{ firstDueAt: 310, runBefore: 230, run: 240 }, [T(), '300'], [T(90), '540']],
    ];
    for (const [index, [patch, [skippedOn, skippedAt], next]] of cases.entries()) {
      const name = `P${index}`;
      planByRun(name, 200, both);
      const id = makeNow(name);
      expect(changePlan(name, patch)).toEqual(OK);
      const before = books();
      cancelled(id);
      expect(rewritten(before, books())).toEqual([]);
      expect(workshop.job(id)).toMatchObject({ due: T(57), dueAt: '300', cancelledWhenDue: true, skippedOn, skippedAt });
      expect([nextDue(name), nextDueAt(name)]).toEqual(next);
      expect(amiss(books())).toEqual([]);
    }
  });

  it('rule 157: a time that comes to a plan later, and one that has gone', () => {
    read('SAW', 80);
    planByRun('P', 50, { firstDueAt: 100 });
    const id = makeNow('P');
    changePlan('P', { every: 30, unit: 'days', firstDue: T(4), daysBefore: 4 });
    cancelled(id);
    expect(workshop.job(id)).toMatchObject({ due: null, skippedOn: T(4), skippedAt: '80' });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(34), '130']);
    planByRun('Q', 50, { firstDueAt: 90, every: 30, unit: 'days', firstDue: T(40) });
    const other = makeNow('Q');
    changePlan('Q', { every: undefined, unit: undefined, firstDue: undefined, runBefore: 10 });
    cancelled(other);
    expect(workshop.job(other)).toMatchObject({ due: T(40), skippedOn: T(), skippedAt: '90' });
    changePlan('Q', { every: 30, unit: 'days', firstDue: T(40) });
    expect([nextDue('Q'), nextDueAt('Q')]).toEqual([T(30), '140']);
  });

  it('rule 157: a reading that is corrected or deleted afterwards does not change what was skipped', () => {
    planByRun('P', 50, { firstDueAt: 100 });
    const wrong = read('SAW', 140, T(-3));
    const [id] = check();
    cancelled(id);
    expect([workshop.job(id).skippedAt, nextDueAt('P')]).toEqual(['140', '190']);
    expect(workshop.deleteReading(wrong)).toEqual(OK);
    read('SAW', 104);
    changePlan('P', { run: 60 });
    expect([workshop.job(id).skippedAt, nextDueAt('P')]).toEqual(['140', '200']);
    // The manager reopens it, and cancels it again.
    expect(workshop.reopenJob(id)).toEqual(OK);
    expect(workshop.job(id)).toMatchObject({ skippedOn: null, skippedAt: null });
    cancelled(id);
    expect([workshop.job(id).skippedAt, nextDueAt('P')]).toEqual(['104', '164']);
  });

  it('rule 157: a machine without any reading has no run to count from', () => {
    plan('P', '30 days', T(-1), { equipment: 'SAW' });
    const [id] = check();
    cancelled(id);
    expect(workshop.job(id)).toMatchObject({ skippedOn: T(), skippedAt: null });
    read('SAW', 80);
    expect(changePlan('P', { run: 50, firstDueAt: 90 })).toEqual(OK);
    expect(nextDueAt('P')).toBe('90');
  });

  it('rule 157: one that is due by neither skips nothing', () => {
    read('SAW', 80);
    planByRun('P', 50, { every: 180, unit: 'days', firstDue: T(100), firstDueAt: 100, runBefore: 19.99 });
    const id = makeNow('P');
    cancelled(id);
    expect(workshop.job(id)).toMatchObject({ cancelledWhenDue: false, skippedOn: null, skippedAt: null });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(100), '100']);
    // By the plan as it is then.
    const again = makeNow('P');
    changePlan('P', { runBefore: 20 });
    cancelled(again);
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(180), '150']);
  });

  it('rule 157: one that is due by neither leaves *next due* also where it would come out otherwise by now', () => {
    read('SAW', 120, T(-6));
    plan('P', '30 days', T(-5), { equipment: 'SAW' });
    done(check()[0], T(-5));
    changePlan('P', { run: 50 });
    read('SAW', 125, T(-5));
    const id = makeNow('P');
    const before = books();
    cancelled(id);
    expect(workshop.job(id).cancelledWhenDue).toBe(false);
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(25), '170']);
    const after = books();
    expect(rewritten(before, after)).toEqual([]);
    after.plans[0].nextDueAt = '175';
    expect(rewritten(before, after)).toEqual([expect.stringMatching(/rule 157: .* moved P/)]);
  });

  it('rule 157: a run that comes to a plan later is counted from that of the machine at the cancellation', () => {
    read('SAW', 80, T(-1));
    plan('P', '30 days', T(-1), { equipment: 'SAW' });
    cancelled(check()[0]);
    read('SAW', 95);
    changePlan('P', { run: 50 });
    expect(nextDueAt('P')).toBe('130');
  });

  it('rule 160: overdue by its own *due at*, whatever became of the plan', () => {
    read('SAW', 80, T(-1));
    planByRun('P', 50, { firstDueAt: 90 });
    const id = makeNow('P');
    changePlan('P', { run: undefined, every: 1, unit: 'years', firstDue: T(300) });
    expect([nextDue('P'), nextDueAt('P')]).toEqual([T(300), null]);
    read('SAW', 90);
    check();
    expect(workshop.job(id)).toMatchObject({ dueAt: '90', overdue: false });
    read('SAW', 90.01);
    check();
    expect(workshop.job(id).overdue).toBe(true);
    // The plan has no run any more, so Finish asks for no reading (rule 164).
    done(id);
    expect(workshop.job(id)).toMatchObject({ overdue: false, reading: null });
  });

  it('rule 164: a reading that does not fit leaves the job, the machine and the plan as they were', () => {
    read('SAW', 80, T(-1));
    planByRun('P', 50, { firstDueAt: 90 });
    const id = makeNow('P');
    const before = books();
    for (const how of [{}, { reading: 79 }, { reading: 129 }, { reading: 81, day: T(-2) }]) expect(workshop.finishJob(id, how).ok).toBe(false);
    expect(books()).toEqual(before);
    expect(workshop.finishJob(id, { reading: 81 })).toMatchObject({ ok: true, readings: [expect.any(String)] });
    expect(workshop.readings('SAW').at(-1)).toMatchObject({ job: id, by: 'Administrator', day: T() });
  });

  it('rule 167: Reopen goes back to the job before, and a cancelled job wrote nothing', () => {
    planByRun('P', 50, { firstDueAt: 90 });
    const first = makeNow('P');
    done(first, T(-5), { reading: 95 });
    const second = makeNow('P');
    done(second, T(-1), { reading: 100 });
    expect(nextDueAt('P')).toBe('150');
    expect(workshop.reopenJob(second)).toEqual(OK);
    expect([nextDueAt('P'), shown('SAW'), workshop.job(second).reading]).toEqual(['145', ['95', '95'], null]);
    read('SAW', 160, T(-1));
    cancelled(second);
    expect(nextDueAt('P')).toBe('210');
    expect(workshop.reopenJob(second)).toEqual(OK);
    expect([nextDueAt('P'), shown('SAW'), workshop.job(second).skippedAt]).toEqual(['145', ['160', '160'], null]);
  });

  it('rule 154: only the reading of the job from which the plan counts moves it, and its unfinished job', () => {
    planByRun('P', 50, { equipment: 'VAN', firstDueAt: 90 });
    const [first, second] = [[T(-9), 95], [T(-5), 100]].map(([day, reading]) => {
      const id = makeNow('P');
      done(id, day as string, { reading });
      return id;
    });
    const repair = report('VAN');
    done(repair, T(), { workDone: 'Oiled', reading: 120 });
    const third = makeNow('P');
    const due = () => [nextDueAt('P'), workshop.job(third).dueAt];
    workshop.correctReading(readingOf(first), 98);
    workshop.correctReading(readingOf(repair), 130);
    expect(due()).toEqual(['150', '150']);
    workshop.correctReading(readingOf(second), 110.5);
    expect(due()).toEqual(['160.5', '160.5']);
    expect(workshop.job(third)).toMatchObject({ due: null, plannedFor: T(), overdue: false });
  });

  it('rule 154: a job that has no *due at* gets none by a correction', () => {
    plan('P', '30 days', T(-9), { equipment: 'VAN' });
    const [first] = check();
    done(first, T(-9), { reading: 100 });
    const second = makeNow('P');
    changePlan('P', { run: 50 });
    workshop.correctReading(readingOf(first), 90);
    expect([nextDueAt('P'), workshop.job(second).dueAt]).toEqual(['140', null]);
  });
});

describe('Copy to Other Equipment', () => {
  it('takes a plan with a run only to machines with the same unit, whatever they have read', () => {
    read('VAN', 7);
    planByRun('P', 50, { firstDueAt: 90 });
    expect(workshop.copyPlan('P', ['VAN'])).toEqual({ ok: true, plans: [], leftOut: ['VAN'] });
  });

  it('takes over everything but the first dates, and names who is left out', () => {
    for (const code of ['SAW2', 'SAW3', 'SAW4']) workshop.saveEquipment({ code, responsible: 'Priya', meter: 'hours' });
    read('SAW2', 7);
    read('SAW4', 9);
    expect(workshop.saveEquipment({ code: 'SAW4', responsible: 'Priya', meter: 'hours', active: false })).toEqual(OK);
    const given = {
      every: 2, unit: 'weeks', daysBefore: 3, runBefore: '4', technician: 'Tom', certificate: true, active: false, steps: ['Look'], parts: [{ item: 'BELT', quantity: '1' }],
    } as const;
    planByRun('P', 50, { ...given, steps: [...given.steps], parts: [...given.parts], firstDue: T(9), firstDueAt: 90 });
    expect(workshop.copyPlan('P', ['SAW2'])).toEqual(refusedBy(155));
    // SAW has the plan itself, and SAW3 has no reading. A machine that rests can have a plan.
    const answer = workshop.copyPlan('P', ['SAW', 'SAW2', 'SAW3', 'SAW4', 'SAW2'], { firstDue: T(20) });
    expect(answer).toMatchObject({ ok: true, leftOut: ['SAW', 'SAW3'] });
    const [copy, resting] = (answer as { plans: string[] }).plans.map((id) => workshop.plan(id));
    expect(copy).toMatchObject({ ...given, equipment: 'SAW2', name: 'Service P', run: '50', firstDue: T(20), firstDueAt: '57', nextDueAt: '57', lastDone: null });
    expect(resting).toMatchObject({ equipment: 'SAW4', firstDueAt: '59' });
    // Each goes its own way from then on.
    changePlan(copy.id, { steps: ['Listen'], name: 'Other' });
    expect(workshop.plan('P').steps).toEqual(['Look']);
    expect(workshop.copyPlan('P', ['SAW2'], { firstDue: T(20) })).toMatchObject({ plans: [expect.any(String)] });
    expect(workshop.plan(copy.id).steps).toEqual(['Listen']);
  });
});

describe('at the same moment', () => {
  /** A saw at 95 and a plan that is due at 100. */
  const start = () => using(newWorkshop(), () => {
    workshop.saveEquipment({ code: 'SAW', responsible: 'Dana', meter: 'hours' });
    planByRun('P', 50, { firstDueAt: 100 });
    read('SAW', 95, T(-1));
    return workshop;
  });

  it('two readings: both or the higher one, and the machine shows the higher one', () => {
    const enter = (value: number) => (on: typeof workshop) => void on.enterReading({ equipment: 'SAW', value });
    const outcomes = inEveryOrder(start, [enter(101), enter(102)], (on) => on.readings('SAW').map(({ run }) => run));
    expect(outcomes).toEqual([['95', '101', '102'], ['95', '102']]);
  });

  it('a reading beside the hourly check, and Finish after both: one job, and the right *next due*', () => {
    const outcomes = inEveryOrder(start, [
      (on) => void on.enterReading({ equipment: 'SAW', value: 101 }), (on) => void on.checkMaintenance(), (on) => void on.checkMaintenance(),
    ], (on) => {
      on.checkMaintenance();
      const [id, ...others] = on.jobs();
      expect(others).toEqual([]);
      const answer: WorkshopAnswer = on.finishJob(id, { reading: 103 });
      return [answer.ok, on.plan('P').nextDueAt];
    });
    expect(outcomes).toEqual([[true, '153']]);
  });
});

describe('what must hold', () => {
  /** Readings of every kind, and plans in every state, with nothing amiss. */
  const lived = (): MeterBooks => {
    read('SAW', 100, T(-20));
    planByRun('P', 50, { firstDueAt: 100, runBefore: 5 });
    planByRun('both', 80, { equipment: 'VAN', every: 1, unit: 'months', firstDue: T(20), firstDueAt: 500 });
    planByRun('C', 30, { firstDueAt: 100 });
    const [first, skipped] = check();
    done(first, T(-10), { reading: 110 });
    cancelled(skipped);
    const [second] = [makeNow('P')];
    done(second, T(-8), { reading: 120 });
    replace('SAW', 140, 0);
    read('SAW', 2);
    read('VAN', 400, T(-2));
    makeNow('P');
    check();
    const now = books();
    expect([amiss(now), amissAfterCheck(now), rewritten(now, now)]).toEqual([[], [], []]);
    return now;
  };
  const machine = (b: MeterBooks, wanted = 'SAW') => b.equipment.find(({ code }) => code === wanted)!;
  const planOf = (b: MeterBooks, wanted = 'P') => b.plans.find(({ id }) => id === wanted)!;
  const ofSaw = (b: MeterBooks) => b.readings.filter(({ equipment }) => equipment === 'SAW');
  const open = (b: MeterBooks) => b.jobs.find(({ status }) => status === 'open')!;
  const byJob = (b: MeterBooks) => b.readings.filter(({ job }) => job !== null).at(-1)!;

  it.each<[string, (b: MeterBooks) => unknown, RegExp]>([
    ['a machine that shows an old value', (b) => (machine(b).value = '1'), /rule 154: SAW shows/],
    ['a machine that shows an old run', (b) => (machine(b).run = '140'), /rule 154: SAW shows/],
    ['a machine that shows an old day', (b) => (machine(b).readOn = T(-1)), /rule 154: SAW shows/],
    ['readings of a machine without a meter', (b) => (machine(b).meter = null), /rule 152: SAW has readings/],
    ['a reading of a machine that is gone', (b) => (ofSaw(b)[0].equipment = 'PRESS'), /is for PRESS, which is gone/],
    ['a reading with 3 decimals', (b) => Object.assign(ofSaw(b)[0], { value: '99.999', run: '99.999' }), /rule 152: .* is 99.999/],
    ['a reading of tomorrow', (b) => (b.readings.at(-1)!.day = T(1)), /later than today/],
    ['a run that goes down', (b) => Object.assign(ofSaw(b)[0], { value: '111', run: '111' }), /rule 152: .* below 111/],
    ['a run that is not the value and what is carried over', (b) => (ofSaw(b).at(-1)!.run = '143'), /rule 153/],
    ['a reading that forgot what is carried over', (b) => Object.assign(ofSaw(b).at(-1)!, { carried: '0', value: '142' }), /rule 153: .* carries over 0/],
    ['a new meter with another run', (b) => (ofSaw(b).find(({ newMeter }) => newMeter)!.run = '141'), /rule 153/],
    ['a new meter without the end of the old one', (b) => b.readings.splice(b.readings.findIndex(({ newMeter }) => newMeter) - 1, 1), /did not end there/],
    ['a job with another value than its reading', (b) => (b.jobs[0].reading = '111'), /rule 154: .* says 111/],
    ['a reading of an unfinished job', (b) => (byJob(b).job = open(b).id), /rule 164: the reading of/],
    ['a reading of another day than its job', (b) => (byJob(b).day = T(-7)), /rule 164: the reading of/],
    ['two readings of a job', (b) => (ofSaw(b)[0].job = byJob(b).job), /wrote 2 readings/],
    ['a job by hand that is due at a run', (b) => Object.assign(open(b), { plan: null }), /has no plan and is due at/],
    ['a plan with neither', (b) => Object.assign(planOf(b), { run: null, nextDueAt: null }), /neither a time nor a run/],
    ['a *next due at* without a run', (b) => (planOf(b, 'both').run = null), /has no run and is next due at/],
    ['a *next due on* without a time', (b) => (planOf(b).nextDue = T()), /rule 156: P is next due on/],
    ['a plan with a run for a machine without a meter', (b) => (planOf(b).equipment = 'LIFT'), /LIFT has no meter/],
    ['fixed dates with a run', (b) => (planOf(b, 'both').countedFrom = 'fixed dates'), /fixed dates/],
    ['as much before as the interval', (b) => (planOf(b).runBefore = '50'), /rule 155: P is made/],
    ['a wrong *next due at* after a done job', (b) => (planOf(b).nextDueAt = '160'), /rule 156: P is next due at/],
    ['a wrong *next due at* after a cancelled one', (b) => (planOf(b, 'C').nextDueAt = '130'), /rule 156: C is next due at/],
    ['a wrong *next due at* before any', (b) => (planOf(b, 'both').nextDueAt = '580'), /rule 156: both is next due at/],
  ])('finds %s', (_, spoil, says) => {
    const spoilt = structuredClone(lived());
    spoil(spoilt);
    expect(amiss(spoilt).filter((one) => says.test(one))).not.toEqual([]);
  });

  it.each<[string, (b: MeterBooks) => unknown, RegExp]>([
    ['a plan that is due by its run without a job', (b) => (planOf(b, 'both').nextDueAt = '400'), /rule 159: both is due by its run/],
    ['the same, some run before', (b) => Object.assign(planOf(b, 'both'), { nextDueAt: '410', runBefore: '10' }), /rule 159: both/],
    ['a job past its run that is not marked overdue', (b) => (open(b).dueAt = '141.99'), /rule 160/],
    ['a job at its run that is marked overdue', (b) => Object.assign(open(b), { dueAt: '142', overdue: true }), /rule 160/],
  ])('finds after a check %s', (_, spoil, says) => {
    const spoilt = structuredClone(lived());
    spoil(spoilt);
    expect(amissAfterCheck(spoilt).filter((one) => says.test(one))).not.toEqual([]);
  });

  const another = (b: MeterBooks, more: Partial<MeterBooks['readings'][number]>) =>
    b.readings.push({ ...ofSaw(b).at(-1)!, id: 'new', entered: 99, value: '3', run: '143', ...more });
  it.each<[string, (b: MeterBooks) => unknown, RegExp]>([
    ['a reading that changed and that no job wrote', (b) => Object.assign(ofSaw(b)[0], { value: '99', run: '99' }), /rule 154: .* no job wrote it/],
    ['a reading that moved to another day', (b) => (ofSaw(b)[0].day = T(-21)), /was rewritten/],
    ['a reading that is gone while its job is done', (b) => b.readings.splice(b.readings.indexOf(byJob(b)), 1), /is still done/],
    ['a new meter that is gone before the readings after it', (b) => b.readings.splice(b.readings.findIndex(({ newMeter }) => newMeter), 1), /there were later ones/],
    ['a digit too many', (b) => another(b, { value: '30', run: '170' }), /rule 152: more than 24 hours/],
    ['a digit too few before the next one', (b) => another(b, { day: T(-9), value: '110', run: '110', carried: '0', equipment: 'SAW' }) && (ofSaw(b).find(({ day }) => day === T(-8))!.run = '160'), /rule 152: more than 24 hours/],
    ['a reading for a machine that rests', (b) => (another(b, {}), (machine(b).active = false)), /rule 151/],
    ['a plan that a reading moved', (b) => (another(b, {}), (planOf(b).nextDueAt = '193')), /rules 154 and 161: .* moved P/],
    ['a job that is due at another run', (b) => (open(b).dueAt = '180'), /rule 161/],
    ['a job that lost its *due at*', (b) => (open(b).dueAt = null), /rule 161/],
    ['a cancelled job at another run', (b) => (b.jobs.find(({ status }) => status === 'cancelled')!.skippedAt = '101'), /rule 157: .* skipped at/],
    ['a corrected reading that left the unfinished job behind', (b) => Object.assign(byJob(b), { value: '121', run: '121' }), /rule 161/],
    ['a corrected reading that moved another plan', (b) => (Object.assign(byJob(b), { value: '121', run: '121' }), (planOf(b, 'C').nextDueAt = '151')), /rules 154 and 161: .* moved C/],
  ])('finds between two looks %s', (_, spoil, says) => {
    const before = lived();
    const after = structuredClone(before);
    spoil(after);
    expect(rewritten(before, after).filter((one) => says.test(one))).not.toEqual([]);
  });

  it.each<[string, (job: MeterBooks['jobs'][number]) => unknown]>([
    ['on another day', (job) => (job.skippedOn = T(3))],
    ['at another run', (job) => (job.skippedAt = '100')],
    ['at no run', (job) => (job.skippedAt = null)],
    ['and not due', (job) => Object.assign(job, { cancelledWhenDue: false, skippedOn: null, skippedAt: null })],
  ])('finds a job that is cancelled when due, %s', (_, spoil) => {
    planByRun('P', 50, { every: 30, unit: 'days', firstDue: T(3), firstDueAt: 100 });
    read('SAW', 104);
    const [id] = check();
    const before = books();
    cancelled(id);
    const after = books();
    expect(rewritten(before, after)).toEqual([]);
    spoil(after.jobs[0]);
    expect(rewritten(before, after)).toContainEqual(expect.stringMatching(/rule 157/));
  });

  it('takes a job that was cancelled before the app wrote what it skipped', () => {
    plan('P', '30 days', T(5), { equipment: 'SAW', daysBefore: 5 });
    cancelled(check()[0]);
    const after = books();
    after.jobs[0].skippedOn = null;
    expect(amiss(after)).toEqual([]);
    after.jobs[0].skippedAt = '100';
    expect(amiss(after)).toContainEqual(expect.stringMatching(/rule 157: .* on no day/));
  });

  it('lets a reading be entered, corrected and deleted', () => {
    const before = lived();
    expect(workshop.correctReading(byJob(before).id as string, 121)).toEqual(OK);
    const corrected = books();
    expect(rewritten(before, corrected)).toEqual([]);
    const id = read('SAW', 3);
    const entered = books();
    expect(rewritten(corrected, entered)).toEqual([]);
    workshop.deleteReading(id);
    expect(rewritten(entered, books())).toEqual([]);
    expect(rewritten(before, books())).toEqual([]);
  });
});
