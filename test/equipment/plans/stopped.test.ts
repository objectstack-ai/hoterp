import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import config from '../../fixtures/config';
import { JOB, refused } from '../jobs/bench';
import { openWorkshop } from '../workshop';

const LIMIT = 3_000;
/** Stands for a server that is too busy: with it a new job takes longer than the button may. */
const slowly = {
  name: 'test_job_takes_long',
  label: 'Takes long',
  object: JOB,
  events: ['afterInsert'],
  body: {
    language: 'js',
    // It asks the platform again and again, because a stop comes only while the server is free to look at the clock.
    source: `if (ctx.result.subject === 'Slow') for (const until = Date.now() + ${LIMIT + 1_000}; Date.now() < until; ) await ctx.api.object('erp_equipment').count({});`,
    capabilities: ['api.read'],
    timeoutMs: 10_000,
  },
};

describe('Make Job Now, stopped by the platform because it took too long', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  beforeAll(async () => {
    vi.stubEnv('OS_SANDBOX_WALL_CEILING_MS', String(LIMIT));
    const actions = config.actions!.map((action) => (action.name === 'erp_make_maintenance_job_now' ? { ...action, body: { ...(action.body as object), timeoutMs: LIMIT } } : action));
    // Each object holds its buttons too, and those would be used in place of these.
    const objects = config.objects!.map(({ actions: _, ...object }) => object);
    room = await openWorkshop({ ...config, objects, actions, hooks: [...config.hooks!, slowly] } as unknown as typeof config);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await room?.close();
  });

  it('leaves no job, so whoever reads the error can press again (rule 159)', async () => {
    const plan = await room.plan({ machine: 'LIFT', name: 'Slow', steps: ['Look at it'] });
    const press = () => room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', plan.id, 'technician');
    expect(await press()).toMatchObject({ ok: false, status: 500, message: expect.stringContaining('took too long') });
    expect(await room.rows(JOB, { plan: plan.id })).toEqual([]);

    expect(await room.call('maintenanceManager', 'PATCH', `/data/erp_maintenance_plan/${plan.id}`, { name: 'Quick' })).toMatchObject({ ok: true });
    expect(await press()).toMatchObject({ ok: true });
    expect(await room.rows(JOB, { plan: plan.id })).toHaveLength(1);
    expect(await press()).toEqual(refused('PLAN_HAS_JOB'));
  });
});
