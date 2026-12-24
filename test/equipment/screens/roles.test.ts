import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PartsTakenByMachine } from '../../../src/reports/parts-by-machine.report';
import { day as T, type Role } from '../../fixtures/stock-company';
import { allowed, JOB, openJobs, refused, type Jobs } from '../jobs/bench';

const PLAN = 'erp_maintenance_plan';
/** `administrator` holds the position of that name, `installer` administers the installation and holds nothing of ours. */
type Person = Role | 'administrator' | 'installer';

// The role table of docs/stages/06-equipment/design.md, *Who may do what*, through the REST interface, each person with the set of that name alone. Reading, saving and exporting each object:
// test/roles/matrix.test.ts. Each button by each role: test/equipment/buttons.test.ts.
describe('Who may do what with machines and maintenance', () => {
  let room: Jobs;
  beforeAll(async () => {
    room = await openJobs();
    const tokens = room.tokens as Record<Person, string>;
    tokens.installer = await room.stack.signIn();
    tokens.administrator = await room.stack.signUp('administrator@example.com');
    const [{ id }] = await room.stack.rows('sys_user', { email: 'administrator@example.com' });
    await room.stack.seed('sys_user_position', [{ user_id: id, position: 'erp_administrator' }]);
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const ask = (person: Person, method: string, path: string, body?: unknown) => room.call(person as Role, method, `/data/${path}`, body);
  const yes = { ok: true };
  const no = { ok: false, status: 403 };
  /** A repair that is assigned to the maintenance manager, and one that is done. */
  const repair = async () => (await room.job({ machine: 'SAW', assigned_to: room.people.Dana })).id;
  const done = async () => {
    const id = await repair();
    allowed(await room.finish(id, { work_done: 'Tightened' }));
    return id;
  };
  const planned = async () => room.makeNow((await room.plan({ machine: 'LIFT', name: `Service ${Math.random()}` })).id);
  const statusOf = async (job: string) => (await room.one(JOB, job)).status;

  // Not here: entering, deleting and correcting a reading and replacing a meter, which come with part 6E-2. Ask for Parts is tested with its own rule; here, who posts the draft of parts.
  it('EX-06-44 The role table: Employee', async () => {
    const pictures = { mine: await room.upload('employee', 'saw.png', 'image/png'), theirs: await room.upload('technician', 'van.png', 'image/png') };
    expect(await room.report('SAW', { picture: pictures.theirs })).toEqual(refused('PICTURE_NOT_FOUND'));
    expect(await room.report('SAW', { picture: 'no-such-file' })).toEqual(refused('PICTURE_NOT_FOUND'));
    expect(await room.rows(JOB)).toEqual([]);
    const { id: job } = allowed(await room.report('SAW', { picture: pictures.mine }));
    const { record } = allowed(await ask('employee', 'GET', `${JOB}/${job}`));
    expect(record).toMatchObject({ status: 'open', subject: 'It rattles' });
    expect(JSON.stringify(record.picture)).toContain(pictures.mine);
    expect(await room.start(job, {}, 'employee')).toMatchObject(no);
    expect(await ask('employee', 'POST', JOB, { equipment: room.idOf('SAW'), subject: 'Mine' })).toMatchObject(no);
    expect(await statusOf(job)).toBe('open');

    const { id: plan } = await room.plan({ machine: 'LIFT' });
    expect(await ask('employee', 'GET', `${PLAN}/${plan}`)).toMatchObject(yes);
    expect(await ask('employee', 'PATCH', `${PLAN}/${plan}`, { name: 'Mine' })).toMatchObject(no);

    for (const path of ['erp_stock_movement', 'erp_stock_movement_line']) expect(await ask('employee', 'GET', path), path).toMatchObject(no);
    const { dataset, rows, values } = PartsTakenByMachine as any;
    const parts = { datasetName: dataset, selection: { dimensions: rows, measures: values } };
    expect(await room.call('employee', 'POST', '/analytics/dataset/query', parts)).toMatchObject(no);
    expect(await room.call('technician', 'POST', '/analytics/dataset/query', parts)).toMatchObject(yes);
  });

  it('EX-06-44 The role table: Technician', async () => {
    const theirs = await repair();
    expect(await room.start(theirs)).toMatchObject(yes);
    expect(await room.finish(theirs, { work_done: 'Tightened' })).toMatchObject(yes);
    expect((await room.one(JOB, theirs)).assigned_to).toBe(room.people.Dana);

    expect(await room.cancel(await repair(), {}, 'technician')).toMatchObject(yes);
    const job = await planned();
    expect(await room.cancel(job, {}, 'technician')).toEqual(refused('CANCEL_NOT_ALLOWED'));
    expect(await statusOf(job)).toBe('open');
    expect(await room.reopen(theirs, 'technician')).toMatchObject(no);
    const { id: plan } = await room.plan({ machine: 'LIFT', name: 'Yearly' });
    expect(await ask('technician', 'PATCH', `${PLAN}/${plan}`, { every: 9 })).toMatchObject(no);
    expect(await room.press(PLAN, 'erp_make_maintenance_job_now', plan, 'technician')).toMatchObject(yes);

    const saved = await room.job({ machine: 'LIFT', plan });
    expect(await room.one(JOB, saved.id)).toMatchObject({ plan: null, plan_job_number: null });

    const times = { started_at: `${T(-2)}T08:00:00Z`, ended_at: `${T(-2)}T09:00:00Z` };
    const standstill = await room.create('maintenanceManager', 'erp_equipment_standstill', { equipment: room.idOf('SAW'), cause: 'other', ...times });
    expect(await ask('technician', 'PATCH', `erp_equipment_standstill/${standstill.id}`, { ended_at: times.started_at })).toMatchObject(no);
    expect(await room.enterCost(theirs, 80, 'technician')).toMatchObject({ ok: false, status: 404 }); // as for each button whose body names a field that somebody does not see
    expect((await room.one(JOB, theirs)).outside_cost).toBeNull();
  });

  it('EX-06-44 The role table: Maintenance manager', async () => {
    const job = await planned();
    expect(await room.cancel(job)).toMatchObject(yes);
    const finished = await done();
    expect(await room.reopen(finished)).toMatchObject(yes);
    const { id: plan } = await room.plan({ machine: 'LIFT', name: 'Yearly' });
    expect(await room.press(PLAN, 'erp_make_maintenance_job_now', plan, 'maintenanceManager')).toMatchObject(yes);
    expect(await room.enterCost(finished, 80)).toMatchObject(yes);
    for (const id of [job, finished]) expect(await ask('maintenanceManager', 'DELETE', `${JOB}/${id}`)).toMatchObject(no);
    expect(await room.rows(JOB)).toHaveLength(3);
  });

  it('EX-06-44 The role table: the parts of a job', async () => {
    await room.receive('MAIN', [{ item: 'BELT', quantity: 10 }]);
    const job = await repair();
    const forJob = { maintenance_job: job, equipment: room.idOf('SAW') };
    const taken = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'BELT', quantity: 2 }], ...forJob });
    for (const role of ['technician', 'maintenanceManager'] as const) expect(await room.post(taken.id, role), role).toMatchObject(no);
    expect(await room.status(taken.id)).toBe('draft');
    expect(await room.finish(job, { work_done: 'Tightened' }, 'clerk')).toMatchObject(no);
    expect(await room.post(taken.id)).toMatchObject(yes);

    const back = await room.receive('MAIN', [{ item: 'BELT', quantity: 1, unit_cost: 7319.25 }], { reason: 'brought_back', ...forJob });
    for (const role of ['technician', 'maintenanceManager'] as const) {
      expect(allowed(await ask(role, 'GET', `erp_stock_movement/${taken.id}`)).record).toMatchObject({ status: 'posted' });
      expect(allowed(await ask(role, 'GET', `erp_stock_movement/${back.id}`)).record).toMatchObject({ status: 'posted' });
      const { record } = allowed(await ask(role, 'GET', `erp_stock_movement_line/${back.lines[0]}`));
      expect(record).toMatchObject({ quantity: 1 });
      expect(JSON.stringify(record), role).not.toMatch(/unit_cost|7319/);
    }
    expect(Number((await room.rows('erp_stock_movement_line', { id: back.lines[0] }))[0].unit_cost)).toBe(7319.25);
  });

  it.each(['administrator', 'installer'] as const)('EX-06-44 The role table: %s', async (person) => {
    const job = await repair();
    const { id: plan } = await room.plan({ machine: 'LIFT' });
    const before = [await statusOf(job), (await room.one(PLAN, plan)).next_due_on];
    await ask(person, 'PATCH', `${JOB}/${job}`, { status: 'done' });
    await ask(person, 'PATCH', `${PLAN}/${plan}`, { next_due_on: T(99) });
    expect([await statusOf(job), (await room.one(PLAN, plan)).next_due_on]).toEqual(before);
  });

  it('the position HotERP Administrator holds both new sets', async () => {
    const as = 'administrator' as Role;
    const job = await planned();
    expect(await room.start(job, {}, as)).toMatchObject(yes);
    expect(await room.cancel(job, {}, as)).toMatchObject(yes);
    expect(await room.reopen(job, as)).toMatchObject(yes);
    expect(await room.enterCost(job, 80, as)).toMatchObject(yes);
    expect(await ask('administrator', 'POST', PLAN, { equipment: room.idOf('VAN'), name: 'Yearly', every: 1, every_unit: 'years', first_due_on: T() })).toMatchObject(yes);
  });
});
