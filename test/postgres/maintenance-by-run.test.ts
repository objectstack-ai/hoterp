import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { allowed, JOB } from '../equipment/jobs/bench';
import { PLAN } from '../equipment/meters/bench';
import { fleet, MACHINE, onThreeServers } from '../equipment/meters/three-servers';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';

describe('Plans by run for many machines at once', () => {
  let at: Awaited<ReturnType<typeof onThreeServers>>;
  beforeAll(async () => {
    at = await onThreeServers();
  }, 300_000);
  afterAll(() => at?.room.close());

  it('two people copy a plan to the same machines, chosen the other way round', async () => {
    const { room, people, query, machine, read, planned } = at;
    const machines: string[] = [];
    for (let i = 0; i < 12; i++) {
      machines.push(await machine(`COPY-${i}`));
      allowed(await read(people[0], machines[i], 100 * (i + 1)));
    }
    const [first, ...others] = machines;
    const plan = await planned(first, 'Tyres', { every_run: 5_000 });
    const copy = (chosen: string[]) => room.press(PLAN, 'erp_copy_maintenance_plan', plan, 'maintenanceManager', { machines: chosen });
    const answers = await Promise.all([copy(others), copy([...others].reverse()), ...people.map((by, i) => read(by, machines[i % 12], 100 * (i % 12 + 1)))]);
    expect(answers.slice(0, 2).map(({ ok }) => ok)).toEqual([true, true]);
    const plans = await query<{ equipment: string; next_due_run: string }>(`select equipment, next_due_run from ${PLAN} where name = 'Tyres'`);
    expect(plans.map(({ equipment, next_due_run }) => [machines.indexOf(equipment), Number(next_due_run)]).sort((a, b) => a[0] - b[0])).toEqual(machines.map((_, i) => [i, 100 * (i + 1) + 5_000]));
  });

  it.each([[20, 20, 3], [100, 20, 3], [40, 100, 50]])('a plan goes to %i machines at once, with %i steps and %i parts', async (machines, steps, parts) => {
    const { room, query, planned } = at;
    const about = `COPY-${machines}-${steps}`;
    await query(`insert into ${MACHINE} (id, organization_id, code, name, responsible, active, last_reading) select '${about}-' || n, (select organization_id from ${MACHINE} limit 1), '${about}-' || n, 'Copy ' || n, '${room.people.Dana}', true, 0 from generate_series(0, ${machines + 1}) n`);
    const plan = await planned(`${about}-0`, about, { every: 1, every_unit: 'years', first_due_on: day(90) });
    const lines = (object: string, count: number, columns: string, values: string) => query(
      `insert into ${object} (id, organization_id, maintenance_plan, position, ${columns}) select '${about}-${columns[0]}' || n, organization_id, id, n, ${values} from ${PLAN}, generate_series(0, ${count - 1}) n where id = '${plan}'`);
    await lines(`${PLAN}_step`, steps, 'what', `'Look at it'`);
    await lines(`${PLAN}_part`, parts, 'item, quantity, unit', `'${room.idOf('BELT')}', 1, 'H87'`);
    const copy = (count: number) => room.press(PLAN, 'erp_copy_maintenance_plan', plan, 'maintenanceManager', { machines: Array.from({ length: count }, (_, i) => `${about}-${i + 1}`), first_due_on: day(90) });
    // 40 machines are the most for the longest plan.
    if (steps === 100) expect(await copy(machines + 1)).toMatchObject({ ok: false, status: 400, code: 'TOO_MANY_MACHINES', message: expect.stringContaining('at most 40 machines') });
    const from = performance.now();
    const answer = await copy(machines);
    console.log(`milliseconds of a copy to ${machines} machines with ${steps} steps and ${parts} parts: ${Math.round(performance.now() - from)}`);
    expect(answer, answer.message).toMatchObject({ ok: true });
    for (const [object, count] of [[PLAN, machines], [`${PLAN}_step`, machines * steps], [`${PLAN}_part`, machines * parts]] as const) {
      const on = object === PLAN ? 'l.id' : 'l.maintenance_plan';
      expect(await query(`select count(*)::int as count from ${object} l join ${PLAN} p on p.id = ${on} where p.name = '${about}' and p.id <> '${plan}'`)).toEqual([{ count }]);
    }
  });

  it('200 plans by run get their jobs within a minute, and a check with nothing new takes seconds', async () => {
    const { room, query, runs, checked } = at;
    await fleet(room, 4_000);
    const since = new Date();
    const made = async () => Number((await query<{ count: string }>(`select count(*) from ${JOB} where plan like 'plan-fleet-%' and overdue`))[0].count);
    await vi.waitFor(async () => {
      expect((await runs()).map(({ error }) => error).filter(Boolean).join('; ').slice(0, 900)).toBe('');
      expect(await made()).toBe(200);
    }, { timeout: 60_000, interval: 200 });
    await checked();
    const quiet = (await runs()).filter(({ started_at }) => started_at > since).slice(-4).filter(({ milliseconds }) => milliseconds != null).map(({ milliseconds }) => Number(milliseconds));
    console.log('milliseconds of a check with 200 plans by run and nothing new', JSON.stringify(quiet.map(Math.round)));
    expect(Math.max(...quiet)).toBeLessThan(onThisMachine(5_000));
  }, 200_000);
});

// Above, three servers check all the time, and one check takes seconds. Here the check keeps its hour, as in a company.
describe('A job by run is finished', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  beforeAll(async () => {
    room = await runWorkshop();
  }, 300_000);
  afterAll(() => room?.close());

  it('with a reading within a second', async () => {
    await fleet(room, 6_000); // not due yet, or the check of the hour could make the job first
    const [technician] = await room.app.users(1, 'erp_technician');
    const times: number[] = [];
    for (let n = 1; n <= 10; n++) {
      allowed(await technician.action(PLAN, 'erp_make_maintenance_job_now', {}, `plan-fleet-${n}`));
      const [job] = await room.app.database.query<{ id: string }>(`select id from ${JOB} where plan = 'plan-fleet-${n}'`);
      const from = Date.now();
      allowed(await technician.action(JOB, 'erp_finish_maintenance', { reading: 5_100 }, job.id));
      times.push(Date.now() - from);
    }
    console.log('milliseconds of Finish with a reading', JSON.stringify(times));
    expect(times.sort((a, b) => a - b)[5]).toBeLessThan(onThisMachine(1_000));
    expect(await room.app.database.query(`select id from ${PLAN} where next_due_run = 6100 and id like 'plan-fleet-%'`)).toHaveLength(10);
  });
});
