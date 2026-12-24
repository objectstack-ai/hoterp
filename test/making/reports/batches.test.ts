import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { openFloor, refused, type Floor } from './floor';

const BILL_OF_PAINT = { item: 'PAINT', makes: 100, lines: [{ item: 'OIL', quantity: 60, how_taken: 'when_reported' as const }] };

/** Rule 118: the batches of what is made. The numbers are those of docs/stages/04/examples.md; PAINT keeps for 90 days. */
describe('What is made goes into a batch', () => {
  let shop: Floor;
  beforeAll(async () => {
    shop = await openFloor();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.activeBill(BILL_OF_PAINT);
  });
  afterEach(async () => {
    for (const item of ['PAINT', 'PANEL']) await shop.batchesOf(item);
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const oilCame = (ago: number) => shop.receive('MAIN', [{ item: 'OIL', quantity: 100 }], { date: day(-ago) });

  it('EX-04-38 one batch, from the first day', async () => {
    await oilCame(1);
    const { id, number } = await shop.released('PAINT', 100);
    expect(await shop.dated(day(-1), id, 10, 40)).toMatchObject({ ok: true });
    expect(await shop.dated(day(), id, 10, 60)).toMatchObject({ ok: true });
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-1), day(89)] });
    expect(await shop.onHand()).toEqual({ [`PAINT ${number} MAIN`]: 100, 'OIL MAIN': 40 });
    const [batch] = await shop.rows('erp_batch');
    for (const report of await shop.rows('erp_production_report')) expect(report.batch).toBe(batch.id);
  });

  it('EX-04-39 two batches from one order', async () => {
    await oilCame(1);
    const { id, number } = await shop.released('PAINT', 100);
    expect(await shop.dated(day(-1), id, 10, 40)).toMatchObject({ ok: true });
    await shop.did(id, 10, 60, 0, { batch_number: ' P-7 ' });
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-1), day(89)], 'P-7': [day(), day(90)] });
    expect(await shop.onHand()).toEqual({ [`PAINT ${number} MAIN`]: 40, 'PAINT P-7 MAIN': 60, 'OIL MAIN': 40 });
  });

  it('EX-04-80 one batch from two orders', async () => {
    await oilCame(1);
    const [first, second] = [await shop.released('PAINT', 40), await shop.released('PAINT', 10)];
    expect(await shop.dated(day(-1), first.id, 10, 40)).toMatchObject({ ok: true });
    await shop.did(second.id, 10, 10, 0, { batch_number: first.number });
    expect(await shop.batchesOf('PAINT')).toEqual({ [first.number]: [day(-1), day(89)] });
    expect(await shop.onHand()).toEqual({ [`PAINT ${first.number} MAIN`]: 50, 'OIL MAIN': 70 });
  });

  it('EX-04-81 a date mistyped, and refused', async () => {
    await oilCame(1);
    const { id, number } = await shop.released('PAINT', 100);
    expect(await shop.dated(day(-100), id, 10, 40)).toMatchObject(refused('MATERIALS_MISSING'));
    expect(await shop.dated(day(), id, 10, 40)).toMatchObject({ ok: true });
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(), day(90)] });
    expect(await shop.onHand()).toEqual({ [`PAINT ${number} MAIN`]: 40, 'OIL MAIN': 76 });
  });

  it('EX-04-122 a date mistyped, and posted', async () => {
    await oilCame(200);
    const { id, number } = await shop.released('PAINT', 100);
    const wrong = await shop.good(shop.dated(day(-100), id, 10, 40));
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-100), day(-10)] });
    expect(await shop.reverse(wrong.id)).toMatchObject({ ok: true });
    expect(await shop.dated(day(), id, 10, 40)).toMatchObject({ ok: true, data: { outcome: 'expiry', batch: number, was: day(-10), made_on: day(), expires_on: day(90) } });
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(), day(90)] });
    expect(await shop.onHand()).toEqual({ [`PAINT ${number} MAIN`]: 40, 'OIL MAIN': 76 });
  });

  it('EX-04-117 the expiry somebody typed', async () => {
    for (const [item, batch_number] of [['PANEL', 'P-1'], ['PAINT', 'P-2']])
      await shop.create('masterData', 'erp_batch', { item: shop.idOf(item), batch_number, made_on: day(-9), expires_on: day(60) });
    const [panel, paint] = [await shop.released('PANEL', 10, { bill: null }), await shop.released('PAINT', 10, { bill: null })];
    const quiet = await shop.did(panel.id, 10, 10, 0, { batch_number: 'P-1' });
    expect(quiet.outcome).toBeUndefined();
    expect(await shop.batchesOf('PANEL')).toEqual({ 'P-1': [day(), day(60)] });
    expect(await shop.did(paint.id, 10, 10, 0, { batch_number: 'P-2' })).toMatchObject({ outcome: 'expiry', batch: 'P-2', was: day(60), made_on: day(), expires_on: day(90) });
    expect(await shop.batchesOf('PAINT')).toEqual({ 'P-2': [day(), day(90)] });
    // From now on it is a batch that was moved, and stays as it is.
    await shop.reopen(paint.id);
    await shop.edit('erp_work_order', paint.id, { quantity: 12 });
    await shop.release(paint.id);
    expect((await shop.good(shop.dated(day(-3), paint.id, 10, 2, 0, { batch_number: 'P-2' }))).outcome).toBeUndefined();
    expect(await shop.batchesOf('PAINT')).toEqual({ 'P-2': [day(), day(90)] });
  });

  it('EX-04-118 a batch number in the wrong place', async () => {
    await shop.activeBill(BILL_OF_DESK);
    await shop.holds({ ...FULL, OIL: 100 });
    const desk = await shop.released('DESK', 10);
    expect(await shop.report(desk.id, 10, 5, 0, { batch_number: 'D-1' })).toMatchObject(refused('BATCH_NUMBER_NOT_USED'));
    await shop.did(desk.id, 10, 5, 0, { batch_number: '  ' });
    expect(await shop.report(desk.id, 20, 5, 0, { batch_number: 'D-1' })).toMatchObject(refused('BATCH_NUMBER_NOT_USED', expect.stringContaining('DESK')));
    await shop.did(desk.id, 20, 5);

    await shop.activeBill({ ...BILL_OF_PAINT, operations: [{ operation_number: 10, name: 'Mix', reported: true }, { operation_number: 20, name: 'Fill' }] });
    const paint = await shop.released('PAINT', 10);
    expect(await shop.report(paint.id, 10, 10, 0, { batch_number: 'P-9' })).toMatchObject(refused('BATCH_NUMBER_NOT_USED', expect.stringContaining('10 Mix')));
    await shop.did(paint.id, 10, 10);
    await shop.did(paint.id, 20, 0, 1, { batch_number: 'P-9' });
    expect(await shop.batchesOf('PAINT')).toEqual({});
  });
});
