import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { allowed, JOB } from '../equipment/jobs/bench';
import { PLAN, READING, readingMeters } from '../equipment/meters/bench';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

const MACHINE = 'erp_equipment';
/** 200 machines that have run 5,000 km, each with a plan by run that is next due at so many. */
const fleet = async ({ app, people }: Awaited<ReturnType<typeof runWorkshop>>, due: number) => {
  const query = (sql: string) => app.database.query(sql);
  await query(`insert into ${MACHINE} (id, organization_id, code, name, responsible, active, meter_unit, last_reading) select 'fleet-' || n, (select organization_id from ${MACHINE} limit 1), 'FLEET-' || n, 'Fleet ' || n, '${people.Dana}', true, 'KMT', 1 from generate_series(1, 200) n`);
  await query(`insert into ${READING} (id, organization_id, equipment, read_on, value, run, carried_over, new_meter, entry, meter_unit) select 'reading-' || id, organization_id, id, current_date, 5000, 5000, 0, false, 1, 'KMT' from ${MACHINE} where id like 'fleet-%'`);
  await query(`update ${MACHINE} set meter_value = 5000, meter_run = 5000, meter_read_on = current_date, meter_needed = true where id like 'fleet-%'`);
  await query(`insert into ${PLAN} (id, organization_id, equipment, name, counted_from, every_run, first_due_run, next_due_run, meter_unit, days_before, run_before, active) select 'plan-' || id, organization_id, id, 'Oil', 'when_done', 1000, ${due}, ${due}, 'KMT', 0, 0, true from ${MACHINE} where id like 'fleet-%'`);
};
const two = (value: unknown) => (value == null ? null : Number(value));

