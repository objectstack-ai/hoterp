import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import config from '../fixtures/config';
import { openStockroom, UNITS } from '../movements/stockroom';
import { ExpiringBatches } from '../../src/reports/expiring-batches.report';
import { ALL_ON_SHELVES } from '../shelves/all-on-shelves';
import { fillingIn } from './filling-in';

// Rule 17 and its worked examples in docs/stages/01/examples.md. Filling in while others work on the movement: test/postgres.
describe('Filling in batches', () => {
  let room: Awaited<ReturnType<typeof openStockroom>>;
  let fill: ReturnType<typeof fillingIn>['fill'];
  let linesOf: ReturnType<typeof fillingIn>['linesOf'];
  beforeAll(async () => {
    room = await openStockroom();
    ({ fill, linesOf } = fillingIn(room));
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.addsUp());

  const { kilogram: kg, pail } = UNITS;
  const glue = (quantity: number, batch?: string) => ({ item: 'GLUE', quantity, ...(batch ? { batch } : {}) });
  const issue = (...lines: { item: string; quantity: number }[]) => room.draft({ type: 'issue', from: 'MAIN', lines });
  /** Lines of 2 kg of GLUE with these numbers, written past the line hook. */
  const seedLines = (stock_movement: string, numbers: number[]) => room.stack.seed('erp_stock_movement_line', numbers.map((line_number) => ({
    stock_movement, line_number, item: room.idOf('GLUE'), quantity: 2, unit: kg, base_units_per_unit: 1, base_quantity: 2,
  })));

  it('EX-01-17 Filling in batches', async () => {
    await room.batch('GLUE', 'L1', day(30));
    await room.batch('GLUE', 'L2', day(10));
    await room.batch('GLUE', 'L3');
    await room.batch('GLUE', 'L4', day(-1));
    await room.receive('MAIN', [glue(5, 'L1'), glue(4, 'L2'), glue(10, 'L3'), glue(6, 'L4')]);
    const before = await room.onHand();

    const twelve = await issue(glue(12));
    expect(await fill(twelve.id)).toMatchObject({ ok: true, data: { outcome: 'filled', left: 0 } });
    expect(await linesOf(twelve.id)).toEqual([[1, 'L2', 4, kg], [2, 'L1', 5, kg], [3, 'L3', 3, kg]]);

    const twenty = await issue(glue(20));
    expect(await fill(twenty.id)).toMatchObject({ ok: true, data: { outcome: 'partly', left: 1 } });
    expect(await linesOf(twenty.id)).toEqual([[1, 'L2', 4, kg], [2, 'L1', 5, kg], [3, 'L3', 10, kg], [4, null, 1, kg]]);
    expect(await room.post(twenty.id)).toMatchObject({ code: 'BATCH_MISSING', message: 'Line 4: GLUE is kept in batches. Choose the batch.' });

    expect(await room.onHand()).toEqual(before);
    expect(await room.post(twelve.id)).toMatchObject({ ok: true });
    expect(await room.onHand()).toEqual({ 'GLUE L3 MAIN': 7, 'GLUE L4 MAIN': 6 });
  });

  it('EX-01-46 Batches with the same expiry', async () => {
    await room.batch('GLUE', 'L5', day(30));
    await room.batch('GLUE', 'L7', day(30));
    await room.receive('MAIN', [glue(3, 'L7')], { date: day(-3) });
    await room.receive('MAIN', [glue(3, 'L5')], { date: day(-2) });
    const transfer = await room.draft({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [glue(4)] });
    expect(await fill(transfer.id)).toMatchObject({ ok: true });
    expect(await linesOf(transfer.id)).toEqual([[1, 'L7', 3, kg], [2, 'L5', 1, kg]]);
  });

  it('EX-01-52 Filling in several lines', async () => {
    await room.batch('GLUE', 'L5', day(30));
    await room.batch('GLUE', 'L7', day(30));
    await room.receive('SHOP', [glue(3, 'L5')], { date: day(-9) });
    await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', date: day(-1), lines: [glue(3, 'L5')] });
    await room.receive('MAIN', [glue(3, 'L7')], { date: day(-3) });
    const draft = await issue(glue(1, 'L7'), { ...glue(2), unit: pail } as any, { ...glue(1), unit: pail } as any);
    expect(await fill(draft.id)).toMatchObject({ data: { outcome: 'partly', left: 1 } });
    // The second line keeps its number and the part it is split off into gets the next one.
    expect(await linesOf(draft.id)).toEqual([[1, 'L7', 1, kg], [2, 'L5', 3, kg], [3, null, 1, pail], [4, 'L7', 2, kg]]);
  });

  // On shelves these lines get a shelf: test/shelves/shelves.test.ts.
  it.skipIf(ALL_ON_SHELVES)('leaves a line that has nothing to fill in as it was, down to its base quantity', async () => {
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [glue(5, 'L1'), { item: 'DESK', quantity: 2 }]);
    // Line 1 breaks rule 2 and line 3 has no batches; line 4 names a batch and takes it all, so nothing is left for line 5.
    const draft = await issue(glue(1.0005), glue(2), { item: 'DESK', quantity: 1 }, glue(3, 'L1'), glue(1));
    const lines = async () =>
      new Map((await room.rows('erp_stock_movement_line', { stock_movement: draft.id })).map(({ updated_at, ...line }) => [line.line_number, line]));
    const before = await lines();
    expect(await fill(draft.id)).toMatchObject({ ok: true, data: { outcome: 'partly', left: 2 } });
    const after = await lines();
    expect(after.size).toBe(5);
    for (const number of [1, 3, 4, 5]) expect(after.get(number)).toEqual(before.get(number));
    expect(after.get(2)).toEqual({ ...before.get(2), batch: room.idOf('L1') });
  });

  // On shelves these lines get a shelf: test/shelves/shelves.test.ts.
  it.skipIf(ALL_ON_SHELVES)('counts the lines after a filled one on from the last number, and fills in twice without a change', async () => {
    await room.batch('GLUE', 'L1', day(1));
    await room.batch('GLUE', 'L2', day(2));
    await room.receive('MAIN', [glue(1, 'L1'), glue(9, 'L2')]);
    const draft = await issue(glue(2));
    await fill(draft.id);
    await room.addLine(draft.id, { item: 'DESK', quantity: 1 });
    const lines = [[1, 'L1', 1, kg], [2, 'L2', 1, kg], [3, null, 1, UNITS.piece]];
    expect(await linesOf(draft.id)).toEqual(lines);
    expect(await fill(draft.id)).toMatchObject({ ok: true, data: { outcome: 'nothing' } });
    expect(await linesOf(draft.id)).toEqual(lines);
  });

  it('takes what is on hand in the warehouse of the movement, not what another one has of the same batch', async () => {
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [glue(2, 'L1')]);
    await room.receive('SHOP', [glue(5, 'L1')]);
    const [main, shop] = [await issue(glue(4)), await room.draft({ type: 'issue', from: 'SHOP', lines: [glue(4)] })];
    for (const { id } of [main, shop]) await fill(id);
    expect(await linesOf(main.id)).toEqual([[1, 'L1', 2, kg], [2, null, 2, kg]]);
    expect(await linesOf(shop.id)).toEqual([[1, 'L1', 4, kg]]);
  });

  it('gives a new line a number above every one that is there, also above lines the hook did not number', async () => {
    await room.batch('GLUE', 'L1', day(1));
    await room.batch('GLUE', 'L2', day(2));
    await room.receive('MAIN', [glue(1, 'L1'), glue(9, 'L2')]);
    const draft = await issue();
    await seedLines(draft.id, [1, 2]);
    await fill(draft.id);
    await room.addLine(draft.id, { item: 'DESK', quantity: 1 });
    expect(await linesOf(draft.id)).toEqual([[1, 'L1', 1, kg], [2, 'L2', 2, kg], [3, 'L2', 1, kg], [4, null, 1, UNITS.piece]]);
  });

  it('uses a batch through its expiry date, and not one that has expired by today for a draft that is dated back', async () => {
    await room.batch('GLUE', 'L1', day(-2));
    await room.batch('GLUE', 'L2', day());
    await room.receive('MAIN', [glue(3, 'L1'), glue(3, 'L2')], { date: day(-5) });
    for (const date of [day(-2), day()]) {
      const draft = await room.draft({ type: 'issue', from: 'MAIN', date, lines: [glue(2)] });
      await fill(draft.id);
      expect(await linesOf(draft.id)).toEqual([[1, 'L2', 2, kg]]);
    }
  });

  it('orders equal batches by number as a program compares text, not as the database sorts it', async () => {
    for (const number of ['A_1', 'AB', 'A9', 'A10']) await room.batch('GLUE', number);
    await room.receive('MAIN', ['A_1', 'AB', 'A9', 'A10'].map((batch) => glue(1, batch)));
    const draft = await issue(glue(4));
    await fill(draft.id);
    expect((await linesOf(draft.id)).map(([, batch]) => batch)).toEqual(['A10', 'A9', 'AB', 'A_1']);
  });

  it('refuses a receipt and a posted movement', async () => {
    await room.batch('GLUE', 'L1');
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [glue(5, 'L1')] });
    expect(await fill(receipt.id)).toMatchObject({ code: 'NOTHING_TO_FILL', message: 'Batches are filled in on a draft issue or transfer only.' });
    await room.post(receipt.id);
    const posted = await issue(glue(1, 'L1'));
    await room.post(posted.id);
    expect(await fill(posted.id)).toMatchObject({ code: 'ALREADY_POSTED', message: `${posted.number} is already posted.` });
  });

  it('is for whoever may enter a movement', async () => {
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [glue(5, 'L1')]);
    const draft = await issue(glue(1));
    for (const role of ['employee', 'masterData', 'seesCosts'] as const) expect(await fill(draft.id, role)).toMatchObject({ ok: false, status: 403 });
    expect(await linesOf(draft.id)).toEqual([[1, null, 1, kg]]);
    expect(await fill(draft.id, 'manager')).toMatchObject({ ok: true });
    expect(await linesOf(draft.id)).toEqual([[1, 'L1', 1, kg]]);
  });

  it('the report lists what is on hand and expires within 30 days, the first at the top', async () => {
    const batches = { SOON: 30, LATER: 31, TODAY: 0, GONE: -1, 'USED UP': 3 };
    for (const [number, expires] of Object.entries(batches)) await room.batch('GLUE', number, day(expires));
    await room.batch('GLUE', 'NEVER');
    await room.receive('MAIN', [...Object.keys(batches), 'NEVER'].map((batch) => glue(2, batch)));
    await room.issue('MAIN', [glue(2, 'USED UP')]);
    const { dataset, rows, values, runtimeFilter, order } = ExpiringBatches;
    const answer = await room.call('employee', 'POST', '/analytics/dataset/query', {
      datasetName: dataset, selection: { dimensions: rows, measures: values, runtimeFilter, order: Object.fromEntries(order!.map(({ by, direction }) => [by, direction])) },
    });
    expect(answer.data.rows).toEqual([
      { batch_expires_on: day(), item: 'Glue', batch: 'TODAY', warehouse: 'Main Warehouse', unit: 'kilogram', on_hand: 2 },
      { batch_expires_on: day(30), item: 'Glue', batch: 'SOON', warehouse: 'Main Warehouse', unit: 'kilogram', on_hand: 2 },
    ]);
  });

  // The last one, because emptying its lines for a next test takes half a minute.
  it('refuses more than 500 lines, also when only filling in would make them, and then changes nothing', async () => {
    await room.batch('GLUE', 'L1', day(1));
    await room.batch('GLUE', 'L2', day(2));
    await room.receive('MAIN', [glue(1, 'L1'), glue(2000, 'L2')]);
    const long = await issue();
    await seedLines(long.id, Array.from({ length: 500 }, (_, i) => i + 1));
    const found = async () => [await room.rows('erp_stock_movement', { id: long.id }), await room.rows('erp_stock_movement_line', { stock_movement: long.id })];
    const before = await found();
    expect(await fill(long.id)).toMatchObject({
      code: 'TOO_MANY_LINES',
      message: `With ${ALL_ON_SHELVES ? 'batches and shelves' : 'its batches'} filled in ${long.number} would have 501 lines, and at most 500 are posted at once. Split it into several documents first.`,
    });
    expect(await found()).toEqual(before);
    await seedLines(long.id, [501]);
    expect(await fill(long.id)).toMatchObject({
      code: 'TOO_MANY_LINES', message: `${long.number} has 501 lines, and at most 500 are posted at once. Split it into several documents.`,
    });
  });
});

it('The body of Fill in Batches checks the right of the caller itself', async () => {
  // Without what the platform checks before it runs the body.
  const open = ({ requiredPermissions: _, ...action }: NonNullable<typeof config.actions>[number]) => action;
  const objects = config.objects!.map((object) => ({ ...object, actions: object.actions?.map(open) }));
  // Sees Costs reads movements here, so that whoever has only that gets as far as the check.
  const permissions = config.permissions!.map((set) =>
    set.name === 'erp_sees_costs' ? { ...set, objects: { erp_stock_movement: { allowRead: true } } } : set);
  const room = await openStockroom({ ...config, objects, permissions, actions: config.actions!.map(open) } as typeof config);
  try {
    const { fill, linesOf } = fillingIn(room);
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [{ item: 'GLUE', quantity: 5, batch: 'L1' }]);
    const { id } = await room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 1 }] });
    expect(await fill(id, 'seesCosts')).toMatchObject({
      status: 403, code: 'NOT_ALLOWED', message: 'You may not do this. Ask an administrator for the permission.',
    });
    expect(await linesOf(id)).toEqual([[1, null, 1, UNITS.kilogram]]);
    expect(await fill(id)).toMatchObject({ ok: true });
  } finally {
    await room.close();
  }
});
