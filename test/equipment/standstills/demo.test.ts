import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../../kit/boot';
import { standstills } from '../../../src/data/maintenance/standstills';
import config from '../../../objectstack.config';

// The standstills a development server starts with. `bootStack` creates no demo staff.
const staff = { object: 'sys_user', externalId: 'email', records: config.demoStaff!.map(({ name, email }) => ({ name, email })) };
const RECORDS = standstills.flatMap(({ records }) => records);
/** The machines come with card 3. Until it has landed, the test brings its own. */
const machines = config.data!.some(({ object }) => object === 'erp_equipment') ? [] : [{
  object: 'erp_equipment', externalId: 'code',
  records: [...new Set(RECORDS.map(({ equipment }) => equipment))].map((code) => ({ code, name: code, responsible: config.demoStaff![0].name })),
}];

let folder: string;
let stack: VerifyStack;
const start = async () => {
  stack = await bootStack({ ...config, data: [staff, ...machines, ...config.data!] } as typeof config, { databaseFile: join(folder, 'demo.db') });
};
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'hoterp-standstills-'));
  await start();
});
afterAll(async () => {
  await stack?.stop();
  await rm(folder, { recursive: true, force: true });
});

it('the past ones have their hours, and one machine stands still', async () => {
  const code = new Map((await stack.rows('erp_equipment')).map((machine) => [machine.id, machine]));
  const all = (await stack.rows('erp_equipment_standstill')).map((row) => ({ ...row, machine: code.get(row.equipment)!.code }) as Record<string, any>);
  expect(all).toHaveLength(RECORDS.length);
  // From 9:20 to 13:45, and from 14:10 to 10:40 the next morning.
  expect(all.find(({ id }) => id === 'maple_lane_saw_belt')).toMatchObject({ machine: 'SAW-1', hours: 4.42 });
  expect(all.find(({ id }) => id === 'maple_lane_edge_glue')).toMatchObject({ machine: 'EDGE-1', hours: 20.5 });
  const [press, ...others] = all.filter(({ ended_at }) => ended_at == null);
  expect([press.machine, others]).toEqual(['PRESS-1', []]);
  const standing = [...code.values()].filter(({ standing_still_since }) => standing_still_since != null);
  expect(standing.map(({ code, standing_still_since }) => [code, Date.parse(standing_still_since)])).toEqual([['PRESS-1', Date.parse(press.started_at)]]);
});

it('one that began with a job names it: a job of the same machine that was reported or planned for that day', async () => {
  const jobs = new Map((await stack.rows('erp_maintenance_job')).map((job) => [job.id, job as Record<string, any>]));
  const all = (await stack.rows('erp_equipment_standstill')) as Record<string, any>[];
  const dayOf = (moment: unknown) => new Date(moment as string).toISOString().slice(0, 10);
  for (const { id, equipment, started_at, maintenance_job } of all.filter(({ maintenance_job }) => maintenance_job)) {
    const job = jobs.get(maintenance_job)!;
    expect([id, job.equipment, dayOf(job.reported_at ?? job.planned_for)]).toEqual([id, equipment, dayOf(started_at)]);
  }
  // Every breakdown has a repair. The oil of the compressor and the filter bags were changed without a job, and a power cut has none.
  const without = all.filter(({ maintenance_job }) => !maintenance_job).map(({ id }) => id).sort();
  expect(without).toEqual(['maple_lane_compressor_oil', 'maple_lane_dust_bags', 'maple_lane_power_cut']);
});

it('starting the server again adds nothing, also when the press runs again', async () => {
  const engine = stack.kernel.getService<any>('objectql');
  const [{ id }] = await stack.rows('erp_equipment_standstill', { ended_at: null });
  await engine.update('erp_equipment_standstill', { id, ended_at: new Date().toISOString() }, { context: { isSystem: true } });
  await stack.stop();
  await start();
  const all = await stack.rows('erp_equipment_standstill');
  expect([all.length, all.filter(({ ended_at }) => ended_at == null)]).toEqual([RECORDS.length, []]);
});
