import { expect, vi } from 'vitest';
import type { User } from '../../kit/app';
import { allowed, JOB } from '../jobs/bench';
import { runWorkshop } from '../workshop';
import { PLAN, READING, readingMeters } from './bench';

export const MACHINE = 'erp_equipment';
/** 200 machines that have run 5,000 km, each with a plan by run that is next due at so many. */
export const fleet = async ({ app, people }: Awaited<ReturnType<typeof runWorkshop>>, due: number) => {
  const query = (sql: string) => app.database.query(sql);
  await query(`insert into ${MACHINE} (id, organization_id, code, name, responsible, active, meter_unit, last_reading) select 'fleet-' || n, (select organization_id from ${MACHINE} limit 1), 'FLEET-' || n, 'Fleet ' || n, '${people.Dana}', true, 'KMT', 1 from generate_series(1, 200) n`);
  await query(`insert into ${READING} (id, organization_id, equipment, read_on, value, run, carried_over, new_meter, entry, meter_unit) select 'reading-' || id, organization_id, id, current_date, 5000, 5000, 0, false, 1, 'KMT' from ${MACHINE} where id like 'fleet-%'`);
  await query(`update ${MACHINE} set meter_value = 5000, meter_run = 5000, meter_read_on = current_date, meter_needed = true where id like 'fleet-%'`);
  await query(`insert into ${PLAN} (id, organization_id, equipment, name, counted_from, every_run, first_due_run, next_due_run, meter_unit, days_before, run_before, active) select 'plan-' || id, organization_id, id, 'Oil', 'when_done', 1000, ${due}, ${due}, 'KMT', 0, 0, true from ${MACHINE} where id like 'fleet-%'`);
};
const two = (value: unknown) => (value == null ? null : Number(value));

/**
 * The app as a customer runs it on three servers, except that its maintenance check comes every three seconds (test/low/objectstack.config.ts).
 * Every run of a job begins with half a second of loading on this version of the platform (objectstack#45471), so the checks alone keep a CI machine busy, and the
 * tests take two to three times as long there as here.
 */
export const onThreeServers = async () => {
  const room = await runWorkshop('test/low/objectstack.config.ts');
  const meters = readingMeters(room);
  const people = await room.app.users(20, 'erp_technician');
  await room.app.startAnother();
  await room.app.startAnother();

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
  return { room, meters, people, query, runs, checked, machine, read, planned, jobsOf, nextRun, inOrder };
};
