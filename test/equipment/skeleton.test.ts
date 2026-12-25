import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openWorkshop } from './workshop';

/** What stands before any rule of stage 6E-1 is written: what people enter, what only the system writes, places in a list, and jobs that are closed. */
describe('Machines, plans and maintenance jobs', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  beforeAll(async () => {
    room = await openWorkshop();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const one = async (object: string, id: string) => (await room.rows(object, { id }))[0];
  const save = (by: Parameters<typeof room.call>[0], object: string, id: string, values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/${object}/${id}`, values);

  it('who holds only the new sets enters a machine, a plan with steps and parts, and a fault', async () => {
    const machine = await room.create('maintenanceManager', 'erp_equipment', { code: ' press-1 ', name: 'Press', responsible: room.people.Dana });
    expect(machine).toMatchObject({ code: 'PRESS-1', active: true });
    room.know('PRESS-1', machine.id);
    const plan = await room.plan({ machine: 'LIFT', every: [90, 'days'], steps: ['Check the chain', 'Grease the mast'], parts: [['FILTER', 2], ['BELT', 1]] });
    expect(plan).toMatchObject({ counted_from: 'when_done', days_before: 0, active: true, certificate_required: false });
    expect((await room.stepsOf('erp_maintenance_plan', plan.id)).map(({ position, what }) => [position, what])).toEqual([[0, 'Check the chain'], [1, 'Grease the mast']]);
    expect((await room.partsOf('erp_maintenance_plan', plan.id)).map(({ position, item }) => [position, room.codeOf(item)])).toEqual([[0, 'FILTER'], [1, 'BELT']]);

    const fault = await room.create('technician', 'erp_maintenance_job', { equipment: machine.id, subject: 'It leaks oil', kind: 'repair' });
    expect(fault).toMatchObject({ job_number: expect.stringMatching(/^MJ-\d{6}$/), status: 'open', planned_for: day(), overdue: false, plan: null });
    await room.call('maintenanceManager', 'DELETE', `/data/erp_maintenance_job/${fault.id}`);
    expect(await one('erp_maintenance_job', fault.id)).toBeDefined();
  });

  it('nobody writes what the system keeps, neither on a new record nor later', async () => {
    const plan = await room.plan({ machine: 'LIFT' });
    const other = await room.job({ machine: 'LIFT' });
    const { lines: [movement_line] } = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'BELT', quantity: 1 }] });
    const mine = new Date(0).toISOString();
    const by = 'maintenanceManager';
    const job = { equipment: room.idOf('LIFT'), subject: 'It squeaks' };
    const cases: [object: string, values: Record<string, unknown>, forbidden: Record<string, unknown>, kept: Record<string, unknown>][] = [
      ['erp_equipment', { code: 'P9', name: 'Press', responsible: room.people.Dana }, { standing_still_since: mine }, { standing_still_since: null }],
      [
        'erp_maintenance_plan', { equipment: room.idOf('LIFT'), name: 'Service', every: 1, every_unit: 'years', first_due_on: day() },
        { next_due_on: '2020-01-01', last_done_on: '2020-01-01' }, { last_done_on: null },
      ],
      [
        'erp_maintenance_job', job,
        {
          status: 'done', plan: plan.id, plan_job_number: 7, reported_by: room.people.Priya, reported_at: mine, found_by: other.id, overdue: true, overdue_since: mine, started_at: mine,
          done_on: '2020-01-01', outside_cost: 5, cancelled_on: '2020-01-01', cancellation_reason: 'Mine', cancelled_when_due: true, machine_stands_still: true, certificate_required: true,
        },
        {
          status: 'open', plan: null, plan_job_number: null, reported_by: null, reported_at: null, found_by: null, overdue: false, overdue_since: null, started_at: null, done_on: null,
          outside_cost: null, cancelled_on: null, cancellation_reason: null, cancelled_when_due: false, machine_stands_still: false, certificate_required: false,
        },
      ],
      ['erp_maintenance_job_step', { maintenance_job: other.id, what: 'Check' }, { repair: other.id, copied: true }, { repair: null, copied: false }],
      ['erp_maintenance_job_part', { maintenance_job: other.id, item: room.idOf('BELT'), quantity: 1 }, { copied: true, movement_line }, { copied: false, movement_line: null }],
      ['erp_equipment_standstill', { equipment: room.idOf('LIFT'), cause: 'other', started_at: `${day(-2)}T08:00:00Z`, ended_at: `${day(-2)}T09:00:00Z` }, { hours: 99 }, {}],
    ];
    for (const [object, values, forbidden, kept] of cases) {
      const made = await room.call(by, 'POST', `/data/${object}`, { ...values, ...forbidden });
      // Refused or taken without them: never kept.
      const id = made.ok ? (made.data.record ?? made.data).id : (await room.create(by, object, values)).id;
      const before = await one(object, id);
      expect(before, `${object}, created`).toMatchObject(kept);
      await save(by, object, id, forbidden);
      const after = await one(object, id);
      for (const field of Object.keys(forbidden)) expect(after[field], `${object}.${field}, edited`).toEqual(before[field]);
    }
    await room.call(by, 'DELETE', `/data/erp_equipment/${(await room.rows('erp_equipment', { code: 'P9' }))[0].id}`);
  });

  it('the machine of a job, a plan and a standstill stays, and so does what a job has from its plan', async () => {
    const plan = await room.plan({ machine: 'LIFT', first_due_on: day(3), days_before: 3 });
    const job = await room.job({ machine: 'LIFT' });
    const planned = await room.asSystem('erp_maintenance_job', { equipment: room.idOf('LIFT'), plan: plan.id, plan_job_number: 1, kind: 'maintenance', subject: plan.name, due_on: day(3) });
    for (const [object, id] of [['erp_maintenance_plan', plan.id], ['erp_maintenance_job', job.id], ['erp_maintenance_job', planned.id]]) {
      await save('maintenanceManager', object, id, { equipment: room.idOf('SAW') });
      expect((await one(object, id)).equipment, object).toBe(room.idOf('LIFT'));
    }
    await save('technician', 'erp_maintenance_job', planned.id, { kind: 'repair', due_on: day(30) });
    expect(await one('erp_maintenance_job', planned.id)).toMatchObject({ kind: 'maintenance' });
    expect(String((await one('erp_maintenance_job', planned.id)).due_on).slice(0, 10)).toBe(day(3));
    // Somebody may still plan it for another day, and enter when a job without a plan is due.
    expect(await save('technician', 'erp_maintenance_job', planned.id, { planned_for: day(5) })).toMatchObject({ ok: true });
    expect(await save('technician', 'erp_maintenance_job', job.id, { due_on: day(5) })).toMatchObject({ ok: true });
  });

  it('two jobs of a plan never have one number, and jobs without a plan have none', async () => {
    const plan = await room.plan({ machine: 'LIFT' });
    const ofPlan = () => room.asSystem('erp_maintenance_job', { equipment: room.idOf('LIFT'), plan: plan.id, plan_job_number: 1, subject: plan.name });
    await ofPlan();
    await expect(ofPlan()).rejects.toThrow();
    await room.job({ machine: 'LIFT' });
    await room.job({ machine: 'LIFT' });
    expect(await room.rows('erp_maintenance_job')).toHaveLength(3);
  });

  it.each(['done', 'cancelled'])('a job that is %s cannot be edited, nor its steps and parts, and the system still writes to it', async (status) => {
    const job = await room.job({ machine: 'LIFT', steps: ['Check the chain'], parts: [['BELT', 1]] });
    const [step] = await room.stepsOf('erp_maintenance_job', job.id);
    const [part] = await room.partsOf('erp_maintenance_job', job.id);
    await room.asSystem('erp_maintenance_job', { id: job.id, status });
    const refused = [
      await save('maintenanceManager', 'erp_maintenance_job', job.id, { work_done: 'More' }),
      await save('maintenanceManager', 'erp_maintenance_job_step', step.id, { result: 'ok' }),
      await save('maintenanceManager', 'erp_maintenance_job_part', part.id, { quantity: 2 }),
      await room.call('technician', 'POST', '/data/erp_maintenance_job_step', { maintenance_job: job.id, what: 'One more' }),
      await room.call('technician', 'POST', '/data/erp_maintenance_job_part', { maintenance_job: job.id, item: room.idOf('BELT'), quantity: 1 }),
    ];
    expect(refused.map(({ ok, status }) => [ok, status])).toEqual(refused.map(() => [false, 409]));
    await room.asSystem('erp_maintenance_job', { id: job.id, outside_cost: 12.5 });
    expect(Number((await one('erp_maintenance_job', job.id)).outside_cost)).toBe(12.5);
  });

  it('a step or a part stays on its job or its plan, and one that is added comes last', async () => {
    const [plan, otherPlan] = [await room.plan({ machine: 'LIFT', steps: ['A', 'B'] }), await room.plan({ machine: 'SAW' })];
    const [job, otherJob] = [await room.job({ machine: 'LIFT', steps: ['A', 'B', 'C'], parts: [['BELT', 1]] }), await room.job({ machine: 'SAW' })];
    const [planStep] = await room.stepsOf('erp_maintenance_plan', plan.id);
    const [jobStep, , last] = await room.stepsOf('erp_maintenance_job', job.id);
    const [part] = await room.partsOf('erp_maintenance_job', job.id);
    for (const [object, id, field, to, called] of [
      ['erp_maintenance_plan_step', planStep.id, 'maintenance_plan', otherPlan.id, 'plan'],
      ['erp_maintenance_job_step', jobStep.id, 'maintenance_job', otherJob.id, 'job'],
      ['erp_maintenance_job_part', part.id, 'maintenance_job', otherJob.id, 'job'],
    ])
      expect(await save('maintenanceManager', object, id, { [field]: to })).toMatchObject({
        ok: false, status: 409, message: `A line does not move to another ${called}. Delete it here and add it there.`,
      });
    // Dragged to the front, as the grid writes it.
    expect(await save('technician', 'erp_maintenance_job_step', last.id, { position: 0 })).toMatchObject({ ok: true });
    await room.create('technician', 'erp_maintenance_job_step', { maintenance_job: job.id, what: 'D' });
    expect((await room.stepsOf('erp_maintenance_job', job.id)).map(({ position, what }) => `${position} ${what}`)).toEqual(expect.arrayContaining(['0 C', '3 D']));
  });

  it('while a job is unfinished, another technician takes a step or a part off it again', async () => {
    const job = await room.job({ machine: 'LIFT', steps: ['Check the horn'], parts: [['BELT', 1]] }, 'maintenanceManager');
    const copied = await room.asSystem('erp_maintenance_job_part', { maintenance_job: job.id, item: room.idOf('FILTER'), quantity: 2, unit: 'H87', position: 1, copied: true });
    const [step] = await room.stepsOf('erp_maintenance_job', job.id);
    const [part] = await room.partsOf('erp_maintenance_job', job.id);
    const remove = (by: Parameters<typeof room.call>[0], object: string, id: string) => room.call(by, 'DELETE', `/data/${object}/${id}`);
    expect(await remove('employee', 'erp_maintenance_job_step', step.id)).toMatchObject({ ok: false, status: 403 });
    expect(await remove('technician', 'erp_maintenance_job_step', step.id)).toMatchObject({ ok: true });
    // One that came from the plan too: it is not needed this time.
    for (const { id } of [part, copied]) expect(await remove('technician', 'erp_maintenance_job_part', id)).toMatchObject({ ok: true });
    expect([await room.stepsOf('erp_maintenance_job', job.id), await room.partsOf('erp_maintenance_job', job.id)]).toEqual([[], []]);

    const { id } = await room.create('technician', 'erp_maintenance_job_step', { maintenance_job: job.id, what: 'Clean' });
    await room.asSystem('erp_maintenance_job', { id: job.id, status: 'done' });
    expect(await remove('maintenanceManager', 'erp_maintenance_job_step', id)).toMatchObject({ ok: false, status: 409 });
  });

  it('a step that came with the job keeps its words, and gets its result', async () => {
    const job = await room.job({ machine: 'LIFT' });
    const { id } = await room.asSystem('erp_maintenance_job_step', { maintenance_job: job.id, what: 'Check the chain', position: 0, copied: true });
    await save('technician', 'erp_maintenance_job_step', id, { what: 'Nothing' });
    expect(await save('technician', 'erp_maintenance_job_step', id, { result: 'does_not_apply' })).toMatchObject({ ok: true });
    expect(await one('erp_maintenance_job_step', id)).toMatchObject({ what: 'Check the chain', result: 'does_not_apply' });
  });

  it('EX-06-62 Deleting a machine', async () => {
    const enter = async () => (await room.create('maintenanceManager', 'erp_equipment', { code: 'PRESS', name: 'Press', responsible: room.people.Dana })).id as string;
    const remove = async (object: string, id: string, by: Parameters<typeof room.call>[0] = 'maintenanceManager') => (await room.call(by, 'DELETE', `/data/${object}/${id}`)).ok;
    expect(await remove('erp_equipment', await enter())).toBe(true);

    let press = await enter();
    const plan = await room.create('maintenanceManager', 'erp_maintenance_plan', { equipment: press, name: 'Service', every: 1, every_unit: 'months', first_due_on: day(30) });
    expect([await remove('erp_equipment', press), await remove('erp_maintenance_plan', plan.id), await remove('erp_equipment', press)]).toEqual([false, true, true]);

    press = await enter();
    const standstill = await room.create('maintenanceManager', 'erp_equipment_standstill', {
      equipment: press, cause: 'other', started_at: `${day(-1)}T08:00:00Z`, ended_at: `${day(-1)}T10:00:00Z`,
    });
    expect([await remove('erp_equipment', press), await remove('erp_equipment_standstill', standstill.id), await remove('erp_equipment', press)]).toEqual([false, true, true]);

    press = await enter();
    await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
    await room.issue('MAIN', [{ item: 'OIL', quantity: 0.5 }], { reason: 'own_use', equipment: press });
    expect(await remove('erp_equipment', press)).toBe(false);
    expect(await save('maintenanceManager', 'erp_equipment', press, { active: false })).toMatchObject({ ok: true });
    expect(await one('erp_equipment', press)).toMatchObject({ active: false });
    expect(await remove('erp_equipment', room.idOf('LIFT'), 'technician')).toBe(false);
  });

  it('a row is deleted in the grid, which numbers all rows again from 0', async () => {
    const plan = await room.plan({ machine: 'LIFT' });
    const job = await room.job({ machine: 'LIFT', steps: ['A', 'B', 'C', 'D'] });
    const [a, b, c, d] = await room.stepsOf('erp_maintenance_job', job.id);
    expect([a, d].map(({ line_number }) => line_number)).toEqual([1, 4]);
    // What the grid of ObjectStack 19.0.0 sends when a row is taken out, another added and one dragged to the front.
    const step = (values: Record<string, unknown>) => ({ object: 'erp_maintenance_job_step', ...values });
    const saved = await room.call('technician', 'POST', '/batch', {
      operations: [
        step({ action: 'update', id: d.id, data: { position: 0 } }), step({ action: 'update', id: a.id, data: { position: 1 } }), step({ action: 'update', id: c.id, data: { position: 2 } }),
        step({ action: 'create', data: { maintenance_job: job.id, what: 'E', position: 3 } }), step({ action: 'delete', id: b.id }),
      ],
      atomic: true,
    });
    expect(saved, saved.message).toMatchObject({ ok: true });
    await room.create('technician', 'erp_maintenance_job_step', { maintenance_job: job.id, what: 'F' });
    const lines = (await room.stepsOf('erp_maintenance_job', job.id)).map(({ line_number, what }) => `${line_number} ${what}`);
    expect(lines).toEqual(['1 D', '2 A', '3 C', '4 E', '5 F']);

    // In the form of a new record the first row has the place 0 too.
    const first = { object: 'erp_maintenance_plan_step', action: 'create', data: { maintenance_plan: plan.id, what: 'First', position: 0 } };
    expect(await room.call('maintenanceManager', 'POST', '/batch', { operations: [first], atomic: true })).toMatchObject({ ok: true });
  });

  it('a plan makes its job fewer days before than it has between two dates (EX-06-17, but for what a meter needs)', async () => {
    const saved = async (every: [number, 'days' | 'weeks' | 'months' | 'years'], days_before: number) =>
      (await room.call('maintenanceManager', 'POST', '/data/erp_maintenance_plan', {
        equipment: room.idOf('LIFT'), name: `${days_before} before ${every.join(' ')}`, every: every[0], every_unit: every[1], first_due_on: day(), days_before,
      })).ok;
    expect([await saved([1, 'months'], 27), await saved([1, 'months'], 28)]).toEqual([true, false]);
    expect([await saved([2, 'weeks'], 13), await saved([2, 'weeks'], 14)]).toEqual([true, false]);
    expect([await saved([1, 'days'], 0), await saved([1, 'days'], 1)]).toEqual([true, false]);
    expect([await saved([1, 'years'], 364), await saved([1, 'years'], 365)]).toEqual([true, false]);
    const without = (values: Record<string, unknown>) =>
      room.call('maintenanceManager', 'POST', '/data/erp_maintenance_plan', { equipment: room.idOf('LIFT'), name: 'Service', every_unit: 'months', ...values });
    expect(await without({ first_due_on: day() })).toMatchObject({ ok: false });
    expect(await without({ every: 1 })).toMatchObject({ ok: false });
  });

  describe('Machine and job on a stock movement', () => {
    const named = async (id: string) => {
      const { equipment, maintenance_job } = await one('erp_stock_movement', id);
      return [equipment, maintenance_job];
    };
    const line = [{ item: 'OIL', quantity: 1 }];

    it('EX-06-49 A machine on the wrong movement', async () => {
      const equipment = room.idOf('SAW');
      await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
      const receipt = await room.draft({ type: 'receipt', to: 'MAIN', supplier: room.idOf('MILL'), equipment, lines: [{ item: 'OIL', quantity: 5 }] });
      expect(await named(receipt.id)).toEqual([null, null]);
      expect(await room.post(receipt.id)).toMatchObject({ ok: true });
      const issue = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', equipment, lines: line });
      expect(await named(issue.id)).toEqual([equipment, null]);
      expect(await save('clerk', 'erp_stock_movement', issue.id, { movement_type: 'transfer', to_warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
      expect(await named(issue.id)).toEqual([null, null]);
      expect(await save('clerk', 'erp_stock_movement', issue.id, { movement_type: 'issue', reason: 'own_use' })).toMatchObject({ ok: true });
      expect(await room.post(issue.id)).toMatchObject({ ok: true });
      expect(await named(issue.id)).toEqual([null, null]);
      expect(await room.onHand()).toEqual({ 'OIL MAIN': 24 });
    });

    it('goes with another reason alone, and with a machine that is entered where it has no use', async () => {
      const equipment = room.idOf('SAW');
      const { id: maintenance_job } = await room.job({ machine: 'SAW' });
      const back = await room.draft({ type: 'receipt', reason: 'brought_back', to: 'MAIN', equipment, maintenance_job, lines: line });
      expect(await named(back.id)).toEqual([equipment, maintenance_job]);
      expect(await save('clerk', 'erp_stock_movement', back.id, { reason: 'found' })).toMatchObject({ ok: true });
      expect(await named(back.id)).toEqual([null, null]);
      expect(await save('clerk', 'erp_stock_movement', back.id, { equipment, maintenance_job })).toMatchObject({ ok: true });
      expect(await named(back.id)).toEqual([null, null]);
      // A machine that rests may still be named: parts come back after it is retired.
      await room.asSystem('erp_maintenance_job', { id: maintenance_job, status: 'done' }); // it rests only without an unfinished job
      await room.asSystem('erp_equipment', { id: equipment, active: false });
      expect(await save('clerk', 'erp_stock_movement', back.id, { reason: 'brought_back', equipment })).toMatchObject({ ok: true });
      expect(await named(back.id)).toEqual([equipment, null]);
    });

    it('Copy takes both over, and Post empties them when two people changed the draft at once', async () => {
      const equipment = room.idOf('SAW');
      const { id: maintenance_job } = await room.job({ machine: 'SAW' });
      await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
      const issue = await room.moved({ type: 'issue', reason: 'own_use', from: 'MAIN', equipment, maintenance_job, lines: line });
      expect(await named(issue.id)).toEqual([equipment, maintenance_job]);
      const copy = await room.press('erp_stock_movement', 'erp_copy_movement', issue.id, 'clerk');
      expect(copy).toMatchObject({ ok: true });
      const { id } = (await room.rows('erp_stock_movement', { status: 'draft' }))[0];
      expect(await named(id)).toEqual([equipment, maintenance_job]);
      // Beneath the hooks: a sample that still names a machine.
      const engine = room.stack.kernel.getService<any>('objectql');
      await engine.update('erp_stock_movement', { reason: 'sample' }, { multi: true, where: { id }, context: { isSystem: true, skipAutomations: true } });
      await engine.update('erp_stock_movement', { equipment, maintenance_job }, { multi: true, where: { id }, context: { isSystem: true, skipAutomations: true } });
      expect(await room.post(id)).toMatchObject({ ok: true });
      expect(await named(id)).toEqual([null, null]);
      // The lines have the date for the reports of parts only where the movement is for a machine.
      const dated = async (stock_movement: string) => (await room.rows('erp_stock_movement_line', { stock_movement })).map(({ machine_date }) => machine_date != null);
      expect([await dated(issue.id), await dated(id)]).toEqual([[true], [false]]);
    });
  });

  it.each(['line', 'draft'])('a stock clerk deletes a %s that a part of a done job names, which empties the link and changes nothing else', async (what) => {
    const job = await room.job({ machine: 'LIFT', parts: [['BELT', 1]] });
    const draft = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', lines: [{ item: 'BELT', quantity: 1 }], equipment: room.idOf('LIFT'), maintenance_job: job.id });
    const [{ id }] = await room.partsOf('erp_maintenance_job', job.id);
    await room.asSystem('erp_maintenance_job_part', { id, movement_line: draft.lines[0] });
    await room.asSystem('erp_maintenance_job', { id: job.id, status: 'done' });
    expect(await one('erp_maintenance_job_part', id)).toMatchObject({ movement_line: draft.lines[0] });
    expect(await room.call('clerk', 'DELETE', what === 'line' ? `/data/erp_stock_movement_line/${draft.lines[0]}` : `/data/erp_stock_movement/${draft.id}`)).toMatchObject({ ok: true });
    const part = await one('erp_maintenance_job_part', id);
    expect([part.movement_line, Number(part.quantity), part.position]).toEqual([null, 1, 0]);
  });

  it('a part that names no unit is in the base unit of its item, and one that the item does not have is refused', async () => {
    const job = await room.job({ machine: 'LIFT', parts: [['OIL', 0.5]] });
    expect((await room.partsOf('erp_maintenance_job', job.id))[0]).toMatchObject({ unit: UNITS.litre, position: 0 });
    expect(await room.call('technician', 'POST', '/data/erp_maintenance_job_part', { maintenance_job: job.id, item: room.idOf('OIL'), quantity: 1, unit: 'gallon' })).toMatchObject({
      ok: false, message: expect.stringMatching(/^Line 2: gallon is not the code of a unit of OIL\./),
    });
  });
});
