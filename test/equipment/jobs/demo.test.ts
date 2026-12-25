import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../../kit/boot';
import config from '../../../objectstack.config';
import { maintenanceJobs } from '../../../src/data/maintenance/jobs';
import { addDays, addTime } from '../../oracle/calendar';
import { day } from '../../fixtures/stock-company';
import { dayOf } from './bench';

/** The jobs a development server starts with. `bootStack` creates no demo staff. */
describe('The maintenance jobs of Maple Lane Furniture', () => {
  const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
  let folder: string;
  let stack: VerifyStack;
  const start = async () => {
    stack = await bootStack({ ...config, data: [staff, ...config.data!] } as typeof config, { databaseFile: join(folder, 'demo.db') });
  };
  const jobs = async () => (await stack.rows('erp_maintenance_job')) as Record<string, any>[];
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'hoterp-jobs-'));
    await start();
  });
  afterAll(async () => {
    await stack?.stop();
    await rm(folder, { recursive: true, force: true });
  });

  it('are there in every state, and starting the server again adds nothing', async () => {
    const wanted = maintenanceJobs.find(({ object }) => object === 'erp_maintenance_job')!.records.length;
    const all = await jobs();
    expect(all).toHaveLength(wanted);
    const count = (field: string, value: unknown) => all.filter((job) => job[field] === value).length;
    expect(Math.min(...['open', 'in_progress', 'done', 'cancelled'].map((status) => count('status', status)))).toBeGreaterThan(1);
    expect([all.filter(({ overdue }) => overdue).map(({ subject }) => subject), count('waiting_for', 'parts')]).toEqual([['Weekly Cleaning of the Saw'], 2]);
    const steps = (await stack.rows('erp_maintenance_job_step')).length;
    await stack.stop();
    await start();
    expect([(await jobs()).length, (await stack.rows('erp_maintenance_job_step')).length]).toEqual([wanted, steps]);
  });

  it('are as the rules make them', async () => {
    const all = await jobs();
    const steps = (await stack.rows('erp_maintenance_job_step')) as Record<string, any>[];
    for (const { id, subject, kind, status, work_done, done_on, reported_at, found_by } of all) {
      const own = steps.filter(({ maintenance_job }) => maintenance_job === id);
      if (status !== 'done') continue;
      expect(own.filter(({ result, note }) => !result || (['put_right', 'not_ok'].includes(result) && !note)), subject).toEqual([]);
      if (kind === 'repair') expect(work_done, subject).toBeTruthy();
      if (reported_at && !found_by) expect(dayOf(done_on)! >= dayOf(reported_at)!, subject).toBe(true);
    }
    for (const { maintenance_job, repair } of steps.filter(({ result }) => result === 'not_ok')) expect(all.find(({ id }) => id === repair)).toMatchObject({ found_by: maintenance_job });
    // Every plan is next due when its last job says, and none has two that are not finished.
    for (const plan of (await stack.rows('erp_maintenance_plan')) as Record<string, any>[]) {
      const own = all.filter((job) => job.plan === plan.id).sort((a, b) => a.plan_job_number - b.plan_job_number);
      expect(own.filter(({ status }) => ['open', 'in_progress'].includes(status)).map(({ plan_job_number }) => plan_job_number), plan.name).toEqual(own.slice(-1).filter(({ status }) => ['open', 'in_progress'].includes(status)).map(() => own.length));
      const last = own.filter(({ status }) => status === 'done').at(-1);
      expect(dayOf(plan.last_done_on), plan.name).toBe(last ? dayOf(last.done_on) : null);
      if (last && plan.counted_from === 'when_done') expect(dayOf(plan.next_due_on), plan.name).toBe(addTime(dayOf(last.done_on)!, plan.every, plan.every_unit));
      if (!plan.every) continue; // by its meter alone: it has no day
      // The past jobs were made for this plan, so it is still due about when it says it is first due.
      expect(Math.abs(Date.parse(dayOf(plan.next_due_on)!) - Date.parse(dayOf(plan.first_due_on)!)) / 86_400_000, plan.name).toBeLessThanOrEqual(5);
    }
  });

  it('leave the first check one job to make', async () => {
    const before = new Set((await jobs()).map(({ id }) => id));
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';
    await stack.stop();
    await start();
    await stack.kernel.getService<any>('job').trigger('erp_check_maintenance');
    const all = await jobs();
    expect(all.filter(({ id }) => !before.has(id)).map(({ subject, due_on }) => [subject, dayOf(due_on)])).toEqual([['Drain the Condensate', day()]]);
    expect(all.filter(({ overdue }) => overdue).map(({ subject, due_on }) => [subject, dayOf(due_on)])).toEqual([['Weekly Cleaning of the Saw', addDays(day(), -1)]]);
  });
});
