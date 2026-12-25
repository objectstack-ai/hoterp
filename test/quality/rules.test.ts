import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS, type Role } from '../fixtures/stock-company';
import { workshop } from '../making/workshop';
import { openInspecting, type Inspectingroom } from './acts';

/** Rules 201 to 209 of docs/stages/06-quality/design.md, where they say more than an example shows. */
describe('Plans and inspections', () => {
  let room: Inspectingroom;
  beforeAll(async () => {
    room = await openInspecting();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.waitsAddUp();
  });

  const save = (by: Role, object: string, id: string, values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/${object}/${id}`, values);
  const remove = (by: Role, object: string, id: string) => room.call(by, 'DELETE', `/data/${object}/${id}`);
  const refused = (code: string, message?: string) => ({ ok: false, code, ...(message ? { message } : {}) });
  /** What a hook refuses: over the data API the platform answers with a code of its own, and with the message of ours. */
  const kept = (message: string) => ({ ok: false, message });
  const allowed = { ok: true };
  const received = async (item = 'PANEL', quantity = 100) => {
    await room.receipt(item, quantity);
    return (await room.inspections()).at(-1)!;
  };
  /** An inspection whose rows are filled in, all OK. */
  const filledIn = async (quantity = 100) => {
    const inspection = await received('PANEL', quantity);
    expect(await room.start(inspection.id)).toMatchObject(allowed);
    await room.fillAll(inspection.id);
    return inspection;
  };
  const upload = async (by: Role, filename: string) => {
    const { fileId, uploadUrl, method, headers } = (await room.call(by, 'POST', '/storage/upload/presigned', { filename, mimeType: 'image/png', size: 4 })).data;
    const { pathname, search } = new URL(uploadUrl, 'http://localhost');
    expect((await room.stack.raw(pathname + search, { method, headers: { authorization: `Bearer ${room.tokens[by]}`, ...headers }, body: 'file' })).ok).toBe(true);
    expect(await room.call(by, 'POST', '/storage/upload/complete', { fileId })).toMatchObject(allowed);
    return fileId as string;
  };

  describe('A plan (rule 201)', () => {
    it('that an item names stays active and is not deleted, and says which items', async () => {
      const look = room.idOf('LOOK');
      expect(await save('qualityManager', 'erp_inspection_plan', look, { active: false })).toMatchObject(
        kept('LOOK stays active, because these items are inspected by it: DESK, GLUE, OIL. Take it off them first.'),
      );
      expect(await remove('qualityManager', 'erp_inspection_plan', look)).toMatchObject(
        kept('LOOK is not deleted, because these items are inspected by it: DESK, GLUE, OIL. Take it off them first.'),
      );
      expect(await save('qualityManager', 'erp_inspection_plan', look, { instructions: 'Look at it' })).toMatchObject(allowed);
    });

    it('that is not used is made inactive or deleted, and one that has inspections is only made inactive', async () => {
      const plan = await room.plan({ name: 'Once', checks: [] });
      room.know('ONCE', plan.id);
      await room.holds('LEG', 5);
      expect(await room.inspect((await room.at('LEG')).id, 1, 'ONCE')).toMatchObject(allowed);
      expect(await remove('qualityManager', 'erp_inspection_plan', plan.id)).toMatchObject(kept('Once has inspections, so it is not deleted. Make it inactive instead.'));
      expect(await save('qualityManager', 'erp_inspection_plan', plan.id, { active: false })).toMatchObject(allowed);
      // Nobody chooses it any more, and what is open is still inspected by it.
      const inactive = { ok: false, code: 'INSPECTION_PLAN_INACTIVE', message: 'The inspection plan Once is inactive. Choose another one, or make it active first.' };
      expect(await room.inspect((await room.at('LEG')).id, 1, 'ONCE')).toMatchObject(inactive);
      const [{ id }] = await room.inspections();
      expect(await room.choose(id, 'ONCE')).toMatchObject(inactive);
      expect(await save('qualityManager', 'erp_item', room.idOf('LEG'), { inspect_when_received: plan.id })).toMatchObject(kept(inactive.message));
      expect(await save('qualityManager', 'erp_item', room.idOf('DESK'), { inspect_when_returned: plan.id })).toMatchObject(kept(inactive.message));
      expect(await room.start(id)).toMatchObject(allowed);
      expect(await room.finish(id)).toMatchObject(allowed);
      const other = await room.plan({ name: 'Never', checks: [{ what: 'Colour', kind: 'yes_or_no' }] });
      expect(await remove('qualityManager', 'erp_inspection_plan', other.id)).toMatchObject(allowed);
    });

    it('has room for 50 checks and for 200 rows', async () => {
      const add = (plan: string, check: Record<string, unknown>) => room.call('qualityManager', 'POST', '/data/erp_inspection_plan_check', { inspection_plan: plan, what: 'Width', ...check });
      const full = await room.plan({ name: 'Fifty', checks: Array.from({ length: 50 }, (_, i) => ({ what: `Check ${i}`, kind: 'yes_or_no' })) });
      expect(await add(full.id, { kind: 'yes_or_no' })).toMatchObject(kept('Fifty already has 50 checks, and a plan has no more than that.'));
      const wide = await room.plan({ name: 'Wide', checks: Array.from({ length: 10 }, (_, i) => ({ what: `Width ${i}`, kind: 'measured', lowest: 1, pieces: i ? 20 : 19 })) });
      expect(await add(wide.id, { kind: 'yes_or_no' })).toMatchObject(allowed);
      const message = 'With "Width", an inspection by Wide would have 201 rows to fill in. It has 200 at most: one for each yes or no, and one for each piece that is measured.';
      expect(await add(wide.id, { kind: 'yes_or_no' })).toMatchObject(kept(message));
      const [first] = await room.checksOf('erp_inspection_plan', wide.id);
      expect(await save('qualityManager', 'erp_inspection_plan_check', first.id, { pieces: 20 })).toMatchObject({ ok: false, message: expect.stringContaining('would have 201 rows') });
      expect(await room.checksOf('erp_inspection_plan', wide.id)).toHaveLength(11);
      // 199 pieces and one yes or no are copied to an inspection.
      await room.holds('LEG', 100);
      room.know('WIDE', wide.id);
      const inspected = await room.inspect((await room.at('LEG')).id, 100, 'WIDE');
      expect(await room.start(inspected.data.id)).toMatchObject(allowed);
      expect((await room.checksOf('erp_inspection', inspected.data.id)).map(({ position }) => position)).toEqual(Array.from({ length: 200 }, (_, i) => i));
    });
  });

  describe('A row (rule 206)', () => {
    it('that is measured gets its result from its value, whatever comes along with it', async () => {
      const { id } = await received();
      await room.start(id);
      const row = async () => (await room.checksOf('erp_inspection', id))[1];
      const { id: check } = await row();
      expect(await room.fill(check, { result: 'ok' })).toMatchObject(kept('Whether "Thickness" is OK follows from its value. Enter the value.'));
      expect(await room.fill(check, { value: 18, result: 'not_ok' })).toMatchObject(kept('Whether "Thickness" is OK follows from its value. Enter the value.'));
      expect(await room.fill(check, { value: 18, result: null })).toMatchObject(allowed);
      expect(await row()).toMatchObject({ value: 18, result: 'ok' });
      // A table sends the result it shows together with another value.
      expect(await room.fill(check, { value: 19, result: 'ok' })).toMatchObject(allowed);
      expect(await row()).toMatchObject({ value: 19, result: 'not_ok' });
      expect(await room.fill(check, { note: 'Too thick' })).toMatchObject(allowed);
      expect(await row()).toMatchObject({ value: 19, result: 'not_ok', note: 'Too thick' });
      expect(await room.fill(check, { value: 18.123456 })).toMatchObject({ ok: false, message: expect.stringContaining('more than 5 decimals') });
    });

    it('with limits below zero, or only one, is compared exactly', async () => {
      const plan = await room.plan({ name: 'Cold', checks: [{ what: 'Cold', kind: 'measured', highest: -0.1, pieces: 1 }, { what: 'Warm', kind: 'measured', lowest: 0.3, pieces: 1 }] });
      room.know('COLD', plan.id);
      await room.holds('LEG', 5);
      const { data } = await room.inspect((await room.at('LEG')).id, 1, 'COLD');
      await room.start(data.id);
      const [cold, warm] = await room.checksOf('erp_inspection', data.id);
      for (const [row, value, result] of [[cold, -0.1, 'ok'], [cold, -0.09999, 'not_ok'], [cold, -5, 'ok'], [warm, 0.1 + 0.2, 'ok'], [warm, 0.29999, 'not_ok'], [warm, 0, 'not_ok']] as const) {
        expect(await room.fill(row.id, { value: Math.round(value * 1e5) / 1e5 })).toMatchObject(allowed);
        expect((await room.checksOf('erp_inspection', data.id)).find(({ id }) => id === row.id), String(value)).toMatchObject({ result });
      }
    });

    it('that is a yes or a no has a result and no value', async () => {
      const { id } = await received();
      await room.start(id);
      const [surface] = await room.checksOf('erp_inspection', id);
      expect(await room.fill(surface.id, { value: 3 })).toMatchObject(kept('"Surface" is not measured, so it has no value. Enter the result.'));
      for (const result of ['ok', 'not_ok', 'does_not_apply']) expect(await room.fill(surface.id, { result })).toMatchObject(allowed);
    });

    // The device is one of the machines of the equipment half.
    it('EX-06-119 the caliper', async () => {
      const machine = async (code: string) => (await room.create('maintenanceManager', 'erp_equipment', { code, name: `Caliper ${code}`, responsible: room.people.Ana })).id as string;
      const calibration = (equipment: string, others: Record<string, unknown> = {}) =>
        room.create('maintenanceManager', 'erp_maintenance_plan', { equipment, name: 'Calibration', every: 1, every_unit: 'years', first_due_on: day(-1), certificate_required: true, ...others });
      const [first, second, old] = [await machine('CAL-1'), await machine('CAL-2'), await machine('CAL-3')];
      const yearly = await calibration(first);
      await calibration(old, { first_due_on: day(100) });
      const press = (object: string, action: string, id: string) => room.press(object, action, id, 'technician');
      expect(await press('erp_maintenance_plan', 'erp_make_maintenance_job_now', yearly.id)).toMatchObject(allowed);
      const plan = await room.plan({ name: 'With a caliper', checks: [{ what: 'Thickness', kind: 'measured', lowest: 1, pieces: 2, device_needed: true }] });
      room.know('CALIPER', plan.id);
      await room.holds('LEG', 5);
      const { data } = await room.inspect((await room.at('LEG')).id, 5, 'CALIPER');
      await room.start(data.id);
      const [row, other] = await room.checksOf('erp_inspection', data.id);
      const values = async () => Number((await room.checksOf('erp_inspection', data.id))[0].value ?? 0);

      const overdue = kept(`Caliper CAL-1 (CAL-1) is to be calibrated first: Calibration was due on ${day(-1)}.`);
      expect(await room.fill(row.id, { value: 5, device: first })).toMatchObject(overdue);
      expect(await room.fill(row.id, { value: 5, device: second })).toMatchObject(
        kept('Caliper CAL-2 (CAL-2) has no active maintenance plan that asks for a certificate, so nobody can say that it is calibrated.'),
      );
      expect(await room.fill(row.id, { value: 5 })).toMatchObject(kept('"Thickness" needs a calibrated device. Choose the one you measure with.'));
      expect(await values()).toBe(0);
      // Due today is not overdue.
      expect(await save('maintenanceManager', 'erp_maintenance_plan', yearly.id, { first_due_on: day() })).toMatchObject(allowed);
      expect(await room.fill(other.id, { value: 5, device: first })).toMatchObject(allowed);
      expect(await save('maintenanceManager', 'erp_maintenance_plan', yearly.id, { first_due_on: day(-1) })).toMatchObject(allowed);
      // It is looked at when a value or a device is saved, and not when something else is.
      expect(await room.fill(other.id, { note: 'Twice' })).toMatchObject(allowed);
      expect(await room.fill(other.id, { value: 6 })).toMatchObject(overdue);
      expect(await room.fill(other.id, { device: null })).toMatchObject(kept('"Thickness" needs a calibrated device. Choose the one you measure with.'));

      const [job] = await room.rows('erp_maintenance_job', { plan: yearly.id });
      expect(await save('technician', 'erp_maintenance_job', job.id, { certificate: await upload('technician', 'certificate.png') })).toMatchObject(allowed);
      expect(await press('erp_maintenance_job', 'erp_finish_maintenance', job.id)).toMatchObject(allowed);
      expect(await room.fill(row.id, { value: 5, device: first })).toMatchObject(allowed);
      expect(await values()).toBe(5);

      expect(await save('maintenanceManager', 'erp_equipment', old, { active: false })).toMatchObject(allowed);
      expect(await room.fill(row.id, { device: old })).toMatchObject(kept('Caliper CAL-3 (CAL-3) is inactive, so nothing is measured with it.'));
    });

    it('EX-06-184 the caliper by its meter', async () => {
      const { id: device } = await room.create('maintenanceManager', 'erp_equipment', { code: 'CAL-4', name: 'Caliper', responsible: room.people.Ana, meter_unit: UNITS.piece });
      const reads = async (value: number) => expect(await room.press('erp_equipment', 'erp_enter_maintenance_reading', device, 'technician', { value })).toMatchObject(allowed);
      await reads(1);
      // Another plan of the same device goes by time and is not due: neither hides the other.
      const byRun = await room.create('maintenanceManager', 'erp_maintenance_plan', { equipment: device, name: 'Calibration', every_run: 500, first_due_run: 500, certificate_required: true });
      await room.create('maintenanceManager', 'erp_maintenance_plan', { equipment: device, name: 'Yearly', every: 1, every_unit: 'years', first_due_on: day(100), certificate_required: true });
      const plan = await room.plan({ name: 'With a caliper that counts', checks: [{ what: 'Thickness', kind: 'measured', lowest: 1, device_needed: true }] });
      room.know('COUNTING', plan.id);
      await room.holds('LEG', 5);
      const { data } = await room.inspect((await room.at('LEG')).id, 5, 'COUNTING');
      await room.start(data.id);
      const [row] = await room.checksOf('erp_inspection', data.id);

      await reads(499);
      expect(await room.fill(row.id, { value: 5, device })).toMatchObject(allowed);
      await reads(500);
      expect(await room.fill(row.id, { value: 6 })).toMatchObject(allowed);
      await reads(501);
      expect(await room.fill(row.id, { value: 7 })).toMatchObject(kept('Caliper (CAL-4) is to be calibrated first: Calibration was due at a run of 500.'));

      expect(await room.press('erp_maintenance_plan', 'erp_make_maintenance_job_now', byRun.id, 'technician')).toMatchObject(allowed);
      const [job] = await room.rows('erp_maintenance_job', { plan: byRun.id });
      expect(await save('technician', 'erp_maintenance_job', job.id, { certificate: await upload('technician', 'certificate.png') })).toMatchObject(allowed);
      expect(await room.press('erp_maintenance_job', 'erp_finish_maintenance', job.id, 'technician', { reading: 501 })).toMatchObject(allowed);
      expect((await room.rows('erp_maintenance_plan', { id: byRun.id })).map(({ next_due_run }) => Number(next_due_run))).toEqual([1001]);
      expect(await room.fill(row.id, { value: 7 })).toMatchObject(allowed);
    });
  });

  describe('Start and Choose Another Plan (rule 205)', () => {
    it('whoever comes too late is told who started it', async () => {
      const { id, inspection_number } = await received();
      expect(await room.start(id, 'qualityManager')).toMatchObject(allowed);
      const [{ name }] = await room.rows('sys_user', { id: room.people.Ana });
      expect(await room.start(id)).toMatchObject(refused('INSPECTION_STARTED', `${inspection_number} is already in progress. ${name} started it.`));
      expect(await room.checksOf('erp_inspection', id)).toHaveLength(4);
      // Whoever started it has left.
      await room.asSystem('erp_inspection', { id, inspector: null });
      expect(await room.start(id)).toMatchObject(refused('INSPECTION_STARTED', `${inspection_number} is already in progress.`));
    });

    it('every row has the picture of how to do it', async () => {
      const picture = await upload('qualityManager', 'surface.png');
      const plan = await room.plan({ name: 'With a picture', checks: [{ what: 'Surface', kind: 'yes_or_no', picture }, { what: 'Thickness', kind: 'measured', lowest: 1, pieces: 2 }] });
      room.know('PICTURED', plan.id);
      await room.holds('LEG', 5);
      const { data } = await room.inspect((await room.at('LEG')).id, 5, 'PICTURED');
      expect(await room.start(data.id)).toMatchObject(allowed);
      expect((await room.checksOf('erp_inspection', data.id)).map(({ how_to_picture }) => Boolean(how_to_picture))).toEqual([true, false, false]);
    });

    it('another plan needs a note, takes the rows away, and is kept with its note', async () => {
      const { id, inspection_number, where_they_stand } = await received();
      expect(where_they_stand ?? null).toBeNull();
      await save('inspector', 'erp_inspection', id, { note: 'Behind the door' });
      await room.start(id);
      await room.fillAll(id);
      expect(await room.choose(id, 'LOOK', '  ')).toMatchObject({ ok: false, status: 400 });
      expect(await room.choose(id, 'LOOK')).toMatchObject(allowed);
      expect(await room.one(id)).toMatchObject({
        status: 'open', inspector: null, started_at: null, look_at_quantity: null, plan: room.idOf('LOOK'), note: `Behind the door\n${day()}, PANEL → LOOK: No caliper today`,
      });
      expect(await room.checksOf('erp_inspection', id)).toEqual([]);
      expect(await room.finish(id)).toMatchObject(allowed);
      expect(await room.one(id)).toMatchObject({ look_at_quantity: 100, inspector: expect.any(String), started_at: expect.anything() });
      expect(await room.choose(id, 'LOOK')).toMatchObject(refused('INSPECTION_CLOSED', `${inspection_number} is already done.`));
      expect(await room.start(id)).toMatchObject(refused('INSPECTION_CLOSED'));
    });
  });

  describe('Finish (rule 207)', () => {
    it('names everything that is missing at once', async () => {
      const { id, inspection_number } = await received();
      await room.start(id);
      const [surface, thickness] = await room.checksOf('erp_inspection', id);
      await room.fill(surface.id, { result: 'not_ok' });
      await room.fill(thickness.id, { value: 30 });
      expect(await room.finish(id, { rejected: 5 })).toMatchObject(refused('INSPECTION_INCOMPLETE', [
        'Enter a result for Thickness 2, Thickness 3.', 'Write a note on Surface, Thickness 1: what is not OK.', 'Choose the reason why goods are rejected.',
        `${inspection_number} is not finished yet.`,
      ].join('\n')));
      // An open one is started with it, and not when it is refused.
      const other = await received();
      expect(await room.finish(other.id)).toMatchObject(refused('INSPECTION_INCOMPLETE', 'Enter a result for Surface, Thickness 1, Thickness 2, Thickness 3.'));
      expect(await room.one(other.id)).toMatchObject({ status: 'open' });
      expect(await room.checksOf('erp_inspection', other.id)).toEqual([]);
    });

    it('asks for a quantity where a reason, a text or a picture is given, and for a possible one', async () => {
      const { id, inspection_number } = await filledIn(5);
      const missing = refused('INSPECTION_INCOMPLETE', 'Enter how much is rejected, or leave out the reason, what is wrong and the pictures.');
      for (const given of [{ reason: 'material' }, { what_is_wrong: 'A scratch' }, { pictures: [await upload('inspector', 'scratch.png')] }]) expect(await room.finish(id, given)).toMatchObject(missing);
      expect(await room.finish(id, { rejected: 6, reason: 'material' })).toMatchObject(
        refused('QUANTITY_NOT_POSSIBLE', `6 PANEL-18 cannot be rejected, because ${inspection_number} is about 5.`),
      );
      expect(await room.finish(id, { rejected: 0.5, reason: 'material' })).toMatchObject(refused('QUANTITY_NOT_POSSIBLE', 'PANEL-18 is counted in whole numbers, so 0.5 is not possible.'));
      expect(await room.finish(id, { rejected: -1, reason: 'material' })).toMatchObject(refused('QUANTITY_NOT_POSSIBLE', 'What is rejected is zero or more.'));
      expect(await room.finish(id)).toMatchObject(allowed);
      expect(await room.finish(id)).toMatchObject(refused('INSPECTION_CLOSED', `${inspection_number} is already done.`));
    });

    it('takes a reason of the list only, and what is wrong without blanks around it', async () => {
      const { id } = await filledIn();
      expect(await room.finish(id, { rejected: 2, reason: 'banana' })).toMatchObject(refused('HOLD_REASON_NOT_POSSIBLE', 'Choose one of the reasons in the list.'));
      expect(await room.one(id)).toMatchObject({ status: 'in_progress' });
      expect(await room.finish(id, { rejected: 2, reason: 'material', what_is_wrong: '   ' })).toMatchObject(allowed);
      expect(await room.holdOf(id)).toMatchObject({ reason: 'material', what_is_wrong: null });
    });

    it('names nobody as responsible for the hold who is banned', async () => {
      const setBanned = (banned: boolean) => room.asSystem('sys_user', { id: room.people.Ana, banned });
      const [first, second] = [await filledIn(), await filledIn()];
      expect(await room.finish(first.id, { rejected: 1, reason: 'material' })).toMatchObject(allowed);
      expect(await room.holdOf(first.id)).toMatchObject({ responsible: room.people.Ana });
      await setBanned(true);
      const answer = await room.finish(second.id, { rejected: 1, reason: 'material' });
      await setBanned(false);
      expect(answer).toMatchObject(allowed);
      expect((await room.holdOf(second.id)).responsible ?? null).toBeNull();
    });

    it('the hold has the pictures of the rows that are not OK, and then those given to Finish', async () => {
      const [mine, wrong, more, theirs] = [
        await upload('inspector', 'fine.png'), await upload('inspector', 'wrong.png'), await upload('inspector', 'more.png'), await upload('clerk', 'theirs.png'),
      ];
      const { id } = await filledIn();
      const [surface, thickness] = await room.checksOf('erp_inspection', id);
      expect(await room.fill(surface.id, { result: 'ok', picture: mine })).toMatchObject(allowed);
      expect(await room.fill(thickness.id, { value: 30, note: 'Too thick', picture: wrong })).toMatchObject(allowed);
      expect(await room.finish(id, { rejected: 1, reason: 'material', pictures: [theirs] })).toMatchObject(refused('PICTURE_NOT_FOUND'));
      expect(await room.finish(id, { rejected: 1, reason: 'material', pictures: [more] })).toMatchObject(allowed);
      // The platform gives the hold a copy of a picture that is on a row already, so they are told apart by their names.
      const { pictures } = await room.holdOf(id);
      const names = await Promise.all((pictures as (string | { id: string })[]).map(async (picture) => (await room.rows('sys_file', { id: typeof picture === 'string' ? picture : picture.id }))[0].name));
      expect(names).toEqual(['wrong.png', 'more.png']);
      expect((await room.checksOf('erp_inspection', id))[1].picture).toBeTruthy();
    });

    it('moves nothing, so a closed day refuses neither it nor what is rejected', async () => {
      const { id } = await filledIn();
      await room.closeThrough(day());
      expect(await room.finish(id, { rejected: 3, reason: 'wrong_goods' })).toMatchObject(allowed);
      expect(await room.quantities()).toEqual([100]);
    });

    it('reserves only what is accepted, and only while the sales order still wants it', async () => {
      const bought = async () => {
        const sale = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'PANEL', quantity: 10 }] });
        const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity: 10, sales_order_line: sale.lines[0] }] });
        await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity: 10 }] });
        return { sale, inspection: (await room.inspections()).at(-1)! };
      };
      const nothing = await bought();
      await room.finished(nothing.inspection.id, 10);
      expect(await room.line('sales', nothing.sale.lines[0])).toMatchObject({ reserved: 0 });
      const cancelled = await bought();
      await room.did('sales', 'cancel', cancelled.sale);
      await room.finished(cancelled.inspection.id);
      expect(await room.line('sales', cancelled.sale.lines[0])).toMatchObject({ reserved: 0 });
      const wanted = await bought();
      await room.finished(wanted.inspection.id);
      expect(await room.line('sales', wanted.sale.lines[0])).toMatchObject({ reserved: 10 });
      await room.ordersAddUp();
    });

    it('reserves what is accepted for the material of a work order in the same way, up to what it still needs', async () => {
      const press = async (action: string, id: string) => expect(await room.press('erp_work_order', action, id, 'production')).toMatchObject(allowed);
      const bought = async (quantity = 10) => {
        const { id } = await workshop(room as never).draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
        await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Make', reported: true });
        const material = await room.create('production', 'erp_work_order_material', { work_order: id, item: room.idOf('PANEL'), base_quantity: 1, how_taken: 'by_hand' });
        await press('erp_release_work_order', id);
        const order = await room.confirmed('purchase', { with: 'BOARDMILL', lines: [{ item: 'PANEL', quantity, work_order_material: material.id }] });
        await room.received({ with: 'BOARDMILL', lines: [{ for: order.lines[0], quantity }] });
        const reserved = async () => Number((await room.rows('erp_work_order_material', { id: material.id }))[0].reserved_quantity);
        return { id, inspection: (await room.inspections()).at(-1)!, reserved };
      };
      const some = await bought();
      expect(await some.reserved()).toBe(0);
      await room.finished(some.inspection.id, 4);
      expect(await some.reserved()).toBe(6);
      const nothing = await bought();
      await room.finished(nothing.inspection.id, 10);
      expect(await nothing.reserved()).toBe(0);
      const more = await bought(12);
      await room.finished(more.inspection.id);
      expect(await more.reserved()).toBe(10);
      const cancelled = await bought();
      await press('erp_cancel_work_order', cancelled.id);
      await room.finished(cancelled.inspection.id);
      expect(await cancelled.reserved()).toBe(0);
      await room.ordersAddUp();
    });
  });

  describe('Accept (rule 207)', () => {
    it('leaves alone what has checks, is started or is done, and says so', async () => {
      expect(await room.accept([])).toMatchObject(refused('DOCUMENT_NOT_FOUND'));
      const [open, started, done] = [await received('OIL', 1), await received('OIL', 2), await received('OIL', 3)];
      const panel = await received();
      await room.start(started.id);
      await room.finish(done.id);
      const alone = [started, done, panel];
      expect(await room.accept(alone.map(({ id }) => id))).toMatchObject(refused('NOTHING_ACCEPTED', [
        `These have checks to fill in, so they are finished one by one: ${panel.inspection_number}.`,
        `These are in progress already, so they are finished one by one: ${started.inspection_number}.`,
        `These are done or cancelled already: ${done.inspection_number}.`, 'Nothing was accepted.',
      ].join('\n')));
      expect(await room.accept([panel.id])).toMatchObject(refused('NOTHING_ACCEPTED', `These have checks to fill in, so they are finished one by one: ${panel.inspection_number}.`));
      expect(await room.accept([...alone, open].map(({ id }) => id))).toMatchObject({ ok: true, data: { accepted: 1, left: 0, left_alone: alone.map((one) => one.inspection_number).join(', ') } });
      expect(await room.one(open.id)).toMatchObject({ status: 'done', accepted_quantity: 1, rejected_quantity: 0, inspector: expect.any(String) });
      const last = await received('OIL', 1);
      const answer = await room.accept([last.id]);
      expect(answer).toMatchObject({ ok: true, data: { accepted: 1 } });
      expect(answer.data.outcome).toBeUndefined();
    });

    it('accepts at most 100 at a press, the oldest first, and says how many are left', async () => {
      const draft = await room.draft({ type: 'receipt', to: 'MAIN', supplier: room.idOf('BOARDMILL'), lines: [] }, 'manager');
      await room.stack.seed('erp_stock_movement_line', Array.from({ length: 103 }, (_, i) => (
        { stock_movement: draft.id, line_number: i + 1, item: room.idOf('OIL'), quantity: 1, unit: UNITS.litre, base_units_per_unit: 1, base_quantity: 1 })));
      const posted = await room.post(draft.id, 'manager');
      expect(posted, posted.message).toMatchObject({ ok: true, data: { to_inspect: 103 } });
      const ids = (await room.inspections()).map(({ id }) => id);
      const first = await room.accept([...ids].reverse());
      const { accepted, left } = first.data;
      expect(first).toMatchObject({ ok: true, data: { outcome: 'more' } });
      expect(accepted + left).toBe(103);
      expect(accepted).toBeLessThanOrEqual(100);
      const states = (await room.inspections()).map(({ status }) => status);
      expect(states).toEqual([...Array(accepted).fill('done'), ...Array(left).fill('open')]);
    }, 60_000);
  });

  it('a part that is split off is what is asked for, for a possible quantity only (rule 208)', async () => {
    const { id } = await received('OIL', 2.5);
    await save('inspector', 'erp_inspection', id, { where_they_stand: 'Rack 3', note: 'It smells' });
    expect(await room.split(id, 0)).toMatchObject(refused('QUANTITY_NOT_POSSIBLE', 'Enter a quantity above zero.'));
    expect(await room.split(id, 1.2345)).toMatchObject(refused('QUANTITY_NOT_POSSIBLE', '1.2345 has more decimals than the 3 of OIL.'));
    expect(await room.split(id, 2.5)).toMatchObject(refused('QUANTITY_NOT_POSSIBLE'));
    expect(await room.split(id, 2.499)).toMatchObject(allowed);
    expect((await room.inspections()).map(({ quantity, where_they_stand, note }) => [quantity, where_they_stand, note])).toEqual([[0.001, 'Rack 3', 'It smells'], [2.499, 'Rack 3', 'It smells']]);
  });

  it('Inspect Goods is not refused for what is reserved, and says when less is usable than that (rules 209 and 212)', async () => {
    await room.holds('LEG', 10);
    const sale = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 9 }] });
    await room.did('sales', 'reserve', sale);
    const { id } = await room.at('LEG');
    expect((await room.inspect(id, 1)).data.outcome).toBeUndefined();
    expect(await room.inspect(id, 3)).toMatchObject({ ok: true, data: { outcome: 'reserved_beyond', beyond: '3' } });
    expect(await room.line('sales', sale.lines[0])).toMatchObject({ reserved: 9 });
    expect(await room.at('LEG')).toMatchObject({ on_hand: 10, waiting: 4, usable: 6 });
    expect(await room.inspect(id, 0)).toMatchObject(refused('QUANTITY_NOT_POSSIBLE', 'Enter a quantity above zero.'));
  });

  it('a customer who returns goods by a movement has them inspected, and a transfer or a service has nothing inspected (rule 202)', async () => {
    await room.receipt('DESK', 2, { reason: 'returned_by_customer', supplier: undefined, customer: room.idOf('NORTH') });
    expect((await room.inspections()).map(({ kind, customer, quantity }) => [kind, room.codeOf(customer), quantity])).toEqual([['returned_by_customer', 'NORTH', 2]]);
    const [{ id }] = await room.inspections();
    await room.finish(id);
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 2 }] });
    expect(await room.at('DESK', 'SHOP')).toMatchObject({ on_hand: 2, waiting: 0 });
    expect(await room.inspections()).toHaveLength(1);
  });

  it('a receipt for an order from a trusted supplier is not inspected (rule 202)', async () => {
    const from = async (supplier: string) => {
      const order = await room.confirmed('purchase', { with: supplier, lines: [{ item: 'PANEL', quantity: 5 }, { item: 'LEG', quantity: 5 }] });
      const receipt = await room.draftGoods('purchase', { with: supplier, lines: order.lines.map((line) => ({ for: line, quantity: 5 })) });
      return (await room.postGoods('purchase', receipt)).data;
    };
    expect((await from('QUICKBOARDS')).outcome).toBeUndefined();
    expect(await from('BOARDMILL')).toMatchObject({ outcome: 'to_inspect', to_inspect: 1 });
    expect(await room.at('PANEL')).toMatchObject({ on_hand: 10, waiting: 5 });
  });

  // EX-06-144, the part of inspections. Who may press which button is in buttons.test.ts.
  it('EX-06-144 who may start and finish', async () => {
    for (const [by, may] of [['employee', false], ['clerk', false], ['inspector', true], ['qualityManager', true]] as const) {
      const { id } = await received('OIL', 1);
      expect((await room.start(id, by)).ok, by).toBe(may);
      expect((await room.finish(id, {}, by)).ok, by).toBe(may);
    }
  });
});
