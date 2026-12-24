/** The worked examples 68 to 83 of docs/stages/06-equipment/examples.md: what a job skips that is cancelled when due, and other answers about meters. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { Plan } from './maintenance';
import {
  at, beginWithMeters, cancelled, changePlan, check, clockNow, DANA, done, makeNow, nextDue, nextDueAt, NOON, OK, plan, planByRun, read, readingOf, refusedBy, setClock, shown,
  T, tryRead, workshop,
} from './maintenance-bench';
import { amiss, rewritten, workshopBooksOf } from './maintenance-holds';

beforeEach(() => beginWithMeters());

const next = () => [nextDue('P'), nextDueAt('P')];
const skipped = (id: string) => [workshop.job(id).skippedOn, workshop.job(id).skippedAt];
const repairOf = (equipment: string) => {
  const answer = workshop.saveJob({ kind: 'repair', equipment, what: 'It rattles' });
  return (answer as { made: string[] }).made[0];
};

describe('a job that is cancelled when it is due', () => {
  /** SAW every 180 days or every 500 hours, first due on T+100 and at 1,500, which it reaches today. */
  const dueByItsRun = () => {
    planByRun('P', 500, { firstDueAt: 1500, every: 180, unit: 'days', firstDue: T(100) });
    read('SAW', 1480, T(-1));
    read('SAW', 1500);
    const [id] = check();
    return id;
  };

  it('EX-06-68 not this time, when only the run is reached', () => {
    const id = dueByItsRun();
    expect(workshop.job(id)).toMatchObject({ due: T(100), dueAt: '1500' });
    cancelled(id);
    expect(workshop.job(id).cancelledWhenDue).toBe(true);
    expect([skipped(id), next()]).toEqual([[T(), '1500'], [T(180), '2000']]);
    expect(check()).toEqual([]);
    beginWithMeters();
    done(dueByItsRun(), T(), { reading: 1500 });
    expect(next()).toEqual([T(180), '2000']);
  });

  it.each([[60, '60', '110'], [null, null, '100']] as const)('EX-06-69 not this time, when only the date is reached, with a reading of %s', (reading, at, nextAt) => {
    planByRun('P', 50, { firstDueAt: 100, every: 30, unit: 'days', firstDue: T() });
    if (reading !== null) read('SAW', reading, T(-1));
    const [id] = check();
    cancelled(id);
    expect([skipped(id), next()]).toEqual([[T(), at], [T(30), nextAt]]);
  });

  it.each([
    [5, 1300, 5, [T(5), '1300'], [T(185), '1800']],
    [100, 1460, 0, [T(), '1500'], [T(180), '2000']],
    [5, 1460, 0, [T(5), '1500'], [T(185), '2000']],
  ])('EX-06-70 cancelled some days or some run before: due on T+%i, with %i', (firstDue, reading, plannedFor, skips, then) => {
    planByRun('P', 500, { firstDueAt: 1500, runBefore: 50, every: 180, unit: 'days', firstDue: T(firstDue), daysBefore: 7 });
    read('SAW', reading, T(-1));
    const [id] = check();
    expect(workshop.job(id).plannedFor).toBe(T(plannedFor));
    cancelled(id);
    expect([skipped(id), next()]).toEqual([skips, then]);
  });

  it('EX-06-71 twice in a row', () => {
    planByRun('P', 5000, { equipment: 'VAN', firstDueAt: 20_000, every: 180, unit: 'days', firstDue: T(100) });
    read('VAN', 20_000);
    cancelled(check()[0]);
    expect(next()).toEqual([T(180), '25000']);
    read('VAN', 25_000);
    const [second] = check();
    expect(workshop.job(second)).toMatchObject({ due: T(180), dueAt: '25000' });
    cancelled(second);
    expect(next()).toEqual([T(180), '30000']);
  });

  it.each([
    [10_000, 5000, '20000', '15000', [T(), '15000'], [T(180), '20000']],
    [5000, 10_000, '15000', '20000', [null, null], [T(100), '20000']],
  ])('EX-06-72 the plan was changed while the job waited, from %i to %i', (from, to, dueAt, changed, skips, then) => {
    planByRun('P', from, { equipment: 'VAN', firstDueAt: 10_000, every: 180, unit: 'days', firstDue: T(-80) });
    done(makeNow('P'), T(-80), { reading: 10_000 });
    read('VAN', 15_000, T(-1));
    const id = from === 5000 ? check()[0] : makeNow('P');
    expect(workshop.job(id)).toMatchObject({ due: T(100), dueAt });
    expect(changePlan('P', { run: to })).toEqual(OK);
    expect([nextDueAt('P'), workshop.job(id).dueAt]).toEqual([changed, dueAt]);
    cancelled(id);
    expect([skipped(id), next()]).toEqual([skips, then]);
    expect(check()).toEqual([]);
  });

  it('EX-06-73 the plan is changed after the cancellation', () => {
    cancelled(dueByItsRun());
    const after = (patch: Partial<Plan>) => {
      expect(changePlan('P', patch)).toEqual(OK);
      return next();
    };
    expect(after({ every: 90 })).toEqual([T(90), '2000']);
    expect(after({ run: 250 })).toEqual([T(90), '1750']);
    expect(after({ run: undefined })).toEqual([T(90), null]);
    expect(workshop.plan('P').firstDueAt).toBeUndefined();
    read('SAW', 1510);
    expect(after({ run: 250 })).toEqual([T(90), '1750']);
    expect(workshop.plan('P').firstDueAt).toBe('1760');
    expect(after({ every: undefined, unit: undefined })).toEqual([null, '1750']);

    beginWithMeters();
    planByRun('P', 500, { firstDueAt: 1200, runBefore: 50 });
    read('SAW', 1230);
    cancelled(check()[0]);
    expect(after({ every: 90, unit: 'days', firstDue: T(10) })).toEqual([T(90), '1730']);
  });

  it('EX-06-74 reopened after it was skipped', () => {
    const id = dueByItsRun();
    cancelled(id);
    expect(workshop.reopenJob(id)).toEqual(OK);
    expect(workshop.job(id)).toMatchObject({ status: 'open', cancelledOn: null, cancelledWhenDue: null, reason: null });
    expect([skipped(id), next()]).toEqual([[null, null], [T(100), '1500']]);
    read('SAW', 1500.5);
    check();
    expect(workshop.job(id).overdue).toBe(true);
    cancelled(id);
    expect([skipped(id), next()]).toEqual([[T(), '1500.5'], [T(180), '2000.5']]);
  });

  it('EX-06-75 a run for a plan whose last job was skipped', () => {
    const givenItsRun = () => {
      expect(changePlan('P', { run: 250 })).toEqual(OK);
      expect(workshop.plan('P').firstDueAt).toBe('1150');
      return next();
    };
    const skips = (due: string) => {
      plan('P', '30 days', due, { equipment: 'SAW' });
      const [id] = check();
      cancelled(id);
      return skipped(id);
    };
    read('SAW', 830, T(-12));
    expect(skips(T())).toEqual([T(), '830']);
    read('SAW', 900);
    expect(givenItsRun()).toEqual([T(30), '1080']);

    beginWithMeters();
    expect(skips(T())).toEqual([T(), null]);
    read('SAW', 900);
    expect(givenItsRun()).toEqual([T(30), '1150']);

    // Before SAW had a meter. The model writes on which day the job was skipped from the first, and that day is the same.
    beginWithMeters();
    expect(workshop.saveEquipment({ code: 'SAW', responsible: 'Dana' })).toEqual(OK);
    setClock(at(T(-10), '12:00'));
    expect(skips(T(-10))).toEqual([T(-10), null]);
    setClock(NOON);
    expect(workshop.saveEquipment({ code: 'SAW', responsible: 'Dana', meter: 'hours' })).toEqual(OK);
    read('SAW', 830, T(-12));
    read('SAW', 900, T(-5));
    expect(givenItsRun()).toEqual([T(20), '1150']);
  });

  it('EX-06-78 a wrong reading made the job due', () => {
    read('VAN', 10_000, T(-60));
    planByRun('P', 2000, { equipment: 'VAN', firstDueAt: 12_000 });
    done(makeNow('P'), T(-10), { reading: 12_300 });
    const repair = repairOf('VAN');
    done(repair, T(-3), { workDone: 'Tightened', reading: 14_350 });
    const [id] = check();
    expect(workshop.job(id)).toMatchObject({ plan: 'P', dueAt: '14300', overdue: true });
    cancelled(id);
    expect([skipped(id), next()]).toEqual([[T(), '14350'], [null, '16350']]);
    expect(workshop.correctReading(readingOf(repair), 13_450, DANA)).toEqual(OK);
    expect([skipped(id), next(), shown('VAN')]).toEqual([[T(), '14350'], [null, '16350'], ['13450', '13450']]);
    expect(workshop.reopenJob(id)).toEqual(OK);
    expect([workshop.job(id).status, workshop.job(id).overdue, nextDueAt('P')]).toEqual(['open', false, '14300']);
    cancelled(id);
    expect([skipped(id), next()]).toEqual([[null, null], [null, '14300']]);
    expect(check()).toEqual([]);
  });

  it('EX-06-79 skipped at a run that was typed wrong', () => {
    read('VAN', 10_000, T(-60));
    planByRun('P', 2000, { equipment: 'VAN', firstDueAt: 12_000, every: 30, unit: 'days', firstDue: T(-40) });
    const [first] = check();
    done(first, T(-40), { reading: 123_000 });
    const [second] = check();
    expect(workshop.job(second)).toMatchObject({ due: T(-10), dueAt: '125000' });
    cancelled(second);
    expect([skipped(second), next()]).toEqual([[T(), '123000'], [T(30), '125000']]);
    expect(workshop.correctReading(readingOf(first), 12_300)).toEqual(OK);
    expect([skipped(second), next(), shown('VAN')]).toEqual([[T(), '123000'], [T(30), '125000'], ['12300', '12300']]);
    expect(workshop.reopenJob(second)).toEqual(OK);
    expect([next(), workshop.job(second).dueAt]).toEqual([[T(-10), '14300'], '125000']);
    cancelled(second);
    expect([skipped(second), next()]).toEqual([[T(), '12300'], [T(30), '14300']]);
  });

  it('EX-06-80 skipped, and then a new meter', () => {
    read('VAN', 49_000, T(-10));
    read('VAN', 49_900, T(-1));
    planByRun('P', 10_000, { equipment: 'VAN', firstDueAt: 50_000, runBefore: 500 });
    const [id] = check();
    cancelled(id);
    expect([skipped(id)[1], nextDueAt('P')]).toEqual(['50000', '60000']);
    expect(workshop.replaceMeter('VAN', { last: 49_950, first: 0 })).toMatchObject(OK);
    expect([shown('VAN'), nextDueAt('P')]).toEqual([['0', '49950'], '60000']);
    expect(changePlan('P', { run: 5000 })).toEqual(OK);
    expect([nextDueAt('P'), workshop.meterAt('VAN', 55_000)]).toEqual(['55000', '5050']);
    read('VAN', 5050);
    expect(check().map((job) => workshop.job(job).dueAt)).toEqual(['55000']);
  });

  it.each([[true, T(-3), [T(), null], T(30)], [false, T(57), [null, null], T(57)]] as const)('EX-06-81 a job made early, and its plan made shorter: %s', (shorter, due, skips, then) => {
    plan('P', '90 days', T(-33));
    done(check()[0], T(-33));
    const id = makeNow('P');
    if (shorter) expect(changePlan('P', { every: 30 })).toEqual(OK);
    expect([workshop.job(id).due, nextDue('P')]).toEqual([T(57), due]);
    cancelled(id);
    expect([skipped(id), nextDue('P')]).toEqual([skips, then]);
  });

  it('EX-06-83 the same, on fixed dates', () => {
    plan('P', '90 days', T(-123), { countedFrom: 'fixed dates' });
    done(check()[0], T(-123));
    done(check()[0], T(-33));
    const id = makeNow('P');
    expect(changePlan('P', { every: 30 })).toEqual(OK);
    expect([workshop.job(id).due, nextDue('P')]).toEqual([T(57), T(-3)]);
    const before = workshopBooksOf(workshop, clockNow());
    cancelled(id);
    const after = workshopBooksOf(workshop, clockNow());
    expect([skipped(id)[0], nextDue('P')]).toEqual([T(), T(27)]);
    expect([amiss(after), rewritten(before, after)]).toEqual([[], []]);
    expect(check()).toEqual([]);
    // Had it been done, the dates up to its own would be left out.
    expect(workshop.reopenJob(id)).toEqual(OK);
    done(id);
    expect(nextDue('P')).toBe(T(87));
  });
});

