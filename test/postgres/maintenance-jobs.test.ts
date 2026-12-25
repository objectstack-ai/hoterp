import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { day as T } from '../fixtures/stock-company';
import { loadMaintenance } from '../fixtures/volume';
import { allowed, JOB, pressing, STEP } from '../equipment/jobs/bench';
import { readingMeters } from '../equipment/meters/bench';
import { runWorkshop } from '../equipment/workshop';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

/** The buttons of a job that many press at the same moment, with the maintenance check every two seconds. */
describe('Maintenance jobs at the same moment', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>> & ReturnType<typeof pressing>;
  let technicians: User[];
  let employees: User[];
  let managers: User[];
  beforeAll(async () => {
    const run = await runWorkshop('test/equipment/jobs/objectstack.config.ts');
    room = { ...run, ...pressing(run as never) };
    technicians = await room.app.users(20, 'erp_technician');
    employees = await room.app.users(20);
    managers = await room.app.users(4, 'erp_maintenance_manager');
  });
  afterAll(() => room?.close());

  const unfinishedOn = async (machine: 'LIFT' | 'SAW' | 'VAN') => (await room.rows(JOB, { equipment: room.idOf(machine) })).filter(({ status }) => ['open', 'in_progress'].includes(status));

  it('EX-06-28 Twenty people press Finish', async () => {
    const plan = await room.plan({ machine: 'LIFT', every: [30, 'days'], steps: ['A'], first_due_on: T(3) });
    for (let round = 0; round < 3; round++) {
      const job = await room.makeNow(plan.id);
      allowed(await room.setStep(job, 0, { result: 'not_ok', note: 'worn' }));
      const answers = await allAtOnce(technicians, (by) => room.finish(job, { done_on: T() }, by));
      expect(outcomes(answers), JSON.stringify(answers)).toEqual({ ok: 1, JOB_ALREADY_DONE: 19 });
      expect(await room.due(plan.id)).toEqual({ next: T(30), last: T() });
      expect(await room.rows(JOB, { found_by: job })).toHaveLength(1);
    }
    allowed(await room.change('erp_maintenance_plan', plan.id, { active: false }));
  });

  it('EX-06-36 Twenty reports at once', async () => {
    const answers = await allAtOnce(employees, (by) => room.report('SAW', { stands_still: true }, by));
    expect(outcomes(answers), JSON.stringify(answers)).toEqual({ ok: 20 });
    expect(new Set(answers.map(({ data }) => data.job_number)).size).toBe(20);
    const repairs = await room.rows(JOB, { equipment: room.idOf('SAW') });
    expect(repairs).toHaveLength(20);
    expect(repairs.every(({ machine_stands_still }) => machine_stands_still)).toBe(true);
    const [standstill, ...more] = await room.rows('erp_equipment_standstill', { equipment: room.idOf('SAW') });
    expect(more).toEqual([]);
    expect(standstill).toMatchObject({ cause: 'breakdown', ended_at: null });
    // It names the repair that began it.
    expect(repairs.map(({ id }) => id)).toContain(standstill.maintenance_job);

    // Twenty people finish twenty jobs of one machine, and each says that it runs again.
    const finished = await allAtOnce(technicians, (by, i) => room.finish(repairs[i].id, { work_done: 'Repaired', runs_again: true }, by));
    expect(outcomes(finished), JSON.stringify(finished)).toEqual({ ok: 20 });
    expect((await room.one('erp_equipment', room.idOf('SAW'))).standing_still_since).toBeNull();
  });

  it('EX-06-55 A machine that is made inactive while a fault is reported', async () => {
    for (let round = 0; round < 20; round++) {
      for (const { id } of await unfinishedOn('LIFT')) allowed(await room.cancel(id));
      allowed(await room.activate('LIFT', true));
      const [report, rest] = await Promise.all([room.report('LIFT', {}, employees[round]), room.activate('LIFT', false)]);
      expect([report.ok, rest.ok].filter(Boolean), `${round}: ${report.message} ${rest.message}`).toHaveLength(1);
      expect([report.status, rest.status]).toContain(409);
      const { active } = await room.one('erp_equipment', room.idOf('LIFT'));
      expect((await unfinishedOn('LIFT')).length).toBe(active ? 1 : 0);
    }
    for (const { id } of await unfinishedOn('LIFT')) allowed(await room.cancel(id));
    allowed(await room.activate('LIFT', true));
  });

  it('EX-06-55 A step that is emptied while its job is finished', async () => {
    for (let round = 0; round < 20; round++) {
      const { id: job } = await room.job({ machine: 'LIFT', kind: 'maintenance', steps: ['A'] });
      const [{ id: step }] = await room.stepsOf(JOB, job);
      const empty = (result: string | null) => technicians[round].call('PATCH', `/data/${STEP}/${step}`, { result });
      allowed(await empty('ok'));
      const [finish, emptied] = await Promise.all([room.finish(job, {}, technicians[(round + 1) % 20]), empty(null)]);
      expect([finish.ok, emptied.ok].filter(Boolean), `${round}: ${finish.message} ${emptied.message}`).toHaveLength(1);
      const [{ result }] = await room.stepsOf(JOB, job);
      expect([(await room.jobOf(job)).status, result]).toEqual(finish.ok ? ['done', 'ok'] : ['open', null]);
      if (!finish.ok) allowed(await room.cancel(job));
    }
  });

  it('Finish beside Reopen, Cancel, Start, a report, a standstill and the check: nobody meets halfway, and the plan adds up', async () => {
    const plans = await Promise.all([0, 1, 2, 3].map((i) => room.plan({ machine: 'VAN', name: `Service ${i}`, every: [30, 'days'], first_due_on: T(-3), steps: ['A'] })));
    // What each of them may be told when somebody else was faster.
    const LATE = ['JOB_ALREADY_DONE', 'JOB_IS_CANCELLED', 'JOB_NOT_CLOSED', 'JOB_ALREADY_STARTED', 'PLAN_HAS_LATER_JOB', 'JOB_INCOMPLETE', 'JOB_JUST_CLOSED', 'PLAN_HAS_JOB', 'STANDSTILL_WITHOUT_LENGTH'];
    const seen: Answer[] = [];
    const runs = async () => Number((await room.rows('sys_job_run', { job_name: 'erp_check_maintenance' })).length);
    const before = await runs();
    for (let round = 0; round < 5; round++) {
      for (const { id } of plans) await room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', id, 'technician');
      const jobs = await Promise.all(plans.map(async ({ id }) => (await room.jobsOf(id)).at(-1)!));
      const mayHaveAResult = await Promise.all(jobs.map((job) => room.setStep(job, 0, { result: 'ok' })));
      seen.push(...mayHaveAResult);
      const van = room.idOf('VAN');
      seen.push(...(await Promise.all([
        ...jobs.flatMap((job, i) => [
          room.finish(job, { runs_again: true }, technicians[i]), room.finish(job, {}, technicians[i + 4]), room.start(job, { stands_still: true }, technicians[i + 8]),
          room.cancel(job, { runs_again: i % 2 === 0 }, managers[i]), room.reopen(job, managers[(i + 1) % 4]),
        ]),
        ...[0, 1, 2, 3].map((i) => room.report('VAN', { stands_still: i % 2 === 0 }, employees[i])),
        ...[0, 1].map((i) => room.press('erp_equipment', 'erp_maintenance_stands_still', van, technicians[12 + i], { cause: 'other' })),
        ...[0, 1].map((i) => room.press('erp_equipment', 'erp_maintenance_runs_again', van, technicians[14 + i])),
      ])));
    }
    const unexpected = seen.filter(({ ok, code, status }) => !ok && !(LATE.includes(code!) || status === 409));
    expect(unexpected.map(({ status, code, message }) => `${status} ${code} ${message}`)).toEqual([]);
    expect(room.app.serverLog()).not.toMatch(/deadlock detected/i);
    expect(await runs()).toBeGreaterThan(before);
    for (const { id } of plans) {
      const jobs = await room.rows(JOB, { plan: id });
      expect(jobs.filter(({ status }) => ['open', 'in_progress'].includes(status)).length).toBeLessThanOrEqual(1);
      const due = await room.due(id);
      // Saving the plan works it out from its jobs once more (rule 161).
      allowed(await room.change('erp_maintenance_plan', id, { active: false }));
      expect(await room.due(id)).toEqual(due);
    }
    const standing = (await room.rows('erp_equipment_standstill', { equipment: room.idOf('VAN') })).filter(({ ended_at }) => ended_at == null);
    expect(standing.length).toBeLessThanOrEqual(1);
    const { standing_still_since } = await room.one('erp_equipment', room.idOf('VAN'));
    expect(Boolean(standing_still_since)).toBe(standing.length === 1);
    expect((await unfinishedOn('VAN')).every(({ machine_stands_still }) => Boolean(machine_stands_still) === Boolean(standing_still_since))).toBe(true);
  }, 180_000);

  it('twenty people finish jobs of twenty machines at once, and nobody waits for a connection', async () => {
    const machines = await Promise.all(technicians.map((_, i) => room.create('maintenanceManager', 'erp_equipment', { code: `M${i}`, name: `Machine ${i}`, responsible: room.people.Dana })));
    const jobs = await Promise.all(machines.map(({ id }) => room.create('technician', JOB, { equipment: id, subject: 'It squeaks' })));
    const start = performance.now();
    expect(outcomes(await allAtOnce(technicians, (by, i) => room.finish(jobs[i].id, { work_done: 'Oiled' }, by)))).toEqual({ ok: 20 });
    expect(performance.now() - start).toBeLessThan(10_000);
  });

  it('Finish and Report a Fault answer within a second at the volume of the design', async () => {
    await loadMaintenance(room.app);
    const [technician, employee] = [technicians[0], employees[0]];
    const timed = async (call: () => Promise<Answer>) => {
      const start = performance.now();
      allowed(await call());
      return Math.round(performance.now() - start);
    };
    const planned = (await room.app.database.query<{ id: string; equipment: string }>(`select id, equipment from erp_maintenance_job where status = 'open' and plan is not null and id like 'volume-%' order by id limit 11`));
    const times: Record<string, number[]> = { finish: [], 'finish with a reading': [], report: [] };
    for (const { id, equipment } of planned) {
      for (const step of await room.stepsOf(JOB, id)) allowed(await technician.call('PATCH', `/data/${STEP}/${step.id}`, { result: 'not_ok', note: 'worn' }));
      times.report.push(await timed(() => room.press('erp_equipment', 'erp_report_maintenance_fault', equipment, employee, { what: 'It rattles', stands_still: true })));
      times.finish.push(await timed(() => room.finish(id, { runs_again: true }, technician)));
    }
    // And of plans that go by a meter: Finish then also saves a reading, and reckons the next run from it.
    const meters = readingMeters(room);
    for (let n = 0; n < planned.length; n++) {
      const { id: machine } = await room.create('maintenanceManager', 'erp_equipment', { code: `RUN-${n}`, name: `Truck ${n}`, responsible: room.people.Dana, meter_unit: 'KMT' });
      room.know(`RUN-${n}`, machine);
      allowed(await meters.read(`RUN-${n}`, 3_000));
      const { id: plan } = allowed(await meters.save({ machine: `RUN-${n}`, run: 1_000, at: 4_000 })).record;
      const job = await room.makeNow(plan);
      times['finish with a reading'].push(await timed(() => room.finish(job, { reading: 4_100 }, technician)));
      expect(await meters.next(plan)).toEqual({ on: null, at: 5_100 });
    }
    console.log('milliseconds at design volume', JSON.stringify(times));
    // The median, without the first one of each, which also loads what the server keeps from then on.
    for (const [button, all] of Object.entries(times)) expect(all.slice(1).sort((a, b) => a - b)[5], button).toBeLessThan(1_000);
  }, 180_000);
});
