import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openStockroom } from '../movements/stockroom';
import { countroom } from './countroom';

const OK = { ok: true };

// What happens to a count and its lines before they are posted, and what keeps a count from being posted.
describe('A draft count', () => {
  const open = async () => {
    const stockroom = await openStockroom();
    return { ...stockroom, ...countroom(stockroom) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Items of a count in the order of its lines, a batch by its number. */
  const loadedInto = async (count: string) =>
    (await room.linesOf(count)).sort((a, b) => a.line_number - b.line_number).map((line) => [line.line_number, room.codeOf(line.batch ?? line.item)]);
  const idOfAdded = (answer: { data?: any }) => (answer.data.record ?? answer.data).id as string;
  const lineById = async (id: string) => (await room.rows('erp_stock_count_line', { id }))[0];

  describe('is loaded (rule 19)', () => {
    it('with what is on hand in its warehouse, by item code, without a quantity', async () => {
      await room.batch('GLUE', 'L2');
      await room.batch('GLUE', 'L1');
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 1 }, { item: 'GLUE', batch: 'L1', quantity: 1 }, { item: 'DESK', quantity: 2 }]);
      await room.receive('SHOP', [{ item: 'OIL', quantity: 1 }]);
      await room.issue('MAIN', [{ item: 'DESK', quantity: 2 }]);
      const { id, number } = await room.loaded();
      expect(await loadedInto(id)).toEqual([[1, 'L1'], [2, 'L2'], [3, 'SCREW']]);
      expect((await room.linesOf(id)).map(({ name }) => name).sort()).toEqual([1, 2, 3].map((line) => `${number} · ${line}`)); // the title of its page
      expect(await room.linesOf(id)).toEqual(Array(3).fill(expect.objectContaining({ counted_quantity: null, counted_on: null, system_quantity: null })));
    });

    it('with what is on no other draft count of the warehouse, and again when more has come in', async () => {
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 5 }, { item: 'DESK', quantity: 2 }]);
      const [first, second] = [await room.startCount(), await room.startCount()];
      await room.add(first.id, 'SCREW', 5);
      expect(await room.load(second.id)).toMatchObject(OK);
      expect(await loadedInto(second.id)).toEqual([[1, 'DESK']]);
      const nothingLeft = { status: 409, code: 'NOTHING_TO_LOAD', message: 'Everything on hand in MAIN is already on a draft count.' };
      expect(await room.load(first.id)).toMatchObject(nothingLeft);

      await room.receive('MAIN', [{ item: 'OIL', quantity: 1 }]);
      expect(await room.load(first.id)).toMatchObject(OK);
      expect(await loadedInto(first.id)).toEqual([[1, 'SCREW'], [2, 'OIL']]);
      // What a posted count holds may be counted again.
      expect(await room.postCount(first.id)).toMatchObject(OK);
      expect(await room.load(second.id)).toMatchObject(OK);
      expect(await loadedInto(second.id)).toEqual([[1, 'DESK'], [2, 'OIL'], [3, 'SCREW']]);
      expect(await room.load(first.id)).toMatchObject({ code: 'ALREADY_POSTED', message: `${first.number} is already posted.` });
    });

    it('with the items of its group and of the groups below it', async () => {
      const group = async (name: string, parent_group?: string) => (await room.create('masterData', 'erp_item_group', { name, parent_group })).id;
      const furniture = await group('Furniture');
      const tables = await group('Tables', await group('Office', furniture));
      const put = async (item: string, item_group: string | null) =>
        expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { item_group })).toMatchObject(OK);
      await put('DESK', tables);
      await put('SCREW', furniture);
      await room.receive('MAIN', [{ item: 'SCREW', quantity: 5 }, { item: 'DESK', quantity: 2 }, { item: 'OIL', quantity: 1 }]);
      expect(await loadedInto((await room.loaded('MAIN', { item_group: tables })).id)).toEqual([[1, 'DESK']]);
      expect(await loadedInto((await room.loaded('MAIN', { item_group: furniture })).id)).toEqual([[1, 'SCREW']]);
      const none = await room.startCount('MAIN', { item_group: await group('Paint') });
      expect(await room.load(none.id)).toMatchObject({
        code: 'NOTHING_TO_LOAD', message: 'Nothing is on hand in MAIN, or nothing of this item group.',
      });
      // Groups in a circle, which two people can make at the same moment, do not make it run for ever. Here past the platform, which refuses one alone.
      await room.stack.kernel.getService<any>('objectql').getDriverForObject('erp_item_group').update('erp_item_group', furniture, { parent_group: tables });
      await room.receive('SHOP', [{ item: 'SCREW', quantity: 1 }, { item: 'DESK', quantity: 1 }]);
      expect(await loadedInto((await room.loaded('SHOP', { item_group: tables })).id)).toEqual([[1, 'DESK'], [2, 'SCREW']]);
      await put('DESK', null);
      await put('SCREW', null);
    });

    it('by a clerk, and by nobody without a stock role', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 2 }]);
      const { id } = await room.startCount();
      expect(await room.load(id, 'employee')).toMatchObject({ status: 403 });
      expect(await room.load(id, 'masterData')).toMatchObject({ status: 403 });
      expect(await room.linesOf(id)).toEqual([]);
      expect(await room.load(id, 'clerk')).toMatchObject(OK);
    });
  });

  describe('is entered', () => {
    it('with lines that are numbered as they are saved, one by one, by the grid or by an import, whatever number someone sends', async () => {
      const { id } = await room.startCount();
      for (let i = 1; i <= 6; i++) await room.batch('GLUE', `N${i}`);
      const line = (batch: string, line_number?: number) => ({ stocktake: id, item: room.idOf('GLUE'), batch: room.idOf(batch), counted_quantity: 1, line_number });
      // The grid counts its rows from 0 and saves them together.
      const operations = ['N1', 'N2'].map((batch, i) => ({ object: 'erp_stock_count_line', action: 'create', data: line(batch, i) }));
      expect(await room.call('clerk', 'POST', '/batch', { operations, atomic: true })).toMatchObject(OK);
      const rows = [line('N3', 1), line('N4', 1)];
      const imported = await room.call('clerk', 'POST', '/data/erp_stock_count_line/import', { format: 'json', writeMode: 'insert', rows });
      expect(imported.data.errors).toBeFalsy();
      expect(await room.addLine(id, line('N5', 1))).toMatchObject(OK);
      expect(await loadedInto(id)).toEqual([[1, 'N1'], [2, 'N2'], [3, 'N3'], [4, 'N4'], [5, 'N5']]);
      expect((await room.linesOf(id)).every((saved) => saved.counted_on)).toBe(true);
      // The number of a deleted line stays free.
      const last = await room.lineOf(id, 'N5');
      expect(await room.editLine(last.id, { line_number: 1 })).toMatchObject(OK);
      expect(await room.call('clerk', 'DELETE', `/data/erp_stock_count_line/${last.id}`)).toMatchObject(OK);
      expect(await room.addLine(id, line('N6'))).toMatchObject(OK);
      expect((await room.lineOf(id, 'N6')).line_number).toBe(6);
    });

    it('and the quantities of 500 lines are saved in one Update, or none of them', { timeout: 300_000 }, async () => {
      const batches = Array.from({ length: 500 }, (_, i) => ({ object: 'erp_batch', action: 'create', data: { item: room.idOf('GLUE'), batch_number: `P${i}` } }));
      expect(await room.call('masterData', 'POST', '/batch', { operations: batches, atomic: true })).toMatchObject(OK);
      const { id } = await room.startCount();
      const save = (note: string, lines: object[]) =>
        room.call('clerk', 'POST', '/batch', { operations: [{ object: 'erp_stock_count', action: 'update', id, data: { note } }, ...lines], atomic: true });
      const added = (await room.rows('erp_batch')).map((batch) => ({ object: 'erp_stock_count_line', action: 'create', data: { stocktake: id, item: room.idOf('GLUE'), batch: batch.id } }));
      expect(await save('added', added)).toMatchObject(OK);
      const saved = async () => {
        const lines = await room.linesOf(id);
        const counted = lines.filter((line) => line.counted_quantity != null && line.counted_on);
        return { note: (await room.rows('erp_stock_count', { id }))[0].note, lines: lines.length, counted: counted.length, kilograms: counted.reduce((sum, line) => sum + Number(line.counted_quantity), 0) };
      };
      expect(await saved()).toEqual({ note: 'added', lines: 500, counted: 0, kilograms: 0 });
      const lines = await room.linesOf(id);
      const enter = (quantityOf: (index: number) => number) =>
        lines.map((line, index) => ({ object: 'erp_stock_count_line', action: 'update', id: line.id, data: { counted_quantity: quantityOf(index) } }));
      expect(await save('entered', enter(() => 2))).toMatchObject(OK);
      expect(await saved()).toEqual({ note: 'entered', lines: 500, counted: 500, kilograms: 1000 });
      // Nobody counts less than nothing, and here the last line does.
      expect(await save('refused', enter((index) => (index === 499 ? -1 : 3)))).toMatchObject({ ok: false, message: expect.stringContaining('Counted must be ≥ 0') });
      expect(await saved()).toEqual({ note: 'entered', lines: 500, counted: 500, kilograms: 1000 });
    });

    it('with the moment of counting: a correction keeps it, an emptied quantity loses it (rule 20)', async () => {
      await room.batch('GLUE', 'L1');
      const { id } = await room.startCount();
      const start = Date.now();
      vi.useFakeTimers({ toFake: ['Date'], now: start });
      const line = idOfAdded(await room.addLine(id, { item: room.idOf('DESK') }));
      const momentAfter = async (seconds: number, values: Record<string, unknown>) => {
        vi.setSystemTime(start + seconds * 1000);
        expect(await room.editLine(line, values)).toMatchObject(OK);
        const { counted_on } = await lineById(line);
        return counted_on && (Date.parse(counted_on) - start) / 1000;
      };
      expect((await lineById(line)).counted_on).toBeNull();
      expect(await momentAfter(10, { counted_quantity: 0 })).toBe(10);
      expect(await momentAfter(20, { counted_quantity: 7 })).toBe(10);
      expect(await momentAfter(30, { item: room.idOf('GLUE'), batch: room.idOf('L1') })).toBe(10);
      expect(await momentAfter(40, { counted_on: new Date(start).toISOString() })).toBe(10);
      expect(await momentAfter(50, { counted_quantity: null })).toBeNull();
      expect(await momentAfter(60, { counted_quantity: 7 })).toBe(60);
    });

    it('by scanning: a barcode of the item or of one of its units sets the item, and is emptied', async () => {
      const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
      await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { barcode: '4006381333931' });
      await room.call('masterData', 'PATCH', `/data/erp_item_unit/${box.id}`, { barcode: '96385074' });
      const { id } = await room.startCount();
      const scan = (barcode: string) => room.addLine(id, { scanned_barcode: barcode, counted_quantity: 2 });
      expect(await lineById(idOfAdded(await scan('4006381333931')))).toMatchObject({ item: room.idOf('DESK'), scanned_barcode: null });
      expect(await lineById(idOfAdded(await scan('96385074')))).toMatchObject({ item: room.idOf('SCREW'), scanned_barcode: null, counted_quantity: 2 });
      expect(await scan(' 0000 ')).toMatchObject({ status: 400, message: 'Line 3: no item or unit has the barcode 0000.' });
      expect(await scan('4006381333931')).toMatchObject({ message: 'DESK is already on line 1 of this count. Enter the quantity there.' });
      expect(await room.addLine(id, { counted_quantity: 1 })).toMatchObject({ status: 400, message: 'Line 3: choose an item, or scan its barcode.' });
      expect(await scan('  ')).toMatchObject({ status: 400, message: 'Line 3: choose an item, or scan its barcode.' });

      // As it was scanned, but for the spaces around it.
      await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('OIL')}`, { barcode: 'Ab77' });
      expect(await scan('AB77')).toMatchObject({ status: 400, message: 'Line 3: no item or unit has the barcode AB77.' });
      expect(await lineById(idOfAdded(await scan(' Ab77 ')))).toMatchObject({ item: room.idOf('OIL'), scanned_barcode: null });
    });

    it('with a barcode of the item beside it, whichever unit it is for, or is refused', async () => {
      const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
      await room.call('masterData', 'PATCH', `/data/erp_item_unit/${box.id}`, { barcode: '4012345000900' });
      const scanned_barcode = '4012345000900';
      const { id } = await room.startCount();
      const refused = (line: number) => ({
        status: 400,
        message: `Line ${line}: 4012345000900 is SCREW, but the line says DESK. Enter the item, or only the barcode.`,
      });
      expect(await room.addLine(id, { item: room.idOf('DESK'), scanned_barcode, counted_quantity: 2 })).toMatchObject(refused(1));
      const line = idOfAdded(await room.addLine(id, { item: room.idOf('SCREW'), scanned_barcode, counted_quantity: 2 }));
      expect(await lineById(line)).toMatchObject({ item: room.idOf('SCREW'), scanned_barcode: null, counted_quantity: 2 });
      expect(await room.editLine(line, { item: room.idOf('DESK'), scanned_barcode })).toMatchObject(refused(1));

      // Scanning over what the line had replaces it.
      expect(await room.editLine(line, { item: room.idOf('DESK') })).toMatchObject(OK);
      expect(await room.editLine(line, { scanned_barcode })).toMatchObject(OK);
      expect(await lineById(line)).toMatchObject({ item: room.idOf('SCREW'), scanned_barcode: null });
    });

    it('on a count: a line without one says so, and that an import needs its columns assigned, before anything else that is missing', async () => {
      const message = 'This line has no count. If you import a file, its column Count is empty in this row, or the columns were not matched: assign them before you start the import.';
      for (const line of [{ item: room.idOf('DESK'), counted_quantity: 1 }, { counted_quantity: 1 }, { scanned_barcode: 'nobody', counted_quantity: 1 }])
        expect(await room.call('clerk', 'POST', '/data/erp_stock_count_line', line)).toMatchObject({ status: 400, message });
    });

    it('with an item and batch once', async () => {
      await room.batch('GLUE', 'L1');
      await room.batch('GLUE', 'L2');
      const { id } = await room.startCount();
      await room.add(id, 'DESK', 5);
      await room.add(id, 'GLUE', 1, 'L1');
      await room.add(id, 'GLUE', 1, 'L2');
      expect(await room.addLine(id, { item: room.idOf('DESK'), counted_quantity: 1 })).toMatchObject({
        status: 409, message: 'DESK is already on line 1 of this count. Enter the quantity there.',
      });
      expect(await room.editLine((await room.lineOf(id, 'L2')).id, { batch: room.idOf('L1') })).toMatchObject({
        status: 409, message: 'Batch L1 of GLUE is already on line 2 of this count. Enter the quantity there.',
      });
      // Another count may hold it too.
      await room.add((await room.startCount()).id, 'DESK', 5);
    });

    it('in one warehouse from the first counted quantity on, and each line on its own count (rule 20)', async () => {
      const { id, number } = await room.startCount();
      await room.addLine(id, { item: room.idOf('DESK') });
      expect(await room.change(id, { warehouse: room.idOf('SHOP') })).toMatchObject(OK);
      await room.enter(id, 'DESK', 0);
      const refusal = { status: 409, message: `${number} has counted quantities, so its warehouse stays. Start a new count for the other warehouse.` };
      expect(await room.change(id, { warehouse: room.idOf('MAIN') })).toMatchObject(refusal);
      expect(await room.change(id, { warehouse: room.idOf('MAIN') }, 'manager')).toMatchObject(refusal);
      expect(await room.change(id, { warehouse: room.idOf('SHOP'), note: 'Upper floor' })).toMatchObject(OK);
      expect(await room.rows('erp_stock_count', { id })).toMatchObject([{ warehouse: room.idOf('SHOP'), note: 'Upper floor' }]);

      const other = (await room.startCount('SHOP')).id;
      await room.addLine(id, { item: room.idOf('SCREW') });
      for (const item of ['DESK', 'SCREW'])
        expect(await room.editLine((await room.lineOf(id, item)).id, { stocktake: other })).toMatchObject({
          status: 409, message: 'A line does not move to another count. Delete it here and add it there.',
        });
      expect(await room.linesOf(other)).toEqual([]);
      await room.enter(id, 'DESK', null);
      expect(await room.change(id, { warehouse: room.idOf('MAIN') })).toMatchObject(OK);
    });

    it('with a time of counting that is not later than now', async () => {
      const later = { counted_at: new Date(Date.now() + 3_600_000).toISOString() };
      const refusal = { status: 400, message: 'Counted At is later than now.' };
      expect(await room.call('clerk', 'POST', '/data/erp_stock_count', { warehouse: room.idOf('MAIN'), ...later })).toMatchObject(refusal);
      const { id } = await room.startCount();
      expect(await room.change(id, later)).toMatchObject(refusal);
      expect(await room.change(id, { counted_at: new Date(Date.now() - 1000).toISOString() })).toMatchObject(OK);
    });
  });

  describe('is posted by the action alone', () => {
    it('by a manager, who sees the differences; a clerk neither posts nor sees them', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      const { id } = await room.loaded();
      await room.enter(id, 'DESK', 9);
      await room.change(id, { status: 'posted' }, 'manager');
      expect(await room.statusOf(id)).toBe('draft');
      for (const someone of ['clerk', 'employee', 'masterData'] as const) expect(await room.postCount(id, someone)).toMatchObject({ status: 403 });
      expect(await room.postCount(id)).toMatchObject(OK);
      const { id: line } = await room.lineOf(id, 'DESK');
      const seenBy = async (role: 'clerk' | 'manager') => (await room.call(role, 'GET', `/data/erp_stock_count_line/${line}`)).data.record;
      expect(await seenBy('manager')).toMatchObject({ system_quantity: 10, difference: -1 });
      const clerk = await seenBy('clerk');
      expect(clerk).toMatchObject({ counted_quantity: 9 });
      expect([clerk.system_quantity ?? null, clerk.difference ?? null]).toEqual([null, null]);
    });

    it('and is closed from then on, its lines too', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
      const { id, number } = await room.loaded();
      await room.enter(id, 'DESK', 9);
      expect(await room.postCount(id)).toMatchObject(OK);
      const { id: line } = await room.lineOf(id, 'DESK');
      expect(await room.postCount(id)).toMatchObject({ code: 'ALREADY_POSTED', message: `${number} is already posted.` });
      const other = (await room.startCount()).id;
      for (const answer of [
        await room.change(id, { note: 'late' }, 'manager'),
        await room.call('manager', 'DELETE', `/data/erp_stock_count/${id}`),
        await room.editLine(line, { counted_quantity: 8 }, 'manager'),
        await room.editLine(line, { stocktake: other }, 'manager'),
        await room.call('manager', 'DELETE', `/data/erp_stock_count_line/${line}`),
        await room.addLine(id, { item: room.idOf('SCREW'), counted_quantity: 1 }, 'manager'),
      ]) expect(answer.ok).toBe(false);
      expect(await room.linesOf(id)).toMatchObject([{ counted_quantity: 9, system_quantity: 10 }]);
    });

    it('with differences in the decimals of the item, and lines that were not counted left alone', async () => {
      await room.batch('GLUE', 'L1');
      await room.receive('MAIN', [{ item: 'OIL', quantity: 10.1 }, { item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'DESK', quantity: 4 }]);
      const { id } = await room.loaded();
      await room.enter(id, 'OIL', 9.875);
      await room.enter(id, 'L1', 5.001);
      expect(await room.postCount(id)).toMatchObject(OK);
      expect(await room.corrections(id)).toEqual({ OIL: -0.225, L1: 0.001 });
      expect(await room.lineOf(id, 'OIL')).toMatchObject({ system_quantity: 10.1, difference: -0.225 });
      expect(await room.lineOf(id, 'DESK')).toMatchObject({ system_quantity: null, difference: null });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 4, 'GLUE L1 MAIN': 5.001, 'OIL MAIN': 9.875 });
      await room.addsUp();
    });
  });

  describe('is not posted', () => {
    /** Refused, still a draft, and no trace: not even a balance row, which would keep the item from being deleted. */
    const refused = async (count: string) => {
      const before = [await room.rows('erp_stock_balance'), await room.rows('erp_stock_ledger')];
      const answer = await room.postCount(count);
      expect(answer.ok).toBe(false);
      expect(await room.statusOf(count)).toBe('draft');
      expect([await room.rows('erp_stock_balance'), await room.rows('erp_stock_ledger')]).toEqual(before);
      return answer;
    };

    it('without lines, or before anything was counted', async () => {
      const { id, number } = await room.startCount();
      expect(await refused(id)).toMatchObject({ message: `${number} has no lines yet. Add at least one, then post it.` });
      await room.addLine(id, { item: room.idOf('DESK') });
      expect(await refused(id)).toMatchObject({ code: 'NOTHING_COUNTED', message: `Nothing has been counted on ${number} yet.` });
    });

    it('with a quantity the item is not kept in, or a wrong batch', async () => {
      const lacquer = { code: 'LACQUER', name: 'Lacquer', base_unit: UNITS.kilogram, decimals: 3, batch_tracked: true };
      room.know('LACQUER', (await room.create('masterData', 'erp_item', lacquer)).id);
      await room.batch('GLUE', 'L1');
      const count = async (item: string, counted_quantity: number, batch?: string) => {
        const { id } = await room.startCount();
        await room.add(id, item, counted_quantity, batch);
        return refused(id);
      };
      expect(await count('DESK', 1.5)).toMatchObject({ code: 'TOO_MANY_DECIMALS', message: 'Line 1: DESK is kept in whole numbers, so 1.5 is not possible.' });
      expect(await count('OIL', 1.2345)).toMatchObject({ message: 'Line 1: 1.2345 of OIL has more decimals than the 3 this item is kept in.' });
      expect(await count('GLUE', 1)).toMatchObject({ message: 'Line 1: GLUE is kept in batches. Choose the batch.' });
      expect(await count('DESK', 0, 'L1')).toMatchObject({ message: 'Line 1: DESK is not kept in batches. Remove the batch.' });
      expect(await count('LACQUER', 1, 'L1')).toMatchObject({ message: 'Line 1: batch L1 does not belong to LACQUER.' });
      const { id } = await room.startCount();
      expect(await room.addLine(id, { item: room.idOf('DESK'), counted_quantity: -1 })).toMatchObject({ ok: false });
    });

    it('nor loaded, in an inactive warehouse', async () => {
      const [{ keeper }] = await room.rows('erp_warehouse', { id: room.idOf('MAIN') });
      room.know('OLD', (await room.create('masterData', 'erp_warehouse', { code: 'OLD', name: 'Old Shed', keeper, active: false })).id);
      const { id } = await room.startCount('OLD');
      await room.add(id, 'DESK', 1);
      const inactive = { code: 'WAREHOUSE_INACTIVE', message: 'OLD is inactive. Choose another warehouse.' };
      expect(await refused(id)).toMatchObject(inactive);
      expect(await room.load(id)).toMatchObject(inactive);
    });

    it('when it was written on paper in a period that is closed by now', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      const { id } = await room.startCount('MAIN', { counted_at: `${day(-3)}T12:00:00Z` });
      await room.add(id, 'DESK', 1);
      await room.closeThrough(day(-2));
      expect(await refused(id)).toMatchObject({ code: 'PERIOD_CLOSED', message: `Stock is closed through ${day(-2)}, and these lines were counted by then and have a difference: DESK. Count them again, or ask a stock manager to reopen the period.` });
      expect(await room.change(id, { counted_at: null })).toMatchObject(OK);
      expect(await room.postCount(id)).toMatchObject(OK);
      expect(await room.corrections(id)).toEqual({ DESK: -4 });
    });

    it('with every item named that is to be counted again, a batch with its number', async () => {
      await room.batch('GLUE', 'L1');
      const lines = [{ item: 'DESK', quantity: 5 }, { item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'SCREW', quantity: 5 }];
      await room.receive('MAIN', lines);
      const { id } = await room.loaded();
      for (const code of ['DESK', 'L1', 'SCREW']) await room.enter(id, code, 5);
      await room.receive('MAIN', lines.slice(0, 2), { reason: 'found' });
      expect(await refused(id)).toMatchObject({
        message: 'Count again in MAIN, because its stock was counted or corrected, or a late movement was entered, since: DESK, GLUE (L1).',
      });
    });
  });
});
