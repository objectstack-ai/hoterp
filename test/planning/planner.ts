import { expect } from 'vitest';
import config from '../fixtures/config';
import { UNITS } from '../fixtures/stock-company';
import { workshop } from '../making/workshop';
import { openStockroom } from '../movements/stockroom';
import { ONE_PIECE_EACH } from './one-piece-each';
import { workRun } from '../../src/planning/run/run';

const RESULTS = ['erp_plan', 'erp_planning_run', 'erp_suggestion', 'erp_plan_message', 'erp_plan_late_line', 'erp_plan_item'];
const JOB = config.jobs!.find(({ name }) => name === 'erp_work_planning_run')!;

/**
 * The workshop with *Calculate* and the job that works a run. Its plan is one piece of every item (one-piece-each.ts). `calculations` are others, by name: `work('name')` runs the job with that
 * one, for what seldom happens, such as an error. `before_writing` happens when a run has put itself on the plan and writes next. `whole` is the job as customers have it.
 */
export const openPlanner = async (calculations: Record<string, string | { calculate: string; before_writing: string }> = {}, { whole = false } = {}) => {
  process.env.OS_AUTOMATION_SCHEDULED_WORK_ENABLED = 'true'; // without it no job runs; the deployment files set it
  const jobOf = (name: string, calculate: string) => ({ ...JOB, name, body: { ...JOB.body, source: workRun({ calculate }) } }) as typeof JOB;
  const jobs = config.jobs!.map((job) => (job === JOB && !whole ? jobOf(JOB.name, ONE_PIECE_EACH) : job));
  const others = Object.entries(calculations).map(([name, one]) => {
    if (typeof one === 'string') return jobOf(`erp_work_${name}`, one);
    const job = jobOf(`erp_work_${name}`, one.calculate);
    return { ...job, body: { ...job.body!, source: job.body!.source.replace('await writePlan(', `${one.before_writing}\nawait writePlan(`) } } as typeof JOB;
  });
  const room = await openStockroom({ ...config, jobs: [...jobs, ...others] });
  const { kernel } = room.stack;
  const engine = kernel.getService<any>('objectql');
  const system = { context: { isSystem: true } };
  await room.stack.seed('erp_settings', [{ key: 'settings' }]);
  const [{ id: settings }] = await room.rows('erp_settings');

  const planner = {
    engine,
    /** Beneath the app, as nobody in it could: time that has passed, or what another server has done meanwhile. */
    write: (object: string, id: string, values: Record<string, unknown>) => engine.update(object, { id, ...values }, system),
    settings: (values: Record<string, unknown>) => room.call('masterData', 'PATCH', `/data/erp_settings/${settings}`, values),
    warehouse: (code: string, values: Record<string, unknown>) => room.call('masterData', 'PATCH', `/data/erp_warehouse/${room.idOf(code)}`, values),
    async newWarehouse(code: string, values: Record<string, unknown> = {}) {
      const [{ id: keeper }] = await room.rows('sys_user', { email: 'manager@example.com' });
      room.know(code, (await room.create('masterData', 'erp_warehouse', { code, name: `Warehouse ${code}`, keeper, ...values })).id);
    },
    /** PIN of the examples: bought, five days, by need, and what the example says. */
    async newItem(code: string, values: Record<string, unknown> = {}) {
      const { id } = await room.create('masterData', 'erp_item', { code, name: `Item ${code}`, base_unit: UNITS.piece, decimals: 0, planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5, ...values });
      room.know(code, id);
      return id as string;
    },
    calculate: (by: Parameters<typeof room.call>[0] = 'purchasing') => room.call(by, 'POST', '/actions/erp_suggestion/erp_calculate_plan', { params: {} }),
    /** What happens every minute. The job service keeps a failure to its log, so this looks there. */
    async work(calculation?: string) {
      const name = calculation ? `erp_work_${calculation}` : JOB.name;
      await kernel.getService<any>('job').trigger(name);
      const runs = await room.rows('sys_job_run', { job_name: name });
      expect(runs.filter(({ status }) => status !== 'success').map(({ error }) => error)).toEqual([]);
    },
    /** *Calculate* and the run to its end. */
    async plan() {
      expect(await planner.calculate()).toMatchObject({ ok: true });
      await planner.work();
      const last = await planner.lastRun();
      expect(last).toMatchObject({ status: 'done', slot: null });
      return last;
    },
    runs: async () => (await room.rows('erp_planning_run')).sort((a, b) => (a.run_number < b.run_number ? -1 : 1)),
    lastRun: async () => (await planner.runs()).at(-1)!,
    thePlan: async () => (await room.rows('erp_plan'))[0],
    /** Every open suggestion: `{ PIN: 'order 1 MAIN' }`. */
    async suggestions() {
      const open = (await room.rows('erp_suggestion')).filter(({ status }) => status === 'open').sort((a, b) => (a.item_code < b.item_code ? -1 : 1));
      return Object.fromEntries(open.map((row) => [row.item_code, `${row.kind} ${Number(row.quantity)} ${room.codeOf(row.warehouse)}`]));
    },
  };
  const { empty } = room;
  return {
    ...room,
    ...workshop(room),
    ...planner,
    /** Nothing is planned, and MAIN is the main warehouse. Items and warehouses that a test made stay, planned by level and with the main one. */
    async empty() {
      for (const object of ['erp_low_stock_notice', 'erp_reorder_level', ...RESULTS]) await engine.delete(object, { where: { id: { $ne: null } }, multi: true, ...system });
      await empty();
      await engine.update('erp_item', { planned_by: 'level' }, { where: { planned_by: 'need' }, multi: true, ...system });
      await engine.update('erp_settings', { main_warehouse: null }, { where: { id: { $ne: null } }, multi: true, ...system });
      for (const planned of ['with_another', 'by_itself', 'not_at_all'])
        await engine.update('erp_warehouse', { planned: 'with_main', planned_with: null }, { where: { planned }, multi: true, ...system });
      await planner.write('erp_settings', settings, { main_warehouse: room.idOf('MAIN') });
      await engine.insert('erp_plan', { key: 'plan' }, system);
    },
  };
};
export type Planner = Awaited<ReturnType<typeof openPlanner>>;
