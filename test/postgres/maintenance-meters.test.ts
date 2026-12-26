import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { allowed, JOB } from '../equipment/jobs/bench';
import { PLAN, READING } from '../equipment/meters/bench';
import { MACHINE, onThreeServers } from '../equipment/meters/three-servers';
import { day } from '../fixtures/stock-company';
import { allAtOnce, outcomes } from '../kit/concurrency';

describe('Meters that several people read at once', () => {
  let at: Awaited<ReturnType<typeof onThreeServers>>;
  beforeAll(async () => {
    at = await onThreeServers();
  }, 300_000);
  afterAll(() => at?.room.close());

  it('twenty readings at once are one after the other, and each knows the one before', async () => {
    const { people, machine, read, inOrder } = at;
    for (let round = 0; round < 5; round++) {
      const equipment = await machine(`MANY-${round}`);
      const answers = await allAtOnce(people, (by, i) => read(by, equipment, 10_000 + i));
      const saved = await inOrder(equipment);
      const { ok = 0, ...others } = outcomes(answers);
      expect(saved, `round ${round}`).toHaveLength(ok);
      expect(saved.at(-1)!.value).toBe(10_000 + 19); // nothing is above it, so it is always saved
      expect(others).toEqual(ok < 20 ? { READING_TOO_LOW: 20 - ok } : {});
    }
  });

  it('a reading beside the check, on three servers, leaves one job and the right next due', async () => {
    const { people, checked, machine, read, planned, jobsOf, nextRun, inOrder } = at;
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
    const { meters, people, machine, read, planned, jobsOf, nextRun, inOrder } = at;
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

  it('EX-06-96 ten people who replace a meter at once with the same numbers replace it once', async () => {
    const { room, machine, read, people, inOrder } = at;
    const managers = await room.app.users(10, 'erp_maintenance_manager');
    for (let round = 0; round < 5; round++) {
      const equipment = await machine(`ONCE-${round}`);
      allowed(await read(people[0], equipment, 100, day(-5)));
      const answers = await allAtOnce(managers, (by) => by.action(MACHINE, 'erp_replace_maintenance_meter', { last_value: 300, first_value: 0 }, equipment));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, METER_REPLACED_ALREADY: 9 });
      expect((await inOrder(equipment)).map(({ value, run }) => [value, run])).toEqual([[100, 100], [300, 300], [0, 300]]);
    }
  });

  it('a meter is replaced, and the replacement is taken back, while others read', async () => {
    const { room, people, query, checked, machine, read, inOrder } = at;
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
    // No check of the maintenance failed on any server, in this test or in the ones before.
    await checked();
  }, 240_000);
});
