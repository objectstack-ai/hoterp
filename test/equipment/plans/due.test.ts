import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FIXED, openPlans, T, type Plans } from './bench';

/** When something is due, by time: rules 155 to 159 and 161, in the app. The jobs are made by the maintenance check. */
describe('When something is due', () => {
  let room: Plans;
  beforeAll(async () => {
    room = await openPlans();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  /** The check makes a job, and it is done on that day, or on its due date. Answers what the plan says then. */
  const checkAndDo = async (plan: string, done_on?: string) => {
    const [job, ...more] = await room.check();
    expect([job?.plan, more]).toEqual([plan, []]);
    const due_on = String(job.due_on).slice(0, 10);
    await room.finish({ id: job.id, plan }, done_on ?? due_on);
    return { due_on, ...(await room.due(plan)) };
  };

  it('EX-06-01 Counted from when it was done', async () => {
    const { id } = await room.ofLift({ first_due_on: '2026-03-10' });
    expect(await room.due(id)).toEqual({ next: '2026-03-10', last: null });
    expect(await checkAndDo(id, '2026-03-14')).toEqual({ due_on: '2026-03-10', next: '2026-04-14', last: '2026-03-14' });
  });

  it('EX-06-02 Done early', async () => {
    const { id } = await room.ofLift({ first_due_on: '2026-03-10', days_before: 7 });
    expect(await checkAndDo(id, '2026-03-05')).toMatchObject({ next: '2026-04-05' });
  });

  it('EX-06-03 Fixed dates, done late', async () => {
    const { id } = await room.ofLift({ every: [3, 'months'], first_due_on: '2026-01-15', ...FIXED });
    expect(await checkAndDo(id, '2026-02-20')).toMatchObject({ due_on: '2026-01-15', next: '2026-04-15' });
    expect(await checkAndDo(id, '2026-08-01')).toMatchObject({ due_on: '2026-04-15', next: '2026-10-15' });
    expect(await room.jobsOf(id)).toHaveLength(2);
  });

  it('EX-06-04 Fixed dates, done early', async () => {
    const { id } = await room.ofLift({ every: [3, 'months'], first_due_on: '2026-04-15', days_before: 14, ...FIXED });
    expect(await checkAndDo(id, '2026-04-10')).toMatchObject({ next: '2026-07-15' });
  });

  it('EX-06-05 The end of the month', async () => {
    const nextThree = async (id: string) => [(await checkAndDo(id)).next, (await checkAndDo(id)).next, (await checkAndDo(id)).next];
    const fixed = await room.ofLift({ first_due_on: '2026-01-31', ...FIXED });
    expect(await nextThree(fixed.id)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
    await room.change('erp_maintenance_plan', fixed.id, { active: false });
    const whenDone = await room.ofLift({ name: 'When done', first_due_on: '2026-01-31' });
    expect(await nextThree(whenDone.id)).toEqual(['2026-02-28', '2026-03-28', '2026-04-28']);
  });

  it('EX-06-06 The 29th of February', async () => {
    const { id } = await room.ofLift({ every: [1, 'years'], first_due_on: '2024-02-29', ...FIXED });
    expect([(await checkAndDo(id)).next, (await checkAndDo(id)).next, (await checkAndDo(id)).next]).toEqual(['2025-02-28', '2026-02-28', '2027-02-28']);
    // The one after that: made at once and done on its due date, which only the system can write before that day has come.
    expect(await room.makeNow(id)).toMatchObject({ ok: true });
    const job = (await room.jobsOf(id))[3];
    await room.finish(job, '2027-02-28');
    expect(await room.due(id)).toEqual({ next: '2028-02-29', last: '2027-02-28' });
  });

  it('EX-06-07 Weeks and days', async () => {
    const weeks = await room.ofLift({ every: [2, 'weeks'], first_due_on: '2026-02-20' });
    expect(await checkAndDo(weeks.id)).toMatchObject({ next: '2026-03-06' });
    await room.change('erp_maintenance_plan', weeks.id, { active: false });
    const days = await room.ofLift({ name: 'Days', every: [90, 'days'], first_due_on: '2026-11-30' });
    expect(await checkAndDo(days.id)).toMatchObject({ next: '2027-02-28' });
  });

  it('EX-06-08 Made some days before', async () => {
    const [first] = [
      await room.ofLift({ name: 'First', every: [30, 'days'], first_due_on: T(7), days_before: 7 }),
      await room.ofLift({ name: 'Second', every: [30, 'days'], first_due_on: T(8), days_before: 7 }),
    ];
    expect(await room.check()).toHaveLength(1);
    expect(await room.jobsOf(first.id)).toEqual([expect.objectContaining({ due_on: T(7), planned_for: T(7), assigned_to: room.people.Dana, plan_job_number: 1 })]);
  });

  it('EX-06-09 Never two at once', async () => {
    const { id } = await room.ofLift({ every: [1, 'days'], first_due_on: T(-10) });
    for (let run = 0; run < 3; run++) await room.check();
    const jobs = await room.jobsOf(id);
    expect(jobs).toEqual([expect.objectContaining({ due_on: T(-10), planned_for: T() })]);
    await room.finish(jobs[0], T());
    expect(await room.due(id)).toEqual({ next: T(1), last: T() });
    expect(await room.check()).toEqual([]);
  });

  it('EX-06-12 Changing a plan', async () => {
    const plans = [];
    for (const name of ['First', 'Second']) {
      const { id } = await room.ofLift({ name, first_due_on: '2026-06-01' });
      expect(await checkAndDo(id)).toMatchObject({ next: '2026-07-01' });
      await room.change('erp_maintenance_plan', id, { active: false }); // so that the check makes no job of the first yet
      plans.push(id);
    }
    const [first, second] = plans;
    await room.change('erp_maintenance_plan', second, { active: true });
    expect(await room.check()).toHaveLength(1);
    for (const id of plans) await room.change('erp_maintenance_plan', id, { every: 3 });
    expect(await room.due(first)).toMatchObject({ next: '2026-09-01' });
    expect((await room.jobsOf(second))[1]).toMatchObject({ status: 'open', due_on: '2026-07-01' });
  });

  it('EX-06-13 A plan that rested', async () => {
    const { id } = await room.ofLift({ every: [30, 'days'], first_due_on: T(-400), active: false });
    expect(await room.check()).toEqual([]);
    await room.change('erp_maintenance_plan', id, { active: true });
    expect(await checkAndDo(id, T())).toEqual({ due_on: T(-400), next: T(30), last: T() });
    expect(await room.jobsOf(id)).toHaveLength(1);
  });

  it('EX-06-17 What a plan may look like, by time', async () => {
    const save = async (values: Record<string, unknown>) =>
      (await room.call('maintenanceManager', 'POST', '/data/erp_maintenance_plan', { equipment: room.idOf('LIFT'), name: JSON.stringify(values), first_due_on: T(), ...values })).ok;
    expect(await save({ first_due_on: null, every: 1, every_unit: 'months' })).toBe(false);
    expect(await save({ every_unit: 'months' })).toBe(false);
    const madeBefore = (every: number, every_unit: string, days_before: number) => save({ every, every_unit, days_before });
    expect([await madeBefore(1, 'months', 27), await madeBefore(1, 'months', 28)]).toEqual([true, false]);
    expect([await madeBefore(2, 'weeks', 13), await madeBefore(2, 'weeks', 14)]).toEqual([true, false]);
    expect(await madeBefore(1, 'days', 1)).toBe(false);
    // A change is held to the same, and one that is refused changes nothing.
    const { id } = await room.ofLift({ name: 'Changed', first_due_on: '2026-01-31' });
    for (const values of [{ every: 0 }, { every: null }, { every: 1000 }, { first_due_on: null }, { days_before: 28 }])
      expect(await room.call('maintenanceManager', 'PATCH', `/data/erp_maintenance_plan/${id}`, values), JSON.stringify(values)).toMatchObject({ ok: false });
    expect(await room.one('erp_maintenance_plan', id)).toMatchObject({ every: 1, days_before: 0 });
    expect(await room.due(id)).toEqual({ next: '2026-01-31', last: null });
  });

  it.each([
    ['EX-06-18 A cancelled job, by time', {}, [T(30), T(35)]],
    ['EX-06-19 A cancelled job, fixed dates', FIXED, [T(27), T(35)]],
  ])('%s', async (_, counted, next) => {
    const plans = [];
    for (const first_due_on of [T(-3), T(5)]) plans.push((await room.ofLift({ name: first_due_on, every: [30, 'days'], first_due_on, days_before: 7, ...counted })).id);
    expect(await room.check()).toHaveLength(2);
    for (const plan of plans) await room.cancel((await room.jobsOf(plan))[0]);
    expect([(await room.due(plans[0])).next, (await room.due(plans[1])).next]).toEqual(next);
    expect((await room.due(plans[0])).last).toBeNull();
  });

  it('EX-06-31 A day before the last time: the plan counts from the day the second job was done', async () => {
    const { id } = await room.ofLift({ every: [30, 'days'], first_due_on: T(-40) });
    expect(await checkAndDo(id, T(-40))).toMatchObject({ next: T(-10) });
    expect(await checkAndDo(id, T(-35))).toMatchObject({ next: T(-5), last: T(-35) });
  });

  it('EX-06-47 Cancelled before it was due', async () => {
    const { id } = await room.ofLift({ every: [90, 'days'], first_due_on: T(60), days_before: 30 });
    expect(await room.makeNow(id)).toMatchObject({ ok: true });
    await room.cancel((await room.jobsOf(id))[0]);
    expect(await room.due(id)).toEqual({ next: T(60), last: null });
    expect(await room.check()).toEqual([]);
    await room.change('erp_maintenance_plan', id, { days_before: 60 });
    expect(await room.check()).toHaveLength(1);
    const [, second] = await room.jobsOf(id);
    expect(second).toMatchObject({ due_on: T(60), planned_for: T(60) });
    await room.cancel(second);
    expect((await room.due(id)).next).toBe(T(150));
  });

  it('EX-06-48 The day after a cancellation', async () => {
    const { id } = await room.ofLift({ every: [30, 'days'], first_due_on: T(5), days_before: 7 });
    expect(await room.check()).toHaveLength(1);
    await room.cancel((await room.jobsOf(id))[0]);
    expect((await room.due(id)).next).toBe(T(35));
    expect(await room.makeNow(id)).toMatchObject({ ok: true });
    const [, second] = await room.jobsOf(id);
    expect(second).toMatchObject({ due_on: T(35), planned_for: T(35) });
    await room.finish(second, T());
    expect((await room.due(id)).next).toBe(T(30));
  });

  it('EX-06-51 Reopen: the plan counts again from the job before', async () => {
    const { id } = await room.ofLift({ every: [30, 'days'], first_due_on: T(-40) });
    await checkAndDo(id, T(-40));
    await room.check();
    const [, second] = await room.jobsOf(id);
    await room.cancel(second);
    expect(await room.due(id)).toEqual({ next: T(30), last: T(-40) });
    await room.asSystem('erp_maintenance_job', { id: second.id, status: 'open', cancelled_on: null, cancelled_when_due: false });
    await room.change('erp_maintenance_plan', id, { active: true });
    expect(await room.due(id)).toEqual({ next: T(-10), last: T(-40) });
  });

  it('an interval that a plan cannot have is refused by name, also when a job has been done', async () => {
    const { id } = await room.ofLift({ every: [30, 'years'], first_due_on: T(-1) });
    const [job] = await room.check();
    await room.finish({ id: job.id, plan: id }, T());
    const before = await room.due(id);
    for (const every of [300_000, 1000, 0]) {
      const answer = await room.call('maintenanceManager', 'PATCH', `/data/erp_maintenance_plan/${id}`, { every });
      expect(answer).toMatchObject({ ok: false, status: 400 });
      expect(answer.message).toContain('Every');
    }
    expect(await room.due(id)).toEqual(before);
  });
});
