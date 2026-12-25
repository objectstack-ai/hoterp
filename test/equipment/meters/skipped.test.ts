import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day as T } from '../../fixtures/stock-company';
import { allowed, JOB, refused } from '../jobs/bench';
import { MACHINE, openMeters, PLAN, type Meters, type MeterPlanOf } from './bench';

/** What a cancelled job skips, by the day and by the run, and what counts on from it: EX-06-68 to 83. */
describe('Not this time', () => {
  let room: Meters;
  beforeAll(async () => {
    room = await openMeters();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  /** The one job that the check makes now. */
  const checked = async () => {
    const [job, ...more] = await room.check();
    expect([Boolean(job), more]).toEqual([true, []]);
    return job;
  };
  const nothing = async () => expect(await room.check()).toEqual([]);
  const cancelled = async (job: string) => allowed(await room.cancel(job));
  /** What Cancel has kept on a job. */
  const skipped = async (job: string) => {
    const { cancelled_when_due, skipped_on, skipped_at } = await room.one(JOB, job);
    return cancelled_when_due ? { on: skipped_on && String(skipped_on).slice(0, 10), at: skipped_at == null ? null : Number(skipped_at) } : null;
  };
  const changed = async (plan: string, values: Omit<MeterPlanOf, 'machine'>) => allowed(await room.changePlan(plan, values));
  const taken = async (plan: string, ...fields: string[]) => allowed(await room.change(PLAN, plan, Object.fromEntries(fields.map((field) => [field, null]))));

  const both = { every: [180, 'days'], first_due_on: T(100), run: 500, at: 1500 } as const;
  /** The first case of EX-06-68, up to the job. */
  const reachedByRun = async () => {
    allowed(await room.read('SAW', 1480, T(-1)));
    const plan = await room.plans({ machine: 'SAW', ...both, every: [180, 'days'] });
    allowed(await room.read('SAW', 1500));
    return { plan, job: await checked() };
  };

  it('EX-06-68 Not this time, when only the run is reached', async () => {
    const { plan, job } = await reachedByRun();
    expect(await room.due(job)).toMatchObject({ on: T(100), at: 1500 });
    await cancelled(job);
    expect(await skipped(job)).toEqual({ on: T(), at: 1500 });
    expect(await room.next(plan)).toEqual({ on: T(180), at: 2000 });
    await nothing();
  });
  it('EX-06-68, in the second case', async () => {
    const { plan, job } = await reachedByRun();
    allowed(await room.finish(job, { reading: 1500 }));
    expect(await room.next(plan)).toEqual({ on: T(180), at: 2000 });
  });

  it.each([[60, 110], [null, 100]])('EX-06-69 Not this time, when only the date is reached, with a reading of %s', async (reading, at) => {
    if (reading !== null) allowed(await room.read('SAW', reading, T(-1)));
    const plan = await room.plans({ machine: 'SAW', every: [30, 'days'], first_due_on: T(), run: 50, at: 100 });
    const job = await checked();
    await cancelled(job);
    expect(await skipped(job)).toEqual({ on: T(), at: reading });
    expect(await room.next(plan)).toEqual({ on: T(30), at });
  });

  it.each([
    [5, 1300, 5, [5, 1300], [185, 1800]],
    [100, 1460, 0, [0, 1500], [180, 2000]],
    [5, 1460, 0, [5, 1500], [185, 2000]],
  ])('EX-06-70 Cancelled some days or some run before: first due on T+%d, with a reading of %d', async (first, reading, planned, [on, at], [nextOn, nextAt]) => {
    allowed(await room.read('SAW', reading, T(-1)));
    const plan = await room.plans({ machine: 'SAW', ...both, every: [180, 'days'], first_due_on: T(first), days_before: 7, before: 50 });
    const job = await checked();
    expect(await room.due(job)).toMatchObject({ planned: T(planned) });
    await cancelled(job);
    expect(await skipped(job)).toEqual({ on: T(on), at });
    expect(await room.next(plan)).toEqual({ on: T(nextOn), at: nextAt });
  });

  it('EX-06-71 Twice in a row', async () => {
    const plan = await room.plans({ machine: 'VAN', every: [180, 'days'], first_due_on: T(100), run: 5000, at: 20_000 });
    allowed(await room.read('VAN', 20_000));
    await cancelled(await checked());
    expect(await room.next(plan)).toEqual({ on: T(180), at: 25_000 });
    allowed(await room.read('VAN', 25_000));
    const second = await checked();
    expect(await room.due(second)).toMatchObject({ on: T(180), at: 25_000 });
    await cancelled(second);
    expect(await room.next(plan)).toEqual({ on: T(180), at: 30_000 });
  });

  /** Done T−80 with the reading 10,000, and 15,000 on T−1. */
  const doneAt10000 = async (run: number) => {
    const plan = await room.plans({ machine: 'VAN', every: [180, 'days'], first_due_on: T(-80), run, at: 10_000 });
    allowed(await room.finish(await checked(), { done_on: T(-80), reading: 10_000 }));
    allowed(await room.read('VAN', 15_000, T(-1)));
    return plan;
  };
  it('EX-06-72 The plan was changed while the job waited', async () => {
    const plan = await doneAt10000(10_000);
    const job = await room.makeNow(plan);
    await changed(plan, { run: 5000 });
    expect(await room.due(job)).toMatchObject({ on: T(100), at: 20_000 });
    expect(await room.next(plan)).toMatchObject({ at: 15_000 });
    await cancelled(job);
    expect(await skipped(job)).toEqual({ on: T(), at: 15_000 });
    expect(await room.next(plan)).toEqual({ on: T(180), at: 20_000 });
  });
  it('EX-06-72, in the second case', async () => {
    const plan = await doneAt10000(5000);
    const job = await checked();
    expect(await room.due(job)).toMatchObject({ at: 15_000 });
    await changed(plan, { run: 10_000 });
    expect(await room.next(plan)).toMatchObject({ at: 20_000 });
    await cancelled(job);
    expect(await skipped(job)).toBe(null);
    expect(await room.next(plan)).toEqual({ on: T(100), at: 20_000 });
    await nothing();
  });

  it('EX-06-73 The plan is changed after the cancellation', async () => {
    const { plan, job } = await reachedByRun();
    await cancelled(job);
    await changed(plan, { every: [90, 'days'] });
    expect(await room.next(plan)).toEqual({ on: T(90), at: 2000 });
    await changed(plan, { run: 250 });
    expect(await room.next(plan)).toEqual({ on: T(90), at: 1750 });
    await taken(plan, 'every_run');
    expect(await room.next(plan)).toEqual({ on: T(90), at: null });
    allowed(await room.read('SAW', 1510));
    await changed(plan, { run: 250 });
    expect(Number((await room.one(PLAN, plan)).first_due_run)).toBe(1760);
    expect(await room.next(plan)).toEqual({ on: T(90), at: 1750 });
    await taken(plan, 'every');
    expect(await room.next(plan)).toEqual({ on: null, at: 1750 });
    expect(await room.one(PLAN, plan)).toMatchObject({ first_due_on: null, every_unit: null });
  });
  it('EX-06-73, in the second case', async () => {
    const plan = await room.plans({ machine: 'SAW', run: 500, at: 1200 });
    allowed(await room.read('SAW', 1230));
    await cancelled(await checked());
    await changed(plan, { every: [90, 'days'], first_due_on: T(10) });
    expect(await room.next(plan)).toEqual({ on: T(90), at: 1730 });
  });

  it('EX-06-74 Reopened after it was skipped', async () => {
    const { plan, job } = await reachedByRun();
    await cancelled(job);
    allowed(await room.reopen(job));
    expect(await room.one(JOB, job)).toMatchObject({ status: 'open', cancelled_when_due: false, skipped_on: null, skipped_at: null });
    expect(await room.next(plan)).toEqual({ on: T(100), at: 1500 });
    allowed(await room.read('SAW', 1500.5));
    await nothing();
    expect(await room.due(job)).toMatchObject({ overdue: true });
    await cancelled(job);
    expect(await skipped(job)).toEqual({ on: T(), at: 1500.5 });
    expect(await room.next(plan)).toEqual({ on: T(180), at: 2000.5 });
  });

  it('EX-06-75 A run for a plan whose last job was skipped', async () => {
    const [first, last] = [1150, 1080];
    for (const reading of [830, null]) {
      await room.empty();
      if (reading !== null) allowed(await room.read('SAW', reading, T(-12)));
      const plan = await room.plans({ machine: 'SAW', every: [30, 'days'], first_due_on: T() });
      const job = await checked();
      await cancelled(job);
      expect(await skipped(job)).toEqual({ on: T(), at: reading });
      allowed(await room.read('SAW', 900));
      await changed(plan, { run: 250 });
      expect(await room.next(plan)).toEqual({ on: T(30), at: reading === null ? first : last });
      expect(Number((await room.one(PLAN, plan)).first_due_run)).toBe(first);
    }
  });
  it('EX-06-75, in the third case', async () => {
    const plan = await room.plans({ machine: 'SAW', every: [30, 'days'], first_due_on: T(-10) });
    await cancelled(await checked());
    const [job] = await room.jobsOf(plan);
    await room.asSystem(JOB, { id: job, cancelled_on: T(-10), skipped_on: null, skipped_at: null });
    allowed(await room.read('SAW', 830, T(-12)));
    allowed(await room.read('SAW', 900, T(-5)));
    await changed(plan, { run: 250 });
    expect(await room.next(plan)).toEqual({ on: T(20), at: 1150 });
  });

  it('EX-06-76 A reading where there is no meter', async () => {
    const plan = await room.plans({ machine: 'LIFT', every: [30, 'days'], first_due_on: T() });
    const job = await checked();
    const repair = async (machine: string) =>
      allowed(await room.call('technician', 'POST', `/data/${JOB}`, { equipment: room.idOf(machine), kind: 'repair', subject: 'It squeaks', work_done: 'Oiled' })).record.id as string;
    const noMeter = refused('MACHINE_WITHOUT_METER', 'has no meter');
    const ofLift = await repair('LIFT');
    expect(await room.finish(job, { reading: 120 })).toEqual(noMeter);
    expect(await room.one(JOB, job)).toMatchObject({ status: 'open', done_on: null });
    expect(await room.next(plan)).toEqual({ on: T(), at: null });
    allowed(await room.finish(job));
    expect(await room.next(plan)).toEqual({ on: T(30), at: null });
    expect(await room.finish(ofLift, { reading: 0 })).toEqual(noMeter);

    allowed(await room.read('SAW', 1200, T(-1)));
    const ofSaw = await repair('SAW');
    allowed(await room.finish(ofSaw, { reading: 1210 }));
    expect(await room.shows('SAW')).toMatchObject({ value: 1210 });
    expect((await room.readings('SAW')).at(-1)).toMatchObject({ maintenance_job: ofSaw });

    room.know('PRESS', (await room.create('maintenanceManager', MACHINE, { code: 'PRESS', name: 'Press', responsible: room.people.Dana })).id);
    const ofPress = await repair('PRESS');
    expect(await room.finish(ofPress, { reading: 55 })).toEqual(noMeter);
    expect(await room.one(JOB, ofPress)).toMatchObject({ status: 'open' });
    allowed(await room.change(MACHINE, room.idOf('PRESS'), { meter_unit: 'HUR' }));
    allowed(await room.finish(ofPress, { reading: 55 }));
    expect(await room.shows('PRESS')).toMatchObject({ value: 55 });
  });

  it('EX-06-77 The readings of a machine that rests', async () => {
    allowed(await room.read('VAN', 10_000, T(-60)));
    const plan = await room.plans({ machine: 'VAN', run: 2000, at: 12_000 });
    const job = await room.makeNow(plan);
    allowed(await room.finish(job, { done_on: T(-10), reading: 123_000 }));
    allowed(await room.read('VAN', 123_050, T(-5)));
    allowed(await room.activate('VAN', false));
    expect(await room.read('VAN', 123_100)).toEqual(refused('MACHINE_INACTIVE'));
    expect(await room.replace('VAN', 123_100)).toEqual(refused('MACHINE_INACTIVE'));
    allowed(await room.remove((await room.readings('VAN')).at(-1)!.id));
    expect(await room.shows('VAN')).toMatchObject({ value: 123_000 });
    allowed(await room.correct(job, 12_300));
    expect(await room.shows('VAN')).toMatchObject({ value: 12_300 });
    expect(Number((await room.one(JOB, job)).end_reading)).toBe(12_300);
    expect(await room.next(plan)).toEqual({ on: null, at: 14_300 });
    await nothing();
    allowed(await room.activate('VAN', true));
    await nothing();
  });

  it('EX-06-78 A wrong reading made the job due', async () => {
    allowed(await room.read('VAN', 10_000, T(-60)));
    const plan = await room.plans({ machine: 'VAN', run: 2000, at: 12_000 });
    allowed(await room.finish(await room.makeNow(plan), { done_on: T(-10), reading: 12_300 }));
    const { id: repair } = await room.job({ machine: 'VAN' });
    allowed(await room.finish(repair, { done_on: T(-3), work_done: 'Oiled', reading: 14_350 }));
    const job = await checked();
    expect(await room.due(job)).toMatchObject({ at: 14_300, overdue: true });
    await cancelled(job);
    expect(await skipped(job)).toMatchObject({ at: 14_350 });
    expect(await room.next(plan)).toMatchObject({ at: 16_350 });
    allowed(await room.correct(repair, 13_450));
    expect([await room.shows('VAN'), await room.next(plan)]).toMatchObject([{ value: 13_450 }, { at: 16_350 }]);
    allowed(await room.reopen(job));
    expect([await room.next(plan), await room.due(job)]).toMatchObject([{ at: 14_300 }, { overdue: false }]);
    await cancelled(job);
    expect(await skipped(job)).toBe(null);
    expect(await room.next(plan)).toMatchObject({ at: 14_300 });
    await nothing();
  });

  it('EX-06-79 Skipped at a run that was typed wrong', async () => {
    allowed(await room.read('VAN', 10_000, T(-60)));
    const plan = await room.plans({ machine: 'VAN', every: [30, 'days'], first_due_on: T(-40), run: 2000, at: 12_000 });
    const first = await checked();
    allowed(await room.finish(first, { done_on: T(-40), reading: 123_000 }));
    const second = await checked();
    expect(await room.due(second)).toMatchObject({ on: T(-10), at: 125_000 });
    await cancelled(second);
    expect(await skipped(second)).toEqual({ on: T(), at: 123_000 });
    allowed(await room.correct(first, 12_300));
    expect([await room.shows('VAN'), await room.next(plan)]).toMatchObject([{ value: 12_300 }, { on: T(30), at: 125_000 }]);
    allowed(await room.reopen(second));
    expect([await room.next(plan), await room.due(second)]).toMatchObject([{ on: T(-10), at: 14_300 }, { at: 125_000 }]);
    await cancelled(second);
    expect(await skipped(second)).toEqual({ on: T(), at: 12_300 });
    expect(await room.next(plan)).toEqual({ on: T(30), at: 14_300 });
  });

  it('EX-06-80 Skipped, and then a new meter', async () => {
    allowed(await room.read('VAN', 49_000, T(-10)));
    allowed(await room.read('VAN', 49_900, T(-1)));
    const plan = await room.plans({ machine: 'VAN', run: 10_000, at: 50_000, before: 500 });
    const job = await checked();
    await cancelled(job);
    expect([await skipped(job), await room.next(plan)]).toMatchObject([{ at: 50_000 }, { at: 60_000 }]);
    allowed(await room.replace('VAN', 49_950));
    expect([await room.shows('VAN'), await room.next(plan)]).toMatchObject([{ value: 0, run: 49_950 }, { at: 60_000 }]);
    await changed(plan, { run: 5000 });
    const { record } = allowed(await room.call('technician', 'GET', `/data/${PLAN}/${plan}`));
    expect([Number(record.next_due_run), Number(record.meter_then)]).toEqual([55_000, 5050]);
    allowed(await room.read('VAN', 5050));
    expect(await room.due(await checked())).toMatchObject({ at: 55_000 });
  });

  it.each([[30, -3, 30], [90, 57, 57]])('EX-06-81 A job made early, and its plan is then every %d days', async (days, due, next) => {
    const plan = await room.plans({ machine: 'LIFT', every: [90, 'days'], first_due_on: T(-33) });
    allowed(await room.finish(await checked(), { done_on: T(-33) }));
    const job = await room.makeNow(plan);
    if (days !== 90) await changed(plan, { every: [days, 'days'] });
    expect([await room.due(job), await room.next(plan)]).toMatchObject([{ on: T(57) }, { on: T(due) }]);
    await cancelled(job);
    expect(await skipped(job)).toEqual(days === 90 ? null : { on: T(), at: null });
    expect(await room.next(plan)).toMatchObject({ on: T(next) });
  });

  it('EX-06-82 A change that works out nothing', async () => {
    allowed(await room.read('SAW', 830, T(-12)));
    const plan = await room.plans({ machine: 'SAW', every: [30, 'days'], first_due_on: T(-10) });
    allowed(await room.finish(await checked(), { done_on: T(-10) }));
    allowed(await room.read('SAW', 900, T(-5)));
    await changed(plan, { run: 250 });
    const isStill = async (at: number) => expect(await room.next(plan)).toEqual({ on: T(20), at });
    await isStill(1080);
    allowed(await room.read('SAW', 850, T(-11)));
    await isStill(1080);
    await changed(plan, { name: 'Another name' });
    await isStill(1080);
    await room.create('maintenanceManager', `${PLAN}_step`, { maintenance_plan: plan, what: 'Look' });
    await isStill(1080);
    await changed(plan, { run: 400 });
    await isStill(1250);
  });

  it('EX-06-83 A job made early, fixed dates', async () => {
    const plan = await room.plans({ machine: 'LIFT', every: [90, 'days'], first_due_on: T(-123), counted_from: 'fixed_dates' });
    allowed(await room.finish(await checked(), { done_on: T(-123) }));
    allowed(await room.finish(await checked(), { done_on: T(-33) }));
    const job = await room.makeNow(plan);
    await changed(plan, { every: [30, 'days'] });
    expect([await room.due(job), await room.next(plan)]).toMatchObject([{ on: T(57) }, { on: T(-3) }]);
    await cancelled(job);
    expect(await skipped(job)).toEqual({ on: T(), at: null });
    expect(await room.next(plan)).toMatchObject({ on: T(27) });
    await nothing();
  });
});