describe('readings', () => {
  it('EX-06-76 a reading where there is no meter', () => {
    plan('P', '30 days', T(), { equipment: 'LIFT' });
    const [planned] = check();
    const repairs = Object.fromEntries(['LIFT', 'SAW', 'PRESS'].map((code) => {
      if (code === 'PRESS') expect(workshop.saveEquipment({ code, responsible: 'Dana' })).toEqual(OK);
      const id = repairOf(code);
      expect(workshop.editJob(id, { workDone: 'Tightened' })).toEqual(OK);
      return [code, id];
    }));
    read('SAW', 1200, T(-1));
    const all = () => [workshop.jobs().map((id) => workshop.job(id)), workshop.plan('P'), workshop.equipment('LIFT'), workshop.equipment('PRESS')];
    const refused = (id: string, reading: number) => {
      const before = all();
      expect(workshop.finishJob(id, { reading })).toEqual(refusedBy(152));
      expect(all()).toEqual(before);
    };
    refused(planned, 120);
    done(planned);
    expect(nextDue('P')).toBe(T(30));
    refused(repairs.LIFT, 0);
    done(repairs.SAW, T(), { reading: 1210 });
    expect([shown('SAW'), workshop.readings('SAW').at(-1)!.job]).toEqual([['1210', '1210'], repairs.SAW]);
    refused(repairs.PRESS, 55);
    expect(workshop.saveEquipment({ code: 'PRESS', responsible: 'Dana', meter: 'hours' }, DANA)).toEqual(OK);
    done(repairs.PRESS, T(), { reading: 55 });
    expect(shown('PRESS')).toEqual(['55', '55']);
  });

  it('EX-06-77 the readings of a machine that rests', () => {
    read('VAN', 10_000, T(-60));
    planByRun('P', 2000, { equipment: 'VAN', firstDueAt: 12_000 });
    const id = makeNow('P');
    done(id, T(-10), { reading: 123_000 });
    const later = read('VAN', 123_050, T(-5));
    const van = (active: boolean) => expect(workshop.saveEquipment({ code: 'VAN', responsible: 'Dana', meter: 'kilometres', active })).toEqual(OK);
    van(false);
    expect(tryRead('VAN', 123_100)).toEqual(refusedBy(151));
    expect(workshop.replaceMeter('VAN', { last: 123_100, first: 0 }, DANA)).toEqual(refusedBy(151));
    expect(workshop.deleteReading(later, DANA)).toEqual(OK);
    expect(shown('VAN')).toEqual(['123000', '123000']);
    expect(workshop.correctReading(readingOf(id), 12_300, DANA)).toEqual(OK);
    expect([workshop.job(id).reading, shown('VAN'), nextDueAt('P')]).toEqual(['12300', ['12300', '12300'], '14300']);
    expect(check()).toEqual([]);
    van(true);
    expect(check()).toEqual([]);
  });
});

it('EX-06-82 a change that works out nothing', () => {
  read('SAW', 830, T(-12));
  read('SAW', 900, T(-5));
  plan('P', '30 days', T(-10), { equipment: 'SAW' });
  done(check()[0], T(-10));
  expect(changePlan('P', { run: 250 })).toEqual(OK);
  expect(next()).toEqual([T(20), '1080']);
  read('SAW', 850, T(-11));
  expect(nextDueAt('P')).toBe('1080');
  for (const patch of [{ name: 'Another name' }, { steps: ['Look'] }]) {
    expect(changePlan('P', patch)).toEqual(OK);
    expect(nextDueAt('P')).toBe('1080');
  }
  expect(changePlan('P', { run: 400 })).toEqual(OK);
  expect(nextDueAt('P')).toBe('1250');
});
