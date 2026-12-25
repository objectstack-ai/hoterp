import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import config from '../../../objectstack.config';
import { masterData } from '../../../src/data/master-data';
import { maintenancePlans } from '../../../src/data/maintenance/plans';
import { day } from '../../fixtures/stock-company';
import { bootLoaded } from '../../kit/boot';

/** What a development server shows of machines and plans, and that its first check makes jobs of it. */
describe('The machines of Maple Lane Furniture', () => {
  let stack: VerifyStack;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    stack = await bootLoaded({ ...config, data: [staff, ...masterData, ...maintenancePlans] } as typeof config);
  });
  afterAll(() => stack?.stop());

  it('every machine, plan, step and part is there', async () => {
    for (const { object, records } of maintenancePlans.filter(({ object }) => /^erp_(equipment|maintenance)/.test(object)))
      expect(await stack.rows(object), object).toHaveLength(records.length);
    expect(await stack.rows('erp_equipment')).toHaveLength(10);
  });

  it('the first check makes the jobs that are due, each with the steps and parts of its plan', async () => {
    await stack.kernel.getService<any>('job').trigger('erp_check_maintenance');
    const [plans, jobs] = [await stack.rows('erp_maintenance_plan'), await stack.rows('erp_maintenance_job')];
    const date = (value: unknown) => String(value).slice(0, 10);
    for (const plan of plans) expect(date(plan.next_due_on), plan.name as string).toBe(date(plan.first_due_on));
    const dueNow = plans.filter(({ active, next_due_on, days_before }) => active && day(Number(days_before ?? 0)) >= date(next_due_on));
    expect(jobs.map(({ subject }) => subject).sort()).toEqual(dueNow.map(({ name }) => name).sort());
    expect(jobs.length).toBeGreaterThan(4);
    expect(jobs.filter(({ overdue }) => overdue).map(({ subject }) => subject)).toEqual(['Weekly Cleaning of the Saw']);

    const service = jobs.find(({ subject }) => subject === 'Compressor Service')!;
    const of = async (object: string) => (await stack.rows(object)).filter((line) => line.maintenance_job === service.id).length;
    expect([await of('erp_maintenance_job_step'), await of('erp_maintenance_job_part')]).toEqual([4, 3]);
  });
});
