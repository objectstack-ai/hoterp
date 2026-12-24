import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { standing } from '../equipment/standstills/bench';
import { runWorkshop, type Workshop } from '../equipment/workshop';
import type { User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';

const MINUTE = 60_000;

/** One machine and several people at once. What cards 3 and 4 write is stood in for: test/equipment/standstills/objectstack.config.ts. Its check runs every two seconds. */
describe('Standstills that several people begin and end at once', () => {
  const open = async () => {
    const workshop = await runWorkshop('test/equipment/standstills/objectstack.config.ts');
    return { ...workshop, ...standing(workshop as unknown as Workshop) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let people: User[];
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';
    room = await open();
    people = await room.app.users(20, 'erp_technician');
  });
  afterAll(() => room?.close());

  const goingOn = async () => (await room.standstills()).filter(({ to }) => to === null);
  const jobsSay = async (machine: string) =>
    (await room.rows('erp_maintenance_job', { equipment: room.idOf(machine) })).filter(({ status }) => status !== 'done').map(({ machine_stands_still }) => machine_stands_still);
  const clear = async () => {
    for (const { id } of await room.standstills()) expect(await room.call('maintenanceManager', 'DELETE', `/data/erp_equipment_standstill/${id}`)).toMatchObject({ ok: true });
  };

  it('EX-06-36 Twenty reports at once', async () => {
    for (let round = 1; round <= 2; round++) {
      const since = Date.now() - 5 * MINUTE;
      expect(outcomes(await allAtOnce(people, (by) => room.report('SAW', { since }, by)))).toEqual({ ok: 20 });
      expect(await goingOn()).toHaveLength(1);
      expect(await jobsSay('SAW')).toEqual(Array(20 * round).fill(true));
      await clear();
    }
  });

  it('twenty press Stands Still, and then Runs Again: one does it, and the others are told', async () => {
    for (let round = 0; round < 3; round++) {
      expect(outcomes(await allAtOnce(people, (by) => room.standsStill('VAN', { since: new Date(Date.now() - 5 * MINUTE).toISOString() }, by)))).toEqual({ ok: 1, STANDS_STILL_ALREADY: 19 });
      expect(await goingOn()).toHaveLength(1);
      expect(outcomes(await allAtOnce(people, (by) => room.runsAgain('VAN', {}, by)))).toEqual({ ok: 1, RUNS_ALREADY: 19 });
      expect(await room.standingSince('VAN')).toBeNull();
      await clear();
    }
  });

  it('twenty managers enter the same past standstill, and one is saved', async () => {
    const managers = await room.app.users(20, 'erp_maintenance_manager');
    const from = Date.now() - 300 * MINUTE;
    const answers = await allAtOnce(managers, (by, i) => room.enter('LIFT', from + i * MINUTE, from + (60 + i) * MINUTE, {}, by));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(1);
    for (const { ok, message } of answers) if (!ok) expect(message).toMatch(/^Forklift \(LIFT\) already stood still from .* Two standstills cannot overlap\.$/);
    await clear();
  });

  it('nothing deadlocks between reports, Start, Finish, Runs Again, a job that is edited and the hourly check', async () => {
    for (let round = 0; round < 5; round++) {
      const jobs: string[] = [];
      for (let i = 0; i < 10; i++) jobs.push((await room.job({ machine: 'LIFT' })).id);
      const pause = () => new Promise((done) => setTimeout(done, Math.random() * 60));
      const answers = await allAtOnce(people, async (by, i) => {
        await pause();
        if (i < 5) return room.report('LIFT', { since: Date.now() - 5 * MINUTE }, by);
        if (i < 10) return room.finish(jobs[i - 5], { runs_again: true }, by);
        if (i < 13) return room.press('erp_maintenance_job', 'erp_start_maintenance', jobs[i - 5], by, { stands_still: true });
        if (i < 17) return by.call('PATCH', `/data/erp_maintenance_job/${jobs[i - 8]}`, { details: 'Seen' });
        return room.runsAgain('LIFT', {}, by);
      });
      // A report since five minutes ago overlaps one that somebody has ended meanwhile, and Runs Again finds a machine that runs. ⛔ Nothing else is refused.
      const { ok, STANDSTILL_OVERLAPS: _, RUNS_ALREADY: __, ...others } = outcomes(answers);
      expect(others, JSON.stringify(answers.filter((answer) => !answer.ok).map(({ status, code, message }) => [status, code, message]))).toEqual({});
      expect(ok).toBeGreaterThanOrEqual(12);
      const [all, open] = [(await room.standstills()).filter(({ equipment }) => equipment === 'LIFT'), await goingOn()];
      expect(open.length).toBeLessThanOrEqual(1);
      expect(all.slice(1).every(({ from }, i) => all[i].to !== null && all[i].to! <= from)).toBe(true);
      expect(await room.standingSince('LIFT')).toBe(open[0]?.from ?? null);
      expect(new Set(await jobsSay('LIFT'))).toEqual(new Set([open.length === 1]));
      await clear();
    }
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  }, 180_000);

  it('the check writes the hours of what goes on, and never those of one that ended', async () => {
    const now = Date.now();
    expect(await room.standsStill('SAW', { since: new Date(now - 90 * MINUTE).toISOString() })).toMatchObject({ ok: true });
    await expect.poll(async () => (await goingOn())[0].hours, { timeout: 20_000 }).toBeCloseTo(1.5, 1);
    expect(await room.runsAgain('SAW', { since: new Date(now - 30 * MINUTE).toISOString() })).toMatchObject({ ok: true });
    await new Promise((done) => setTimeout(done, 5_000));
    expect((await room.standstills()).map(({ hours }) => hours)).toEqual([1]);
  });
});
