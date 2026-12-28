import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { StockOnAPastDate } from '../../src/reports/stock-on-a-past-date.report';
import { day } from '../fixtures/stock-company';
import { openStockroom, UNITS } from './stockroom';

// What happens to a movement and its lines before they are posted, and what keeps a draft from being posted.
describe('A draft movement', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const receipt = () => room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
  const lineOf = async (id: string) => (await room.rows('erp_stock_movement_line', { id }))[0];

  describe('is entered', () => {
    it('by a clerk, and by nobody without a stock role', async () => {
      const { id } = await receipt();
      expect(await room.addLine(id, { item: 'SCREW', quantity: 1.5, unit: UNITS.box })).toMatchObject({ status: 201 });
      expect(await room.addLine(id, { item: 'SCREW', quantity: 1 }, 'employee')).toMatchObject({ status: 403 });
      expect(await room.addLine(id, { item: 'SCREW', quantity: 1 }, 'masterData')).toMatchObject({ status: 403 });
    });

    it('with lines that number themselves, are in the base unit unless another is named, and show their base quantity', async () => {
      const { id } = await receipt();
      const add = async (values: object) => {
        const answer = await room.call('clerk', 'POST', '/data/erp_stock_movement_line', { stock_movement: id, item: room.idOf('SCREW'), ...values });
        return lineOf((answer.data.record ?? answer.data).id);
      };
      expect(await add({ quantity: 7 })).toMatchObject({ line_number: 1, unit: UNITS.piece, base_units_per_unit: 1, base_quantity: 7 });
      const boxes = await add({ quantity: 1.5, unit: UNITS.box, base_quantity: 9999 });
      expect(boxes).toMatchObject({ line_number: 2, base_units_per_unit: 200, base_quantity: 300 });
      await room.editLine(boxes.id, { quantity: 2 });
      expect(await lineOf(boxes.id)).toMatchObject({ line_number: 2, base_quantity: 400 });
      // Posting refuses this one. Until it is corrected, no quantity is shown that is not true.
      await room.editLine(boxes.id, { quantity: 0.333 });
      expect(await lineOf(boxes.id)).toMatchObject({ base_units_per_unit: null, base_quantity: null });
    });

    it('with lines that are numbered as they are saved, one by one, by the grid or by an import, whatever number someone sends', async () => {
      const { id } = await receipt();
      const line = (quantity: number, line_number?: number) => ({ stock_movement: id, item: room.idOf('DESK'), quantity, line_number });
      const numbers = async () =>
        Object.fromEntries((await room.rows('erp_stock_movement_line', { stock_movement: id })).map((saved) => [saved.quantity, saved.line_number]));

      // The grid counts its rows from 0 and saves them together.
      const operations = [10, 20, 30].map((quantity, i) => ({ object: 'erp_stock_movement_line', action: 'create', data: line(quantity, i) }));
      expect(await room.call('clerk', 'POST', '/batch', { operations, atomic: true })).toMatchObject({ ok: true });
      expect(await numbers()).toEqual({ 10: 1, 20: 2, 30: 3 });
      const rows = [line(40), line(50, 1), line(60, 1)];
      const imported = await room.call('clerk', 'POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows });
      expect(imported.data.errors).toBeFalsy();
      expect(await numbers()).toEqual({ 10: 1, 20: 2, 30: 3, 40: 4, 50: 5, 60: 6 });

      const [last] = await room.rows('erp_stock_movement_line', { stock_movement: id, line_number: 6 });
      await room.editLine(last.id, { line_number: 1 });
      expect(await lineOf(last.id)).toMatchObject({ line_number: 6 });
      // The number of a deleted line stays free, and a line that moves to another movement is numbered there.
      expect(await room.call('clerk', 'DELETE', `/data/erp_stock_movement_line/${last.id}`)).toMatchObject({ ok: true });
      expect(await room.addLine(id, { item: 'DESK', quantity: 70 })).toMatchObject({ ok: true });
      const other = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] });
      expect(await room.editLine(other.lines[0], { stock_movement: id })).toMatchObject({ ok: true });
      expect(await numbers()).toEqual({ 10: 1, 20: 2, 30: 3, 40: 4, 50: 5, 70: 7, 1: 8 });
    });

    it('and 500 of its lines are changed in one Update, or none of them', { timeout: 300_000 }, async () => {
      const { id } = await receipt();
      const add = (quantity: number) => ({ object: 'erp_stock_movement_line', action: 'create', data: { stock_movement: id, item: room.idOf('DESK'), quantity } });
      const save = (note: string, lines: object[]) =>
        room.call('clerk', 'POST', '/batch', { operations: [{ object: 'erp_stock_movement', action: 'update', id, data: { note } }, ...lines], atomic: true });
      const saved = async () => {
        const lines = await room.rows('erp_stock_movement_line', { stock_movement: id });
        return { note: (await room.rows('erp_stock_movement', { id }))[0].note, lines: lines.length, pieces: lines.reduce((sum, { quantity }) => sum + Number(quantity), 0) };
      };
      // The window sends the movement and every line that was added or changed in one request.
      expect(await save('added', Array.from({ length: 500 }, () => add(1)))).toMatchObject({ ok: true });
      expect(await saved()).toEqual({ note: 'added', lines: 500, pieces: 500 });
      const lines = await room.rows('erp_stock_movement_line', { stock_movement: id });
      const change = (quantity: number, ofTheLast = {}) =>
        lines.map(({ id: line }, i) => ({ object: 'erp_stock_movement_line', action: 'update', id: line, data: { quantity, ...(i === 499 ? ofTheLast : {}) } }));
      expect(await save('changed', change(2))).toMatchObject({ ok: true });
      expect(await saved()).toEqual({ note: 'changed', lines: 500, pieces: 1000 });
      // A desk is not counted in boxes.
      expect(await save('refused', change(3, { unit: UNITS.box }))).toMatchObject({ ok: false, message: expect.stringContaining('Line 500: box is not a unit of DESK.') });
      expect(await saved()).toEqual({ note: 'changed', lines: 500, pieces: 1000 });
    });

    it('on a movement: a line without one says so, and that an import needs its columns assigned, before anything else that is missing', async () => {
      const message = 'This line has no movement. If you import a file, its column Movement is empty in this row, or the columns were not matched: assign them before you start the import.';
      for (const line of [{ item: room.idOf('DESK'), quantity: 1 }, { quantity: 1 }, { scanned_barcode: 'nobody', quantity: 1 }])
        expect(await room.call('clerk', 'POST', '/data/erp_stock_movement_line', line)).toMatchObject({ status: 400, message });
    });

    it('with a base quantity that nobody can write to get past the checks of a line', async () => {
      const { id } = await receipt();
      const values = { base_units_per_unit: 9, base_quantity: 9 };
      const answer = await room.call('clerk', 'POST', '/data/erp_stock_movement_line', { stock_movement: id, item: room.idOf('DESK'), quantity: 1, ...values });
      const line = (answer.data.record ?? answer.data).id;
      expect(await lineOf(line)).toMatchObject({ unit: UNITS.piece, line_number: 1, base_units_per_unit: 1, base_quantity: 1 });
      await room.editLine(line, { quantity: 2, base_units_per_unit: 8, base_quantity: 8 });
      expect(await lineOf(line)).toMatchObject({ base_units_per_unit: 1, base_quantity: 2 });
    });

    it('by scanning: a barcode sets item and unit, and is emptied', async () => {
      const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
      await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { barcode: '4006381333931' });
      await room.call('masterData', 'PATCH', `/data/erp_item_unit/${box.id}`, { barcode: '96385074' });
      const { id } = await receipt();
      const scan = (barcode: string) => room.addLine(id, { scanned_barcode: barcode, quantity: 2 });

      const desk = await scan('4006381333931');
      expect(await lineOf(desk.data.id ?? desk.data.record.id)).toMatchObject({ item: room.idOf('DESK'), unit: UNITS.piece, scanned_barcode: null });
      const screws = await scan('96385074');
      const line = await lineOf(screws.data.id ?? screws.data.record.id);
      expect(line).toMatchObject({ item: room.idOf('SCREW'), unit: UNITS.box, base_quantity: 400, scanned_barcode: null });
      expect(await scan('0000')).toMatchObject({ status: 400, message: 'Line 3: no item or unit has the barcode 0000.' });
      // Scanning on a line that has an item already replaces it.
      await room.editLine(line.id, { scanned_barcode: '4006381333931' });
      expect(await lineOf(line.id)).toMatchObject({ item: room.idOf('DESK'), unit: UNITS.piece, base_quantity: 2 });
      expect(await room.addLine(id, { quantity: 1 })).toMatchObject({ status: 400, message: 'Line 3: choose an item, or scan its barcode.' });
    });

    it('with a barcode that says the same as the item and the unit beside it, or is refused', async () => {
      const [box] = await room.rows('erp_item_unit', { item: room.idOf('SCREW'), unit: UNITS.box });
      await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('SCREW')}`, { barcode: '4012345000030' });
      await room.call('masterData', 'PATCH', `/data/erp_item_unit/${box.id}`, { barcode: '4012345000900' });
      const [ofPiece, ofBox] = [{ scanned_barcode: '4012345000030' }, { scanned_barcode: '4012345000900' }];
      const SCREW = room.idOf('SCREW');
      const DESK = room.idOf('DESK');
      const { id } = await receipt();
      const refused = (line: number, what: string) => ({ status: 400, message: `Line ${line}: ${what}, or only the barcode.` });
      const inBaseUnit = 'Choosing an item fills in its base unit. If box is right, enter it under Unit, or scan on a new line without choosing the item.';
      const saved = async (line: string) => {
        const { item, unit, base_quantity, scanned_barcode } = await lineOf(line);
        return [room.codeOf(item), unit, Number(base_quantity), scanned_barcode];
      };

      // A new line. What is named must fit, and what is not named comes from the barcode.
      const enter = async (values: Record<string, unknown>) => {
        const answer = await room.addLine(id, { quantity: 2, ...values });
        return answer.ok ? saved((answer.data.record ?? answer.data).id) : answer;
      };
      expect(await enter({ item: 'SCREW', unit: UNITS.box, ...ofBox })).toEqual(['SCREW', UNITS.box, 400, null]);
      expect(await enter({ item: 'SCREW', ...ofBox })).toEqual(['SCREW', UNITS.box, 400, null]);
      expect(await enter({ unit: UNITS.box, ...ofBox })).toEqual(['SCREW', UNITS.box, 400, null]);
      expect(await enter({ item: 'SCREW', unit: UNITS.piece, ...ofBox })).toMatchObject({
        status: 400, message: `Line 4: 4012345000900 is SCREW in box, but the line says SCREW in piece. ${inBaseUnit}`,
      });
      expect(await enter({ item: 'SCREW', unit: UNITS.box, ...ofPiece })).toMatchObject(
        refused(4, '4012345000030 is SCREW in piece, but the line says SCREW in box. Enter the item and the unit'));
      expect(await enter({ item: 'DESK', unit: UNITS.piece, ...ofPiece })).toMatchObject(
        refused(4, '4012345000030 is SCREW in piece, but the line says DESK in piece. Enter the item and the unit'));
      expect(await enter({ item: 'DESK', ...ofPiece })).toMatchObject(refused(4, '4012345000030 is SCREW, but the line says DESK. Enter the item'));
      expect(await enter({ unit: UNITS.box, ...ofPiece })).toMatchObject(
        refused(4, '4012345000030 is SCREW in piece, but the line says box. Enter the item and the unit'));

      // A saved line. Only what is entered together with the barcode counts, not what the line had: that is a scan over it.
      const line = (await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 2 }] })).lines[0];
      const edit = async (values: Record<string, unknown>) => {
        const answer = await room.editLine(line, values);
        return answer.ok ? saved(line) : answer;
      };
      expect(await edit(ofBox)).toEqual(['SCREW', UNITS.box, 400, null]);
      expect(await edit({ item: DESK, ...ofPiece })).toMatchObject(
        refused(1, '4012345000030 is SCREW in piece, but the line says DESK in box. Enter the item and the unit'));
      expect(await edit({ unit: UNITS.piece, ...ofBox })).toMatchObject({
        status: 400, message: `Line 1: 4012345000900 is SCREW in box, but the line says SCREW in piece. ${inBaseUnit}`,
      });
      expect(await saved(line)).toEqual(['SCREW', UNITS.box, 400, null]);
      expect(await edit({ item: SCREW, unit: UNITS.box, ...ofPiece })).toEqual(['SCREW', UNITS.piece, 2, null]); // nothing but the barcode is new
      expect(await edit({ item: DESK, unit: UNITS.piece })).toEqual(['DESK', UNITS.piece, 2, null]);
      // The grid sends only what has changed. The unit it fills in for a chosen item gives way, one that somebody typed does not.
      expect(await edit({ item: SCREW, ...ofBox })).toEqual(['SCREW', UNITS.box, 400, null]);
      const deskBox = await room.create('masterData', 'erp_item_unit', { item: DESK, unit: UNITS.box, base_units_per_unit: 4, barcode: '4012345000924' });
      expect(await edit({ item: DESK, scanned_barcode: '4012345000924' })).toEqual(['DESK', UNITS.box, 8, null]);
      expect(await edit({ item: SCREW, ...ofPiece })).toMatchObject(
        refused(1, '4012345000030 is SCREW in piece, but the line says SCREW in box. Enter the item and the unit'));
      await room.call('masterData', 'DELETE', `/data/erp_item_unit/${deskBox.id}`);
    });

    it('in a unit of its item, and is told their names when it is another one', async () => {
      const { id } = await receipt();
      const enter = (item: string, unit: string) => room.addLine(id, { item, quantity: 1, unit });
      const refusal = (item: string, unit: string, codes: string) => ({
        status: 400,
        message: `Line 1: ${unit} is not a unit of ${item}. Under Unit, choose one of these: ${codes}. If the unit is missing, ask whoever keeps the items to add it.`,
      });
      // A word is no code. Somebody who writes through the API is told the codes too.
      const word = (value: string) => ({ status: 400, message: `Line 1: ${value} is not the code of a unit. The units of SCREW are piece, box. Send one of their codes: H87, XBX.` });
      for (const value of ['box', 'BOXES', 'Can']) expect(await enter('SCREW', value)).toMatchObject(word(value));
      // The codes stand in the order of the names.
      expect(await enter('OIL', 'box')).toMatchObject({ message: 'Line 1: box is not the code of a unit. The units of OIL are litre, Can, US gallon. Send one of their codes: LTR, CAN_OIL, GLL.' });
      expect(await enter('SCREW', UNITS.kilogram)).toMatchObject(refusal('SCREW', 'kilogram', 'piece, box'));
      expect(await enter('DESK', UNITS.box)).toMatchObject(refusal('DESK', 'box', 'piece'));
      // Can is a unit that the company added itself.
      expect(await enter('OIL', UNITS.box)).toMatchObject(refusal('OIL', 'box', 'litre, Can, US gallon'));
      expect(await enter('DESK', UNITS.can)).toMatchObject(refusal('DESK', 'Can', 'piece'));

      const { data } = await enter('SCREW', UNITS.box);
      const line = (data.record ?? data).id;
      expect(await room.editLine(line, { unit: 'pieces' })).toMatchObject(word('pieces'));
      expect(await room.editLine(line, { item: room.idOf('DESK'), unit: UNITS.box })).toMatchObject(refusal('DESK', 'box', 'piece'));
      expect(await lineOf(line)).toMatchObject({ item: room.idOf('SCREW'), unit: UNITS.box, base_quantity: 200 });
    });

    it('with a unit cost on receipts only', async () => {
      const costed = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1, unit_cost: 12.5 }] }, 'manager');
      const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [] });
      const refusal = { status: 400, message: 'Line 1: a unit cost is entered on receipts only. Remove it.' };
      expect(await room.addLine(issue.id, { item: 'DESK', quantity: 1, unit_cost: 12.5 }, 'manager')).toMatchObject(refusal);
      const lost = { item: room.idOf('DESK'), quantity: 1, unit_cost: 12.5 };
      expect(await room.call('manager', 'POST', '/data/erp_stock_movement_line', lost)).toMatchObject({ status: 400, message: expect.stringMatching(/^This line has no movement\./) });
      const toIssue = { movement_type: 'issue', reason: 'sale', from_warehouse: room.idOf('MAIN') };
      expect(await room.call('manager', 'PATCH', `/data/erp_stock_movement/${costed.id}`, toIssue)).toMatchObject(refusal);
      await room.editLine(costed.lines[0], { unit_cost: null }, 'manager');
      expect(await room.call('manager', 'PATCH', `/data/erp_stock_movement/${costed.id}`, toIssue)).toMatchObject({ ok: true });
    });

    it('with a reason of its own type, which a change of type does not leave behind', async () => {
      const { id } = await room.draft({ type: 'issue', from: 'MAIN', party_document_number: 'PO-1', lines: [] });
      const change = (values: object) => room.call('clerk', 'PATCH', `/data/erp_stock_movement/${id}`, values);
      const refused = await change({ movement_type: 'receipt', to_warehouse: room.idOf('SHOP') });
      expect(refused).toMatchObject({ status: 400, message: 'This is not a reason for a receipt. Choose another one.' });
      expect(await change({ movement_type: 'transfer', to_warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
      expect((await room.rows('erp_stock_movement', { id }))[0]).toMatchObject({ reason: null, party_document_number: null });
    });
  });

  describe('is posted by the action alone', () => {
    it('and stays a draft when someone writes the status themselves', async () => {
      const { id } = await receipt();
      await room.call('manager', 'PATCH', `/data/erp_stock_movement/${id}`, { status: 'posted' });
      expect(await room.status(id)).toBe('draft');
    });

    it('nobody writes a balance or a ledger row by hand, the administrator included', async () => {
      const admin = await room.stack.signIn();
      const row = { item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), on_hand: 5, quantity: 5 };
      for (const token of [admin, room.tokens.manager]) {
        expect((await room.stack.apiAs(token, 'POST', '/data/erp_stock_balance', row)).status).toBe(403);
        expect((await room.stack.apiAs(token, 'POST', '/data/erp_stock_ledger', row)).status).toBe(403);
      }
    });

    it('and the report of what was in stock on a day adds it up', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 9 }, { item: 'DESK', quantity: 2 }]);
      const { dataset, rows, values } = StockOnAPastDate;
      const query = { datasetName: dataset, selection: { dimensions: rows, measures: values } };
      const answer = await room.call('clerk', 'POST', '/analytics/dataset/query', query);
      expect(answer.data.rows.map((row: Record<string, unknown>) => [row.item, row.quantity]).sort()).toEqual([['Desk', 7], ['Screw', 9]]);
    });

    it('and is closed from then on, its lines too', async () => {
      const { id, lines } = await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      expect(await room.call('manager', 'PATCH', `/data/erp_stock_movement/${id}`, { note: 'late' })).toMatchObject({ ok: false });
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_movement/${id}`)).toMatchObject({ ok: false });
      expect(await room.editLine(lines[0], { quantity: 6 }, 'manager')).toMatchObject({ ok: false });
      expect(await room.call('manager', 'DELETE', `/data/erp_stock_movement_line/${lines[0]}`)).toMatchObject({ ok: false });
      expect(await room.addLine(id, { item: 'DESK', quantity: 1 }, 'manager')).toMatchObject({ ok: false });
      // Nor does a line leave the document for a draft.
      expect(await room.editLine(lines[0], { stock_movement: (await receipt()).id }, 'manager')).toMatchObject({ ok: false });
      expect(await room.rows('erp_stock_movement_line', { stock_movement: id })).toMatchObject([{ quantity: 5 }]);
      await room.addsUp();
    });
  });

  describe('is not posted', () => {
    /** Refused, still a draft, and no trace: not even a balance row, which would keep the item from being deleted. */
    const refused = async (movement: Parameters<typeof room.draft>[0], by: 'clerk' | 'employee' | 'masterData' = 'clerk') => {
      const { id } = await room.draft(movement);
      const answer = await room.post(id, by);
      expect(answer.ok).toBe(false);
      expect(await room.status(id)).toBe('draft');
      expect([await room.rows('erp_stock_balance'), await room.rows('erp_stock_ledger')]).toEqual([[], []]);
      return answer;
    };
    const desk = { item: 'DESK', quantity: 1 };

    it('by someone without a stock role', async () => {
      const movement = { type: 'receipt' as const, to: 'MAIN', lines: [desk] };
      expect(await refused(movement, 'employee')).toMatchObject({ status: 403 });
      expect(await refused(movement, 'masterData')).toMatchObject({ status: 403 });
    });

    it('by a clerk when it corrects what the system holds', async () => {
      const correction = (type: 'receipt' | 'issue', reason: string) =>
        refused({ type, reason, ...(type === 'receipt' ? { to: 'MAIN' } : { from: 'MAIN' }), lines: [desk] });
      const refusal = {
        status: 403, code: 'REASON_NOT_ALLOWED', message: 'Only a stock manager posts a movement with the reason Opening Stock, Found, Scrap or Other.',
      };
      expect(await correction('receipt', 'opening_stock')).toMatchObject(refusal);
      expect(await correction('receipt', 'found')).toMatchObject(refusal);
      expect(await correction('issue', 'scrap')).toMatchObject(refusal);
      expect(await correction('receipt', 'other')).toMatchObject(refusal);
      expect(await correction('issue', 'other')).toMatchObject(refusal);
      await room.receive('MAIN', [desk], { reason: 'found' });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 1 });
    });

    it('without lines', async () => {
      const answer = await refused({ type: 'receipt', to: 'MAIN', lines: [] });
      expect(answer.message).toMatch(/^SM-\d+ has no lines yet\. Add at least one, then post it\.$/);
    });

    it('in a unit the item no longer has', async () => {
      const item = (await room.create('masterData', 'erp_item', { code: 'TAPE', name: 'Tape', base_unit: UNITS.piece, decimals: 0 })).id;
      const unit = await room.create('masterData', 'erp_item_unit', { item, unit: UNITS.box, base_units_per_unit: 12 });
      room.know('TAPE', item);
      const { id } = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'TAPE', quantity: 1, unit: UNITS.box }] });
      expect(await room.call('masterData', 'DELETE', `/data/erp_item_unit/${unit.id}`)).toMatchObject({ ok: true });
      // The grid sends every value of a line it saves, so a line that only gets another quantity is not refused for its unit.
      const [line] = await room.rows('erp_stock_movement_line', { stock_movement: id });
      expect(await room.editLine(line.id, { quantity: 2, unit: UNITS.box, item })).toMatchObject({ ok: true });
      expect(await room.post(id)).toMatchObject({
        code: 'UNIT_NOT_OF_ITEM',
        message: 'Line 1: TAPE is not handled in this unit. Use its base unit, or add the unit to the item.',
      });
    });

    it('with a batch where none belongs, or one of another item', async () => {
      const glue = (await room.create('masterData', 'erp_item', { code: 'GLUE2', name: 'Glue 2', base_unit: UNITS.kilogram, decimals: 3, batch_tracked: true })).id;
      room.know('GLUE2', glue);
      await room.batch('GLUE', 'L1');
      const receive = (item: string) => refused({ type: 'receipt', to: 'MAIN', lines: [{ item, batch: 'L1', quantity: 1 }] });
      expect(await receive('DESK')).toMatchObject({ message: 'Line 1: DESK is not kept in batches. Remove the batch.' });
      expect(await receive('GLUE2')).toMatchObject({ message: 'Line 1: batch L1 does not belong to GLUE2.' });
    });

    it('into or out of an inactive warehouse; an inactive item is still sold out, but not bought (rule 11)', async () => {
      const setActive = async (active: boolean) =>
        expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { active })).toMatchObject({ ok: true });
      const [{ keeper }] = await room.rows('erp_warehouse', { id: room.idOf('MAIN') });
      room.know('OLD', (await room.create('masterData', 'erp_warehouse', { code: 'OLD', name: 'Old Shed', keeper, active: false })).id);
      const inactive = { code: 'WAREHOUSE_INACTIVE', message: 'OLD is inactive. Choose another warehouse.' };
      expect(await refused({ type: 'receipt', to: 'OLD', lines: [desk] })).toMatchObject(inactive);
      expect(await refused({ type: 'issue', from: 'OLD', lines: [desk] })).toMatchObject(inactive);
      expect(await refused({ type: 'transfer', from: 'MAIN', to: 'OLD', lines: [desk] })).toMatchObject(inactive);

      await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
      await setActive(false);
      expect(await room.move({ type: 'receipt', to: 'MAIN', lines: [desk] })).toMatchObject({
        code: 'ITEM_INACTIVE', message: 'Line 1: DESK is inactive and cannot be received.',
      });
      expect(await room.move({ type: 'issue', from: 'MAIN', lines: [desk] })).toMatchObject({ ok: true });
      expect(await room.move({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [desk] })).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 3, 'DESK SHOP': 1 });
      await setActive(true);
    });

    it('with everything named that is short, on hand now or on a day since', async () => {
      await room.batch('GLUE', 'L1');
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'GLUE', batch: 'L1', quantity: 5 }], { date: day(-3) });
      const issue = (date: string, desks: number, glue: number) =>
        room.move({ type: 'issue', from: 'MAIN', date, lines: [{ item: 'DESK', quantity: desks }, { item: 'GLUE', batch: 'L1', quantity: glue }] });
      const now = await issue(day(), 11, 6);
      expect(now.code).toBe('NOT_ENOUGH_STOCK');
      expect(now.message).toBe(
        'Not enough DESK in MAIN: 11 asked, 10 on hand.\nNot enough GLUE of batch L1 in MAIN: 6.000 asked, 5.000 on hand.\nNothing was posted.',
      );
      const then = await issue(day(-5), 1, 2);
      expect(then.code).toBe('NOT_ENOUGH_STOCK_THEN');
      expect(then.message).toBe(
        `Not enough DESK in MAIN on ${day(-5)}: that day would end with -1.\nNot enough GLUE of batch L1 in MAIN on ${day(-5)}: that day would end with -2.000.\nNothing was posted.`,
      );
      await room.addsUp();
    });
  });

  it('a target below the minimum and a closing date after today are refused in plain words', async () => {
    const level = { item: room.idOf('DESK'), warehouse: room.idOf('MAIN'), minimum: 5, target: 2 };
    const answers = [
      await room.call('manager', 'POST', '/data/erp_reorder_level', level),
      await room.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: day(2) }),
    ];
    expect(answers).toMatchObject([
      { status: 400, message: 'The target is below the minimum. Enter a target of at least the minimum.' },
      { status: 400, message: 'Stock can be closed through today at the latest.' },
    ]);
  });
});
