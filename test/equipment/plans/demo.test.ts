import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../../kit/boot';
import config from '../../../objectstack.config';
import { masterData } from '../../../src/data/master-data';
import { maintenancePlans } from '../../../src/data/maintenance/plans';
import { day } from '../../fixtures/stock-company';

/** What a development server shows of machines and plans, and that its first check makes jobs of it. */
describe('The machines of Maple Lane Furniture', () => {
  let stack: VerifyStack;
  beforeAll(async () => {
    process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true';
    const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
    stack = await bootStack({ ...config, data: [staff, ...masterData, ...maintenancePlans] } as typeof config);
  });
  afterAll(() => stack?.stop());

  it('every machine, plan, step and part is there', async () => {
    for (const { object, records } of maintenancePlans.filter(({ object }) => /^erp_(equipment|maintenance|meter)/.test(object)))
      expect(await stack.rows(object), object).toHaveLength(records.length);
    expect(await stack.rows('erp_equipment')).toHaveLength(10);
    // The next step or part that somebody adds comes after them.
    for (const [lines, last] of [['step', 'last_step'], ['part', 'last_part']] as const) {
      const rows = await stack.rows(`erp_maintenance_plan_${lines}`);
      for (const { id, name, [last]: next } of await stack.rows('erp_maintenance_plan'))
        expect(rows.filter(({ maintenance_plan }) => maintenance_plan === id).map(({ position }) => position).sort(), name as string).toEqual(Array.from({ length: Number(next) }, (_, i) => i));
    }
  });

  it('three have meters that show their newest reading, and plans that go by them', async () => {
    const date = (value: unknown) => (value == null ? null : String(value).slice(0, 10));
    const machines = (await stack.rows('erp_equipment')).filter(({ meter_needed }) => meter_needed);
    expect(machines.map((machine) => [machine.code, machine.meter_unit, Number(machine.meter_run), date(machine.meter_read_on)]).sort()).toEqual([
      ['COMP-1', 'HUR', 5630, day(-41)], ['SAW-1', 'HUR', 8420, day(-8)], ['VAN-1', 'KMT', 37_020, day(-3)],
    ]);
    const plans = (await stack.rows('erp_maintenance_plan')).filter(({ every_run }) => every_run != null);
    expect(plans.map(({ name, next_due_run, next_due_on }) => [name, Number(next_due_run), date(next_due_on)]).sort()).toEqual([
      ['Check the Valves of the Compressor', 6000, null], ['Grease the Spindle of the Saw', 8500, null], ['Oil Change of the Van', 40_000, day(160)],
    ]);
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
