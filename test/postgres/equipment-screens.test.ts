import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { MaintenanceHome } from '../../src/dashboards/maintenance-home.dashboard';
import { MaintenanceByMachine, MaintenanceCostByMachine } from '../../src/reports/maintenance-by-machine.report';
import { PartsTakenByJob } from '../../src/reports/parts-by-job.report';
import { EquipmentViews } from '../../src/views/equipment.view';
import { MaintenanceJobViews } from '../../src/views/maintenance-job.view';
import { MaintenancePlanViews } from '../../src/views/maintenance-plan.view';
import { MAINTENANCE_BUTTONS } from '../equipment/who-may-press';
import { runWorkshop } from '../equipment/workshop';
import { day, type Role } from '../fixtures/stock-company';
import { loadMaintenance } from '../fixtures/volume';
import { askOverMcp } from '../reverse/reversing';

let room: Awaited<ReturnType<typeof runWorkshop>>;
beforeAll(async () => {
  room = await runWorkshop();
});
afterAll(() => room?.close());

describe('What an AI agent may do with machines and maintenance', () => {
  const ask = (by: Role, name: string, args: object = {}) => askOverMcp(room.app.origin, room.users[by], name, args);
  const OFFERED = ['erp_report_maintenance_fault', 'erp_start_maintenance', 'erp_finish_maintenance'];

  it('finds Report a Fault, Start and Finish, those its person may press, and no other button', async () => {
    for (const by of ['employee', 'clerk', 'technician', 'maintenanceManager'] as const) {
      const offered = await ask(by, 'list_actions');
      const works = ['technician', 'maintenanceManager'].includes(by);
      const found = MAINTENANCE_BUTTONS.filter((action) => offered.includes(`${action}\\"`));
      expect([by, found.sort()]).toEqual([by, (works ? [...OFFERED] : OFFERED.slice(0, 1)).sort()]);
    }
  });

  it('presses none of them in the place of a person', async () => {
    const { id: job } = await room.job({ machine: 'LIFT' });
    const run = (objectName: string, actionName: string, recordId: string, params = {}) => ask('technician', 'run_action', { objectName, actionName, recordId, params });
    for (const [object, action, record, params] of [
      ['erp_equipment', 'erp_report_maintenance_fault', room.idOf('SAW'), { what: 'It squeaks' }],
      ['erp_maintenance_job', 'erp_start_maintenance', job, {}],
      ['erp_maintenance_job', 'erp_finish_maintenance', job, { work_done: 'Oiled' }],
    ] as const) expect([action, await run(object, action, record, params)]).toEqual([action, expect.stringContaining('ACTION_CONFIRMATION_REQUIRED')]);
    // Another button, whose name it knows.
    expect(await run('erp_maintenance_job', 'erp_cancel_maintenance', job, { reason: 'Mine' })).toMatch(/isError|error/i);
    expect((await room.rows('erp_maintenance_job', {})).map(({ id, status }) => [id, status])).toEqual([[job, 'open']]);
  });

  it('reads the jobs of its person, without the cost of outside work that its person may not see', async () => {
    const { id: job } = await room.job({ machine: 'VAN', subject: 'New clutch' });
    expect(await room.press('erp_maintenance_job', 'erp_enter_maintenance_cost', job, 'maintenanceManager', { outside_cost: 7319.25 })).toMatchObject({ ok: true });
    const query = { objectName: 'erp_maintenance_job', where: { id: job } };
    expect(await ask('maintenanceManager', 'query_records', query)).toContain('7319.25');
    const seen = await ask('technician', 'query_records', query);
    expect(seen).toContain('New clutch');
    expect(seen).not.toContain('7319');
    // Nor by asking for it by name, or by its largest.
    expect(await ask('technician', 'query_records', { objectName: 'erp_maintenance_job', fields: ['id', 'outside_cost'], where: { outside_cost: { $gt: 7000 } } })).not.toContain(job);
    const largest = { objectName: 'erp_maintenance_job', aggregations: [{ function: 'max', field: 'outside_cost', alias: 'largest' }] };
    expect(await ask('maintenanceManager', 'aggregate_records', largest)).toContain('7319.25');
    expect(await ask('technician', 'aggregate_records', largest)).not.toContain('7319');
  });
});

