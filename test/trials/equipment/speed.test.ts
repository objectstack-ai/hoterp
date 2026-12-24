import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadMaintenance } from '../../fixtures/volume';
import { runWorkshop } from '../../equipment/workshop';

// How long the maintenance check, Finish, Report a Fault and the lists take with 2,000 machines, 5,000 plans and 100,000 jobs, and whether three servers that
// check at once make each job once. The check is the real one. The targets are those of docs/stages/06-equipment/design.md.
describe('maintenance at 100,000 jobs', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let volume: Awaited<ReturnType<typeof loadMaintenance>>;
  beforeAll(async () => {
    room = await runWorkshop('test/trials/equipment/objectstack.config.ts');
    volume = await loadMaintenance(room.app);
  }, 400_000);
  afterAll(() => room?.close());

  const count = async (sql: string) => Number((await room.app.database.query<{ count: string }>(`select count(*) as count from ${sql}`))[0].count);
  const runs = () => room.app.database.query<{ status: string; error: string | null; started_at: Date; completed_at: Date | null }>(
    `select status, error, started_at, completed_at from sys_job_run where job_name = 'erp_check_maintenance' order by started_at`);
  /** Waits for so many checks that start after now, and answers how long each took. */
  const checks = async (many: number, what: string) => {
    const now = new Date();
    const ended = async () => (await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at);
    await vi.waitFor(async () => expect((await ended()).length).toBeGreaterThanOrEqual(many), { timeout: 160_000, interval: 300 });
    const times = (await ended()).map((run) => { expect(run.status, String(run.error)).toBe('success'); return +run.completed_at! - +run.started_at; });
    console.log(`${what}: ${times.join(', ')} ms`);
    return times;
  };
  const median = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
  const timed = async (what: string, target: number, rounds: number, work: (round: number) => Promise<{ ok: boolean; code?: string; message?: string }>) => {
    const times: number[] = [];
    for (let round = 0; round < rounds; round++) {
      const start = performance.now();
      const answer = await work(round);
      times.push(Math.round(performance.now() - start));
      expect(answer.ok, `${answer.code} ${answer.message}`).toBe(true);
    }
    console.log(`${what}: ${times.join(', ')} ms`);
    expect.soft(median(times), what).toBeLessThan(target);
  };

  it('a check that finds nothing new', async () => {
    await checks(1, 'the first check');
    const jobs = await count('erp_maintenance_job');
    expect(median(await checks(5, 'nothing new'))).toBeLessThan(5_000);
    expect(await count('erp_maintenance_job')).toBe(jobs);
  });

  it('Report a Fault, Finish and the lists', async () => {
    await timed('Report a Fault', 1_000, 5, (round) => room.press('erp_equipment', 'erp_report_maintenance_fault', `volume-m${round + 10}`, 'employee', { what: 'It smells', stands_still: true }));
    // Of a plan: the job is taken, the plan and the machine too, and the plan moves on.
    const [first] = await room.app.database.query<{ n: number }>(`select min(substr(id, 9)::int) as n from erp_maintenance_job where status = 'open' and plan is not null`);
    await room.app.database.query(`update erp_maintenance_job_step set result = 'ok' where maintenance_job in (select 'volume-j' || j from generate_series(${first.n}, ${first.n} + 4) j)`);
    await timed('Finish', 1_000, 5, (round) => room.press('erp_maintenance_job', 'erp_finish_maintenance', `volume-j${first.n + round}`, 'technician', { hours_worked: 1 }));

    const { Dana } = room.people;
    const list = (object: string, filter: object, sort: string) => () =>
      room.call('technician', 'GET', `/data/${object}?limit=50&count=true&sort=${encodeURIComponent(sort)}&filter=${encodeURIComponent(JSON.stringify(filter))}`);
    const unfinished = { status: { $in: ['open', 'in_progress'] } };
    const urgent = '-machine_stands_still,-overdue,planned_for';
    await timed('list: all jobs', 2_000, 5, list('erp_maintenance_job', {}, '-job_number'));
    await timed('list: my maintenance jobs', 2_000, 5, list('erp_maintenance_job', { ...unfinished, assigned_to: Dana }, urgent));
    await timed('list: overdue', 2_000, 5, list('erp_maintenance_job', { ...unfinished, overdue: true }, urgent));
    await timed('list: jobs of a machine', 2_000, 5, list('erp_maintenance_job', { equipment: 'volume-m7' }, '-job_number'));
    await timed('list: coming up', 2_000, 5, list('erp_maintenance_plan', { active: true }, 'next_due_on'));
    await timed('list: machines', 2_000, 5, list('erp_equipment', {}, 'code'));
    await timed('list: standstills', 2_000, 5, list('erp_equipment_standstill', {}, '-started_at'));
    const month = new Date().toISOString().slice(0, 7);
    await timed('calendar of a month', 2_000, 5, () => room.call('technician', 'GET', `/data/erp_maintenance_job?limit=1000&filter=${encodeURIComponent(JSON.stringify({ planned_for: { $gte: `${month}-01`, $lte: `${month}-28` }, status: { $ne: 'cancelled' } }))}`));
    await timed('report: standstills by month and machine', 2_000, 3, () =>
      room.call('technician', 'POST', '/analytics/dataset/query', { datasetName: 'erp_equipment_standstill', selection: { dimensions: ['month', 'equipment'], measures: ['hours', 'breakdowns', 'standstills'] } }));
  });

  it('200 plans that fall due, on one server and on three', async () => {
    const jobs = await count('erp_maintenance_job');
    for (const servers of [1, 3]) {
      if (servers === 3) {
        await room.app.startAnother();
        await room.app.startAnother();
        await room.app.database.query(`update erp_maintenance_job set status = 'done', done_on = current_date where id not like 'volume-%' and plan is not null`);
      }
      const before = await count('erp_maintenance_job');
      const start = new Date();
      await volume.fallDue(200);
      await checks(servers === 1 ? 2 : 6, `200 jobs, servers: ${servers}`);
      const made = `erp_maintenance_job where id not like 'volume-%' and plan is not null and created_at >= '${start.toISOString()}'`;
      const [{ took }] = await room.app.database.query<{ took: string }>(`select extract(epoch from max(created_at) - min(created_at)) as took from ${made}`);
      const lines = async (of: string) => count(`erp_maintenance_job_${of} where maintenance_job in (select id from ${made})`);
      const result = { made: (await count('erp_maintenance_job')) - before, plans: await count(`(select distinct plan from ${made}) p`), steps: await lines('step'), parts: await lines('part'),
        notices: await count(`erp_maintenance_notice where maintenance_job in (select id from ${made})`), seconds: Number(took) };
      console.log(JSON.stringify(result));
      expect(result).toMatchObject({ made: 200, plans: 200, steps: 1_600, parts: 400, notices: 200 });
      expect.soft(result.seconds).toBeLessThan(60);
    }
    expect(await count('erp_maintenance_job')).toBe(jobs + 400);
    const log = room.app.serverLog();
    console.log('unique key met:', (log.match(/duplicate key|UNIQUE/gi) ?? []).length, 'deadlocks:', (log.match(/deadlock/gi) ?? []).length);
  }, 400_000);
});
