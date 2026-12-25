import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day as T } from '../../fixtures/stock-company';
import { allowed, dayOf, JOB, refused } from '../jobs/bench';
import { MACHINE, notSaved, openMeters, PLAN, type Meters } from './bench';

/** Plans that go by a meter and their jobs: rules 154 to 161, 164 and 167. */
describe('Plans by run', () => {
  let room: Meters;
  beforeAll(async () => {
    room = await openMeters();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  /** The check has to make this one job. */
  const made = async () => {
    const [job, ...more] = await room.check();
    expect([Boolean(job), more]).toEqual([true, []]);
    return job;
  };

  it('EX-06-14 By run', async () => {
    const plan = await room.plans({ machine: 'SAW', run: 500, at: 1200, before: 50 });
    allowed(await room.read('SAW', 1149, T(-10)));
    expect(await room.check()).toEqual([]);
    allowed(await room.read('SAW', 1150, T(-9)));
    const job = await made();
    expect(await room.due(job)).toEqual({ on: null, at: 1200, planned: T(), overdue: false });
    allowed(await room.finish(job, { reading: 1230 }));
    expect(await room.next(plan)).toEqual({ on: null, at: 1730 });
    expect(await room.check()).toEqual([]);
  });

  it('EX-06-15 Time or run, whichever is first', async () => {
    const plan = await room.plans({ machine: 'SAW', every: [180, 'days'], run: 500, first_due_on: T(100), at: 1500 });
    allowed(await room.read('SAW', 1480, T(-1)));
    expect(await room.check()).toEqual([]);
    allowed(await room.read('SAW', 1500));
    const job = await made();
    expect(await room.due(job)).toEqual({ on: T(100), at: 1500, planned: T(), overdue: false });
    allowed(await room.read('SAW', 1500.5));
    expect(await room.check()).toEqual([]);
    expect(await room.due(job)).toMatchObject({ overdue: true });
    allowed(await room.finish(job, { reading: 1500.5 }));
    expect(await room.next(plan)).toEqual({ on: T(180), at: 2000.5 });
    expect((await room.one(JOB, job)).overdue).toBeFalsy();
  });

  it('EX-06-16 No first run given', async () => {
    allowed(await room.read('SAW', 830));
    expect(await room.next(await room.plans({ machine: 'SAW', run: 250 }))).toEqual({ on: null, at: 1080 });
  });

  describe('EX-06-17 What a plan may look like', () => {
    it.each([
      ['neither time nor run', { machine: 'SAW' }, 'Say how often'],
      ['every 500 hours, fixed dates', { machine: 'SAW', run: 500, at: 500, counted_from: 'fixed_dates' }, 'fixed dates goes by time alone'],
      ['LIFT, every 500 hours', { machine: 'LIFT', run: 500, at: 500 }, 'has no meter'],
      ['without any reading, every 250 hours without first due at', { machine: 'SAW', run: 250 }, 'has not been read yet'],
      ['with 400', { machine: 'SAW', run: 250, at: 400 }, null],
      ['every 1 month without first due on', { machine: 'SAW', every: [1, 'months'] }, 'First Due On'],
      ['every 500 hours, made 499.99 before', { machine: 'SAW', run: 500, at: 500, before: 499.99 }, null],
      ['every 500 hours, made 500 before', { machine: 'SAW', run: 500, at: 500, before: 500 }, 'less run before'],
      // What the rule says besides
      ['every 0 hours', { machine: 'SAW', run: 0, at: 500 }, 'Or Every Run Of'],
      ['three decimals', { machine: 'SAW', run: 250.125, at: 500 }, 'more than 2 decimals'],
      ['a date without a time', { machine: 'SAW', run: 250, at: 500, first_due_on: T() }, 'First Due On goes with a time'],
      ['a first run without a run', { machine: 'SAW', every: [1, 'months'], first_due_on: T(), at: 400 }, 'go with a run'],
    ] as const)('%s', async (_, plan, refusal) => {
      const answer = await room.save(plan as never);
      if (refusal) expect(answer).toMatchObject({ ok: false, message: expect.stringContaining(refusal) });
      else allowed(answer);
      expect(await room.rows(PLAN)).toHaveLength(refusal ? 0 : 1);
    });
  });

  it('a plan loses a run or gets one, and keeps nothing of it', async () => {
    allowed(await room.read('SAW', 830));
    const plan = await room.plans({ machine: 'SAW', every: [1, 'months'], first_due_on: T(9), run: 250, before: 20 });
    expect((await room.one(MACHINE, room.idOf('SAW'))).meter_needed).toBeTruthy();
    allowed(await room.change(PLAN, plan, { every_run: null }));
    expect(await room.one(PLAN, plan)).toMatchObject({ every_run: null, first_due_run: null, run_before: null, next_due_run: null });
    expect((await room.one(MACHINE, room.idOf('SAW'))).meter_needed).toBeFalsy();
    allowed(await room.change(PLAN, plan, { every: null, first_due_on: null, every_run: 100 }));
    expect(await room.next(plan)).toEqual({ on: null, at: 930 });
    allowed(await room.changePlan(plan, { active: false }));
    expect((await room.one(MACHINE, room.idOf('SAW'))).meter_needed).toBeFalsy();
    allowed(await room.changePlan(plan, { active: true }));
    allowed(await room.call('maintenanceManager', 'DELETE', `/data/${PLAN}/${plan}`));
    expect((await room.one(MACHINE, room.idOf('SAW'))).meter_needed).toBeFalsy();
  });

  it('EX-06-20 A cancelled job, by run', async () => {
    const plan = await room.plans({ machine: 'SAW', run: 500, at: 1200, before: 50 });
    allowed(await room.read('SAW', 1160));
    allowed(await room.cancel(await made()));
    expect(await room.next(plan)).toEqual({ on: null, at: 1700 });
  });
  it('EX-06-20 A cancelled job, by run, in the second case', async () => {
    const plan = await room.plans({ machine: 'SAW', run: 500, at: 1200, before: 50 });
    allowed(await room.read('SAW', 1160, T(-4)));
    const job = await made();
    allowed(await room.read('SAW', 1230));
    allowed(await room.cancel(job));
    expect(await room.next(plan)).toEqual({ on: null, at: 1730 });
    // It stays so, whatever is read later and whenever the plan is saved again.
    allowed(await room.read('SAW', 1240));
    allowed(await room.changePlan(plan, { before: 40 }));
    expect(await room.next(plan)).toEqual({ on: null, at: 1730 });
  });
  it('a job that is cancelled before it is due leaves next due alone, also where it would come out otherwise by now', async () => {
    allowed(await room.read('SAW', 120, T(-6)));
    const plan = await room.plans({ machine: 'SAW', every: [30, 'days'], first_due_on: T(-5) });
    const [first] = await room.check();
    allowed(await room.finish(first, { done_on: T(-5) }));
    allowed(await room.changePlan(plan, { run: 50 }));
    allowed(await room.read('SAW', 125, T(-5)));
    allowed(await room.cancel(await room.makeNow(plan)));
    expect(await room.next(plan)).toEqual({ on: T(25), at: 170 });
  });

  it('a job of a plan by time keeps the run at which it was cancelled, also when the machine got its meter after it', async () => {
    const plan = await room.plans({ machine: 'LIFT', every: [30, 'days'], first_due_on: T() });
    const job = await room.makeNow(plan);
    allowed(await room.change(MACHINE, room.idOf('LIFT'), { meter_unit: 'HUR' }));
    allowed(await room.read('LIFT', 300));
    allowed(await room.cancel(job));
    allowed(await room.read('LIFT', 310));
    allowed(await room.changePlan(plan, { run: 100, at: 1000 }));
    expect(await room.next(plan)).toEqual({ on: T(30), at: 400 });
  });

  it('a job that is cancelled before its run skips nothing', async () => {
    allowed(await room.read('SAW', 1100));
    const plan = await room.plans({ machine: 'SAW', run: 500, at: 1200, before: 50 });
    allowed(await room.cancel(await room.makeNow(plan)));
    expect(await room.next(plan)).toEqual({ on: null, at: 1200 });
  });

  it.each([[0, 20, 0], [3, 23, 4977]])('EX-06-23 A new meter that begins at %d', async (first, then, carried) => {
    allowed(await room.read('SAW', 4900, T(-10)));
    const plan = await room.plans({ machine: 'SAW', run: 1000, at: 5000 });
    allowed(await room.replace('SAW', 4980, first));
    expect(await room.shows('SAW')).toEqual({ value: first, run: 4980, on: T() });
    expect(await room.check()).toEqual([]);
    allowed(await room.read('SAW', then));
    expect(await room.shows('SAW')).toEqual({ value: then, run: 5000, on: T() });
    if (carried) expect((await room.readings('SAW')).at(-1)).toMatchObject({ carried_over: carried });
    const job = await made();
    expect(await room.due(job)).toMatchObject({ at: 5000 });
    // Next to it stands what the new meter shows then.
    for (const [object, id] of [[PLAN, plan], [JOB, job]]) {
      const answer = allowed(await room.call('employee', 'GET', `/data/${object}/${id}`));
      expect(answer.record).toMatchObject({ meter_then: then });
    }
  });

  it('EX-06-29 Reopened to correct the reading of a done job', async () => {
    allowed(await room.read('SAW', 1150, T(-10)));
    const plan = await room.plans({ machine: 'SAW', run: 500, at: 1200 });
    const job = await room.makeNow(plan);
    allowed(await room.finish(job, { done_on: T(-1), reading: 1230 }));
    expect(await room.next(plan)).toEqual({ on: null, at: 1730 });
    allowed(await room.read('SAW', 1240));
    allowed(await room.reopen(job));
    expect((await room.readings('SAW')).map(({ value }) => value)).toEqual([1150, 1240]);
    expect(await room.next(plan)).toEqual({ on: null, at: 1200 });
    expect(await room.one(JOB, job)).toMatchObject({ status: 'open', end_reading: null, end_run: null });
    allowed(await room.finish(job, { done_on: T(-1), reading: 1203 }));
    expect((await room.readings('SAW')).map(({ value }) => value)).toEqual([1150, 1203, 1240]);
    expect(await room.next(plan)).toEqual({ on: null, at: 1703 });
  });

  it('EX-06-45 A reading typed wrong on a done job', async () => {
    allowed(await room.read('VAN', 10_000, T(-60)));
    const plan = await room.plans({ machine: 'VAN', run: 2000, at: 12_000 });
    const job = await room.makeNow(plan);
    allowed(await room.finish(job, { done_on: T(-10), reading: 123_000 }));
    expect(await room.next(plan)).toEqual({ on: null, at: 125_000 });
    expect(await room.read('VAN', 13_900)).toEqual(refused('READING_TOO_LOW', '123000'));
    // Within rule 152 against the readings around it
    expect(await room.correct(job, 9000)).toEqual(refused('READING_TOO_LOW', '10000'));
    expect(await room.next(plan)).toEqual({ on: null, at: 125_000 });
    allowed(await room.correct(job, 12_300));
    expect(await room.next(plan)).toEqual({ on: null, at: 14_300 });
    expect(Number((await room.one(JOB, job)).end_reading)).toBe(12_300);
    expect(await room.shows('VAN')).toEqual({ value: 12_300, run: 12_300, on: T(-10) });
    allowed(await room.read('VAN', 13_900));
    expect(await room.check()).toEqual([]);
  });

  it.each([[true, 1080], [false, 1150]])('EX-06-50 A run for a plan that had none, with an earlier reading: %s', async (earlier, at) => {
    if (earlier) allowed(await room.read('SAW', 830, T(-12)));
    allowed(await room.read('SAW', 900, T(-5)));
    const plan = await room.plans({ machine: 'SAW', every: [30, 'days'], first_due_on: T(-10) });
    allowed(await room.finish(await room.makeNow(plan), { done_on: T(-10) }));
    allowed(await room.changePlan(plan, { run: 250 }));
    expect(await room.next(plan)).toEqual({ on: T(20), at });
    expect(await room.finish(await room.makeNow(plan))).toEqual(refused('JOB_INCOMPLETE', 'Enter what the meter shows'));
  });

  it('EX-06-58 A corrected reading and a plan changed meanwhile', async () => {
    allowed(await room.read('VAN', 10_000, T(-60)));
    const plan = await room.plans({ machine: 'VAN', every: [30, 'days'], first_due_on: T(-40), run: 2000, at: 12_000 });
    const first = await made();
    allowed(await room.finish(first, { done_on: T(-40), reading: 123_000 }));
    expect(await room.next(plan)).toEqual({ on: T(-10), at: 125_000 });
    const second = await made();
    expect(await room.due(second)).toMatchObject({ on: T(-10), at: 125_000 });
    allowed(await room.changePlan(plan, { run: 5000 }));
    expect(await room.next(plan)).toEqual({ on: T(-10), at: 128_000 });
    expect(await room.due(second)).toMatchObject({ at: 125_000 });
    allowed(await room.correct(first, 12_300));
    expect(await room.next(plan)).toEqual({ on: T(-10), at: 17_300 });
    expect(await room.due(second)).toMatchObject({ on: T(-10), at: 14_300 });
    allowed(await room.finish(second, { reading: 13_900 }));
    expect(await room.next(plan)).toEqual({ on: T(30), at: 18_900 });
    // A reading from which the plan does not count any more moves nothing.
    allowed(await room.correct(first, 12_400));
    expect(await room.next(plan)).toEqual({ on: T(30), at: 18_900 });
  });

  // Whether a value may be entered with the caliper is asked where inspections are (rule 206). Here is what that goes by.
  it('EX-06-184 The caliper by its meter: until when its certificate holds', async () => {
    const values = { code: 'CAL-1', name: 'Caliper', responsible: room.people.Dana, meter_unit: 'H87' };
    const { id } = await room.create('maintenanceManager', MACHINE, values);
    room.know('CAL-1', id);
    const plan = await room.plans({ machine: 'CAL-1', name: 'Calibration', run: 500, at: 500, certificate_required: true });
    const pastDue = async () => Number((await room.one(MACHINE, id)).meter_run) > (await room.next(plan)).at!;
    for (const [run, past] of [[499, false], [500, false], [501, true]] as const) {
      allowed(await room.read('CAL-1', run));
      expect([await room.next(plan), await pastDue()], `at ${run}`).toEqual([{ on: null, at: 500 }, past]);
    }
    const job = await made();
    expect(await room.finish(job, { reading: 501 })).toMatchObject({ ok: false, code: 'JOB_INCOMPLETE' });
    allowed(await room.change(JOB, job, { certificate: await room.upload('technician', 'caliper.pdf', 'application/pdf') }, 'technician'));
    allowed(await room.finish(job, { reading: 501 }));
    expect([await room.next(plan), await pastDue()]).toEqual([{ on: null, at: 1001 }, false]);
  });

  it('only the reading of a done job is corrected, and it is not deleted', async () => {
    allowed(await room.read('SAW', 5, T(-2)));
    const { id: repair } = await room.job({ machine: 'SAW' });
    expect(await room.correct(repair, 6)).toEqual(refused('JOB_HAS_NO_READING'));
    allowed(await room.finish(repair, { work_done: 'Oiled', reading: 7.5 }));
    const { job_number } = await room.one(JOB, repair);
    const [, written] = await room.readings('SAW');
    expect(written).toMatchObject({ value: 7.5, maintenance_job: repair });
    expect(await room.remove(written.id)).toEqual(notSaved(job_number));
    allowed(await room.correct(repair, 8));
    expect(await room.shows('SAW')).toMatchObject({ value: 8 });
    const { id: other } = await room.job({ machine: 'SAW' });
    allowed(await room.finish(other, { work_done: 'Oiled' }));
    expect(await room.correct(other, 9)).toEqual(refused('JOB_HAS_NO_READING'));
    // A machine without a meter is asked too, because the dialog cannot know. What cannot be kept is refused.
    const { id: ofLift } = await room.job({ machine: 'LIFT' });
    expect(await room.finish(ofLift, { work_done: 'Oiled', reading: 7 })).toEqual(refused('MACHINE_WITHOUT_METER', 'Forklift'));
    allowed(await room.finish(ofLift, { work_done: 'Oiled', reading: null }));
    expect(await room.readings('LIFT')).toEqual([]);
  });

  it('EX-06-56 Copied to other machines', async () => {
    const saw2 = (await room.create('maintenanceManager', MACHINE, { code: 'SAW2', name: 'Second Saw', responsible: room.people.Dana, meter_unit: 'HUR' })).id;
    room.know('SAW2', saw2);
    allowed(await room.read('SAW', 830));
    allowed(await room.read('SAW2', 100));
    const byRun = await room.plans({ machine: 'SAW', name: 'Grease', run: 250, steps: ['Clean', 'Grease'], parts: [['BELT', 2]] });
    const answer = allowed(await room.copy(byRun, ['SAW2', 'VAN', 'LIFT']));
    expect(answer).toMatchObject({ copies: 1, outcome: 'some', left_out: 'Delivery Van (VAN), Forklift (LIFT)' });
    const [copy] = await room.rows(PLAN, { equipment: saw2 });
    expect(copy).toMatchObject({ name: 'Grease' });
    expect([Number(copy.first_due_run), await room.next(copy.id)]).toEqual([350, { on: null, at: 350 }]);
    expect((await room.stepsOf(PLAN, copy.id)).map(({ what }) => what)).toEqual(['Clean', 'Grease']);
    expect((await room.partsOf(PLAN, copy.id)).map(({ item, quantity }) => [item, Number(quantity)])).toEqual([[room.idOf('BELT'), 2]]);

    const byTime = await room.plans({ machine: 'LIFT', name: 'Look', every: [1, 'months'], first_due_on: T() });
    expect(await room.copy(byTime, ['SAW2', 'VAN'])).toEqual(refused('FIRST_DATE_MISSING'));
    const second = allowed(await room.copy(byTime, ['SAW2', 'VAN'], T(10)));
    expect(second).toMatchObject({ copies: 2 });
    for (const code of ['SAW2', 'VAN']) {
      const [{ id, first_due_on }] = await room.rows(PLAN, { equipment: room.idOf(code), name: 'Look' });
      expect([dayOf(first_due_on), await room.next(id)]).toEqual([T(10), { on: T(10), at: null }]);
    }
    // Once more: every one of them has a plan of that name now, and so has the machine itself.
    expect(allowed(await room.copy(byTime, ['SAW2', 'VAN', 'LIFT'], T(10)))).toMatchObject({ copies: 0, outcome: 'none' });
    expect(await room.rows(PLAN)).toHaveLength(5);
    for (const plan of await room.rows(PLAN, { equipment: saw2 })) allowed(await room.call('maintenanceManager', 'DELETE', `/data/${PLAN}/${plan.id}`));
    for (const { id } of await room.readings('SAW2')) allowed(await room.remove(id));
    allowed(await room.call('maintenanceManager', 'DELETE', `/data/${MACHINE}/${saw2}`));
  });

  it('is not copied to a machine of another organization, and nothing of it is told', async () => {
    const engine = room.stack.kernel.getService<any>('objectql');
    const theirs = { organization_id: 'another', code: 'THEIRS', name: 'Their Saw', responsible: room.people.Dana, active: true };
    const { id } = await engine.insert(MACHINE, theirs, { context: { isSystem: true } });
    room.know('THEIRS', id);
    // One plan that would fit it, and one by run, which would only name it as left out.
    allowed(await room.read('SAW', 830));
    for (const plan of [await room.plans({ machine: 'LIFT', every: [1, 'months'], first_due_on: T() }), await room.plans({ machine: 'SAW', run: 250 })]) {
      const answer = await room.copy(plan, ['VAN', 'THEIRS'], T(10));
      expect(answer).toEqual(refused('DOCUMENT_NOT_FOUND'));
      expect(JSON.stringify(answer)).not.toContain('Their Saw');
    }
    expect(await room.rows(PLAN)).toHaveLength(2);
    await engine.delete(MACHINE, { where: { id }, context: { isSystem: true } });
  });

  it('a machine that has readings is not deleted', async () => {
    allowed(await room.read('SAW', 830));
    expect(await room.call('maintenanceManager', 'DELETE', `/data/${MACHINE}/${room.idOf('SAW')}`)).toMatchObject({ ok: false, status: 409 });
  });
});
