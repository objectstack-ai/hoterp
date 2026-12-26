import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day as T } from '../../fixtures/stock-company';
import { allowed, dayOf, JOB, momentOf, openJobs, refused, STEP, type Jobs } from './bench';

const OK = { result: 'ok' };
const OPEN_AGAIN = { status: 'open', done_on: null, cancelled_on: null, cancelled_when_due: false, cancellation_reason: null };

/** The work on a job, rules 162 to 168, in the app. */
describe('Maintenance jobs', () => {
  let room: Jobs;
  let Priya: string;
  let Dana: string;
  beforeAll(async () => {
    room = await openJobs();
    ({ Priya, Dana } = room.people);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const jobs = () => room.rows(JOB);
  const repairs = async () => (await room.rows(JOB, { kind: 'repair' })).sort((a, b) => (a.job_number < b.job_number ? -1 : 1));

  it('EX-06-25 What Finish asks for', async () => {
    const plan = await room.ofLift({ every: [90, 'days'], steps: ['Check the chain', 'Grease the mast'], certificate_required: true });
    const job = await room.makeNow(plan.id);
    allowed(await room.start(job));
    const before = [await room.jobOf(job), await room.due(plan.id), await room.one('erp_equipment', room.idOf('LIFT'))];
    const unchanged = async () => expect([await room.jobOf(job), await room.due(plan.id), await room.one('erp_equipment', room.idOf('LIFT'))]).toEqual(before);
    const { job_number } = await room.jobOf(job);

    expect(await room.finish(job)).toEqual(refused('JOB_INCOMPLETE', `Enter a result for 1. Check the chain, 2. Grease the mast.\nAttach the certificate that the plan asks for.\n${job_number} is not finished yet.`));
    await unchanged();
    for (const place of [0, 1]) allowed(await room.setStep(job, place, OK));
    expect(await room.finish(job)).toMatchObject({ ok: false, code: 'JOB_INCOMPLETE', message: `Attach the certificate that the plan asks for.\n${job_number} is not finished yet.` });
    await unchanged();
    allowed(await room.change(JOB, job, { certificate: await room.upload('technician', 'chain.pdf', 'application/pdf') }, 'technician'));
    expect(await room.finish(job, { done_on: T(1) })).toEqual(refused('DATE_IN_FUTURE'));
    await unchanged();
    allowed(await room.finish(job, { done_on: T() }));
    expect(await room.jobOf(job)).toMatchObject({ status: 'done', done_on: T(), overdue: false });
    expect(await room.due(plan.id)).toEqual({ next: T(90), last: T() });
  });

  it('EX-06-26 A repair', async () => {
    const { id: job } = allowed(await room.report('LIFT'));
    expect(await room.finish(job)).toEqual(refused('JOB_INCOMPLETE', 'Write what was done.'));
    expect(await room.finish(job, { work_done: '  ' })).toEqual(refused('JOB_INCOMPLETE', 'Write what was done.'));
    expect(await room.finish(job, { work_done: 'Tightened', done_on: T(-1) })).toEqual(refused('DONE_TOO_EARLY', `because it was reported on ${T()}`));
    allowed(await room.finish(job, { work_done: 'Tightened', hours_worked: 1.25, done_on: T() }));
    expect(await room.one(JOB, job)).toMatchObject({ status: 'done', work_done: 'Tightened', hours_worked: 1.25 });
  });

  /** The first case of EX-06-27, which 57 and 59 begin with. */
  const chainWorn = async (b: Record<string, unknown> = { result: 'not_ok', note: 'chain worn' }) => {
    const plan = await room.ofLift({ steps: ['A', 'B', 'C'], technician: Priya });
    const job = await room.makeNow(plan.id);
    allowed(await room.setStep(job, 0, OK));
    allowed(await room.setStep(job, 1, { result: b.result }));
    allowed(await room.setStep(job, 2, { result: 'does_not_apply' }));
    expect(await room.finish(job)).toEqual(refused('JOB_INCOMPLETE', 'Write a note on 2. B: what was put right, or what is not OK.'));
    allowed(await room.setStep(job, 1, b));
    return { job, answer: allowed(await room.finish(job)) };
  };

  it('EX-06-27 A step that is not OK', async () => {
    const { job, answer } = await chainWorn();
    const [repair, ...more] = await repairs();
    expect(more).toEqual([]);
    expect(answer).toMatchObject({ outcome: 'repair', repair: repair.job_number, repair_id: repair.id });
    expect(await room.jobOf(job)).toMatchObject({ status: 'done' });
    expect(await room.jobOf(repair.id)).toMatchObject({ status: 'open', equipment: 'LIFT', assigned_to: Priya, reported_by: Priya, subject: 'B', found_by: job, planned_for: T(), due_on: null, plan: null });
    expect(await room.stepsAre(repair.id)).toEqual([{ what: 'B', result: null, note: 'chain worn', copied: true, repair: null }]);
    expect((await room.stepsAre(job)).map(({ repair }) => repair)).toEqual([null, repair.id, null]);
  });

  it('EX-06-27 A step that was put right', async () => {
    const { job, answer } = await chainWorn({ result: 'put_right', note: 'chain replaced' });
    expect(answer).not.toHaveProperty('repair');
    expect(await repairs()).toEqual([]);
    expect(await room.jobOf(job)).toMatchObject({ status: 'done' });
  });

  it('EX-06-30 Reopened too late', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(-40) });
    const [first] = await room.check();
    allowed(await room.finish(first, { done_on: T(-40) }));
    const [second] = await room.check();
    expect(await room.reopen(first)).toEqual(refused('PLAN_HAS_LATER_JOB', T(-10)));
    expect(await room.reopen(first)).toEqual(refused('PLAN_HAS_LATER_JOB', (await room.jobOf(second)).job_number));
    expect(await room.jobOf(first)).toMatchObject({ status: 'done', done_on: T(-40) });
    expect(await room.due(plan.id)).toEqual({ next: T(-10), last: T(-40) });
  });

  it('EX-06-31 A day before the last time', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(-40) });
    const [first] = await room.check();
    allowed(await room.finish(first, { done_on: T(-40) }));
    const [second] = await room.check();
    expect(await room.finish(second, { done_on: T(-41) })).toEqual(refused('DONE_TOO_EARLY', `${(await room.jobOf(first)).job_number}, was done on ${T(-40)}`));
    allowed(await room.finish(second, { done_on: T(-35) }));
    expect(await room.due(plan.id)).toEqual({ next: T(-5), last: T(-35) });
  });

  it('EX-06-43 The bill that came later', async () => {
    const { id: job } = await room.job({ machine: 'LIFT' });
    allowed(await room.finish(job, { work_done: 'By the maker' }));
    expect(await room.enterCost(job, 125.505)).toEqual(refused('COST_NOT_POSSIBLE', '125.505'));
    expect((await room.one(JOB, job)).outside_cost).toBeNull();
    allowed(await room.enterCost(job, 125.5));
    expect(await room.one(JOB, job)).toMatchObject({ outside_cost: 125.5, status: 'done' });
    const seen = async (by: 'technician' | 'maintenanceManager') => allowed(await room.call(by, 'GET', `/data/${JOB}/${job}`)).record;
    expect(await seen('technician')).not.toHaveProperty('outside_cost');
    expect(await seen('maintenanceManager')).toMatchObject({ outside_cost: 125.5 });
    // The platform refuses less than nothing by itself. Empty takes the amount away, and a cost may be entered on a job in any state.
    expect(await room.enterCost(job, -1)).toMatchObject({ ok: false });
    allowed(await room.enterCost(job, null));
    expect((await room.one(JOB, job)).outside_cost).toBeNull();
    allowed(await room.reopen(job));
    allowed(await room.enterCost(job, 80));
    expect(await room.one(JOB, job)).toMatchObject({ outside_cost: 80, status: 'open' });
  });

  it('168 A cost has the decimals of the currency of the company, and is not without end', async () => {
    const { id: job } = await room.job({ machine: 'LIFT' });
    // The platform lets a company choose its currency once and never again, because bills are converted into it. So the next ones go into the row of the setting, from which the platform tells it to the action.
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { authorization: `Bearer ${await room.stack.signIn()}`, 'content-type': 'application/json' }, body: JSON.stringify({ currency: 'USD' }),
    });
    expect(answer.ok, await answer.text()).toBe(true);
    const [setting] = await room.rows('sys_setting', { namespace: 'localization', key: 'currency' });
    const engine = room.stack.kernel.getService<any>('objectql');
    const chooseCurrency = (value: string) => engine.update('sys_setting', { id: setting.id, value }, { context: { isSystem: true } });
    try {
      for (const [currency, wrong, message, right] of [
        ['JPY', 100.5, 'JPY has no decimals, so 100.5 is not possible.', 100], ['KWD', 1.2345, '1.2345 has more decimals than the 3 of KWD.', 1.234], ['EUR', 1.234, '1.234 has more decimals than the 2 of EUR.', 1.23],
      ] as const) {
        await chooseCurrency(currency);
        expect(await room.enterCost(job, wrong)).toEqual(refused('COST_NOT_POSSIBLE', message));
        allowed(await room.enterCost(job, right));
        expect(Number((await room.one(JOB, job)).outside_cost)).toBe(right);
      }
    } finally {
      await engine.delete('sys_setting', { where: { id: setting.id }, context: { isSystem: true } });
    }
    // The same where the server sets it, and nobody chose one.
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'JPY');
    const told = () => engine.delete('sys_setting', { where: { namespace: 'localization', key: 'currency' }, multi: true, context: { isSystem: true } }); // The platform looks again after any change of the settings.
    try {
      await told();
      expect(await room.enterCost(job, 100.5)).toEqual(refused('COST_NOT_POSSIBLE', 'JPY has no decimals, so 100.5 is not possible.'));
    } finally {
      vi.unstubAllEnvs();
      await told();
    }
    for (const cost of [1e12, 1e21]) expect(await room.enterCost(job, cost)).toEqual(refused('COST_NOT_POSSIBLE', 'is too high'));
    expect(Number((await room.one(JOB, job)).outside_cost)).toBe(1.23);
  });

  it('EX-06-44 What an employee and a technician may do', async () => {
    const mine = await room.upload('employee', 'saw.png', 'image/png');
    const theirs = await room.upload('clerk', 'desk.png', 'image/png');
    for (const picture of [theirs, 'nothing']) expect(await room.report('SAW', { picture }), picture).toEqual(refused('PICTURE_NOT_FOUND'));
    expect(await jobs()).toEqual([]);
    const { id: job } = allowed(await room.report('SAW', { picture: mine }));
    expect(allowed(await room.call('employee', 'GET', `/data/${JOB}/${job}`)).record).toMatchObject({ status: 'open', subject: 'It rattles' });
    expect(await room.start(job, {}, 'employee')).toMatchObject({ ok: false, status: 403 });

    // Assigned to Dana, who maintains the machine.
    allowed(await room.start(job));
    allowed(await room.finish(job, { work_done: 'Tightened' }));
    expect(await room.jobOf(job)).toMatchObject({ assigned_to: Dana });
    const { id: repair } = await room.job({ machine: 'SAW' });
    allowed(await room.cancel(repair, {}, 'technician'));
    expect(await room.reopen(repair, 'technician')).toMatchObject({ ok: false, status: 403 });
    const plan = await room.ofLift();
    const planned = await room.makeNow(plan.id);
    expect(await room.cancel(planned, {}, 'technician')).toEqual(refused('CANCEL_NOT_ALLOWED', plan.name));
    expect(await room.jobOf(planned)).toMatchObject({ status: 'open' });
  });

  it('EX-06-48 The day after a cancellation', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(5), days_before: 7 });
    const [first] = await room.check();
    allowed(await room.cancel(first, { reason: 'Not this time' }));
    expect(await room.jobOf(first)).toMatchObject({ status: 'cancelled', cancelled_on: T(), cancelled_when_due: true, cancellation_reason: 'Not this time' });
    expect(await room.due(plan.id)).toEqual({ next: T(35), last: null });
    const second = await room.makeNow(plan.id);
    expect(await room.jobOf(second)).toMatchObject({ due_on: T(35) });
    expect(await room.finish(second, { done_on: T(-1) })).toEqual(refused('DONE_TOO_EARLY', `${(await room.jobOf(first)).job_number}, was cancelled on ${T()}`));
    allowed(await room.finish(second, { done_on: T() }));
    expect(await room.due(plan.id)).toEqual({ next: T(30), last: T() });
  });

  it('EX-06-51 Reopen', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(-40) });
    const [first] = await room.check();
    allowed(await room.finish(first, { done_on: T(-40) }));
    const [second] = await room.check();
    allowed(await room.cancel(second));
    expect(await room.due(plan.id)).toEqual({ next: T(30), last: T(-40) });
    expect(await room.reopen(first)).toEqual(refused('PLAN_HAS_LATER_JOB'));
    allowed(await room.reopen(second));
    expect(await room.jobOf(second)).toMatchObject({ ...OPEN_AGAIN, due_on: T(-10) });
    expect(await room.due(plan.id)).toEqual({ next: T(-10), last: T(-40) });
    allowed(await room.cancel(second));
    allowed(await room.activate('LIFT', false));
    expect(await room.reopen(second)).toEqual(refused('MACHINE_INACTIVE', `${(await room.jobOf(second)).job_number} cannot be reopened, because Forklift (LIFT) is inactive.`));
    expect(await room.jobOf(second)).toMatchObject({ status: 'cancelled', cancelled_on: T() });
  });

  it('EX-06-57 Finished a second time', async () => {
    const { job } = await chainWorn();
    allowed(await room.reopen(job));
    expect(allowed(await room.finish(job))).not.toHaveProperty('repair');
    expect(await repairs()).toHaveLength(1);
  });

  it('EX-06-59 A second step after Reopen', async () => {
    const { job } = await chainWorn();
    allowed(await room.reopen(job));
    allowed(await room.setStep(job, 2, { result: 'not_ok', note: 'horn silent' }));
    allowed(await room.finish(job));
    const [first, second, ...more] = await repairs();
    expect(more).toEqual([]);
    expect(await room.stepsAre(first.id)).toMatchObject([{ what: 'B', note: 'chain worn' }]);
    expect(await room.stepsAre(second.id)).toMatchObject([{ what: 'C', note: 'horn silent' }]);
  });

  it('EX-06-61 A step that became a repair', async () => {
    const { id: job } = await room.job({ machine: 'LIFT', steps: ['Check the brake'], assigned_to: Priya });
    allowed(await room.setStep(job, 0, { result: 'not_ok', note: 'pads worn' }));
    allowed(await room.finish(job, { work_done: 'Looked at it' }));
    const repair = (await repairs()).at(-1)!;
    expect(repair.found_by).toBe(job);
    expect(await room.stepsAre(repair.id)).toMatchObject([{ what: 'Check the brake', note: 'pads worn' }]);

    allowed(await room.reopen(job));
    const [found] = await room.stepsOf(JOB, job);
    const [toRepair] = await room.stepsOf(JOB, repair.id);
    const remove = (step: string) => room.call('technician', 'DELETE', `/data/${STEP}/${step}`);
    expect(await remove(found.id)).toMatchObject({ ok: false, status: 409, message: `The step "Check the brake" has gone into the repair ${repair.job_number}, so it stays.` });
    expect(await remove(toRepair.id)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('"Check the brake"') });
    await room.setStep(repair.id, 0, { what: 'Something else' });
    expect(await room.stepsAre(repair.id)).toMatchObject([{ what: 'Check the brake' }]);
    const added = await room.create('technician', STEP, { maintenance_job: repair.id, what: 'Clean' });
    expect((await room.stepsOf(JOB, repair.id)).map(({ what, position }) => [what, position])).toEqual([['Check the brake', 0], ['Clean', 1]]);
    allowed(await remove(added.id));
    expect(await room.stepsAre(repair.id)).toHaveLength(1);
  });

  it('nobody deletes a job, not even the owner of the installation, whatever its state', async () => {
    const owner = await room.stack.signIn();
    const remove = async (id: string) => {
      const response = await room.stack.apiAs(owner, 'DELETE', `/data/${JOB}/${id}`);
      return { status: response.status, answer: await response.text() };
    };
    const { id: open } = await room.job({ machine: 'LIFT' });
    const { id: started } = await room.job({ machine: 'LIFT' });
    allowed(await room.start(started));
    const { id: done } = await room.job({ machine: 'LIFT' });
    allowed(await room.finish(done, { work_done: 'Oiled' }));
    const { id: cancelled } = await room.job({ machine: 'LIFT' });
    allowed(await room.cancel(cancelled));
    for (const id of [open, started, done, cancelled]) {
      const { job_number } = await room.one(JOB, id);
      const { status, answer } = await remove(id);
      // Of a done or cancelled job the platform refuses every change by itself.
      const says = [done, cancelled].includes(id)
        ? `Maintenance Job '${job_number}' cannot be changed or deleted in its current status, and neither can its lines`
        : `${job_number} is part of the history of its machine and cannot be deleted. If nobody is to do it, press Cancel Job.`;
      expect([status, answer]).toEqual([409, expect.stringContaining(says)]);
      expect(await room.call('technician', 'DELETE', `/data/${JOB}/${id}`), job_number).toMatchObject({ ok: false });
    }
    expect(await jobs()).toHaveLength(4);
  });

  it('EX-06-64 Answers that do not apply', async () => {
    const yesterday = (time: string) => `${T(-1)}T${time}:00.000Z`;
    const standstills = async () => (await room.rows('erp_equipment_standstill')).map((row) => ({
      from: momentOf(row.started_at), to: momentOf(row.ended_at), cause: row.cause, hours: row.hours && Number(row.hours), job: row.maintenance_job,
    }));
    expect(await room.report('LIFT', { since: yesterday('08:00') })).toEqual(refused('TIME_WITHOUT_ANSWER'));
    expect(await jobs()).toEqual([]);
    const { id: quiet } = allowed(await room.report('LIFT'));
    allowed(await room.finish(quiet, { work_done: 'Oiled', runs_again: true }));
    expect(await standstills()).toEqual([]);

    const { id: job } = allowed(await room.report('LIFT', { stands_still: true, since: yesterday('08:00') }));
    const one = { from: Date.parse(yesterday('08:00')), to: null, cause: 'breakdown', job };
    expect(await standstills()).toMatchObject([one]);
    expect(await room.jobOf(job)).toMatchObject({ machine_stands_still: true });
    allowed(await room.start(job, { stands_still: true }));
    expect(await room.jobOf(job)).toMatchObject({ status: 'in_progress' });
    allowed(await room.finish(job, { work_done: 'Oiled' }));
    expect(await standstills()).toMatchObject([one]);
    allowed(await room.press('erp_equipment', 'erp_maintenance_runs_again', room.idOf('LIFT'), 'technician', { since: yesterday('09:30') }));
    expect(await standstills()).toMatchObject([{ ...one, to: Date.parse(yesterday('09:30')), hours: 1.5 }]);
  });

  // ---- What the examples do not reach ----

  it('162 A second report names the repairs that are not finished', async () => {
    const first = allowed(await room.report('LIFT'));
    expect(first).toMatchObject({ job_number: expect.stringMatching(/^MJ-/), responsible: expect.any(String) });
    expect(first).not.toHaveProperty('others');
    const done = allowed(await room.report('SAW'));
    allowed(await room.finish(done.id, { work_done: 'Oiled' }));
    expect(allowed(await room.report('SAW'))).not.toHaveProperty('others');
    const second = allowed(await room.report('LIFT', { what: 'It leaks' }));
    expect(second).toMatchObject({ outcome: 'others', others: first.job_number });
    const job = await room.one(JOB, second.id);
    expect(job).toMatchObject({ kind: 'repair', status: 'open', subject: 'It leaks', assigned_to: Dana });
    expect([dayOf(job.planned_for), dayOf(job.due_on), dayOf(job.reported_at)]).toEqual([T(), null, T()]);
    allowed(await room.activate('VAN', false));
    expect(await room.report('VAN')).toEqual(refused('MACHINE_INACTIVE', 'Delivery Van (VAN) is inactive, so no fault is reported on it.'));
  });

  it('163 Start gives a job that nobody has to who pressed it', async () => {
    const { id: free } = await room.job({ machine: 'LIFT' });
    const { id: hers } = await room.job({ machine: 'SAW', assigned_to: Dana });
    allowed(await room.start(free, { stands_still: true }));
    allowed(await room.start(hers));
    expect(await room.jobOf(free)).toMatchObject({ status: 'in_progress', assigned_to: Priya, machine_stands_still: true });
    expect(await room.jobOf(hers)).toMatchObject({ status: 'in_progress', assigned_to: Dana, machine_stands_still: false });
    expect(await room.rows('erp_equipment_standstill')).toMatchObject([{ cause: 'maintenance', maintenance_job: free, ended_at: null }]);
    expect(await room.start(free)).toEqual(refused('JOB_ALREADY_STARTED'));
    allowed(await room.cancel(free, { runs_again: true }));
    expect(await room.start(free)).toEqual(refused('JOB_IS_CANCELLED'));
    allowed(await room.finish(hers, { work_done: 'Oiled' }));
    expect(await room.start(hers)).toEqual(refused('JOB_ALREADY_DONE'));
    // Begun and cancelled in the same minute: no standstill is left.
    expect((await room.one('erp_equipment', room.idOf('LIFT'))).standing_still_since).toBeNull();
  });

  it('164 Finish keeps what was written before, and names everything at once', async () => {
    const { id: job } = await room.job({ machine: 'LIFT', steps: ['A', 'B', 'C'], work_done: 'New belt', hours_worked: 2 });
    allowed(await room.setStep(job, 1, { result: 'put_right' }));
    expect(await room.finish(job, { work_done: null })).toEqual(refused('JOB_INCOMPLETE', 'Enter a result for 1. A, 3. C.\nWrite a note on 2. B: what was put right, or what is not OK.\nWrite what was done.'));
    expect(await room.one(JOB, job)).toMatchObject({ work_done: 'New belt', status: 'open' });
    for (const place of [0, 1, 2]) allowed(await room.setStep(job, place, OK));
    allowed(await room.finish(job));
    expect(await room.one(JOB, job)).toMatchObject({ work_done: 'New belt', hours_worked: 2, status: 'done' });
    expect(await room.finish(job)).toEqual(refused('JOB_ALREADY_DONE'));
    expect(await room.cancel(job)).toEqual(refused('JOB_ALREADY_DONE'));
  });

  it('165 All steps that are not OK go into one repair, for who maintains the machine when the job has nobody', async () => {
    const { id: job } = await room.job({ machine: 'LIFT', steps: ['A', 'B', 'C'], kind: 'maintenance' });
    allowed(await room.setStep(job, 0, { result: 'not_ok', note: 'worn' }));
    allowed(await room.setStep(job, 1, OK));
    allowed(await room.setStep(job, 2, { result: 'not_ok', note: 'loose' }));
    const { repair_id } = allowed(await room.finish(job));
    expect(await room.jobOf(repair_id)).toMatchObject({ assigned_to: Dana, subject: 'A', kind: 'repair' });
    expect((await room.stepsOf(JOB, repair_id)).map(({ what, note, result, position }) => [what, note, result, position])).toEqual([['A', 'worn', null, 0], ['C', 'loose', null, 1]]);
    // Nobody reported it, so it may have been put right on an earlier day than it was found.
    for (const place of [0, 1]) allowed(await room.setStep(repair_id, place, OK));
    allowed(await room.finish(repair_id, { work_done: 'Tightened', done_on: T(-1) }));
  });

  it('166 Cancel asks for a reason, and names the drafts for the job', async () => {
    const { id: job } = await room.job({ machine: 'LIFT' });
    for (const reason of ['', ' ']) expect(await room.cancel(job, { reason })).toMatchObject({ ok: false, status: 400 });
    const draft = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', maintenance_job: job, lines: [{ item: 'FILTER', quantity: 1 }] });
    expect(allowed(await room.cancel(job))).toMatchObject({ outcome: 'drafts', drafts: draft.number });
    expect(await room.cancel(job)).toEqual(refused('JOB_IS_CANCELLED'));
    expect(await room.finish(job)).toEqual(refused('JOB_IS_CANCELLED'));
    allowed(await room.reopen(job));
    expect(await room.jobOf(job)).toMatchObject({ ...OPEN_AGAIN });
    expect(await room.reopen(job)).toEqual(refused('JOB_NOT_CLOSED'));
  });

  it('157 A planned job that is cancelled before it is due skips nothing', async () => {
    const plan = await room.ofLift({ every: [30, 'days'], first_due_on: T(20), days_before: 7 });
    const job = await room.makeNow(plan.id);
    allowed(await room.cancel(job));
    expect(await room.jobOf(job)).toMatchObject({ status: 'cancelled', cancelled_when_due: false });
    expect(await room.due(plan.id)).toEqual({ next: T(20), last: null });
  });

  it('167 A job that had been started is in progress again, and knows whether its machine stands still now', async () => {
    const { id: job } = await room.job({ machine: 'LIFT' });
    allowed(await room.start(job));
    allowed(await room.finish(job, { work_done: 'Oiled' }));
    allowed(await room.press('erp_equipment', 'erp_maintenance_stands_still', room.idOf('LIFT'), 'technician', { cause: 'other' }));
    allowed(await room.reopen(job));
    expect(await room.jobOf(job)).toMatchObject({ status: 'in_progress', done_on: null, machine_stands_still: true });
  });

  it('167 A job that is closed no longer says that its machine stands still, also when the machine does', async () => {
    allowed(await room.report('LIFT', { stands_still: true }));
    allowed(await room.report('LIFT'));
    const [done, other] = (await room.rows(JOB)).sort((a, b) => (a.job_number < b.job_number ? -1 : 1)).map(({ id }) => id);
    const say = async () => [(await room.jobOf(done)).machine_stands_still, (await room.jobOf(other)).machine_stands_still].map(Boolean);
    expect(await say()).toEqual([true, true]);
    allowed(await room.finish(done, { work_done: 'Looked at it' }));
    expect((await room.one('erp_equipment', room.idOf('LIFT'))).standing_still_since).not.toBeNull();
    expect(await say()).toEqual([false, true]);
    allowed(await room.cancel(other));
    expect(await say()).toEqual([false, false]);
    allowed(await room.reopen(done));
    expect(await say()).toEqual([true, false]);
  });

  it('170 The machine that runs again after work on an earlier day needs its time', async () => {
    const since = `${T(-2)}T08:00:00.000Z`;
    const { id: job } = await room.job({ machine: 'LIFT' });
    allowed(await room.press('erp_equipment', 'erp_maintenance_stands_still', room.idOf('LIFT'), 'technician', { cause: 'breakdown', since }));
    const work = { work_done: 'Oiled', done_on: T(-1) };
    expect(await room.finish(job, { ...work, runs_since: `${T(-1)}T09:00:00.000Z` })).toEqual(refused('TIME_WITHOUT_ANSWER'));
    expect(await room.finish(job, { ...work, runs_again: true })).toEqual(refused('RUNS_SINCE_MISSING', T(-1)));
    expect(await room.finish(job, { ...work, runs_again: true, runs_since: `${T(-3)}T09:00:00.000Z` })).toEqual(refused('STANDSTILL_WITHOUT_LENGTH'));
    expect(await room.jobOf(job)).toMatchObject({ status: 'open' });
    allowed(await room.finish(job, { ...work, runs_again: true, runs_since: `${T(-1)}T09:00:00.000Z` }));
    expect(await room.rows('erp_equipment_standstill')).toMatchObject([{ hours: 25 }]);
  });
});
