import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, type Role } from '../fixtures/stock-company';
import { openInspectionRoom } from './inspection-room';

/** What stands before any rule of stage 6Q-1 is written: what people enter, what only the system writes, the places of checks, and what is closed. */
describe('Plans, inspections and holds', () => {
  let room: Awaited<ReturnType<typeof openInspectionRoom>>;
  beforeAll(async () => {
    room = await openInspectionRoom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const one = async (object: string, id: string) => (await room.rows(object, { id }))[0];
  const save = (by: Parameters<typeof room.call>[0], object: string, id: string, values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/${object}/${id}`, values);
  const add = (by: Parameters<typeof room.call>[0], object: string, values: Record<string, unknown>) => room.call(by, 'POST', `/data/${object}`, values);

  it('who holds only Quality Manager enters a plan with its checks, and a check that is added comes last', async () => {
    const plan = await one('erp_inspection_plan', room.idOf('PLAN_PANEL'));
    expect(plan).toMatchObject({ name: 'PANEL', active: true, look_at_percent: 10, look_at_least: 5, responsible: room.people.Ana });
    const checks = await room.checksOf('erp_inspection_plan', plan.id);
    expect(checks.map(({ position, what, kind, pieces }) => [position, what, kind, pieces])).toEqual([[0, 'Surface', 'yes_or_no', 1], [1, 'Thickness', 'measured', 3]]);
    // Dragged to the front, as the grid writes it.
    const other = await room.plan({ name: 'Dragged', checks: [{ what: 'A', kind: 'yes_or_no' }, { what: 'B', kind: 'yes_or_no' }] });
    const [, last] = await room.checksOf('erp_inspection_plan', other.id);
    expect(await save('qualityManager', 'erp_inspection_plan_check', last.id, { position: 0 })).toMatchObject({ ok: true });
    await room.create('qualityManager', 'erp_inspection_plan_check', { inspection_plan: other.id, what: 'C', kind: 'yes_or_no' });
    expect((await room.checksOf('erp_inspection_plan', other.id)).map(({ position, what }) => `${position} ${what}`)).toEqual(expect.arrayContaining(['0 B', '2 C']));
    expect(await save('qualityManager', 'erp_inspection_plan_check', last.id, { inspection_plan: plan.id })).toMatchObject({
      ok: false, status: 409, message: 'A line does not move to another plan. Delete it here and add it there.',
    });
    expect(await room.call('qualityManager', 'DELETE', `/data/erp_inspection_plan/${other.id}`)).toMatchObject({ ok: true });
    expect(await room.rows('erp_inspection_plan_check', { inspection_plan: other.id })).toEqual([]);
  });

  // Rule 201, as far as one check decides it.
  it.each([
    [{ kind: 'measured' }, 'Width is measured, so it needs a lowest value, a highest value or both.'],
    [{ kind: 'measured', lowest: 5, highest: 4 }, 'The lowest value of Width is above its highest value.'],
    [{ kind: 'measured', lowest: 1.123456 }, 'The lowest value of Width has more than 5 decimals. Enter at most 5.'],
    [{ kind: 'measured', highest: 1.123456 }, 'The highest value of Width has more than 5 decimals. Enter at most 5.'],
    [{ kind: 'measured', lowest: 1, pieces: 21 }, undefined],
    [{ kind: 'measured', lowest: 1, pieces: 0 }, undefined],
  ])('a check with %o is refused', async (check, message) => {
    const answer = await add('qualityManager', 'erp_inspection_plan_check', { inspection_plan: room.idOf('LOOK'), what: 'Width', ...check });
    expect(answer).toMatchObject({ ok: false, ...(message ? { message } : {}) });
    expect(await room.rows('erp_inspection_plan_check', { inspection_plan: room.idOf('LOOK') })).toEqual([]);
  });

  it('nobody makes or deletes an inspection, a row of it, a hold or a decision by hand', async () => {
    const [inspection, hold] = [await room.inspectionRow({ item: 'LEG', quantity: 5 }), await room.holdRow({ item: 'LEG', quantity: 5 })];
    const row = await room.asSystem('erp_inspection_check', { inspection: inspection.id, line_number: 1, position: 0, what: 'Surface', kind: 'yes_or_no' });
    const decision = await room.asSystem('erp_hold_decision', { hold: hold.id, decided_on: day(), decision: 'scrap', quantity: 1, unit: 'H87', decided_by: room.people.Ana });
    for (const by of ['inspector', 'qualityManager', 'manager'] as const) {
      for (const [object, { id, ...values }] of Object.entries({ erp_inspection: inspection, erp_inspection_check: row, erp_hold: hold, erp_hold_decision: decision })) {
        expect([object, by, (await add(by, object, values)).status]).toEqual([object, by, 403]);
        expect([object, by, (await room.call(by, 'DELETE', `/data/${object}/${id}`)).status]).toEqual([object, by, 403]);
      }
      expect((await save(by, 'erp_hold_decision', decision.id, { note: 'Mine' })).status, by).toBe(403);
    }
  });

  // No permission set stops whoever registered first. Without its inspection or its hold, what waits or is held would stay so for good.
  it('nor does the owner of the installation, in any status, alone, together or from a file, who still writes a note', async () => {
    const owner = 'installer' as Role;
    Object.assign(room.tokens, { installer: await room.stack.signIn() });
    const inspections = [];
    for (const status of ['open', 'in_progress', 'done', 'cancelled']) inspections.push((await room.asSystem('erp_inspection', { id: (await room.inspectionRow({ item: 'LEG', quantity: 5 })).id, ...(status === 'open' ? {} : { status }) })).id);
    const holds = [];
    for (const status of ['open', 'decided', 'cancelled']) holds.push((await room.asSystem('erp_hold', { id: (await room.holdRow({ item: 'LEG', quantity: 5 })).id, status })).id);
    const row = await room.asSystem('erp_inspection_check', { inspection: inspections[1], line_number: 1, position: 0, what: 'Surface', kind: 'yes_or_no' });
    const there = { erp_inspection: inspections, erp_inspection_check: [row.id], erp_hold: holds };
    const wanted = { erp_inspection: { item: room.idOf('LEG'), quantity: 5, plan: room.idOf('LOOK'), kind: 'in_stock' }, erp_inspection_check: { inspection: inspections[1], what: 'Mine', kind: 'yes_or_no' }, erp_hold: { item: room.idOf('LEG'), quantity: 5, kind: 'goods', reason: 'material' } };
    const refused = { ok: false, status: 403, code: 'PERMISSION_DENIED' };
    for (const [object, ids] of Object.entries(there)) {
      for (const id of ids) expect(await room.call(owner, 'DELETE', `/data/${object}/${id}`), object).toMatchObject(refused);
      expect(await add(owner, object, wanted[object as keyof typeof wanted]), object).toMatchObject(refused);
      // Several at once, and from a file.
      for (const [path, body] of [['deleteMany', { ids }], ['createMany', [wanted[object as keyof typeof wanted]]], ['import', { format: 'json', rows: [wanted[object as keyof typeof wanted]] }]] as const) await room.call(owner, 'POST', `/data/${object}/${path}`, body);
      const operations = [...ids.map((id) => ({ object, action: 'delete', id })), { object, action: 'create', data: wanted[object as keyof typeof wanted] }];
      for (const operation of operations) expect(await room.call(owner, 'POST', '/batch', { operations: [operation], atomic: true }), `${object} ${operation.action}`).toMatchObject(refused);
      expect((await room.rows(object)).map(({ id }) => id).sort(), object).toEqual([...ids].sort());
    }
    expect(await save(owner, 'erp_inspection', inspections[0], { note: 'Behind the door' })).toMatchObject({ ok: true });
    expect(await save(owner, 'erp_inspection_check', row.id, { result: 'ok' })).toMatchObject({ ok: true });
    expect(await save(owner, 'erp_hold', holds[0], { cause: 'A blunt blade' })).toMatchObject({ ok: true });
  });

  it('nobody writes what the system keeps, neither the numbers of on hand nor what an inspection or a hold says', async () => {
    await room.receive('MAIN', [{ item: 'LEG', quantity: 5 }]);
    await room.batch('GLUE', 'L1');
    const { id: balance } = await room.at('LEG');
    const [inspection, hold] = [await room.inspectionRow({ item: 'LEG', quantity: 5, plan: 'LOOK' }), await room.holdRow({ item: 'LEG', quantity: 5 })];
    const others = [await room.inspectionRow({ item: 'LEG', quantity: 1 }), await room.inspectionRow({ item: 'LEG', quantity: 1 })];
    const check = await room.asSystem('erp_inspection_check', { inspection: inspection.id, line_number: 1, position: 0, what: 'Thickness', kind: 'measured', lowest: 1, highest: 2 });
    for (const { id } of [inspection, others[0]]) await room.asSystem('erp_inspection', { id, status: 'in_progress' });
    const { lines: [line] } = await room.draft({ type: 'issue', reason: 'scrap', from: 'MAIN', lines: [{ item: 'LEG', quantity: 1 }] });
    const mine = new Date(0).toISOString();
    const cases: [by: Parameters<typeof room.call>[0], object: string, id: string, forbidden: Record<string, unknown>][] = [
      ['qualityManager', 'erp_stock_balance', balance, { waiting: 1, held: 1, usable_here: 99 }],
      ['manager', 'erp_stock_balance', balance, { waiting: 1, held: 1, usable_here: 99 }],
      ['masterData', 'erp_batch', room.idOf('L1'), { blocked_since: mine, blocked_because: 'Mine', blocked_by: room.people.Ana }],
      ['manager', 'erp_stock_movement_line', line, { hold: hold.id }],
      [
        'qualityManager', 'erp_inspection', inspection.id,
        {
          status: 'done', quantity: 1, item: room.idOf('DESK'), plan: room.idOf('PLAN_PANEL'), inspector: room.people.Ben, started_at: mine, finished_at: mine, accepted_quantity: 5,
          rejected_quantity: 1, not_ok_quantity: 1, look_at_quantity: 1, source_reversed: true, supplier: room.idOf('BOARDMILL'), hold: hold.id,
        },
      ],
      // Each time a record that is there: a wrong id would refuse the whole request, and nothing would be tested.
      ...others.map(({ id }): (typeof cases)[number] => ['inspector', 'erp_inspection_check', check.id, { inspection: id }]),
      ['inspector', 'erp_inspection_check', check.id, { what: 'Other', lowest: 0, highest: 9, kind: 'yes_or_no', position: 7, piece: 9 }],
      [
        'qualityManager', 'erp_hold', hold.id,
        { status: 'decided', quantity: 1, left_quantity: 0, not_ok_quantity: 0, reason: 'other', what_is_wrong: 'Nothing', responsible: room.people.Ben, inspection: inspection.id, notice_title: 'Mine' },
      ],
    ];
    for (const [by, object, id, forbidden] of cases) {
      const before = await one(object, id);
      await save(by, object, id, forbidden); // refused, or taken without them: never kept
      const after = await one(object, id);
      for (const field of Object.keys(forbidden)) expect(after[field], `${object}.${field}, by ${by}`).toEqual(before[field]);
    }
  });

  it('on a new line, a hold that a person sends is not kept', async () => {
    const hold = await room.holdRow({ item: 'LEG', quantity: 5 });
    const { id } = await room.draft({ type: 'issue', reason: 'scrap', from: 'MAIN', lines: [] });
    await room.addLine(id, { item: 'LEG', quantity: 1, hold: hold.id }, 'manager');
    expect((await room.rows('erp_stock_movement_line', { stock_movement: id })).map(({ hold }) => hold ?? null)).toEqual(expect.not.arrayContaining([hold.id]));
  });

  // Rule 206: the rest of it is card 3's.
  it('a row is filled in while its inspection is in progress, and not before or after', async () => {
    const { id, inspection_number } = await room.inspectionRow({ item: 'LEG', quantity: 5 });
    const row = await room.asSystem('erp_inspection_check', { inspection: id, line_number: 1, position: 0, what: 'Surface', kind: 'yes_or_no' });
    const fill = () => save('inspector', 'erp_inspection_check', row.id, { note: 'A scratch' });
    expect(await fill()).toMatchObject({ ok: false, status: 409, message: `Start ${inspection_number} first. Then its checks can be filled in.` });
    await room.asSystem('erp_inspection', { id, status: 'in_progress' });
    expect(await fill()).toMatchObject({ ok: true });
    await room.asSystem('erp_inspection', { id, status: 'done' });
    expect(await fill()).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('cannot be changed') });
    expect(await one('erp_inspection_check', row.id)).toMatchObject({ note: 'A scratch' });
    // Nothing takes it back, not even the program.
    await expect(room.asSystem('erp_inspection', { id, status: 'open' })).rejects.toThrow(`${inspection_number} is done or cancelled, and stays so.`);
  });

  it('an inspector says where goods stand until the inspection is finished, and a quality manager writes the cause also when a hold is decided', async () => {
    const [inspection, hold] = [await room.inspectionRow({ item: 'LEG', quantity: 5 }), await room.holdRow({ item: 'LEG', quantity: 5 })];
    expect(await save('inspector', 'erp_inspection', inspection.id, { where_they_stand: 'Goods In, rack 3' })).toMatchObject({ ok: true });
    await room.asSystem('erp_inspection', { id: inspection.id, status: 'done' });
    expect(await save('inspector', 'erp_inspection', inspection.id, { where_they_stand: 'Rack 4' })).toMatchObject({ ok: false, status: 409 });
    await room.asSystem('erp_hold', { id: hold.id, status: 'decided', left_quantity: 0, shelf: null });
    expect(await save('qualityManager', 'erp_hold', hold.id, { cause: 'Loose straps', what_we_change: 'Two straps' })).toMatchObject({ ok: true });
    expect(await save('inspector', 'erp_hold', hold.id, { cause: 'Mine' })).toMatchObject({ ok: false, status: 403 });
    expect(await one('erp_hold', hold.id)).toMatchObject({ cause: 'Loose straps' });
  });

  it('usable here is what is on hand without what waits and what is held', async () => {
    await room.receive('MAIN', [{ item: 'LEG', quantity: 30 }]);
    const { id } = await room.at('LEG');
    await room.asSystem('erp_stock_balance', { id, waiting: 8, held: 2 });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 30, waiting: 8, held: 2, usable: 20 });
    await room.asSystem('erp_stock_balance', { id, waiting: 0, held: 0 });
  });
});
