import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openConfirming, type Confirming } from './acts';

/** In a file of its own, because emptying the database of a thousand lines for the next example takes a minute. */
describe('An order with five hundred lines', () => {
  let room: Confirming;
  beforeAll(async () => {
    room = await openConfirming();
  });
  afterAll(() => room?.close());
  afterEach(() => room.ordersAddUp());

  it('EX-02-52 five hundred lines', async () => {
    for (const [count, answer] of [
      [501, { ok: false, code: 'ORDER_TOO_LONG', message: expect.stringMatching(/ has 501 lines, and an order has at most 500\./) }],
      [500, { ok: true }],
    ] as const) {
      const order = await room.draftOrder('purchase', { with: 'MILL', lines: [] });
      await room.seedLines('purchase', order.id, Array.from({ length: count }, () => ({ item: 'DESK', quantity: 1 })));
      expect(await room.act('purchase', 'confirm', order)).toMatchObject(answer);
    }
  });
});
