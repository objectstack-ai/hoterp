import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { BILL, LINE, notSaved, OPERATION, openBench, refused } from './bench';
import { BILL_OF_DESK } from '../workshop';

/** Rule 102 of docs/stages/04/design.md. */
describe('Activate', () => {
  let bench: Awaited<ReturnType<typeof openBench>>;
  beforeAll(async () => {
    bench = await openBench();
  });
  afterAll(() => bench?.close());
  beforeEach(() => bench.empty());
  afterEach(() => bench.holds());

  it('EX-04-06 the share of a bill: keeps what each line comes to, marks the last operation as reported, and retires the version before it', async () => {
    const first = await bench.active({
      item: 'LEG', makes: 48, lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }, { item: 'OIL', quantity: 0.5, unit: UNITS.usGallon }],
      operations: [{ operation_number: 20, name: 'Sand' }, { operation_number: 10, name: 'Saw' }],
    });
    expect(await bench.bill(first.id)).toMatchObject({ status: 'active', active_key: bench.idOf('LEG') });
    // 0.5 × 3.78541 = 1.892705
    expect((await bench.linesOf(first.id)).map(({ base_units_per_unit, base_quantity }) => [base_units_per_unit, base_quantity])).toEqual([[200, 200], [3.78541, 1.893]]);
    expect((await bench.operationsOf(first.id)).map(({ name, reported }) => [name, Boolean(reported)])).toEqual([['Saw', false], ['Sand', true]]);

    const second = await bench.draftBill({ item: 'LEG', lines: [{ item: 'OIL', quantity: 1 }] });
    const answer = await bench.activate(second.id);
    expect(answer).toMatchObject({ ok: true, data: { bills: 'LEG · 2' } });
    expect(await bench.statuses([first.id, second.id])).toEqual(['retired', 'active']);
    expect(await bench.activate(second.id)).toMatchObject(refused('BILL_ALREADY_ACTIVE', 'Version 2 of LEG is already active.'));
  });

  it('EX-04-08 and EX-04-74 a box that changes, and an old version again', async () => {
    const screws = async (id: string) => Number((await bench.linesOf(id))[0].base_quantity);
    const first = await bench.active({ item: 'LEG', makes: 48, lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    await bench.unitHolds('SCREW', UNITS.box, 250);
    expect(await screws(first.id)).toBe(200);
    const second = await bench.versionOf(first.id);
    expect((await bench.linesOf(second))[0]).toMatchObject({ quantity: 1, unit: UNITS.box, base_quantity: null, base_units_per_unit: null });
    await bench.activated(second);
    expect(await screws(second)).toBe(250);
    await bench.activated(first.id);
    expect(await screws(first.id)).toBe(200);
    expect(await bench.statuses([first.id, second])).toEqual(['active', 'retired']);
  });

  it('EX-04-09 a new version', async () => {
    const first = await bench.active(BILL_OF_DESK);
    const second = await bench.versionOf(first.id);
    expect(await bench.edit(LINE, (await bench.linesOf(second))[1].id, { quantity: 5 })).toMatchObject({ ok: true });
    await bench.activated(second);
    expect(await bench.statuses([first.id, second])).toEqual(['retired', 'active']);
    expect([(await bench.linesOf(first.id))[1], (await bench.linesOf(second))[1]].map(({ base_quantity }) => Number(base_quantity))).toEqual([4, 5]);
  });

  it('EX-04-10 made from itself', async () => {
    await bench.active({ item: 'TOP', lines: [{ item: 'PANEL', quantity: 1 }] });
    const panel = await bench.draftBill({ item: 'PANEL', lines: [{ item: 'GLUE', quantity: 0.1 }, { item: 'TOP', quantity: 1 }] });
    expect(await bench.activate(panel.id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'PANEL would be made of itself: PANEL, TOP, PANEL.'));
    const other = await bench.draftBill({ item: 'PANEL', lines: [{ item: 'GLUE', quantity: 0.1 }] });
    expect(await bench.addLine(other.id, { item: 'PANEL', quantity: 1 })).toMatchObject(
      notSaved('Line 2: PANEL is what this bill of materials makes, so it cannot be one of its materials.'));
    expect(await bench.statuses([panel.id, other.id])).toEqual(['draft', 'draft']);
  });

  it('only active versions close a circle, however long it is', async () => {
    const top = await bench.active({ item: 'TOP', lines: [{ item: 'BOARD', quantity: 1 }] });
    await bench.active({ item: 'BOARD', lines: [{ item: 'LEG', quantity: 1 }] });
    await bench.active({ item: 'LEG', lines: [{ item: 'SCREW', quantity: 1 }] });
    const screw = await bench.draftBill({ item: 'SCREW', lines: [{ item: 'OIL', quantity: 1 }, { item: 'TOP', quantity: 1 }] });
    expect(await bench.activate(screw.id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'SCREW would be made of itself: SCREW, TOP, BOARD, LEG, SCREW.'));
    const other = await bench.versionOf(top.id);
    expect(await bench.edit(LINE, (await bench.linesOf(other))[0].id, { item: bench.idOf('OIL'), unit: UNITS.litre })).toMatchObject({ ok: true });
    await bench.activated(other);
    await bench.activated(screw.id);
    // And now the way back is closed for the old version.
    expect(await bench.activate(top.id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'TOP would be made of itself: TOP, BOARD, LEG, SCREW, TOP.'));
  });

  it('a circle that two people closed in the same instant ends with an answer', async () => {
    const [top, board] = [await bench.active({ item: 'TOP', lines: [{ item: 'BOARD', quantity: 1 }] }), await bench.draftBill({ item: 'BOARD', lines: [{ item: 'TOP', quantity: 1 }] })];
    const engine = bench.stack.kernel.getService<any>('objectql');
    await engine.update(BILL, { id: board.id, status: 'active', active_key: bench.idOf('BOARD') }, { context: { isSystem: true } });
    // It is made of what goes round, but not in the circle itself.
    await bench.active({ item: 'DESK', lines: [{ item: 'LEG', quantity: 4 }, { item: 'TOP', quantity: 1 }] });
    // Whoever writes the next version of one of the two learns of it, and it is opened by a version without the other.
    const next = await bench.versionOf(top.id);
    expect(await bench.activate(next)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'TOP would be made of itself: TOP, BOARD, TOP.'));
    expect(await bench.edit(LINE, (await bench.linesOf(next))[0].id, { item: bench.idOf('LEG') })).toMatchObject({ ok: true });
    await bench.activated(next);
    expect(await bench.newVersion(board.id)).toMatchObject({ ok: true });
  });

  it('EX-04-12 a batch is not guessed', async () => {
    const { id } = await bench.draftBill({ item: 'DESK', lines: [{ item: 'GLUE', quantity: 0.05, how_taken: 'when_reported' }] });
    expect(await bench.activate(id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'Line 1: GLUE is kept in batches, so it is issued by hand.'));
    expect((await bench.bill(id)).status).toBe('draft');
  });

  it('EX-04-113 a step added behind: the last operation gets the mark, and nobody else', async () => {
    const { id } = await bench.active({
      item: 'TOP', lines: [{ item: 'BOARD', quantity: 2 }], operations: [{ operation_number: 10, name: 'Read the drawing' }, { operation_number: 20, name: 'Saw' }],
    });
    expect((await bench.operationsOf(id)).map(({ reported }) => Boolean(reported))).toEqual([false, true]);
  });

  it('a line may name the last operation, which Activate marks, and none of another bill', async () => {
    const operations = [{ operation_number: 10, name: 'Saw' }, { operation_number: 20, name: 'Sand' }];
    const other = await bench.active({ item: 'LEG', lines: [{ item: 'BOARD', quantity: 1 }], operations });
    const { id, lines: [line] } = await bench.draftBill({ item: 'TOP', lines: [{ item: 'BOARD', quantity: 2, operation: 20 }], operations });
    const [, last] = await bench.operationsOf(id);
    expect(Boolean(last.reported)).toBe(false);
    expect(await bench.edit(LINE, line, { operation: (await bench.operationsOf(other.id))[1].id })).toMatchObject({ ok: true });
    expect(await bench.activate(id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'Line 1: the operation that uses BOARD belongs to another bill of materials. Choose one of this one, or none.'));
    expect(await bench.edit(LINE, line, { operation: last.id })).toMatchObject({ ok: true });
    await bench.activated(id);
  });

  it('EX-04-116 a unit that is gone', async () => {
    const { id, lines: [line] } = await bench.draftBill({ item: 'LEG', makes: 48, lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    const [box] = await bench.rows('erp_item_unit', { item: bench.idOf('SCREW'), unit: UNITS.box });
    expect(await bench.call('masterData', 'DELETE', `/data/erp_item_unit/${box.id}`)).toMatchObject({ ok: true });
    try {
      expect(await bench.edit(BILL, id, { note: 'For the big desk' })).toMatchObject({ ok: true });
      expect(await bench.edit(LINE, line, { waste_percent: 5 })).toMatchObject({ ok: true });
      expect(await bench.activate(id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'Line 1: SCREW no longer has the unit XBX. Choose another unit.'));
      expect(await bench.addLine(id, { item: 'SCREW', quantity: 2, unit: UNITS.box })).toMatchObject({ ok: false, message: expect.stringContaining('XBX is not the code of a unit of SCREW') });
      expect(await bench.edit(LINE, line, { quantity: 200, unit: UNITS.piece })).toMatchObject({ ok: true });
      await bench.activated(id);
    } finally {
      await bench.create('masterData', 'erp_item_unit', { item: bench.idOf('SCREW'), unit: UNITS.box, base_units_per_unit: 200 });
    }
  });

  it('says everything that is wrong, five at most', async () => {
    const { id, lines, operations } = await bench.draftBill({
      item: 'DESK', lines: [{ item: 'GLUE', quantity: 1, how_taken: 'when_reported' }, { item: 'LEG', quantity: 4, operation: 10 }],
      operations: [{ operation_number: 10, name: 'Look' }, { operation_number: 20, name: 'Assemble' }, { operation_number: 20, name: 'Check' }],
    });
    expect(lines).toHaveLength(2);
    const batches = 'Line 1: GLUE is kept in batches, so it is issued by hand.';
    const wrong = await bench.activate(id);
    expect(wrong).toMatchObject({ ok: false, code: 'BILL_NOT_ACTIVATED' });
    for (const sentence of ['Two operations have the number 20. Give each its own.', batches, 'Line 2: 10 Look, which uses LEG, is not reported. Mark it as reported, or choose another operation.'])
      expect(wrong.message).toContain(sentence);

    for (const code of ['DESK', 'LEG', 'GLUE']) await bench.item(code, { active: false });
    try {
      const more = await bench.activate(id);
      for (const sentence of ['DESK is inactive.', 'Line 1: GLUE is inactive.', 'Line 2: LEG is inactive.', batches]) expect(more.message).toContain(sentence);
      expect(more.message).not.toContain('10 Look');
      expect(more.message).toContain('1 more');
    } finally {
      for (const code of ['DESK', 'LEG', 'GLUE']) await bench.item(code, { active: true });
    }
    expect(await bench.edit(OPERATION, operations[20], { operation_number: 30 })).toMatchObject({ ok: true });
  });

  it('is refused without materials, and with more than 200 of them or 50 operations', async () => {
    const { id } = await bench.draftBill({ item: 'DESK', lines: [] });
    expect(await bench.activate(id)).toMatchObject(refused('BILL_NOT_ACTIVATED', 'It has no materials yet. Add at least one.'));
    const many = Array.from({ length: 201 }, (_, i) => ({ bill: id, line_number: i + 1, item: bench.idOf('LEG'), quantity: 1, unit: UNITS.piece, base_unit: UNITS.piece, how_taken: 'by_hand' }));
    const lines = await bench.stack.seed(LINE, many);
    await bench.stack.seed(OPERATION, Array.from({ length: 51 }, (_, i) => ({ bill: id, operation_number: i + 1, name: 'Step' })));
    const answer = await bench.activate(id);
    expect(answer.message).toContain('It has 201 materials, and at most 200 are possible.');
    expect(answer.message).toContain('It has 51 operations, and at most 50 are possible.');
    const [last] = (await bench.operationsOf(id)).slice(-1);
    for (const [object, one] of [[LINE, lines[200]], [OPERATION, last]] as const) expect(await bench.call('production', 'DELETE', `/data/${object}/${one.id}`)).toMatchObject({ ok: true });
    await bench.activated(id);
  });

  it('notices what has happened to an item since the draft was saved', async () => {
    const { id, lines: [line] } = await bench.draftBill({ item: 'TOP', makes: 2, lines: [{ item: 'BOARD', quantity: 3 }] });
    expect(await bench.item('BOARD', { base_unit: UNITS.box })).toMatchObject({ ok: true });
    expect(await bench.item('TOP', { base_unit: UNITS.box })).toMatchObject({ ok: true });
    try {
      const answer = await bench.activate(id);
      expect(answer.message).toContain('Line 1: the base unit of BOARD has changed since the line was saved. Save the line again.');
      expect(answer.message).toContain('The base unit of TOP has changed since this bill of materials was saved. Save the quantity it makes again.');
      expect(await bench.edit(BILL, id, { makes: 2 })).toMatchObject({ ok: true });
      expect(await bench.edit(LINE, line, { quantity: 3, unit: UNITS.box })).toMatchObject({ ok: true });
      await bench.activated(id);
    } finally {
      await bench.empty();
      for (const code of ['BOARD', 'TOP']) expect(await bench.item(code, { base_unit: UNITS.piece })).toMatchObject({ ok: true });
    }
  });

  it('a quantity that the item no longer has is refused, and may be entered again', async () => {
    const { id, lines: [leg] } = await bench.draftBill({ item: 'OIL', makes: 0.5, lines: [{ item: 'GLUE', quantity: 0.125 }, { item: 'SCREW', quantity: 0.25, unit: UNITS.box }] });
    for (const code of ['OIL', 'GLUE']) expect(await bench.item(code, { decimals: 0 })).toMatchObject({ ok: true });
    await bench.unitHolds('SCREW', UNITS.box, 250);
    try {
      const { message } = await bench.activate(id);
      expect(message).toContain('OIL has changed, and the quantity that this bill of materials makes is no longer possible. Enter it again.');
      expect(message).toContain('Line 1: GLUE has changed, and this quantity of it is no longer possible. Enter it again.');
      expect(message).toContain('Line 2: SCREW has changed');
      expect(await bench.edit(LINE, leg, { quantity: 0.125 })).toMatchObject({ ok: false, message: expect.stringContaining('GLUE is kept in whole numbers, so 0.125 is not possible.') });
    } finally {
      for (const code of ['OIL', 'GLUE']) expect(await bench.item(code, { decimals: 3 })).toMatchObject({ ok: true });
    }
  });

  it('several from the list, one after the other, and the first that is refused ends it', async () => {
    const top = [1, 2].map(() => bench.draftBill({ item: 'TOP', lines: [{ item: 'BOARD', quantity: 1 }] }));
    const [older, newer] = [await top[0], await top[1]];
    const leg = await bench.draftBill({ item: 'LEG', lines: [] });
    const board = await bench.draftBill({ item: 'BOARD', lines: [{ item: 'OIL', quantity: 1 }] });
    const answer = await bench.pressTicked(BILL, 'erp_activate_bill', [newer.id, older.id, board.id, leg.id], 'production');
    expect(answer).toMatchObject({ ok: false, code: 'BILL_NOT_ACTIVATED' });
    expect(answer.message).toBe('Activated (1): BOARD · 1. Then LEG · 1 was refused, and those after it are as they were.\nIt has no materials yet. Add at least one.\nVersion 1 of LEG is not activated.');
    expect(await bench.statuses([board.id, leg.id, older.id, newer.id])).toEqual(['active', 'draft', 'draft', 'draft']);
    // The list still has the ticks. What is active already is passed over.
    const again = await bench.pressTicked(BILL, 'erp_activate_bill', [newer.id, older.id, board.id, leg.id], 'production');
    expect(again.message).toBe('LEG · 1 was refused, and no other one was activated.\nIt has no materials yet. Add at least one.\nVersion 1 of LEG is not activated.');
    const versions = await Promise.all([older.id, newer.id].map(async (id) => (await bench.bill(id)).version));
    const inOrder = versions[0] < versions[1] ? [older.id, newer.id] : [newer.id, older.id];
    expect(await bench.pressTicked(BILL, 'erp_activate_bill', [newer.id, older.id], 'production')).toMatchObject({ ok: true, data: { bills: 'TOP · 1, TOP · 2' } });
    expect(await bench.statuses(inOrder)).toEqual(['retired', 'active']);
    // Of the two versions of TOP the older one stays retired, unless it is ticked without the other.
    expect(await bench.pressTicked(BILL, 'erp_activate_bill', [board.id, ...inOrder], 'production')).toMatchObject(refused('BILL_NOT_ACTIVATED', 'There is nothing left to activate: they are active already, or a newer version that is ticked as well is.'));
    expect(await bench.pressTicked(BILL, 'erp_activate_bill', [board.id, inOrder[0]], 'production')).toMatchObject({ ok: true, data: { bills: 'TOP · 1' } });
    expect(await bench.pressTicked(BILL, 'erp_activate_bill', [board.id, inOrder[1]], 'production')).toMatchObject({ ok: true, data: { bills: 'TOP · 2' } });
    expect(await bench.pressTicked(BILL, 'erp_activate_bill', [board.id, inOrder[1]], 'production')).toMatchObject(refused('BILL_NOT_ACTIVATED', 'There is nothing left to activate: they are active already, or a newer version that is ticked as well is.'));
  });
});
