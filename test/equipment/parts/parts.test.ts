import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { reversing } from '../../reverse/reversing';
import { openWorkshop } from '../workshop';
import { asking } from './asking';

/** Rules 172 and 173 of docs/stages/06-equipment/design.md. */
describe('Parts of a maintenance job', () => {
  let room: Awaited<ReturnType<typeof openWorkshop>>;
  let parts: ReturnType<typeof asking>;
  let reverse: ReturnType<typeof reversing>['reverse'];
  beforeAll(async () => {
    room = await openWorkshop();
    parts = asking(room);
    ({ reverse } = reversing(room));
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const movement = async (id: string) => (await room.rows('erp_stock_movement', { id }))[0];
  /** A job as the check makes it from a plan, which card 3 builds: its parts are copied. */
  const jobOfPlan = async (machine: 'SAW' | 'LIFT', wanted: [string, number][]) => {
    const job = await room.job({ machine });
    for (const [position, [item, quantity]] of wanted.entries())
      await room.asSystem('erp_maintenance_job_part', { maintenance_job: job.id, item: room.idOf(item), quantity, unit: UNITS.piece, position, copied: true });
    return job;
  };
  /** Issued for own use, or brought back, and posted. */
  const issued = (item: string, quantity: number, about: Record<string, string>, unit?: string) =>
    room.issue('MAIN', [{ item, quantity, unit }], { reason: 'own_use', ...about });

  it('EX-06-38 Asked for, handed out, brought back', async () => {
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 10 }, { item: 'BELT', quantity: 2 }]);
    const job = await jobOfPlan('SAW', [['FILTER', 2], ['BELT', 1]]);
    const asked = await parts.ask(job.id);
    expect(asked, asked.message).toMatchObject({ ok: true });
    expect(await parts.draftsOf(job.id)).toEqual([[['FILTER', 2], ['BELT', 1]]]);
    const [draft] = await room.rows('erp_stock_movement', { maintenance_job: job.id });
    expect((await room.partsOf('erp_maintenance_job', job.id)).map(({ asked_document }) => asked_document)).toEqual([draft.movement_number, draft.movement_number]);
    // No screen shows which line it is, and over the API only who may open the movement gets its id.
    const [{ id: part, movement_line }] = await room.partsOf('erp_maintenance_job', job.id);
    const seenBy = async (role: 'technician' | 'employee') => (await room.call(role, 'GET', `/data/erp_maintenance_job_part/${part}`)).data.record;
    expect(movement_line).toEqual(expect.any(String));
    expect(await seenBy('technician')).toMatchObject({ movement_line });
    expect(await seenBy('employee')).toMatchObject({ asked_document: draft.movement_number });
    expect(await seenBy('employee')).not.toHaveProperty('movement_line');
    expect(draft).toMatchObject({ movement_type: 'issue', reason: 'own_use', status: 'draft', from_warehouse: room.idOf('MAIN'), equipment: room.idOf('SAW') });
    expect(await parts.onJob(job.id)).toEqual({ taken: {}, broughtBack: {}, used: {} });
    expect(await room.onHand()).toEqual({ 'BELT MAIN': 2, 'FILTER MAIN': 10 });

    const [filter] = await room.rows('erp_stock_movement_line', { stock_movement: draft.id, item: room.idOf('FILTER') });
    expect(await room.editLine(filter.id, { quantity: 3 })).toMatchObject({ ok: true });
    expect(await room.post(draft.id)).toMatchObject({ ok: true });
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 1 }], { reason: 'brought_back', maintenance_job: job.id });
    const both = { taken: { BELT: 1, FILTER: 3 }, broughtBack: { FILTER: 1 }, used: { BELT: 1, FILTER: 2 } };
    expect([await parts.onJob(job.id), await parts.onMachine('SAW')]).toEqual([both, both]);
    expect(await room.onHand()).toEqual({ 'BELT MAIN': 1, 'FILTER MAIN': 8 });
    expect((await room.quantities()).slice(2)).toEqual([-3, -1, 1]);
  });

  it('EX-06-39 Reversed', async () => {
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 10 }]);
    const { id: maintenance_job } = await room.job({ machine: 'SAW' });
    const five = await issued('FILTER', 5, { maintenance_job });
    const reversal = await reverse(five.id);
    expect(reversal).toMatchObject({ ok: true });
    expect(await movement(reversal.data.id)).toMatchObject({ equipment: null, maintenance_job: null });
    await issued('FILTER', 2, { maintenance_job });
    expect((await parts.onJob(maintenance_job)).used).toEqual({ FILTER: 2 });
    expect(await room.onHand()).toEqual({ 'FILTER MAIN': 8 });
  });

  it('EX-06-40 In another unit', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
    const { id: maintenance_job } = await room.job({ machine: 'SAW' });
    await issued('OIL', 1, { maintenance_job }, UNITS.usGallon);
    expect((await parts.onJob(maintenance_job)).used).toEqual({ OIL: 3.785 });
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 16.215 });
  });

  it('EX-06-41 Asking twice', async () => {
    const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1]] });
    const first = await parts.ask(id);
    expect(await parts.draftsOf(id)).toEqual([[['BELT', 1]]]);
    expect(await parts.ask(id)).toMatchObject({ ok: false, status: 409, code: 'NOTHING_TO_ASK_FOR' });
    expect(await parts.addPart(id, 'FILTER', 2)).toMatchObject({ ok: true });
    expect(await parts.ask(id)).toMatchObject({ ok: true });
    expect(await parts.draftsOf(id)).toEqual([[['BELT', 1]], [['FILTER', 2]]]);
    expect(await parts.remove(first.data.id)).toMatchObject({ ok: true });
    expect(await parts.ask(id)).toMatchObject({ ok: true });
    expect(await parts.draftsOf(id)).toEqual([[['FILTER', 2]], [['BELT', 1]]]);
  });

  it('EX-06-42 Without a job', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
    await issued('OIL', 0.5, { equipment: room.idOf('SAW') });
    expect((await parts.onMachine('SAW')).used).toEqual({ OIL: 0.5 });
    const { id: maintenance_job } = await room.job({ machine: 'LIFT' });
    const lines = [{ item: 'OIL', quantity: 1 }];
    const second = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', maintenance_job, equipment: room.idOf('SAW'), lines });
    expect(await movement(second.id)).toMatchObject({ equipment: room.idOf('LIFT'), maintenance_job });
    const transfer = await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', equipment: room.idOf('SAW'), lines });
    expect(await movement(transfer.id)).toMatchObject({ equipment: null, maintenance_job: null });
  });

  it('EX-06-49 A machine on the wrong movement: nothing is used', async () => {
    // What each save leaves on the movement is in test/equipment/skeleton.test.ts.
    const equipment = room.idOf('SAW');
    await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }]);
    await room.receive('MAIN', [{ item: 'OIL', quantity: 5 }], { equipment });
    const issue = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', equipment, lines: [{ item: 'OIL', quantity: 1 }] });
    for (const values of [{ movement_type: 'transfer', to_warehouse: room.idOf('SHOP') }, { movement_type: 'issue', reason: 'own_use' }])
      expect(await room.call('clerk', 'PATCH', `/data/erp_stock_movement/${issue.id}`, values)).toMatchObject({ ok: true });
    expect(await room.post(issue.id)).toMatchObject({ ok: true });
    expect(await parts.onMachine('SAW')).toEqual({ taken: {}, broughtBack: {}, used: {} });
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 24 });
  });

  it('EX-06-60 Taking a line off a job, as far as it is about parts', async () => {
    await room.receive('MAIN', [{ item: 'BELT', quantity: 2 }, { item: 'FILTER', quantity: 10 }]);
    const { id } = await jobOfPlan('LIFT', [['BELT', 1], ['FILTER', 2]]);
    expect(await parts.removePart((await parts.partNamed(id, 'FILTER')).id)).toMatchObject({ ok: true });
    expect(await parts.ask(id)).toMatchObject({ ok: true });
    expect(await parts.draftsOf(id)).toEqual([[['BELT', 1]]]);
    const belt = await parts.partNamed(id, 'BELT');
    // Nobody writes by hand where it was asked for.
    await room.call('technician', 'PATCH', `/data/erp_maintenance_job_part/${belt.id}`, { asked_document: 'SM-1' });
    expect((await parts.partNamed(id, 'BELT')).asked_document).toBe(belt.asked_document);
    expect(await parts.removePart(belt.id)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('BELT has been asked for on') });
    expect(await parts.removeLine(belt.movement_line)).toMatchObject({ ok: true });
    expect(await parts.partNamed(id, 'BELT')).toMatchObject({ movement_line: null, asked_document: null });
    expect(await parts.removePart(belt.id)).toMatchObject({ ok: true });
    expect(await parts.ask(id)).toMatchObject({ ok: false, code: 'NOTHING_TO_ASK_FOR' });
    // The draft without a line is still there, and no other was made.
    expect(await parts.draftsOf(id)).toEqual([[]]);
  });

  it('EX-06-67 Taken and brought back', async () => {
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 10 }, { item: 'OIL', quantity: 20 }]);
    const { id: maintenance_job } = await room.job({ machine: 'SAW' });
    await issued('FILTER', 3, { maintenance_job });
    await room.issue('MAIN', [{ item: 'FILTER', quantity: 2 }, { item: 'OIL', quantity: 1, unit: UNITS.usGallon }], { reason: 'own_use', equipment: room.idOf('SAW') });
    await room.receive('MAIN', [{ item: 'FILTER', quantity: 1 }], { reason: 'brought_back', maintenance_job });
    expect(await reverse((await issued('FILTER', 5, { maintenance_job })).id)).toMatchObject({ ok: true });
    expect(await parts.onJob(maintenance_job)).toEqual({ taken: { FILTER: 3 }, broughtBack: { FILTER: 1 }, used: { FILTER: 2 } });
    expect(await parts.onMachine('SAW')).toEqual({ taken: { FILTER: 5, OIL: 3.785 }, broughtBack: { FILTER: 1 }, used: { FILTER: 4, OIL: 3.785 } });
    expect(await room.onHand()).toEqual({ 'FILTER MAIN': 6, 'OIL MAIN': 16.215 });
    for (const [dataset, measure] of [['erp_parts_taken', 'taken'], ['erp_parts_brought_back', 'brought_back']])
      expect(await parts.numbers('employee', dataset, measure, ['item'], { equipment: room.idOf('SAW') }), dataset).toMatchObject({ ok: false, status: 403 });
  });

  it('a part that was asked for keeps its item, quantity and unit, and may move in the list', async () => {
    await room.receive('MAIN', [{ item: 'BELT', quantity: 2 }]);
    const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1], ['FILTER', 2]] });
    const { data: { id: draft, movement_number } } = await parts.ask(id);
    const belt = await parts.partNamed(id, 'BELT');
    const stays = `Line 1: BELT has been asked for on ${movement_number}, so it stays as it is. Delete it from that draft first.`;
    for (const values of [{ quantity: 2 }, { item: room.idOf('FILTER') }, { item: room.idOf('OIL'), unit: UNITS.litre }])
      expect(await parts.changePart(belt.id, values), JSON.stringify(values)).toMatchObject({ ok: false, status: 409, message: stays });
    expect(await parts.removePart(belt.id, 'maintenanceManager')).toMatchObject({ ok: false, message: stays });
    // The grid sends the whole row when it is dragged.
    expect(await parts.changePart(belt.id, { position: 5, item: belt.item, quantity: 1, unit: belt.unit })).toMatchObject({ ok: true });
    expect(await parts.partNamed(id, 'BELT')).toMatchObject({ position: 5, movement_line: belt.movement_line });

    const [filter] = await room.rows('erp_stock_movement_line', { stock_movement: draft, item: room.idOf('FILTER') });
    expect(await parts.removeLine(filter.id)).toMatchObject({ ok: true });
    expect(await room.post(draft)).toMatchObject({ ok: true });
    expect(await parts.changePart(belt.id, { quantity: 2 })).toMatchObject({
      ok: false, status: 409, message: `Line 6: BELT was handed out with ${movement_number}, so it stays as it is. Add another line for more.`,
    });
    // Once its issue is reversed it is an ordinary part again, and can be asked for.
    expect(await reverse(draft)).toMatchObject({ ok: true });
    expect(await parts.changePart(belt.id, { quantity: 2 })).toMatchObject({ ok: true });
    expect(await parts.ask(id)).toMatchObject({ ok: true });
    expect(await parts.draftsOf(id)).toEqual([[['FILTER', 2], ['BELT', 2]]]);
    expect(await parts.removePart(belt.id)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('BELT has been asked for on') });
  });

  it.each([
    ['another job', async () => ({ maintenance_job: (await room.job({ machine: 'LIFT' })).id })],
    ['no job', async () => ({ maintenance_job: null })],
    ['a transfer', async () => ({ movement_type: 'transfer', to_warehouse: room.idOf('SHOP') })],
    ['a receipt, which still names the job', async () => ({ movement_type: 'receipt', reason: 'brought_back', to_warehouse: room.idOf('MAIN') })],
  ])('is free again when its draft goes to %s, and stays so once that is posted', async (_, change) => {
    await room.receive('MAIN', [{ item: 'BELT', quantity: 9 }, { item: 'FILTER', quantity: 9 }]);
    const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1], ['FILTER', 2]] });
    const { data: first } = await parts.ask(id);
    const [belt, filter] = [await parts.partNamed(id, 'BELT'), await parts.partNamed(id, 'FILTER')];
    expect(await parts.changePart(belt.id, { quantity: 3 })).toMatchObject({ ok: false, status: 409 });
    expect(await room.call('clerk', 'PATCH', `/data/erp_stock_movement/${first.id}`, await change())).toMatchObject({ ok: true });

    expect(await parts.changePart(belt.id, { quantity: 3 })).toMatchObject({ ok: true });
    expect(await room.post(first.id)).toMatchObject({ ok: true });
    expect(await parts.removePart(filter.id)).toMatchObject({ ok: true });
    const second = await parts.ask(id);
    expect(second, second.message).toMatchObject({ ok: true });
    expect(await parts.draftsOf(id)).toEqual([[['BELT', 3]]]);
    expect(await parts.partNamed(id, 'BELT')).toMatchObject({ asked_document: second.data.movement_number });
    expect(await parts.ask(id)).toMatchObject({ ok: false, code: 'NOTHING_TO_ASK_FOR' });
    expect((await parts.onJob(id)).taken).toEqual({});
  });

  it('a part goes by the name of its item, on a job and on a plan', async () => {
    const { id: maintenance_job } = await room.job({ machine: 'SAW' });
    const { id: maintenance_plan } = await room.plan({ machine: 'SAW' });
    const { name } = (await room.rows('erp_item', { code: 'OIL' }))[0];
    for (const [object, of] of [['erp_maintenance_job_part', { maintenance_job }], ['erp_maintenance_plan_part', { maintenance_plan }]] as const)
      expect(await room.create('maintenanceManager', object, { ...of, item: room.idOf('OIL'), quantity: 1 })).toMatchObject({ name });
  });

  it('its unit alone cannot change either', async () => {
    const { id } = await room.job({ machine: 'SAW', parts: [['OIL', 1]] });
    const { data: { movement_number } } = await parts.ask(id);
    const oil = await parts.partNamed(id, 'OIL');
    expect(await parts.changePart(oil.id, { unit: UNITS.usGallon })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(`OIL has been asked for on ${movement_number}`) });
    expect(await parts.partNamed(id, 'OIL')).toMatchObject({ unit: UNITS.litre });
  });

  it('an item that has become a service since it was put on the job is not asked for, and neither is anything beside it', async () => {
    const setup = await room.create('masterData', 'erp_item', { code: 'SETUP', name: 'Setup', base_unit: UNITS.piece, decimals: 0 });
    const { id } = await room.job({ machine: 'SAW', parts: [['BELT', 1]] });
    expect(await room.call('technician', 'POST', '/data/erp_maintenance_job_part', { maintenance_job: id, item: setup.id, quantity: 1 })).toMatchObject({ ok: true });
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${setup.id}`, { kind: 'service' })).toMatchObject({ ok: true });
    expect(await parts.ask(id)).toMatchObject({ ok: false, message: 'Line 2: SETUP is a service, and a service is never in stock.' });
    expect(await room.rows('erp_stock_movement')).toEqual([]);
    expect(await parts.partNamed(id, 'BELT')).toMatchObject({ movement_line: null, asked_document: null });
  });

  it('a draft that asks for parts goes on like any other: lines get the next numbers, and what cannot be posted is put right there', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 20 }, { item: 'BELT', quantity: 9 }]);
    const { id } = await room.job({ machine: 'SAW' });
    // Rule 2 waits for the posting: half a belt is refused then. Rule 1 does not wait.
    for (const [item, quantity, more] of [['BELT', 1.5, {}], ['OIL', 1, { unit: UNITS.usGallon }], ['BELT', 1, {}]] as const)
      expect(await parts.addPart(id, item, quantity, more)).toMatchObject({ ok: true });
    const { data: draft } = await parts.ask(id);
    const lines = async () => (await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).sort((a, b) => a.line_number - b.line_number);
    expect((await lines()).map(({ line_number, item, quantity, unit, base_quantity }) => [line_number, room.codeOf(item), Number(quantity), unit, base_quantity && Number(base_quantity)]))
      .toEqual([[1, 'BELT', 1.5, UNITS.piece, null], [2, 'OIL', 1, UNITS.usGallon, 3.785], [3, 'BELT', 1, UNITS.piece, 1]]);
    expect((await room.partsOf('erp_maintenance_job', id)).map(({ movement_line }) => movement_line)).toEqual((await lines()).map((line) => line.id));
    expect(await room.addLine(draft.id, { item: 'BELT', quantity: 1 })).toMatchObject({ ok: true });
    expect((await lines()).map(({ line_number }) => line_number)).toEqual([1, 2, 3, 4]);
    expect(await room.post(draft.id)).toMatchObject({ ok: false, code: 'TOO_MANY_DECIMALS' });
    expect(await room.editLine((await lines())[0].id, { quantity: 2 })).toMatchObject({ ok: true });
    expect(await room.post(draft.id)).toMatchObject({ ok: true });
    expect((await parts.onJob(id)).used).toEqual({ BELT: 4, OIL: 3.785 });
  });

  it('is refused on a job that is closed or has no parts, and from a warehouse that rests or is not there', async () => {
    const { id, job_number } = await room.job({ machine: 'SAW' });
    expect(await parts.ask(id)).toMatchObject({ ok: false, status: 409, message: `${job_number} has no parts yet. Add them, then ask for them.` });
    await parts.addPart(id, 'BELT', 1);
    for (const [status, message] of [['done', `${job_number} is already done.`], ['cancelled', `${job_number} is cancelled. A maintenance manager can reopen it.`]]) {
      await room.asSystem('erp_maintenance_job', { id, status });
      expect(await parts.ask(id)).toMatchObject({ ok: false, status: 409, message });
    }
    await room.asSystem('erp_maintenance_job', { id, status: 'in_progress' });
    const attic = await room.create('masterData', 'erp_warehouse', { code: 'ATTIC', name: 'Attic', keeper: room.people.Marcus, active: false });
    const from = (from_warehouse: string) => room.press('erp_maintenance_job', 'erp_ask_for_maintenance_parts', id, 'technician', { from_warehouse });
    expect(await from(attic.id)).toMatchObject({ ok: false, message: 'ATTIC is inactive. Choose another warehouse.' });
    expect(await from('nowhere')).toMatchObject({ ok: false });
    expect(await room.rows('erp_stock_movement')).toEqual([]);
    expect(await parts.ask(id)).toMatchObject({ ok: true });
  });

  it('a part is a stock item, above zero, on a job and on a plan', async () => {
    const service = await room.create('masterData', 'erp_item', { code: 'ADVICE', name: 'Advice', base_unit: UNITS.piece, decimals: 0, kind: 'service' });
    const { id: maintenance_job } = await room.job({ machine: 'SAW', parts: [['BELT', 1]] });
    const { id: maintenance_plan } = await room.plan({ machine: 'SAW', parts: [['BELT', 1]] });
    for (const [object, on] of [['erp_maintenance_job_part', { maintenance_job }], ['erp_maintenance_plan_part', { maintenance_plan }]] as const) {
      const save = (values: Record<string, unknown>) => room.call('maintenanceManager', 'POST', `/data/${object}`, { ...on, ...values });
      const [part] = await room.rows(object, on);
      for (const quantity of [0, -1]) {
        expect(await save({ item: room.idOf('BELT'), quantity }), object).toMatchObject({ ok: false, message: 'Line 2: the quantity of BELT must be above zero.' });
        expect(await room.call('maintenanceManager', 'PATCH', `/data/${object}/${part.id}`, { quantity })).toMatchObject({ ok: false, message: 'Line 1: the quantity of BELT must be above zero.' });
      }
      expect(await save({ item: room.idOf('OIL'), quantity: 0.123456 })).toMatchObject({ ok: false, message: 'The quantity 0.123456 has more than 5 decimals. Enter at most 5.' });
      expect(await save({ item: service.id, quantity: 1 })).toMatchObject({ ok: false, message: 'Line 2: ADVICE is a service, and a service is never in stock.' });
      expect(await save({ item: room.idOf('OIL'), quantity: 0.12345 })).toMatchObject({ ok: true });
    }
  });

  it('a movement follows its job: named later, changed, taken off again', async () => {
    const [saw, lift] = [await room.job({ machine: 'SAW' }), await room.job({ machine: 'LIFT' })];
    const { id } = await room.draft({ type: 'issue', reason: 'own_use', from: 'MAIN', equipment: room.idOf('VAN'), lines: [{ item: 'OIL', quantity: 1 }] });
    const save = async (values: Record<string, unknown>) => {
      const answer = await room.call('clerk', 'PATCH', `/data/erp_stock_movement/${id}`, values);
      expect(answer, answer.message).toMatchObject({ ok: true });
      const { equipment, maintenance_job } = await movement(id);
      return [room.codeOf(equipment), maintenance_job];
    };
    expect(await save({ maintenance_job: saw.id })).toEqual(['SAW', saw.id]);
    expect(await save({ equipment: room.idOf('VAN') })).toEqual(['SAW', saw.id]);
    expect(await save({ maintenance_job: lift.id })).toEqual(['LIFT', lift.id]);
    expect(await save({ maintenance_job: null })).toEqual(['LIFT', null]);
    expect(await save({ equipment: room.idOf('VAN') })).toEqual(['VAN', null]);
    // Parts are often written down afterwards.
    await room.asSystem('erp_maintenance_job', { id: saw.id, status: 'done' });
    expect(await save({ maintenance_job: saw.id })).toEqual(['SAW', saw.id]);
  });
});
