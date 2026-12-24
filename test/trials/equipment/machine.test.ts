import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runWorkshop } from '../../equipment/workshop';
import { day } from '../../fixtures/stock-company';
import type { User } from '../../kit/app';
import { outcomes } from '../../kit/concurrency';

// What several people do to one machine at once: the order in which rows are taken, and a machine that is deleted meanwhile. What came out is in
// docs/stages/06-equipment/trials.md.
describe('one machine, several people at once', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let technicians: User[];
  let employees: User[];
  beforeAll(async () => {
    room = await runWorkshop('test/trials/equipment/objectstack.config.ts');
    [technicians, employees] = [await room.app.users(4, 'erp_technician'), await room.app.users(4)];
  });
  afterAll(() => room?.close());

  const settled = () => new Promise((done) => setTimeout(done, 1_500));

  it('jobs are finished while faults are reported with a standstill', async () => {
    const all: { ok: boolean; status: number; code?: string; message?: string }[] = [];
    const slowest: number[] = [];
    for (let round = 0; round < 20; round++) {
      await room.app.database.query(`update erp_equipment set standing_still_since = null where id = '${room.idOf('LIFT')}'; delete from erp_equipment_standstill where equipment = '${room.idOf('LIFT')}'`);
      const jobs = [];
      for (let i = 0; i < 4; i++) {
        const plan = await room.plan({ machine: 'LIFT', name: `Service ${round}.${i}`, first_due_on: day(40) });
        const made = await room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', plan.id, 'technician');
        jobs.push(made.data.id as string);
      }
      const start = Date.now();
      const pause = () => new Promise((done) => setTimeout(done, Math.random() * 60));
      const answers = await Promise.all([
        ...jobs.map(async (job, i) => (await pause(), room.press('erp_maintenance_job', 'erp_finish_maintenance', job, technicians[i], { work_done: 'Oiled' }))),
        ...employees.map(async (by) => (await pause(), room.press('erp_equipment', 'erp_report_maintenance_fault', room.idOf('LIFT'), by, { what: 'It drops', stands_still: true }))),
      ]);
      slowest.push(Date.now() - start);
      all.push(...answers);
    }
    const refused = all.filter(({ ok }) => !ok);
    console.log('finish against report:', JSON.stringify(outcomes(all as any)), `slowest round ${Math.max(...slowest)} ms`, JSON.stringify(refused.slice(0, 3).map(({ status, code, message }) => [status, code, message])));
    expect(refused).toEqual([]);
  });

  it('a machine is deleted while something is made of it', async () => {
    const { database } = room.app;
    const others: Record<string, (id: string, n: number) => Promise<{ ok: boolean; status: number; code?: string; message?: string }>> = {
      report: (id) => room.press('erp_equipment', 'erp_report_maintenance_fault', id, employees[0], { what: 'It drops', stands_still: true }),
      stands_still: (id) => room.press('erp_equipment', 'erp_maintenance_stands_still', id, technicians[0], { cause: 'other' }),
      plan: (id) => room.call('maintenanceManager', 'POST', '/data/erp_maintenance_plan', { equipment: id, name: 'Service', every: 1, every_unit: 'months', first_due_on: day(40) }),
      job: (id) => room.call(technicians[1], 'POST', '/data/erp_maintenance_job', { equipment: id, subject: 'It squeaks' }),
      movement: (id) => room.call('clerk', 'POST', '/data/erp_stock_movement', { movement_type: 'issue', reason: 'own_use', from_warehouse: room.idOf('MAIN'), equipment: id }),
    };
    const left: Record<string, number> = {};
    for (const [what, make] of Object.entries(others)) {
      const count: Record<string, number> = {};
      for (let round = 0; round < 12; round++) {
        const { id } = await room.create('maintenanceManager', 'erp_equipment', { code: `${what}-${round}`, name: 'Press', responsible: room.people.Dana });
        const after = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
        // One of them begins earlier, by 0 to 100 ms, in half of the rounds the one and in half the other.
        const [made, deleted] = await Promise.all([
          after(round % 2 ? round * 9 : 0).then(() => make(id, round)),
          after(round % 2 ? 0 : round * 9).then(() => room.call('maintenanceManager', 'DELETE', `/data/erp_equipment/${id}`)),
        ]);
        const told = ({ ok, status, code }: typeof made) => (ok ? 'ok' : `${status} ${code}`);
        const outcome = `made ${told(made)}, deleted ${told(deleted)}`;
        if (!count[outcome]) console.log(`${what}: ${outcome}: ${made.message ?? ''} | ${deleted.message ?? ''}`);
        count[outcome] = (count[outcome] ?? 0) + 1;
      }
      console.log(`${what}:`, JSON.stringify(count));
    }
    for (const table of ['erp_maintenance_job', 'erp_maintenance_plan', 'erp_equipment_standstill', 'erp_stock_movement']) {
      const [row] = await database.query<{ n: string }>(`select count(*) as n from ${table} t where equipment is not null and not exists (select 1 from erp_equipment e where e.id = t.equipment)`);
      left[table] = Number(row.n);
    }
    console.log('left with a machine that is gone:', JSON.stringify(left));
    expect(left).toMatchObject({ erp_maintenance_job: 0, erp_maintenance_plan: 0, erp_equipment_standstill: 0 });
  });

  it('a plan is full: one more, one instead of another, and a file longer than the room', async () => {
    const plan = await room.plan({ machine: 'SAW', name: 'Full', first_due_on: day(40) });
    const load = async (rows: string[]) => {
      const csv = `Plan,What to Do or Check\n${rows.map((what) => `${plan.id},${what}\n`).join('')}`;
      const { data } = await room.call('maintenanceManager', 'POST', '/data/erp_maintenance_plan_step/import', { format: 'csv', csv, mappingName: 'erp_maintenance_plan_step_spreadsheet' });
      const refused = data.results.filter((row: any) => !row.ok).map((row: any) => `${row.row}: ${row.error}`);
      return { created: data.created, refused };
    };
    const steps = (count: number, called: string) => Array.from({ length: count }, (_, n) => `${called} ${n + 1}`);
    const start = Date.now();
    const loaded = await load(steps(101, 'Step'));
    console.log(`a file of 101 steps, by the plan's id: ${loaded.created} saved in ${Date.now() - start} ms, refused`, loaded.refused);
    const there = await room.stepsOf('erp_maintenance_plan', plan.id);
    expect([there.length, loaded.refused.length]).toEqual([100, 1]);
    const add = (what: string) => room.call('maintenanceManager', 'POST', '/data/erp_maintenance_plan_step', { maintenance_plan: plan.id, what });
    const more = await add('One more');
    console.log(`one more: ${more.status} ${more.code} ${more.message}`);
    expect(more).toMatchObject({ status: 409, message: expect.stringContaining('already has 100 steps') });
    expect(await room.call('maintenanceManager', 'DELETE', `/data/erp_maintenance_plan_step/${there[36].id}`)).toMatchObject({ ok: true });
    expect(await add('Instead of 37')).toMatchObject({ ok: true });
    const now = await room.stepsOf('erp_maintenance_plan', plan.id);
    expect([now.length, now[99].what]).toEqual([100, 'Instead of 37']);
    for (const { id } of now.slice(0, 2)) await room.call('maintenanceManager', 'DELETE', `/data/erp_maintenance_plan_step/${id}`);
    const second = await load(steps(5, 'Late'));
    console.log('a file of 5 for a room of 2:', JSON.stringify(second));
    expect([second.created, second.refused.length, (await room.stepsOf('erp_maintenance_plan', plan.id)).length]).toEqual([2, 3, 100]);
  });

  it('a technician deletes a step that another one added, and the audit log keeps it', async () => {
    const job = await room.job({ machine: 'VAN' }, technicians[0]);
    const { id } = await room.create(technicians[0], 'erp_maintenance_job_step', { maintenance_job: job.id, what: 'Check the horn' });
    expect(await room.call(technicians[1], 'DELETE', `/data/erp_maintenance_job_step/${id}`)).toMatchObject({ ok: true });
    await settled();
    const kept = await room.app.database.query<Record<string, unknown>>(`select * from sys_audit_log where record_id = '${id}'`);
    console.log('audit log:', JSON.stringify(kept.map((row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value != null)))));
    expect(kept.some(({ action }) => action === 'delete')).toBe(true);
  });
});
