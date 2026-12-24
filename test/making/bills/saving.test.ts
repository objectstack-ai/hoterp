import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { BILL, LINE, notSaved, OPERATION, openBench, refused } from './bench';
import { BILL_OF_DESK } from '../workshop';

/** Rules 101 and 103 of docs/stages/04/design.md, and rules 4 and 50 for the items that a bill names. */
describe('A bill of materials as it is saved', () => {
  let bench: Awaited<ReturnType<typeof openBench>>;
  beforeAll(async () => {
    bench = await openBench();
  });
  afterAll(() => bench?.close());
  beforeEach(() => bench.empty());
  afterEach(() => bench.holds());

  it('gets the next version of its product, the unit of the product, and how each material is taken', async () => {
    const desk = await bench.draftBill({ item: 'DESK', lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }, { item: 'GLUE', quantity: 0.05 }] });
    expect(await bench.bill(desk.id)).toMatchObject({ version: 1, item_code: 'DESK', base_unit: UNITS.piece, makes: 1, may_exceed_percent: 0, status: 'draft', name: 'DESK · 1' });
    expect((await bench.linesOf(desk.id)).map(({ unit, base_unit, how_taken, waste_percent, base_quantity }) => [unit, base_unit, how_taken, Number(waste_percent), base_quantity])).toEqual([
      [UNITS.box, UNITS.piece, 'when_reported', 0, null],
      [UNITS.kilogram, UNITS.kilogram, 'by_hand', 0, null],
    ]);
    const [second, top] = [await bench.draftBill({ item: 'DESK', lines: [] }), await bench.draftBill({ item: 'TOP', lines: [] })];
    expect([(await bench.bill(second.id)).name, (await bench.bill(top.id)).name]).toEqual(['DESK · 2', 'TOP · 1']);
    // Somebody took by hand what could be taken when reported, and that stays.
    expect(await bench.edit(LINE, desk.lines[0], { how_taken: 'by_hand' })).toMatchObject({ ok: true });
    expect(await bench.edit(LINE, desk.lines[0], { quantity: 2 })).toMatchObject({ ok: true });
    expect((await bench.linesOf(desk.id))[0]).toMatchObject({ how_taken: 'by_hand', quantity: 2 });
  });

  it('a person does not write the version, the status or what a line comes to', async () => {
    const { id } = await bench.create('production', BILL, { item: bench.idOf('DESK'), version: 7, status: 'active', item_code: 'TOP', active_key: 'x' });
    expect(await bench.bill(id)).toMatchObject({ version: 1, status: 'draft', item_code: 'DESK', active_key: null });
    const line = await bench.create('production', LINE, { bill: id, item: bench.idOf('LEG'), quantity: 4, base_quantity: 9, line_number: 9 });
    expect(await bench.row(LINE, line.id)).toMatchObject({ line_number: 1, base_quantity: null });
  });

  it('another product makes it the next version of that one, unless a line has it', async () => {
    await bench.draftBill({ item: 'TOP', lines: [] });
    const { id } = await bench.draftBill({ item: 'DESK', lines: [{ item: 'LEG', quantity: 4 }] });
    expect(await bench.edit(BILL, id, { item: bench.idOf('LEG') })).toMatchObject(
      notSaved('Line 1: LEG is what this bill of materials makes, so it cannot be one of its materials.'));
    expect(await bench.edit(BILL, id, { item: bench.idOf('TOP') })).toMatchObject({ ok: true });
    expect(await bench.bill(id)).toMatchObject({ item_code: 'TOP', version: 2, name: 'TOP · 2' });
  });

  it('EX-04-88 parts of a box', async () => {
    const { id } = await bench.draftBill({ item: 'DESK', lines: [{ item: 'SCREW', quantity: 0.335, unit: UNITS.box }] });
    const parts = [await bench.addLine(id, { item: 'SCREW', quantity: 0.3333, unit: UNITS.box }), await bench.addLine(id, { item: 'SCREW', quantity: 0.001, unit: UNITS.box })];
    expect(parts.map(({ message }) => message)).toEqual(['66.66', '0.2'].map((quantity) => expect.stringContaining(`SCREW is kept in whole numbers, so ${quantity} is not possible. Write the bill of materials for more pieces`)));
    expect(await bench.call('production', 'POST', `/data/${BILL}`, { item: bench.idOf('DESK'), makes: 0.5 })).toMatchObject(
      notSaved('DESK is kept in whole numbers, so 0.5 is not possible.'));
    expect(await bench.edit(BILL, id, { makes: 0.5 })).toMatchObject(notSaved('DESK is kept in whole numbers, so 0.5 is not possible.'));
    await bench.activated(id);
    expect((await bench.linesOf(id))[0]).toMatchObject({ base_units_per_unit: 200, base_quantity: 67 });
  });

  it.each<[string, Record<string, unknown>, string]>([
    ['a service', { item: 'ASSEMBLY', quantity: 1 }, 'Line 1: ASSEMBLY is a service, and a service is never in stock.'],
    ['nothing', { item: 'LEG', quantity: 0 }, 'LEG must be above zero'],
    ['half a leg', { item: 'LEG', quantity: 0.5 }, 'so 0.5 is not possible. Write the bill of materials for more pieces, such as for 2 if one of them needs half.'],
    ['too fine a quantity', { item: 'OIL', quantity: 0.0005 }, '0.0005 of OIL has more decimals than the 3'],
    ['a unit that the item does not have', { item: 'LEG', quantity: 1, unit: UNITS.box }, 'XBX is not the code of a unit of LEG'],
  ])('a line is refused with %s', async (_, line, message) => {
    const { id } = await bench.draftBill({ item: 'DESK', lines: [] });
    const answer = await bench.addLine(id, line);
    expect(answer).toMatchObject({ ok: false, status: 400 });
    expect(answer.message).toContain(message);
    expect(await bench.linesOf(id)).toEqual([]);
  });

  it.each([[LINE, { waste_percent: 100.01 }], [LINE, { waste_percent: -1 }], [LINE, { waste_percent: 1.005 }], [BILL, { may_exceed_percent: 101 }], [BILL, { makes: 0 }], [BILL, { makes: -1 }],
    [OPERATION, { minutes: -1 }], [OPERATION, { setup_minutes: -0.5 }]] as const)('%s is refused with %j', async (object, values) => {
    const { id, lines, operations } = await bench.draftBill(BILL_OF_DESK);
    const answer = await bench.edit(object, { [BILL]: id, [LINE]: lines[2], [OPERATION]: operations[10] }[object], values);
    expect(answer).toMatchObject({ ok: false, status: 400 });
  });

  it('is not for a service', async () => {
    expect(await bench.call('production', 'POST', `/data/${BILL}`, { item: bench.idOf('ASSEMBLY') })).toMatchObject(notSaved('ASSEMBLY is a service, and a service is never in stock.'));
  });

  describe('New Version', () => {
    it('is a draft with the same materials and operations, on its own operations, with the next number', async () => {
      const first = await bench.active({ ...BILL_OF_DESK, may_exceed_percent: 2.5, note: 'Oak', lines: BILL_OF_DESK.lines.map((line, i) => (i === 1 ? { ...line, operation: 20 } : line)) });
      await bench.draftBill({ item: 'DESK', lines: [] });
      const answer = await bench.newVersion(first.id);
      expect(answer).toMatchObject({ ok: true, data: { version: 3 } });
      const id = answer.data.id;
      expect(await bench.bill(id)).toMatchObject({ status: 'draft', version: 3, name: 'DESK · 3', item_code: 'DESK', makes: 1, may_exceed_percent: 2.5, note: 'Oak', base_unit: UNITS.piece });
      const plain = ({ line_number, item, quantity, unit, base_unit, waste_percent, how_taken }: Record<string, any>) => ({ line_number, item, quantity, unit, base_unit, waste_percent, how_taken });
      const [old, copied] = [await bench.linesOf(first.id), await bench.linesOf(id)];
      expect(copied.map(plain)).toEqual(old.map(plain));
      expect(copied.map(({ base_quantity }) => base_quantity)).toEqual([null, null, null, null]);
      const operations = await bench.operationsOf(id);
      expect(operations.map(({ operation_number, name, setup_minutes, minutes, reported, work_center }) => [operation_number, name, setup_minutes, minutes, Boolean(reported), work_center])).toEqual([
        [10, 'Assemble', 5, 12, true, await bench.workCenter('BENCH')], [20, 'Check', 0, 3, true, await bench.workCenter('CHECK')],
      ]);
      expect(copied.map(({ operation }) => operation ?? null)).toEqual([null, operations[1].id, null, null]);
      // It goes on where the lines of the old one end.
      expect(await bench.create('production', LINE, { bill: id, item: bench.idOf('OIL'), quantity: 1 })).toMatchObject({ line_number: 5 });
      expect((await bench.bill(first.id)).status).toBe('active');
      await bench.activated(id);
    });

    it('says that the attachments stay behind, those of an operation too', async () => {
      const first = await bench.active(BILL_OF_DESK);
      expect((await bench.newVersion(first.id)).data).toMatchObject({ version: 2, old_version: 1, outcome: 'copied' });
      const [file] = await bench.stack.seed('sys_file', [{ key: 'desk.pdf', name: 'desk.pdf', status: 'committed' }]);
      await bench.stack.seed('sys_attachment', [{ parent_object: OPERATION, parent_id: first.operations[10], file_id: file.id, file_name: 'desk.pdf' }]);
      expect((await bench.newVersion(first.id)).data).toMatchObject({ version: 3, old_version: 1, outcome: 'attachments_stay' });
    });

    it('is refused on a draft', async () => {
      const { id } = await bench.draftBill(BILL_OF_DESK);
      expect(await bench.newVersion(id)).toMatchObject(refused('BILL_IS_DRAFT', 'Version 1 of DESK is a draft. Change it there instead of making a new version.'));
      expect(await bench.rows(BILL)).toHaveLength(1);
    });

    it('of a retired version keeps a unit that the item has lost, to be corrected', async () => {
      const first = await bench.active({ item: 'LEG', lines: [{ item: 'OIL', quantity: 2, unit: UNITS.can }] });
      await bench.active({ item: 'LEG', lines: [{ item: 'OIL', quantity: 2 }] });
      const [can] = await bench.rows('erp_item_unit', { item: bench.idOf('OIL'), unit: UNITS.can });
      expect(await bench.call('masterData', 'DELETE', `/data/erp_item_unit/${can.id}`)).toMatchObject({ ok: true });
      try {
        const third = await bench.versionOf(first.id);
        expect((await bench.linesOf(third))[0]).toMatchObject({ unit: UNITS.can, quantity: 2 });
        expect(await bench.activate(third)).toMatchObject({ ok: false, code: 'BILL_NOT_ACTIVATED' });
        // The first one keeps what the can held, so it can be made active again.
        await bench.activated(first.id);
      } finally {
        await bench.create('masterData', 'erp_item_unit', { item: bench.idOf('OIL'), unit: UNITS.can, base_units_per_unit: 1.0005 });
      }
    });
  });

  it('rules 4 and 50: the base unit, decimals, batches and kind of an item stay once an activated bill names it', async () => {
    const values = [{ base_unit: UNITS.box }, { decimals: 1 }, { batch_tracked: true }, { kind: 'service' }];
    const draft = await bench.draftBill({ item: 'TOP', lines: [{ item: 'BOARD', quantity: 2 }] });
    // A draft holds nothing.
    for (const code of ['TOP', 'BOARD']) for (const back of [{ decimals: 1 }, { decimals: 0 }]) expect(await bench.item(code, back)).toMatchObject({ ok: true });
    await bench.activated(draft.id);
    await bench.active({ item: 'TOP', lines: [{ item: 'OIL', quantity: 1 }] });
    // The retired version holds them too, because it can be activated again.
    for (const code of ['TOP', 'BOARD']) for (const value of values) expect(await bench.item(code, value), `${code} ${JSON.stringify(value)}`).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('bill of materials') });
    expect(await bench.item('BOARD', { name: 'Oak board' })).toMatchObject({ ok: true });
  });

  it('whoever may not keep bills activates none, and does not learn that there is one', async () => {
    const { id } = await bench.draftBill(BILL_OF_DESK);
    for (const role of ['clerk', 'shopFloor', 'fetchesMaterials', 'employee', 'masterData'] as const) {
      expect((await bench.activate(id, role)).status, role).toBeGreaterThanOrEqual(403);
      expect((await bench.pressTicked(BILL, 'erp_activate_bill', [id], role)).status, role).toBeGreaterThanOrEqual(403);
    }
    expect((await bench.bill(id)).status).toBe('draft');
  });
});
