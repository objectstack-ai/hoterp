import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

const PLAN = 'erp_maintenance_plan';
const JOB = 'erp_maintenance_job';

// The app as a customer runs it on three servers, except that its maintenance check comes every three seconds (test/low/objectstack.config.ts).
describe('Jobs of a plan, made by several at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let technicians: User[];
  beforeAll(async () => {
    room = await runWorkshop('test/low/objectstack.config.ts');
    technicians = await room.app.users(20, 'erp_technician');
    await room.app.startAnother();
    await room.app.startAnother();
  }, 300_000);
  afterAll(() => room?.close());

  const query = <Row extends Record<string, unknown>>(sql: string) => room.app.database.query<Row>(sql);
  const count = async (sql: string) => Number((await query<{ count: string }>(`select count(*) as count from ${sql}`))[0].count);
  const runs = () => query<{ status: string; error: string | null; started_at: Date; completed_at: Date | null }>(
    `select status, error, started_at, completed_at from sys_job_run where job_name = 'erp_check_maintenance' order by started_at`,
  );
  // The limits of this file hold for the platform's next version, on which it takes twice as long in CI as on 19.0.0: 119 seconds in place of 55, and 54 in place of 20.
  /** Waits for six checks that start after now to end: each server has at most one at work, so what is due now is then made. */
  const checked = async () => {
    const now = new Date();
    await vi.waitFor(async () => {
      expect((await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at).length).toBeGreaterThanOrEqual(6);
    }, { timeout: 200_000, interval: 300 });
    expect((await runs()).filter(({ status }) => status !== 'success' && status !== 'running')).toEqual([]);
  };
  const press = (by: User, plan: string) => by.action(PLAN, 'erp_make_maintenance_job_now', {}, plan);

  it('EX-06-10 Three servers', async () => {
    const machines = ['LIFT', 'SAW', 'VAN'] as const;
    const plans: string[] = [];
    for (let i = 0; i < 200; i += 10) // at rest, so that all of them fall due at one moment
      plans.push(...(await Promise.all(Array.from({ length: 10 }, (_, j) =>
        room.create('maintenanceManager', PLAN, { equipment: room.idOf(machines[(i + j) % 3]), name: `Plan ${i + j}`, every: 30, every_unit: 'days', first_due_on: day(-((i + j) % 7)), active: false })))).map(({ id }) => id));
    await query(`insert into erp_maintenance_plan_step (id, organization_id, maintenance_plan, position, what) select 'step-' || id, organization_id, id, 0, 'Look' from ${PLAN}`);
    const since = new Date();
    await query(`update ${PLAN} set active = true`);
    await checked();
    expect(await count(JOB)).toBe(200);
    expect(await count(`(select distinct plan from ${JOB} where plan_job_number = 1 and status = 'open') one`)).toBe(200);
    expect(await count(`${JOB}_step`)).toBe(200);
    expect(await count(`${JOB} where overdue <> (due_on < current_date)`)).toBe(0);
    // Not one after the other: at least two servers made jobs in the same second.
    const together = (await runs()).filter(({ started_at, completed_at }) => completed_at && +completed_at > +since && +completed_at - +started_at > 1_000);
    expect(together.some((one, i) => together.slice(i + 1).some((next) => next.started_at < one.completed_at!)), 'two checks at work together').toBe(true);
    await query(`update ${JOB} set status = 'done', done_on = current_date`);
    await query(`update ${PLAN} set active = false`);
  }, 400_000);

  it('EX-06-53 Twenty press Make Job Now, while the check runs', async () => {
    for (let round = 0; round < 5; round++) {
      const plan = await room.plan({ machine: 'LIFT', name: `Pressed ${round}`, every: [30, 'days'], first_due_on: day(5), steps: ['A', 'B'] });
      const [, ...pressed] = await Promise.all([
        room.call('maintenanceManager', 'PATCH', `/data/${PLAN}/${plan.id}`, { first_due_on: day() }), // the check may make it now
        ...technicians.map((by) => press(by, plan.id)),
      ]);
      const jobs = (await room.rows(JOB)).filter((job) => job.plan === plan.id);
      expect(jobs, `round ${round}`).toHaveLength(1);
      const made = pressed.filter(({ ok }) => ok);
      expect(made.length).toBeLessThanOrEqual(1);
      expect(outcomes(pressed)).toEqual({ ...(made.length ? { ok: 1 } : {}), PLAN_HAS_JOB: 20 - made.length });
      for (const { ok, message } of pressed) if (!ok) expect(message).toContain(jobs[0].job_number);
      expect((await room.stepsOf(JOB, jobs[0].id)).map(({ what }) => what)).toEqual(['A', 'B']);
    }
  }, 180_000);

  it('EX-06-55 A machine is made inactive while a job is made of it', async () => {
    const plan = await room.plan({ machine: 'SAW', name: 'Later', every: [90, 'days'], first_due_on: day(60) });
    const machine = room.idOf('SAW');
    const rest = (active: boolean) => room.call('maintenanceManager', 'PATCH', `/data/erp_equipment/${machine}`, { active });
    for (let round = 0; round < 20; round++) {
      const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
      const make = () => (round % 2 ? press(technicians[0], plan.id) : technicians[0].call('POST', `/data/${JOB}`, { equipment: machine, subject: 'It squeaks' }));
      const [rests, made] = await Promise.all([pause((round % 5) * 8).then(() => rest(false)), pause((round % 4) * 8).then(make)]);
      const unfinished = await count(`${JOB} where equipment = '${machine}' and status in ('open', 'in_progress')`);
      const [{ active }] = await query<{ active: boolean }>(`select active from erp_equipment where id = '${machine}'`);
      expect({ rests: rests.ok, made: made.ok, active, unfinished }, `round ${round}: ${rests.message} ${made.message}`)
        .toEqual(made.ok ? { rests: false, made: true, active: true, unfinished: 1 } : { rests: true, made: false, active: false, unfinished: 0 });
      await query(`update ${JOB} set status = 'cancelled' where equipment = '${machine}'`);
      if (!active) expect(await rest(true)).toMatchObject({ ok: true });
    }
  });

  it('a plan is deleted or made inactive while its job is made', async () => {
    for (let round = 0; round < 40; round++) {
      const plan = await room.plan({ machine: 'VAN', name: `Goes ${round}`, first_due_on: day(60) });
      const goes = round % 2 ? (['DELETE'] as const) : (['PATCH', { active: false }] as const);
      const [gone, made] = await allAtOnce([technicians[0], technicians[1]], (by, i) =>
        (i ? press(by, plan.id) : room.call('maintenanceManager', goes[0], `/data/${PLAN}/${plan.id}`, goes[1])));
      const [there] = (await room.rows(PLAN)).filter(({ id }) => id === plan.id);
      const jobs = (await room.rows(JOB)).filter((job) => job.plan === plan.id);
      const what = `round ${round}: ${gone.message} ${made.message}`;
      expect(jobs, what).toHaveLength(made.ok ? 1 : 0);
      if (goes[0] === 'DELETE') expect([Boolean(there), gone.ok], what).toEqual([made.ok, !made.ok]);
      else expect([gone.ok, there.active], what).toEqual([true, false]); // a job that was made before stays
      if (!made.ok) expect([404, 409], what).toContain(made.status);
    }
  }, 180_000);
});
