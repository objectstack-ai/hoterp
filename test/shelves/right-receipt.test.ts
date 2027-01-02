import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openShelfroom, type Shelfroom } from './shelfroom';

/** Rule 77 of stage 3 with shelves: carrying goods to another shelf is neither coming in nor leaving. */
describe('Reverse of a receipt says the day, with shelves', () => {
  let room: Shelfroom;
  beforeAll(async () => { room = await openShelfroom(); });
  afterAll(() => room?.close());
  beforeEach(() => room.fresh());

  const came = (ago: number, shelf: string | null) => room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 20, shelf: room.shelfOf(shelf) }], { date: day(-ago) });
  const carried = async (ago: number, quantity: number, from: string | null, to: string | null) => {
    const moved = await room.draft({ type: 'transfer', from: 'MAIN', to: 'MAIN', date: day(-ago), lines: room.linesOn(['DESK', quantity, from, to]) });
    expect(await room.post(moved.id)).toMatchObject({ ok: true });
  };
  const reverse = async ({ id }: { id: string }) => {
    const answer = await room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager');
    expect(answer).toMatchObject({ ok: true });
    const { outcome, right_date, left_since } = answer.data;
    return outcome && [outcome, right_date, left_since];
  };

  it('says nothing when the goods were only carried to another shelf and back', async () => {
    const wrong = await came(9, 'A1');
    await carried(8, 4, 'A1', 'A2');
    await carried(7, 4, 'A2', 'A1');
    await came(6, 'A1');
    expect(await reverse(wrong)).toBeUndefined();
  });

  it('says the day when goods left, though some were carried to another shelf on the day of the receipt', async () => {
    const wrong = await came(9, 'A1');
    await carried(9, 4, 'A1', 'A2');
    const out = await room.draft({ type: 'issue', from: 'MAIN', date: day(-8), reason: 'sample', lines: room.linesOn(['DESK', 4, 'A2']) });
    expect(await room.post(out.id)).toMatchObject({ ok: true });
    await came(6, 'A1');
    expect(await reverse(wrong)).toEqual(['date', day(-9), 'DESK']);
  });
});