// docs/stages/06-equipment/design.md, *Speed the stage is held to*.
describe('The screens with 2,000 machines, 5,000 plans and 100,000 jobs', () => {
  const LIMIT = 2_000;
  beforeAll(async () => {
    await loadMaintenance(room.app);
  });

  /** Answers what a person gets, and holds the time it took to the limit. */
  const inTime = async (by: Role, method: 'GET' | 'POST', path: string, body?: unknown) => {
    const start = performance.now();
    const answer = await room.call(by, method, path, body);
    const took = performance.now() - start;
    expect(answer).toMatchObject({ ok: true });
    expect(took).toBeLessThan(onThisMachine(LIMIT));
    return answer.data;
  };
  const VIEWS = { erp_equipment: EquipmentViews, erp_maintenance_job: MaintenanceJobViews, erp_maintenance_plan: MaintenancePlanViews } as Record<string, any>;
  /** Opens a list as the console does: its columns, its filter and its order, the names of what the lines point at, and how many there are. */
  const opened = (object: string, view: string, narrowed: unknown[] = [], top = '50') => {
    const { columns, filter = [], sort = [] } = view === 'list' ? VIEWS[object].list : VIEWS[object].listViews[view];
    const fields = columns.map(({ field }: { field: string }) => field);
    const parameters = new URLSearchParams({
      top, select: ['id', ...fields].join(), populate: fields.filter((field: string) => /^equipment|assigned_to|technician|responsible/.test(field)).join(),
      sort: sort.map(({ field, order }: any) => (order === 'desc' ? `-${field}` : field)).join(),
      filter: JSON.stringify([...filter.map(({ field, operator, value }: any) => [field, operator, value === '{current_user_id}' ? room.people.Dana : value]), ...narrowed]),
    });
    return inTime('maintenanceManager', 'GET', `/data/${object}?${parameters}`);
  };

  it.each([
    ['erp_equipment', 'list'], ['erp_equipment', 'standing_still'], ['erp_equipment', 'all'], ['erp_maintenance_plan', 'list'], ['erp_maintenance_plan', 'coming_up'],
    ['erp_maintenance_job', 'list'], ['erp_maintenance_job', 'mine'], ['erp_maintenance_job', 'unfinished'], ['erp_maintenance_job', 'repairs'], ['erp_maintenance_job', 'overdue'],
  ])('%s, %s opens within 2 seconds', async (object, view) => {
    const { records, total } = await opened(object, view);
    if (view === 'standing_still') return expect(records).toEqual([]);
    expect(records).toHaveLength(50);
    expect(total).toBeGreaterThanOrEqual(100);
  });

  it('covers every list of these', () => {
    expect(Object.values(VIEWS).map(({ listViews }) => Object.keys(listViews).length)).toEqual([2, 5, 1]);
  });

  it('my jobs are the most urgent first: machines that stand still, then overdue ones, then by the day they are planned for', async () => {
    const button = await room.press('erp_equipment', 'erp_report_maintenance_fault', 'volume-m9', 'employee', { what: 'It stopped', stands_still: true });
    expect(button).toMatchObject({ ok: true });
    const { records } = await opened('erp_maintenance_job', 'mine');
    const urgency = records.map((job: any) => [!job.machine_stands_still, !job.overdue, job.planned_for].map(String).join());
    expect(records[0].machine_stands_still).toBeTruthy();
    expect(urgency).toEqual([...urgency].sort());
  });

  it('the calendar of a month opens within 2 seconds', async () => {
    const { records } = await opened('erp_maintenance_job', 'calendar', [['planned_for', '>=', day(-15)], ['planned_for', '<=', day(15)]], '1000');
    expect(records.length).toBeGreaterThan(300);
  });

  it('the jobs of a machine open within 2 seconds', async () => {
    const { records } = await opened('erp_maintenance_job', 'unfinished', [['equipment', '=', 'volume-m1999']]);
    expect(records.length).toBeGreaterThan(0);
  });

  const query = ({ dataset, rows = [], values, filter, runtimeFilter }: any) => ({ datasetName: dataset, selection: { dimensions: rows, measures: values, runtimeFilter: filter ?? runtimeFilter } });
  it('the overview counts within 2 seconds', async () => {
    const answer = await inTime('technician', 'POST', '/analytics/dataset/query/batch', { queries: MaintenanceHome.widgets.map(query) });
    expect(JSON.stringify(answer)).not.toMatch(/error/i);
  });
  it.each([MaintenanceByMachine, MaintenanceCostByMachine, PartsTakenByJob])('the report $label opens within 2 seconds, and so does a month of it', async (report) => {
    await inTime('maintenanceManager', 'POST', '/analytics/dataset/query', query(report));
    const { datasetName, selection } = query(report);
    const timeDimensions = [{ dimension: report.dateRange!.dimension, dateRange: [day(-30), day()] }];
    await inTime('maintenanceManager', 'POST', '/analytics/dataset/query', { datasetName, selection: { ...selection, timeDimensions } });
  });
});
