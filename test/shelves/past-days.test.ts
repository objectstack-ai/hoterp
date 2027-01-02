import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from './shelfroom';

/** What a shelf does not decide. */
describe('Past days and blocked batches, with shelves', () => {
  let room: Shelfroom;
  beforeAll(async () => { room = await openShelfroom(); });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());

  it('a paper of yesterday takes from a shelf what lay on another one then (rule 390)', async () => {
    await room.put('DESK', { A2: 10 }, { date: day(-5) });
    await room.put('DESK', { A1: 5 });
    room.well(await room.move({ type: 'issue', from: 'MAIN', date: day(-1), lines: room.linesOn(['DESK', 5, 'A1']) }));
    expect(await room.on('DESK')).toEqual({ A2: 10 });
    await room.allAddsUp();
  });

  it('a batch that is blocked can still be carried to another shelf (rules 215 and 384)', async () => {
    await room.batch('GLUE', 'G1', day(300));
    await room.put('GLUE', { A1: 4 }, { batch: 'G1' });
    expect(await room.call('qualityManager', 'POST', `/actions/erp_batch/erp_block_batch/${room.idOf('G1')}`, { params: { why: 'It does not dry' } })).toMatchObject({ ok: true });
    const moved = await room.draft({ type: 'transfer', from: 'MAIN', to: 'MAIN', lines: [{ item: 'GLUE', quantity: 4, batch: 'G1', shelf: room.shelfOf('A1'), to_shelf: room.shelfOf('A2') }] });
    expect(await room.post(moved.id)).toMatchObject({ ok: true });
    expect(await room.on('GLUE')).toEqual({ A2: 4 });
  });

  it('a blocked batch on two shelves is named once, with all of it (rule 384)', async () => {
    await room.batch('GLUE', 'G1', day(300));
    await room.put('GLUE', { A1: 4, A2: 3 }, { batch: 'G1' });
    expect(await room.call('qualityManager', 'POST', `/actions/erp_batch/erp_block_batch/${room.idOf('G1')}`, { params: { why: 'It does not dry' } })).toMatchObject({ ok: true });
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 5 }] });
    expect(await room.press('erp_sales_order', 'erp_deliver', order.id, 'clerk'))
      .toMatchObject({ ok: false, code: 'NOTHING_TO_DELIVER', message: expect.stringContaining('7.000 GLUE in MAIN are of blocked batches: G1.') });
  });
});
