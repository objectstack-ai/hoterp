import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runWorkshop } from '../equipment/workshop';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { onThisMachine } from '../kit/in-time';
import { INBOX } from '../kit/inbox';

// Rule 174 on three servers, with the maintenance check every three seconds (test/equipment/notices/objectstack.config.ts).
describe('Notices of maintenance, with several at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let technicians: User[];
  beforeAll(async () => {
    room = await runWorkshop('test/equipment/notices/objectstack.config.ts');
    technicians = await room.app.users(40, 'erp_technician');
    await room.app.startAnother();
    await room.app.startAnother();
  });
  afterAll(() => room?.close());

  type Run = { status: string; error: string | null; started_at: Date; completed_at: Date | null };
  const runs = () => room.app.database.query<Run>(`select status, error, started_at, completed_at from sys_job_run where job_name = 'erp_check_maintenance' order by started_at`);
  /** The longest that two checks were at work together after this moment, in milliseconds. */
  const together = async (since: Date) => {
    const times = (await runs()).map((run) => ({ from: Math.max(+run.started_at, +since), to: +(run.completed_at ?? new Date()) }));
    return Math.max(...times.flatMap(({ from, to }, i) => times.slice(i + 1).map((next) => Math.min(to, next.to) - Math.max(from, next.from))));
  };
  /**
   * Does a round until two checks were at work together in as many as asked for: without that a round shows nothing. They start by the clock of each server
   * and can just miss each other, so then it is done once more, four times at most. What a round expects holds in every one. It answers `together`.
   */
  const untilTogether = async (rounds: number, round: (count: number) => Promise<number>) => {
    const times: number[] = [];
    const met = () => times.filter((time) => time > 100).length;
    while (met() < rounds && times.length < rounds + 4) times.push(await round(times.length + 1));
    expect(met(), `milliseconds that two checks were at work together, in each round: ${times.join(', ')}`).toBe(rounds);
  };
  /** Waits for six checks that start after now to end: each server has at most one at work. */
  const checked = async () => {
    const now = new Date();
    await vi.waitFor(async () => {
      expect((await runs()).filter(({ started_at, completed_at }) => started_at > now && completed_at).length).toBeGreaterThanOrEqual(6);
    }, { timeout: 50_000, interval: 300 });
    expect((await runs()).filter(({ status }) => status !== 'success' && status !== 'running')).toEqual([]);
  };
  const told = (like: string) => room.app.database.query<{ title: string; user_id: string }>(`select title, user_id from ${INBOX} m where title like '${like}'`);
  /** Every notice is sent, and the platform has brought it to the inbox, which it does a moment later. */
  const allSent = () => vi.waitFor(async () => {
    expect(await room.rows('erp_maintenance_notice', { told: 'false' })).toEqual([]);
    expect(await room.app.database.query(`select id from sys_notification_delivery where status <> 'success'`)).toEqual([]);
  }, { timeout: 30_000, interval: 300 });
  const twice = (messages: { title: string; user_id: string }[]) => {
    const each = messages.map(({ title, user_id }) => `${title} ${user_id}`);
    return each.filter((one, i) => each.indexOf(one) !== i);
  };

  it('three checks at once tell each person once of 30 overdue jobs, and again when they are overdue anew', async () => {
    const { Priya, Dana } = room.people;
    const jobs = await Promise.all(Array.from({ length: 30 }, () => room.job({ machine: 'LIFT', assigned_to: Priya, due_on: day(1) })));
    // In one transaction, so that all three servers find all of them.
    const dueOn = async (due_on: string) => {
      const operations = jobs.map(({ id }) => ({ object: 'erp_maintenance_job', action: 'update', id, data: { due_on } }));
      expect(await room.call('maintenanceManager', 'POST', '/batch', { operations, atomic: true })).toMatchObject({ ok: true });
    };
    await checked();
    expect(await told('%is overdue')).toEqual([]);
    await untilTogether(2, async (rounds) => {
      const since = new Date();
      await dueOn(day(-3));
      await checked();
      const time = await together(since);
      await allSent();
      const messages = await told('%is overdue');
      expect(messages).toHaveLength(60 * rounds);
      for (const person of [Priya, Dana]) expect(messages.filter(({ user_id }) => user_id === person)).toHaveLength(30 * rounds);
      expect(twice(messages)).toHaveLength(60 * (rounds - 1));
      await dueOn(day(3));
      await checked();
      return time;
    });
    expect(await room.rows('erp_maintenance_job', { overdue: 'true' })).toEqual([]);
  }, 480_000);

  it('three who give one job to the same person at the same moment tell them once', async () => {
    const { Priya } = room.people;
    for (let round = 0; round < 10; round++) {
      const { id, job_number } = await room.job({ machine: 'LIFT' });
      expect(outcomes(await allAtOnce(technicians.slice(0, 3), (by) => by.call('PATCH', `/data/erp_maintenance_job/${id}`, { assigned_to: Priya })))).toEqual({ ok: 3 });
      await allSent();
      expect(await told(`%${job_number} is assigned to you`), `round ${round}`).toHaveLength(1);
    }
  });

  it('notices that a stopped server did not send are sent once more, by one of three', async () => {
    const { Priya } = room.people;
    const jobs = await Promise.all(Array.from({ length: 40 }, () => room.job({ machine: 'LIFT', assigned_to: Priya }, 'maintenanceManager')));
    await allSent();
    const messages = async () => (await told('%is assigned to you')).filter(({ title }) => jobs.some(({ job_number }) => title.includes(job_number)));
    expect(await messages()).toHaveLength(40);
    await untilTogether(1, async (rounds) => {
      const since = new Date();
      await room.app.database.query(`update erp_maintenance_notice set told = false, created_at = now() - interval '11 minutes' where maintenance_job in (${jobs.map(({ id }) => `'${id}'`)})`);
      await checked();
      const time = await together(since);
      await allSent();
      expect(await messages()).toHaveLength(40 * (rounds + 1));
      expect(new Set(twice(await messages())).size).toBe(40);
      return time;
    });
    expect((await room.rows('erp_maintenance_notice')).filter(({ key }) => key.endsWith('|lost'))).toEqual([]);
  }, 240_000);

  it('forty people who give out jobs at once do not wait for each other', async () => {
    const { Dana } = room.people;
    const jobs = await Promise.all(technicians.map(() => room.job({ machine: 'SAW' })));
    const took: number[] = [];
    const timed = async (work: Parameters<typeof allAtOnce>[1]) => {
      const start = performance.now();
      expect(outcomes(await allAtOnce(technicians, work))).toEqual({ ok: 40 });
      took.push(Math.round(performance.now() - start));
    };
    await timed((by, i) => by.call('PATCH', `/data/erp_maintenance_job/${jobs[i].id}`, { assigned_to: Dana }));
    await timed((by) => by.action('erp_equipment', 'erp_report_maintenance_fault', { what: 'It rattles' }, room.idOf('VAN')));
    console.log(`40 give out jobs, 40 report a fault: ${took.join(', ')} ms`);
    // A body that waits for something that does not come is stopped after 30 seconds.
    expect(Math.max(...took)).toBeLessThan(onThisMachine(20_000));
    await allSent();
    for (const machine of ['Panel Saw', 'Delivery Van']) {
      const messages = await told(`${machine}: %is assigned to you`);
      expect(messages.map(({ user_id }) => user_id)).toEqual(Array(40).fill(Dana));
      expect(twice(messages)).toEqual([]);
    }
  });
});
