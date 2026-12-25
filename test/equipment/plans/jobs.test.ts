import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { JOB, openPlans, PLAN, T, type Plans } from './bench';

/** The jobs of a plan: what the maintenance check and Make Job Now make, what they refuse, and what a plan and a machine with jobs refuse. */
describe('Jobs of a plan', () => {
  const inactive = { ok: false, status: 409, message: 'Forklift (LIFT) is inactive, so it gets no jobs. Make it active first.' };
  let room: Plans;
  beforeAll(async () => {
    room = await openPlans();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const lines = async (object: typeof PLAN | typeof JOB, id: string) => [
    (await room.stepsOf(object, id)).map(({ position, what }) => [position, what]),
    (await room.partsOf(object, id)).map(({ position, item, quantity, unit }) => [position, room.codeOf(item), Number(quantity), unit]),
  ];

  it('EX-06-11 Overdue', async () => {
    const [today, yesterday] = [
      await room.ofLift({ name: 'Today', every: [30, 'days'], first_due_on: T(), technician: room.people.Priya }),
      await room.ofLift({ name: 'Yesterday', every: [30, 'days'], first_due_on: T(-1), technician: room.people.Priya }),
    ];
    const both = async () => [...(await room.jobsOf(today.id)), ...(await room.jobsOf(yesterday.id))];
    await room.check();
    const [onTime, late] = await both();
    expect([onTime, late]).toMatchObject([{ overdue: false, overdue_since: null }, { overdue: true, overdue_since: expect.anything(), assigned_to: room.people.Priya }]);
    await room.check();
    expect(await both()).toMatchObject([{ overdue: false }, { overdue: true, overdue_since: late.overdue_since }]); // it is not overdue again
  });

  it('what is overdue is written both ways, and never on a job that is finished', async () => {
    const [moved, without, done] = [
      await room.job({ machine: 'LIFT', due_on: T(-1) }), await room.job({ machine: 'LIFT', due_on: T(-1) }), await room.job({ machine: 'LIFT', due_on: T(-1) }),
    ];
    const never = await room.job({ machine: 'LIFT' });
    await room.finish(done, T());
    const overdue = async () => Promise.all([moved, without, done, never].map(async ({ id }) => {
      const job = await room.one(JOB, id);
      return [job.overdue, job.overdue_since != null];
    }));
    await room.check();
    expect(await overdue()).toEqual([[true, true], [true, true], [false, false], [false, false]]);
    await room.change(JOB, moved.id, { due_on: T() }, 'technician');
    await room.change(JOB, without.id, { due_on: null }, 'technician');
    await room.check();
    expect(await overdue()).toEqual([[false, false], [false, false], [false, false], [false, false]]);
  });

  it('EX-06-25 What a job takes over: steps, the certificate, and what stays when the plan changes', async () => {
    const plan = await room.ofLift({
      name: 'Inspection', every: [90, 'days'], steps: ['Check the chain', 'Grease the mast'], parts: [['BELT', 1], ['OIL', 0.5]], certificate_required: true, instructions: 'In the yard',
    });
    const [job] = await room.check();
    const taken = { subject: 'Inspection', details: 'In the yard', kind: 'maintenance', status: 'open', certificate_required: true, plan_job_number: 1, equipment: room.idOf('LIFT') };
    expect(job).toMatchObject(taken);
    const itsLines = [[[0, 'Check the chain'], [1, 'Grease the mast']], [[0, 'BELT', 1, UNITS.piece], [1, 'OIL', 0.5, UNITS.litre]]];
    expect(await lines(JOB, job.id)).toEqual(itsLines);
    expect((await room.stepsOf(JOB, job.id)).map(({ copied, result }) => [copied, result])).toEqual([[true, null], [true, null]]);

    // Rule 161: the job stays as it is, and the next one is as the plan is then.
    await room.change(PLAN, plan.id, { name: 'Service', instructions: null, certificate_required: false, technician: room.people.Priya });
    const [chain] = await room.stepsOf(PLAN, plan.id);
    expect(await room.call('maintenanceManager', 'DELETE', `/data/${PLAN}_step/${chain.id}`)).toMatchObject({ ok: true });
    expect(await room.one(JOB, job.id)).toMatchObject(taken);
    expect(await lines(JOB, job.id)).toEqual(itsLines);
    await room.finish({ id: job.id, plan: plan.id }, T());
    expect(await room.due(plan.id)).toEqual({ next: T(90), last: T() });
    expect(await room.makeNow(plan.id)).toMatchObject({ ok: true });
    const [, next] = await room.jobsOf(plan.id);
    expect(next).toMatchObject({ subject: 'Service', details: null, certificate_required: false, plan_job_number: 2, assigned_to: room.people.Priya, due_on: T(90) });
    expect(await lines(JOB, next.id)).toEqual([[[1, 'Grease the mast']], itsLines[1]]);
  });

  it('EX-06-32 Equipment that rests', async () => {
    const repair = await room.job({ machine: 'LIFT' });
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(-1) });
    const rest = () => room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${room.idOf('LIFT')}`, { active: false });
    expect(await rest()).toMatchObject({
      ok: false, status: 409, message: `Forklift (LIFT) cannot be made inactive, because these jobs are not finished: ${repair.job_number}. Finish or cancel them first.`,
    });
    await room.cancel(repair);
    expect(await rest()).toMatchObject({ ok: true });
    expect(await room.check()).toEqual([]);
        expect(await room.makeNow(plan.id)).toMatchObject(inactive);
    expect(await room.call('technician', 'POST', `/data/${JOB}`, { equipment: room.idOf('LIFT'), subject: 'It squeaks' })).toMatchObject(inactive);
    // Active again, it gets the job that has become due.
    await room.change('erp_equipment', room.idOf('LIFT'), { active: true });
    expect(await room.check()).toEqual([expect.objectContaining({ plan: plan.id })]);
  });

  it('EX-06-53 Make Job Now pressed again names the job that is there', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(12), steps: ['A', 'B'] });
    const made = await room.makeNow(plan.id);
    const [job] = await room.jobsOf(plan.id);
    expect(made).toMatchObject({ ok: true, data: { id: job.id, job_number: job.job_number } });
    expect(job).toMatchObject({ due_on: T(12), planned_for: T(12) });
    expect(await room.makeNow(plan.id, 'maintenanceManager')).toMatchObject({
      ok: false, status: 409, code: 'PLAN_HAS_JOB', message: `Service of LIFT on Forklift (LIFT) already has a job that is not finished: ${job.job_number}, due on ${T(12)}.`,
    });
    expect(await room.jobsOf(plan.id)).toHaveLength(1);
    expect(await lines(JOB, job.id)).toEqual([[[0, 'A'], [1, 'B']], []]);
  });

  it('Make Job Now is for who works on maintenance, on an active plan', async () => {
    const plan = await room.ofLift();
    expect(await room.makeNow(plan.id, 'employee')).toMatchObject({ ok: false, status: 403 });
    await room.change(PLAN, plan.id, { active: false });
    expect(await room.makeNow(plan.id)).toMatchObject({ ok: false, status: 409, code: 'PLAN_INACTIVE', message: 'Service of LIFT is inactive, so it makes no job. Make the plan active first.' });
    expect(await room.makeNow('gone')).toMatchObject({ ok: false, status: 404 });
    expect(await room.rows(JOB)).toEqual([]);
  });

  it('EX-06-60 The next job has every step and part of the plan again', async () => {
    const plan = await room.ofLift({ every: [90, 'days'], first_due_on: T(30), steps: ['Check the chain'], parts: [['BELT', 1], ['FILTER', 2]] });
    expect(await room.makeNow(plan.id)).toMatchObject({ ok: true });
    const [first] = await room.jobsOf(plan.id);
    const [belt, filter] = await room.partsOf(JOB, first.id);
    const remove = (object: string, id: string) => room.call('technician', 'DELETE', `/data/${object}/${id}`);
    expect(await remove(`${JOB}_part`, filter.id)).toMatchObject({ ok: true });
    expect(await remove(`${JOB}_part`, belt.id)).toMatchObject({ ok: true });
    await room.finish(first, T());
    expect(await room.makeNow(plan.id)).toMatchObject({ ok: true });
    const [, second] = await room.jobsOf(plan.id);
    expect(await lines(JOB, second.id)).toEqual([[[0, 'Check the chain']], [[0, 'BELT', 1, UNITS.piece], [1, 'FILTER', 2, UNITS.piece]]]);
  });

  it('EX-06-63 A machine that rests gets no job by hand', async () => {
    await room.change('erp_equipment', room.idOf('LIFT'), { active: false });
    expect(await room.call('maintenanceManager', 'POST', `/data/${JOB}`, { equipment: room.idOf('LIFT'), subject: 'It squeaks' })).toMatchObject(inactive);
    // Its data still change.
    await room.change('erp_equipment', room.idOf('LIFT'), { place: 'Sold' });
  });

  it('nobody makes a job of a plan by hand, and it takes nothing of the plan', async () => {
    const plan = await room.ofLift({ steps: ['A'] });
    const { id } = await room.create('maintenanceManager', JOB, { equipment: room.idOf('SAW'), subject: 'It squeaks', plan: plan.id });
    expect(await room.one(JOB, id)).toMatchObject({ plan: null, plan_job_number: null, equipment: room.idOf('SAW'), subject: 'It squeaks', kind: 'repair' });
    expect(await room.stepsOf(JOB, id)).toEqual([]);
  });

  it('a plan with a job is not deleted, and one without is', async () => {
    const [used, unused] = [await room.ofLift({ name: 'Used' }), await room.ofLift({ name: 'Unused', steps: ['A'] })];
    await room.makeNow(used.id);
    const remove = (id: string) => room.call('maintenanceManager', 'DELETE', `/data/${PLAN}/${id}`);
    expect(await remove(used.id)).toMatchObject({ ok: false, status: 409, message: 'Used has jobs, so it is not deleted. Make it inactive instead.' });
    expect(await remove(unused.id)).toMatchObject({ ok: true });
    expect((await room.rows(PLAN)).map(({ name }) => name)).toEqual(['Used']);
  });

  it('a plan has room for 100 steps and 50 parts, and a line that is deleted leaves room', async () => {
    const plan = await room.ofLift();
    for (const [lines, most, called, values] of [
      ['step', 100, '100 steps', { what: 'Look' }], ['part', 50, '50 parts', { item: room.idOf('BELT'), quantity: 1, unit: UNITS.piece }],
    ] as const) {
      const object = `${PLAN}_${lines}`;
      await room.asSystem(object, Array.from({ length: most }, (_, position) => ({ maintenance_plan: plan.id, position, ...values })) as any);
      const add = (more = {}) => room.call('maintenanceManager', 'POST', `/data/${object}`, { maintenance_plan: plan.id, ...values, ...more });
      const full = { ok: false, status: 409, message: `Service of LIFT already has ${called}, and a plan has no more than that.` };
      expect(await add()).toMatchObject(full);
      expect(await add({ copied: true })).toMatchObject(full); // Only the copy of a whole plan says so, never a person.
      const [first] = await room.rows(object, { maintenance_plan: plan.id });
      expect(await room.call('maintenanceManager', 'DELETE', `/data/${object}/${first.id}`)).toMatchObject({ ok: true });
      expect(await add()).toMatchObject({ ok: true });
      expect(await add()).toMatchObject(full);
      expect(await room.rows(object, { maintenance_plan: plan.id })).toHaveLength(most);
    }
    expect(await room.makeNow(plan.id)).toMatchObject({ ok: true });
    const [job] = await room.jobsOf(plan.id);
    expect([(await room.stepsOf(JOB, job.id)).length, (await room.partsOf(JOB, job.id)).length]).toEqual([100, 50]);
  });

  it('two plans of a machine never have one name', async () => {
    await room.ofLift({ name: 'Service' });
    expect(await room.call('maintenanceManager', 'POST', `/data/${PLAN}`, { equipment: room.idOf('LIFT'), name: 'Service', every: 1, every_unit: 'years', first_due_on: T() })).toMatchObject({ ok: false, status: 409 });
    await room.plan({ machine: 'SAW', name: 'Service' });
  });

  it('a job that the check finds already made, or a plan that is not due any more, is left out', async () => {
    const plan = await room.ofLift({ first_due_on: T(3) });
    // What the check inserts when somebody changed the plan after it was read.
    const insert = () => room.asSystem(JOB, { plan: plan.id, equipment: room.idOf('LIFT'), subject: 'Service', due_on: T(-1) });
    await expect(insert()).rejects.toMatchObject({ code: 'PLAN_NOT_DUE' });
    await room.change(PLAN, plan.id, { first_due_on: T() });
    expect(await insert()).toMatchObject({ plan_job_number: 1 });
    await expect(insert()).rejects.toMatchObject({ code: 'PLAN_HAS_JOB' });
  });

  it('a plan that has just been deleted makes no job', async () => {
    const plan = await room.ofLift();
    expect(await room.call('maintenanceManager', 'DELETE', `/data/${PLAN}/${plan.id}`)).toMatchObject({ ok: true });
    await expect(room.asSystem(JOB, { plan: plan.id, equipment: room.idOf('LIFT'), subject: 'Service' })).rejects.toMatchObject({ code: 'DOCUMENT_NOT_FOUND' });
  });

  it('one plan whose job cannot be made does not keep the others from theirs, and the run says that it failed', async () => {
    const names = ['A', 'B', 'C', 'D', 'E'];
    for (const name of names) await room.ofLift({ name, steps: ['Look'] });
    const [broken] = await room.rows(PLAN, { name: 'C' });
    // Beneath the rules: a step without words, which no job can take.
    const [step] = await room.stepsOf(PLAN, broken.id);
    await room.engine.getDriver(`${PLAN}_step`).update(`${PLAN}_step`, step.id, { what: null });
    await expect(room.check()).rejects.toThrow();
    expect((await room.rows(JOB)).map(({ subject }) => subject).sort()).toEqual(['A', 'B', 'D', 'E']);
  });

  it('a job of an earlier time, as the demo company has them, tells the plan when it was last done', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(-70), steps: ['A'] });
    const earlier = (values: Record<string, unknown>) => room.asSystem(JOB, { plan: plan.id, equipment: room.idOf('LIFT'), subject: 'Service of LIFT', kind: 'maintenance', ...values });
    await earlier({ status: 'done', due_on: T(-70), done_on: T(-68), planned_for: T(-70) });
    expect(await room.due(plan.id)).toEqual({ next: T(-38), last: T(-68) });
    await earlier({ status: 'cancelled', due_on: T(-38), cancelled_on: T(-30), cancelled_when_due: true });
    expect(await room.due(plan.id)).toEqual({ next: T(), last: T(-68) });
    const jobs = await room.jobsOf(plan.id);
    expect(jobs.map(({ plan_job_number }) => plan_job_number)).toEqual([1, 2]);
    expect(await room.stepsOf(JOB, jobs[0].id)).toEqual([]);
    await room.check();
    expect((await room.jobsOf(plan.id))[2]).toMatchObject({ plan_job_number: 3, due_on: T() });
  });

  it('the day is the one where the company is', async () => {
    const [setting] = await room.rows('sys_setting', { namespace: 'localization', key: 'timezone' });
    const zone = (value: string) => (setting
      ? room.asSystem('sys_setting', { id: setting.id, value })
      : room.asSystem('sys_setting', { namespace: 'localization', key: 'timezone', scope: 'tenant', value }));
    const plan = await room.ofLift({ every: [1, 'days'], first_due_on: '2027-03-02' });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-03-01T23:30:00Z') });
    try {
      await room.engine.update('sys_session', { expires_at: new Date('2028-01-01') }, { multi: true, where: { id: { $ne: null } }, context: { isSystem: true } });
      expect(await room.check()).toEqual([]);
      const made = await zone('Europe/Berlin');
      expect(await room.check()).toEqual([expect.objectContaining({ plan: plan.id })]);
      expect((await room.jobsOf(plan.id))[0]).toMatchObject({ due_on: '2027-03-02', planned_for: '2027-03-02', overdue: false });
      if (setting) await zone(setting.value);
      else await room.engine.delete('sys_setting', { where: { id: made.id }, context: { isSystem: true } });
    } finally {
      vi.useRealTimers();
    }
  });
});
