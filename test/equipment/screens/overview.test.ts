import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MaintenanceHome } from '../../../src/dashboards/maintenance-home.dashboard';
import { MaintenanceByMachine, MaintenanceCostByMachine } from '../../../src/reports/maintenance-by-machine.report';
import { PartsBroughtBackByJob, PartsTakenByJob } from '../../../src/reports/parts-by-job.report';
import { day as T, PERMISSION_SETS, type Role } from '../../fixtures/stock-company';
import { allowed, openJobs, type Jobs } from '../jobs/bench';

const TILES = MaintenanceHome.widgets.map(({ id }) => id);
const NOTHING = { machines_standing_still: 0, open_repairs: 0, overdue_jobs: 0, meters_not_read: 0 };

/** The Equipment Overview and the reports of docs/stages/06-equipment/design.md, *Screens*, asked for as their pages ask. That a click lists what was counted: test/browser/equipment-screens.spec.ts. */
describe('What the overview and the reports of equipment count', () => {
  let room: Jobs;
  beforeAll(async () => {
    room = await openJobs();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const query = (by: Role, datasetName: string, dimensions: string[], measures: string[], runtimeFilter: unknown, timeDimensions?: unknown) =>
    room.call(by, 'POST', '/analytics/dataset/query', { datasetName, selection: { dimensions, measures, runtimeFilter, timeDimensions } });
  /** The number on a tile, or 403 when it is refused. */
  const tile = async (id: string, by: Role) => {
    const { dataset, values, filter } = MaintenanceHome.widgets.find((widget) => widget.id === id) as any;
    const answer = await query(by, dataset, [], values, filter);
    return answer.ok ? Number(answer.data.rows[0]?.[values[0]] ?? 0) : answer.status;
  };
  const counted = async (by: Role = 'technician') => Object.fromEntries(await Promise.all(TILES.map(async (id) => [id, await tile(id, by)])));
  /** The rows of a report as it shows them, by name, or 403. With both days of a period it asks as the page does once they are entered: a filter is something else. */
  const report = async ({ dataset, rows, values, runtimeFilter, dateRange }: any, by: Role, ...period: string[]) => {
    const answer = await query(by, dataset, rows, values, runtimeFilter, period.length ? [{ dimension: dateRange.dimension, dateRange: period }] : undefined);
    return answer.ok ? answer.data.rows.map((row: any) => [...rows, ...values].map((field) => (values.includes(field) ? Number(row[field]) : row[field]))).sort() : answer.status;
  };

  it('a machine stands still from the button until it runs again', async () => {
    expect(await counted()).toEqual(NOTHING);
    const button = (name: string, machine: string, params = {}) => room.press('erp_equipment', name, room.idOf(machine), 'technician', params);
    for (const machine of ['SAW', 'VAN']) allowed(await button('erp_maintenance_stands_still', machine, { cause: 'other' }));
    expect(await counted()).toEqual({ ...NOTHING, machines_standing_still: 2 });
    allowed(await button('erp_maintenance_runs_again', 'SAW'));
    expect(await counted()).toEqual({ ...NOTHING, machines_standing_still: 1 });
  });

  it('a repair is open until it is done or cancelled, and maintenance is no repair', async () => {
    const jobs: string[] = [];
    for (let n = 0; n < 3; n++) jobs.push((await room.job({ machine: 'LIFT' })).id);
    await room.job({ machine: 'LIFT', kind: 'maintenance' });
    expect(await counted()).toEqual({ ...NOTHING, open_repairs: 3 });
    allowed(await room.start(jobs[0]));
    expect(await counted()).toEqual({ ...NOTHING, open_repairs: 3 });
    allowed(await room.finish(jobs[0], { work_done: 'Oiled' }));
    allowed(await room.cancel(jobs[1]));
    expect(await counted()).toEqual({ ...NOTHING, open_repairs: 1 });
  });

  it('a job is overdue from the day after it is due, whatever its kind, until it is done', async () => {
    const [late] = [await room.job({ machine: 'LIFT', kind: 'maintenance', due_on: T(-1) }), await room.job({ machine: 'SAW', due_on: T(-1) })];
    for (const due_on of [T(), T(1), null]) await room.job({ machine: 'LIFT', kind: 'maintenance', due_on });
    await room.check();
    expect(await counted()).toEqual({ ...NOTHING, open_repairs: 1, overdue_jobs: 2 });
    allowed(await room.finish(late.id, { work_done: 'Oiled' }));
    expect(await counted()).toEqual({ ...NOTHING, open_repairs: 1, overdue_jobs: 1 });
  });

  it('a meter is not read when nobody has read it for 30 days or ever, and an active plan of an active machine goes by it', async () => {
    const machine = async (code: string, days: number | null, plan: Record<string, unknown> = {}) => {
      const { id } = await room.create('maintenanceManager', 'erp_equipment', { code, name: code, responsible: room.people.Dana, meter_unit: 'HUR' });
      if (days !== null) allowed(await room.press('erp_equipment', 'erp_enter_maintenance_reading', id, 'technician', { value: 10, read_on: T(-days) }));
      return { id, plan: (await room.create('maintenanceManager', 'erp_maintenance_plan', { equipment: id, name: 'Grease', every_run: 100, first_due_run: 200, ...plan })).id };
    };
    await machine('READ-29', 29);
    await machine('RESTS', 40, { active: false });
    await machine('BY-TIME', 40, { every_run: null, first_due_run: null, every: 1, every_unit: 'years', first_due_on: T(300) });
    expect(await counted()).toEqual(NOTHING);
    const [read, never] = [await machine('READ-30', 30), await machine('NEVER', null)];
    expect(await counted()).toEqual({ ...NOTHING, meters_not_read: 2 });
    allowed(await room.press('erp_equipment', 'erp_enter_maintenance_reading', read.id, 'employee', { value: 11 }));
    expect(await counted()).toEqual({ ...NOTHING, meters_not_read: 1 });
    allowed(await room.change('erp_equipment', never.id, { active: false }));
    expect(await counted()).toEqual(NOTHING);
    allowed(await room.change('erp_equipment', never.id, { active: true }));
    allowed(await room.change('erp_maintenance_plan', never.plan, { active: false }));
    expect(await counted()).toEqual(NOTHING);
  });

  it('every employee may see the four numbers, and no tile asks for more', async () => {
    await room.job({ machine: 'LIFT' });
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) expect([role, await counted(role)]).toEqual([role, { ...NOTHING, open_repairs: 1 }]);
  });

  it('done jobs by machine with their hours, and the cost of outside work apart, for who sees it', async () => {
    const [lift, saw] = ['Forklift', 'Panel Saw'];
    const finished = async (machine: 'LIFT' | 'SAW', hours_worked: number, done_on: string, cost?: number, kind = 'repair') => {
      const { id } = await room.job({ machine, kind });
      allowed(await room.finish(id, { work_done: 'Oiled', hours_worked, done_on }));
      if (cost !== undefined) allowed(await room.enterCost(id, cost));
      return id;
    };
    await finished('LIFT', 1.5, T(-1), 120);
    await finished('LIFT', 2, T(-40), 80.5);
    await finished('LIFT', 0.25, T(-1), undefined, 'maintenance');
    await finished('SAW', 3, T(-1));
    // The firm had come, and then the job was cancelled: rule 168 lets the manager enter what it charged.
    const { id: cancelled } = await room.job({ machine: 'SAW' });
    allowed(await room.cancel(cancelled));
    allowed(await room.enterCost(cancelled, 60));

    const done = [[lift, 'Maintenance', 1, 0.25], [lift, 'Repair', 2, 3.5], [saw, 'Repair', 1, 3]].sort();
    for (const role of ['employee', 'technician', 'maintenanceManager'] as const) expect([role, await report(MaintenanceByMachine, role)]).toEqual([role, done]);
    expect(await report(MaintenanceByMachine, 'employee', T(-7), T())).toEqual([[lift, 'Maintenance', 1, 0.25], [lift, 'Repair', 1, 1.5], [saw, 'Repair', 1, 3]].sort());

    expect(await report(MaintenanceCostByMachine, 'maintenanceManager')).toEqual([[lift, 'Repair', 2, 200.5], [saw, 'Repair', 1, 60]].sort());
    expect(await report(MaintenanceCostByMachine, 'maintenanceManager', T(-7), T())).toEqual([[lift, 'Repair', 1, 120]]);
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) if (role !== 'maintenanceManager') expect([role, await report(MaintenanceCostByMachine, role)]).toEqual([role, 403]);
  });

  it('parts taken and brought back for each job, for who may read stock movements', async () => {
    const [first, second] = [await room.job({ machine: 'LIFT' }), await room.job({ machine: 'SAW' })];
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 20 }, { item: 'BELT', quantity: 20 }]);
    const forJob = (job: { id: string }, machine: string) => ({ maintenance_job: job.id, equipment: room.idOf(machine) });
    const own_use = (quantity: number, item: string, others: object) => room.issue('MAIN', [{ item, quantity }], { reason: 'own_use', ...others });
    await own_use(3, 'FILTER', forJob(first, 'LIFT'));
    await own_use(2, 'FILTER', forJob(first, 'LIFT'));
    await own_use(1, 'BELT', forJob(second, 'SAW'));
    // Without a job it is in the reports by machine alone.
    await own_use(4, 'BELT', { equipment: room.idOf('LIFT') });
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 1 }], { reason: 'brought_back', ...forJob(first, 'LIFT') });
    await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'BELT', quantity: 9 }], ...forJob(second, 'SAW') });

    const [taken, brought_back] = [[[first.job_number, 'Forklift', 'Filter', 'FILTER', 'piece', 5], [second.job_number, 'Panel Saw', 'Belt', 'BELT', 'piece', 1]], [[first.job_number, 'Forklift', 'Filter', 'FILTER', 'piece', 1]]];
    const reads: Role[] = ['clerk', 'manager', 'technician', 'maintenanceManager', 'inspector', 'qualityManager', 'accounts', 'accountsManager'];
    for (const role of Object.keys(PERMISSION_SETS) as Role[]) {
      expect([role, await report(PartsTakenByJob, role)]).toEqual([role, reads.includes(role) ? taken : 403]);
      expect([role, await report(PartsBroughtBackByJob, role)]).toEqual([role, reads.includes(role) ? brought_back : 403]);
      expect([role, await report(PartsTakenByJob, role, T(), T())]).toEqual([role, reads.includes(role) ? taken : 403]);
    }
  });

  it('parts for each job in a period, by the day of the movement, and only of movements that count', async () => {
    const job = await room.job({ machine: 'LIFT' });
    const forJob = { maintenance_job: job.id, equipment: room.idOf('LIFT') };
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 100 }, { item: 'BELT', quantity: 100 }], { date: T(-60) });
    const own_use = (quantity: number, date: string) => room.issue('MAIN', [{ item: 'FILTER', quantity }, { item: 'BELT', quantity }], { reason: 'own_use', date, ...forJob });
    for (const [quantity, ago] of [[1, -40], [2, -8], [4, -7], [8, -1], [16, 0]]) await own_use(quantity, T(ago));
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 1 }], { reason: 'brought_back', date: T(-7), ...forJob });
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 2 }], { reason: 'brought_back', date: T(), ...forJob });
    // Neither the reversed movement nor its reversal counts.
    const { id: wrong } = await own_use(32, T(-3));
    allowed(await room.press('erp_stock_movement', 'erp_reverse_movement', wrong, 'manager', { movement_date: T(-2) }));

    // Posting writes the date on lines for a machine alone, and nobody else does.
    const { data: draft } = await room.call('clerk', 'POST', '/data/erp_stock_movement', { movement_type: 'issue', reason: 'own_use', from_warehouse: room.idOf('MAIN'), movement_date: T(-7), ...forJob });
    await room.call('clerk', 'POST', '/data/erp_stock_movement_line', { stock_movement: draft.id, item: room.idOf('BELT'), quantity: 5, machine_date: T(-7) });
    const plain = await room.issue('MAIN', [{ item: 'BELT', quantity: 1 }]);
    for (const stock_movement of [draft.id, plain.id]) {
      const lines = await room.rows('erp_stock_movement_line', { stock_movement });
      expect(lines.map(({ machine_date }) => machine_date ?? null)).toEqual([null]);
    }

    const row = (item: string, code: string, quantity: number) => [job.job_number, 'Forklift', item, code, 'piece', quantity];
    const taken = (quantity: number) => [row('Belt', 'BELT', quantity), row('Filter', 'FILTER', quantity)];
    for (const [from, to, quantity] of [[-7, -1, 12], [-8, -8, 2], [-39, 0, 30], [-60, 0, 31]] as const)
      expect([from, to, await report(PartsTakenByJob, 'technician', T(from), T(to))]).toEqual([from, to, taken(quantity)]);
    expect(await report(PartsTakenByJob, 'technician', T(-6), T(-2))).toEqual([]);
    expect(await report(PartsBroughtBackByJob, 'technician', T(-7), T(-1))).toEqual([row('Filter', 'FILTER', 1)]);
    expect(await report(PartsBroughtBackByJob, 'technician', T(-7), T())).toEqual([row('Filter', 'FILTER', 3)]);
    expect(await report(PartsBroughtBackByJob, 'employee', T(-7), T())).toBe(403);
  });
});