// The app as a customer runs it on three servers, except that its maintenance check comes every three seconds (test/low/objectstack.config.ts).
// Every run of a job begins with half a second of loading on this version of the platform (objectstack#45471), so the checks alone keep a CI machine busy, and the
// tests take two to three times as long there as here.
describe('Meters that several people read at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let meters: ReturnType<typeof readingMeters>;
  let people: User[];
  beforeAll(async () => {
    room = await runWorkshop('test/low/objectstack.config.ts');
    meters = readingMeters(room);
    people = await room.app.users(20, 'erp_technician');
    await room.app.startAnother();
    await room.app.startAnother();
  }, 300_000);
  afterAll(() => room?.close());

  const query = <Row extends Record<string, unknown>>(sql: string) => room.app.database.query<Row>(sql);
  const runs = () => query<{ status: string; error: string | null; started_at: Date; completed_at: Date | null; milliseconds: number }>(
    `select status, error, started_at, completed_at, extract(epoch from completed_at - started_at) * 1000 as milliseconds from sys_job_run where job_name = 'erp_check_maintenance' order by started_at`,
  );
  /** Waits for six checks that start after now to end: each server has at most one at work, so what is due now is then made. */
  const checked = async () => {
    const now = new Date();
    await vi.waitFor(async () => {
      expect((await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at).length).toBeGreaterThanOrEqual(6);
    }, { timeout: 100_000, interval: 300 });
    expect((await runs()).filter(({ status }) => status !== 'success' && status !== 'running')).toEqual([]);
  };
  /** A machine of its own for each test, with a meter. */
  const machine = async (code: string, meter_unit = 'KMT') => {
    await room.create('maintenanceManager', MACHINE, { code, name: `Machine ${code}`, responsible: room.people.Dana, meter_unit });
    return (await query<{ id: string }>(`select id from ${MACHINE} where code = '${code}'`))[0].id;
  };
  const read = (by: User, equipment: string, value: number, read_on?: string) => by.action(MACHINE, 'erp_enter_maintenance_reading', { value, ...(read_on ? { read_on } : {}) }, equipment);
  const planned = async (equipment: string, name: string, values: Record<string, unknown>) =>
    allowed(await room.call('maintenanceManager', 'POST', `/data/${PLAN}`, { equipment, name, ...values })).record.id as string;
  const jobsOf = async (plan: string) =>
    (await query<{ id: string; status: string; due_run: string; end_run: string | null }>(`select id, status, due_run, end_run from ${JOB} where plan = '${plan}' order by plan_job_number`));
  const nextRun = async (plan: string) => two((await query<{ next_due_run: string }>(`select next_due_run from ${PLAN} where id = '${plan}'`))[0].next_due_run);
  /** What rule 152 says of all readings of a machine, and that the machine shows the newest. Answers them in order. */
  const inOrder = async (equipment: string) => {
    const rows = await query<{ entry: number; value: string; run: string; carried_over: string; new_meter: boolean; read_on: string }>(
      `select entry, value, run, carried_over, new_meter, read_on::text from ${READING} where equipment = '${equipment}' order by read_on, entry`);
    const readings = rows.map(({ entry, value, run, carried_over, new_meter, read_on }) => ({ entry: Number(entry), value: Number(value), run: Number(run), carried_over: Number(carried_over), new_meter, read_on }));
    expect(new Set(readings.map(({ entry }) => entry)).size).toBe(readings.length);
    for (const [i, one] of readings.entries()) {
      expect(one.run).toBeCloseTo(one.value + one.carried_over, 2);
      if (i) expect(one.run, `reading ${i}`).toBeGreaterThanOrEqual(readings[i - 1].run);
    }
    const [shown] = await query<{ meter_value: string; meter_run: string }>(`select meter_value, meter_run from ${MACHINE} where id = '${equipment}'`);
    expect([two(shown.meter_value), two(shown.meter_run)]).toEqual([readings.at(-1)?.value ?? null, readings.at(-1)?.run ?? null]);
    return readings;
  };

  it('twenty readings at once are one after the other, and each knows the one before', async () => {
    for (let round = 0; round < 5; round++) {
      const equipment = await machine(`MANY-${round}`);
      const answers = await allAtOnce(people, (by, i) => read(by, equipment, 10_000 + i));
      const saved = await inOrder(equipment);
      const { ok = 0, ...others } = outcomes(answers);
      expect(saved, `round ${round}`).toHaveLength(ok);
      expect(saved.at(-1)!.value).toBe(10_000 + 19); // nothing is above it, so it is always saved
      expect(others).toEqual(ok < 20 ? { READING_TOO_LOW: 20 - ok } : {});
    }
  }, 120_000); // a hundred readings that wait for each other: up to a minute on CI

  it('a reading beside the check, on three servers, leaves one job and the right next due', async () => {
    const equipment = await machine('CHECKED');
    allowed(await read(people[0], equipment, 9_000, day(-1)));
    const plan = await planned(equipment, 'Oil', { every_run: 1_000 });
    expect(await nextRun(plan)).toBe(10_000);
    let due = 10_000;
    for (let round = 1; round <= 6; round++) {
      // The readings go over what the plan is due at, some now and some while the checks run.
      await Promise.all(people.map(async (by, i) => {
        await new Promise((done) => setTimeout(done, i * 300));
        return read(by, equipment, due - 10 + i);
      }));
      await vi.waitFor(async () => expect(await jobsOf(plan)).toHaveLength(round), { timeout: 30_000, interval: 200 });
      const job = (await jobsOf(plan)).at(-1)!;
      expect({ ...job, due_run: Number(job.due_run) }).toMatchObject({ status: 'open', due_run: due });
      // Finished while others go on reading and one presses Make Job Now.
      const [finished] = await Promise.all([
        people[0].action(JOB, 'erp_finish_maintenance', { reading: due + 100 }, job.id),
        ...people.slice(1, 10).map((by, i) => read(by, equipment, due + 95 + i)),
      ]);
      const [last] = (await jobsOf(plan)).slice(-1);
      if (finished.ok) {
        expect(last).toMatchObject({ status: 'done' });
        expect(Number(last.end_run)).toBe(due + 100);
      } else {
        expect(finished.code).toBe('READING_TOO_LOW'); // somebody has read more meanwhile
        allowed(await people[0].action(JOB, 'erp_finish_maintenance', { reading: due + 110 }, job.id));
      }
      await inOrder(equipment);
      due = Number((await jobsOf(plan)).at(-1)!.end_run) + 1_000;
      expect(await nextRun(plan)).toBe(due);
    }
    await checked();
    expect((await jobsOf(plan)).map(({ status }) => status)).toEqual(Array(6).fill('done'));
  }, 240_000);

  it('a corrected reading beside new ones, and beside the check that makes the next job', async () => {
    for (let round = 0; round < 6; round++) {
      const equipment = await machine(`WRONG-${round}`);
      allowed(await read(people[0], equipment, 10_000, day(-20)));
      const plan = await planned(equipment, 'Oil', { every_run: 1_000, first_due_run: 10_500 });
      allowed(await people[0].action(PLAN, 'erp_make_maintenance_job_now', {}, plan));
      const [job] = await jobsOf(plan);
      allowed(await people[0].action(JOB, 'erp_finish_maintenance', { reading: 10_900, done_on: day(-5) }, job.id));
      expect(await nextRun(plan)).toBe(11_900);
      allowed(await read(people[0], equipment, 11_890, day(-1)));
      // 11,900 is reached by one of the readings, so a check makes the job at 11,900 before the correction or at 11,400 after it.
      const [corrected] = await Promise.all([
        meters.correct(job.id, 10_400),
        ...people.map(async (by, i) => {
          await new Promise((done) => setTimeout(done, i * 40 * round));
          return read(by, equipment, 11_895 + i);
        }),
        people[1].action(PLAN, 'erp_make_maintenance_job_now', {}, plan),
      ]);
      if (!corrected.ok) {
        expect(corrected.code, `round ${round}`).toBe('DOCUMENT_BUSY');
        allowed(await meters.correct(job.id, 10_400));
      }
      expect(await nextRun(plan)).toBe(11_400);
      const jobs = await jobsOf(plan);
      expect(jobs.map(({ status, due_run }) => [status, Number(due_run)]), `round ${round}`).toEqual([['done', 10_500], ['open', 11_400]]);
      expect(Number(jobs[0].end_run)).toBe(10_400);
      await inOrder(equipment);
    }
  }, 240_000);

  it('a meter is replaced, and the replacement is taken back, while others read', async () => {
    for (let round = 0; round < 10; round++) {
      const equipment = await machine(`NEW-${round}`);
      allowed(await read(people[0], equipment, 500, day(-1)));
      const manager = (action: string, params: Record<string, unknown>) => room.press(MACHINE, action, equipment, 'maintenanceManager', params);
      const [replaced] = await Promise.all([manager('erp_replace_maintenance_meter', { last_value: 510, first_value: 0 }), ...people.slice(0, 10).map((by, i) => read(by, equipment, i % 2 ? 505 : 3))]);
      const readings = await inOrder(equipment);
      const at = readings.findIndex(({ new_meter }) => new_meter);
      expect([replaced.ok, at > 0], `round ${round}: ${replaced.message}`).toEqual([true, true]);
      expect([readings[at - 1], readings[at]]).toMatchObject([{ value: 510, run: 510 }, { value: 0, run: 510, entry: readings[at - 1].entry + 1 }]);

      const [{ id }] = await query<{ id: string }>(`select id from ${READING} where equipment = '${equipment}' and new_meter`);
      const [back] = await Promise.all([room.call('maintenanceManager', 'DELETE', `/data/${READING}/${id}`), ...people.slice(0, 5).map((by, i) => read(by, equipment, 511 + i))]);
      const left = await inOrder(equipment);
      expect(left.some(({ new_meter }) => new_meter), `round ${round}: ${back.message}`).toBe(!back.ok);
      expect(left.filter(({ value }) => value === 510)).toHaveLength(back.ok ? 0 : 1);
    }
  }, 240_000);

  it('two people copy a plan to the same machines, chosen the other way round', async () => {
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
  }, 120_000);

  it('200 plans by run get their jobs within a minute, and a check with nothing new takes seconds', async () => {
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
    expect(Math.max(...quiet)).toBeLessThan(5_000);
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
    expect(times.sort((a, b) => a - b)[5]).toBeLessThan(1_000);
    expect(await room.app.database.query(`select id from ${PLAN} where next_due_run = 6100 and id like 'plan-fleet-%'`)).toHaveLength(10);
  }, 120_000);
});
