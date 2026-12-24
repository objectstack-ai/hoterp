import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openStockroom, UNITS } from './stockroom';

// The worked examples of docs/stages/01/examples.md that one person can walk through. Several people at once: test/postgres.
describe('Receipts, issues and transfers', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  beforeAll(async () => {
    room = await openStockroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  it('EX-01-01 A receipt and an issue', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 50 }]);
    const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 12 }] });
    expect(await room.post(issue.id)).toMatchObject({ ok: true });

    expect(await room.onHand()).toEqual({ 'DESK MAIN': 38 });
    expect(await room.quantities()).toEqual([50, -12]);
    expect(await room.status(issue.id)).toBe('posted');
    // Where a row comes from, and who posted it when.
    const [clerk] = await room.rows('sys_user', { email: 'clerk@example.com' });
    const row = (await room.ledger())[1];
    expect(row).toMatchObject({
      ledger_date: day(), warehouse: 'MAIN', batch: null, reason: 'sale', reverses: null, posted_by: clerk.id,
      source_object: 'erp_stock_movement', source_record: issue.id, source_line: issue.lines[0], source_line_number: 1,
      source_document_number: issue.number,
    });
    expect(Math.abs(Date.now() - Date.parse(row.posted_at))).toBeLessThan(60_000);
  });

  it('EX-01-02 An issue larger than the stock', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 38 }]);
    const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 40 }] });
    expect(await room.post(issue.id)).toMatchObject({
      ok: false, code: 'NOT_ENOUGH_STOCK', message: 'Not enough DESK in MAIN: 40 asked, 38 on hand.',
    });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 38 });
    expect(await room.quantities()).toEqual([38]);
    expect(await room.status(issue.id)).toBe('draft');
  });

  it('EX-01-03 One line of several cannot be posted', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 100 }]);
    const lines = [{ item: 'DESK', quantity: 3 }, { item: 'SCREW', quantity: 150 }];
    expect(await room.move({ type: 'issue', from: 'MAIN', lines })).toMatchObject({ code: 'NOT_ENOUGH_STOCK' });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 10, 'SCREW MAIN': 100 });
    expect(await room.quantities()).toEqual([10, 100]);
  });

  it('EX-01-04 The same item on two lines', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const issue = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 6 }, { item: 'DESK', quantity: 5 }] });
    expect((await room.post(issue.id)).message).toBe('Not enough DESK in MAIN: 11 asked, 10 on hand.');
    expect(await room.editLine(issue.lines[1], { quantity: 4 })).toMatchObject({ ok: true });
    expect(await room.post(issue.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({});
    expect(await room.quantities()).toEqual([10, -6, -4]);
  });

  it('EX-01-08 Boxes and pieces', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 3, unit: UNITS.box }, { item: 'SCREW', quantity: 50 }]);
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 650 });
    await room.issue('MAIN', [{ item: 'SCREW', quantity: 1.5, unit: UNITS.box }]);
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 350 });
    const refused = await room.move({ type: 'issue', from: 'MAIN', lines: [{ item: 'SCREW', quantity: 0.333, unit: UNITS.box }] });
    expect(refused).toMatchObject({
      code: 'NOT_WHOLE',
      message: 'Line 1: 0.333 times 200 is 66.6, and SCREW is kept in whole numbers. Change the quantity or the unit.',
    });
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 350 });
  });

  it('EX-01-09 Rounding each line', async () => {
    const gallon = { item: 'OIL', quantity: 1, unit: UNITS.usGallon };
    await room.receive('MAIN', [gallon, gallon, gallon]);
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 11.355 });
    await room.receive('MAIN', [{ ...gallon, quantity: 3 }]);
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 22.711 });
    expect(await room.quantities()).toEqual([3.785, 3.785, 3.785, 11.356]);
  });

  it('EX-01-10 Small amounts leave no crumbs', async () => {
    for (let n = 0; n < 10; n++) await room.receive('MAIN', [{ item: 'OIL', quantity: 0.1 }]);
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 1 });
    await room.issue('MAIN', [{ item: 'OIL', quantity: 1 }]);
    expect((await room.rows('erp_stock_balance')).map(({ on_hand }) => on_hand)).toEqual([0]);
  });

  it('EX-01-11 A unit changes what it holds', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 2, unit: UNITS.box }]);
    // Saved while the box holds 200, posted when it holds 100: what counts is what it holds at posting.
    const second = await room.draft({ type: 'receipt', to: 'MAIN', lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    await room.unitHolds('SCREW', UNITS.box, 100);
    expect(await room.post(second.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 500 });
    expect(await room.quantities()).toEqual([400, 100]);
    expect(await room.rows('erp_stock_movement_line', { id: second.lines[0] })).toMatchObject([{ base_units_per_unit: 100, base_quantity: 100 }]);
  });

  it('EX-01-13 Moving goods', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }]);
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 8 }] }, 'clerk');
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 12, 'DESK SHOP': 8 });
    expect((await room.ledger()).slice(1)).toMatchObject([
      { warehouse: 'MAIN', quantity: -8, reason: 'transfer' },
      { warehouse: 'SHOP', quantity: 8, reason: 'transfer' },
    ]);
  });

  it('EX-01-14 Transfers that are refused', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }]);
    const transfer = (to: string, quantity: number) => room.move({ type: 'transfer', from: 'MAIN', to, lines: [{ item: 'DESK', quantity }] });
    expect(await transfer('SHOP', 6)).toMatchObject({ code: 'NOT_ENOUGH_STOCK' });
    expect(await transfer('MAIN', 2)).toMatchObject({ code: 'SAME_WAREHOUSE' });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 5 });
  });

  it('EX-01-15 Stock is kept by batch', async () => {
    await room.batch('GLUE', 'L1');
    await room.batch('GLUE', 'L2');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 7 }]);
    expect(await room.move({ type: 'receipt', to: 'MAIN', lines: [{ item: 'GLUE', quantity: 1 }] })).toMatchObject({ code: 'BATCH_MISSING' });
    const issue = (batch: string) => room.move({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', batch, quantity: 6 }] });
    expect(await issue('L1')).toMatchObject({
      code: 'NOT_ENOUGH_STOCK', message: 'Not enough GLUE of batch L1 in MAIN: 6.000 asked, 5.000 on hand.',
    });
    expect(await issue('L2')).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 5, 'GLUE L2 MAIN': 1 });
  });

  it('EX-01-16 The last day of a batch', async () => {
    await room.batch('GLUE', 'L1', day());
    await room.batch('GLUE', 'L2', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 5 }, { item: 'GLUE', batch: 'L2', quantity: 5 }]);
    const take = (batch: string, quantity: number, reason: string) =>
      room.move({ type: 'issue', reason, from: 'MAIN', lines: [{ item: 'GLUE', batch, quantity }] }, 'manager');
    expect(await take('L1', 1, 'own_use')).toMatchObject({ ok: true });
    expect(await take('L2', 1, 'own_use')).toMatchObject({ code: 'BATCH_EXPIRED' });
    expect(await take('L2', 2, 'scrap')).toMatchObject({ ok: true });
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'GLUE', batch: 'L2', quantity: 1 }] });
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 4, 'GLUE L2 MAIN': 2, 'GLUE L2 SHOP': 1 });
  });

  it('EX-01-18 An issue dated back', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-10) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 8 }], { date: day(-5) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 20 }], { date: day(-3) });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 22 });
    const issue = (date: string) => room.move({ type: 'issue', from: 'MAIN', date, lines: [{ item: 'DESK', quantity: 5 }] });
    expect(await issue(day(-4))).toMatchObject({
      code: 'NOT_ENOUGH_STOCK_THEN', message: `Not enough DESK in MAIN on ${day(-4)}: that day would end with -3.`,
    });
    expect(await issue(day(-3))).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 17 });
    const through = (await room.ledger()).filter(({ ledger_date }) => ledger_date <= day(-3));
    expect(through.reduce((sum, { quantity }) => sum + quantity, 0)).toBe(17);
  });

  it('EX-01-19 A gap further on', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-10) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 7 }], { date: day(-2) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 30 }], { date: day(-1) });
    expect(await room.move({ type: 'issue', from: 'MAIN', date: day(-8), lines: [{ item: 'DESK', quantity: 4 }] })).toMatchObject({
      code: 'NOT_ENOUGH_STOCK_THEN', message: `Not enough DESK in MAIN on ${day(-2)}: that day would end with -1.`,
    });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 33 });
  });

  it('EX-01-20 Tomorrow', async () => {
    expect(await room.move({ type: 'receipt', to: 'MAIN', date: day(1), lines: [{ item: 'DESK', quantity: 1 }] })).toMatchObject({
      code: 'DATE_IN_FUTURE', message: `The date ${day(1)} is later than today, ${day()}.`,
    });
    expect(await room.onHand()).toEqual({});
  });

  it('EX-01-21 A closed period', async () => {
    const receive = (date: string) => room.move({ type: 'receipt', to: 'MAIN', date, lines: [{ item: 'DESK', quantity: 1 }] });
    const [sixth, seventh, eighth, ninth] = [day(-6), day(-7), day(-8), day(-9)]; // taken once, for a run that goes through midnight
    await room.closeThrough(seventh);
    expect(await receive(seventh)).toMatchObject({ code: 'PERIOD_CLOSED' });
    expect(await receive(sixth)).toMatchObject({ ok: true });
    await room.closeThrough(ninth);
    expect(await receive(eighth)).toMatchObject({ ok: true });
    expect(await receive(ninth)).toMatchObject({ code: 'PERIOD_CLOSED' });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 2 });
  });

  it('EX-01-33 Bought by the box, sold by the piece', async () => {
    const supplier = (await room.create('masterData', 'erp_supplier', { code: 'S1', name: 'Northern Fasteners' })).id;
    const customer = (await room.create('masterData', 'erp_customer', { code: 'C1', name: 'Harbour Cafe' })).id;
    const receipt = await room.receive('MAIN', [{ item: 'SCREW', quantity: 2, unit: UNITS.box, unit_cost: 12 }], {
      supplier, party_document_number: 'DN-7781',
    });
    await room.unitHolds('SCREW', UNITS.box, 100);
    await room.moved({ type: 'issue', from: 'MAIN', customer, lines: [{ item: 'SCREW', quantity: 30 }] }, 'clerk');
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 370 });

    const line = (as: 'manager' | 'clerk') => room.call(as, 'GET', `/data/erp_stock_movement_line/${receipt.lines[0]}`);
    const kept = { base_units_per_unit: 200, base_quantity: 400 };
    expect((await line('manager')).data.record).toMatchObject({ ...kept, unit_cost: 12 });
    const seenByClerk = (await line('clerk')).data.record;
    expect(seenByClerk).toMatchObject(kept);
    expect(seenByClerk).not.toHaveProperty('unit_cost');
  });

  it('EX-01-34 Exactly half', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 1, unit: UNITS.can }]);
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 1.001 });
  });

  it('EX-01-58 Made in the workshop', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 100 }]);
    expect(await room.move({ type: 'receipt', reason: 'made', to: 'MAIN', lines: [{ item: 'DESK', quantity: 4 }] })).toMatchObject({ ok: true });
    expect(await room.move({ type: 'issue', reason: 'used_in_making', from: 'MAIN', lines: [{ item: 'SCREW', quantity: 64 }] })).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 4, 'SCREW MAIN': 36 });
    expect((await room.ledger()).map(({ quantity, reason }) => [quantity, reason])).toEqual([[100, 'purchase'], [4, 'made'], [-64, 'used_in_making']]);
  });

  it("EX-01-59 An expired batch and yesterday's date", async () => {
    await room.batch('GLUE', 'L2', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L2', quantity: 5 }], { date: day(-5) });
    const issue = (reason: string, date: string) => ({ type: 'issue' as const, reason, from: 'MAIN', date, lines: [{ item: 'GLUE', batch: 'L2', quantity: 1 }] });
    expect(await room.move(issue('sale', day(-1)))).toMatchObject({
      status: 403, code: 'BATCH_EXPIRED_SINCE',
      message: `Line 1: batch L2 of GLUE expired on ${day(-1)}. Only a stock manager still posts an issue of it that is dated back.`,
    });
    expect(await room.onHand()).toEqual({ 'GLUE L2 MAIN': 5 });
    expect(await room.move(issue('sale', day(-1)), 'manager')).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'GLUE L2 MAIN': 4 });
    expect(await room.move(issue('returned_to_supplier', day()))).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'GLUE L2 MAIN': 3 });
  });

  it('EX-01-61 Gallons out of litres', async () => {
    await room.receive('MAIN', [{ item: 'OIL', quantity: 3, unit: UNITS.usGallon }]);
    for (let n = 0; n < 3; n++) await room.issue('MAIN', [{ item: 'OIL', quantity: 1, unit: UNITS.usGallon }]);
    expect(await room.quantities()).toEqual([11.356, -3.785, -3.785, -3.785]);
    expect(await room.onHand()).toEqual({ 'OIL MAIN': 0.001 });
  });

  it('EX-01-64 Material that comes back', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 100 }]);
    expect(await room.move({ type: 'issue', reason: 'used_in_making', from: 'MAIN', lines: [{ item: 'SCREW', quantity: 64 }] })).toMatchObject({ ok: true });
    expect(await room.move({ type: 'receipt', reason: 'brought_back', to: 'MAIN', lines: [{ item: 'SCREW', quantity: 10 }] })).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'SCREW MAIN': 46 });
    expect(await room.quantities()).toEqual([100, -64, 10]);
  });

  it('EX-01-35 Quantities that are refused', async () => {
    const receive = (line: { item: string; quantity: number; unit?: string }) => room.move({ type: 'receipt', to: 'MAIN', lines: [line] });
    expect(await receive({ item: 'DESK', quantity: 0 })).toMatchObject({ code: 'QUANTITY_NOT_ABOVE_ZERO' });
    expect(await receive({ item: 'DESK', quantity: -1 })).toMatchObject({ code: 'QUANTITY_NOT_ABOVE_ZERO' });
    expect(await receive({ item: 'OIL', quantity: 1.0005 })).toMatchObject({
      code: 'TOO_MANY_DECIMALS', message: 'Line 1: 1.0005 of OIL has more decimals than the 3 this item is kept in.',
    });
    expect(await receive({ item: 'OIL', quantity: 0.0001, unit: UNITS.usGallon })).toMatchObject({ code: 'ROUNDS_TO_ZERO' });
    // More than 5 decimals: the line is not saved, so there is not even a draft.
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    const line = { item: 'OIL', quantity: 0.123456, unit: UNITS.usGallon };
    expect(await room.addLine(draft.id, line)).toMatchObject({ ok: false, status: 400 });
    expect(await room.onHand()).toEqual({});
  });

  it('EX-01-36 Five hundred lines', async () => {
    const draft = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    const rows = Array.from({ length: 501 }, (_, i) => ({
      stock_movement: draft.id, item: room.idOf('DESK'), quantity: 1, unit: UNITS.piece,
    }));
    const imported = await room.call('clerk', 'POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows });
    expect(imported.data).toMatchObject({ created: 501, errors: 0 });
    expect(await room.post(draft.id)).toMatchObject({
      code: 'TOO_MANY_LINES', message: `${draft.number} has 501 lines, and at most 500 are posted at once. Split it into several documents.`,
    });
    expect(await room.status(draft.id)).toBe('draft');
    const [last] = await room.rows('erp_stock_movement_line', { stock_movement: draft.id, line_number: 501 });
    expect(await room.call('clerk', 'DELETE', `/data/erp_stock_movement_line/${last.id}`)).toMatchObject({ ok: true });
    expect(await room.post(draft.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 500 });
    expect(await room.quantities()).toHaveLength(500);
  }, 120_000);
});
