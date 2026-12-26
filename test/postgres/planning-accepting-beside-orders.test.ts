import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { inDays, ITEMS, later, twentyBuyers } from '../planning/twenty-buyers';

const ROUNDS = 20;

describe('accepting what the plan suggests while others order by hand', () => {
  let company: Awaited<ReturnType<typeof twentyBuyers>>;
  beforeAll(async () => void (company = await twentyBuyers()));
  afterAll(() => company?.room.close());

  it(`what somebody has ordered by hand is seen while they confirm it, ${ROUNDS} rounds`, async () => {
    const { room, buyers, suggested, order, ordered, asNeeded } = company;
    const byHand = ITEMS.filter((_, i) => i % 2);
    for (let round = 1; round <= ROUNDS; round++) {
      const ids = await suggested(round);
      const drafts = await Promise.all([0, 1, 2, 3, 4].map((n) =>
        room.draftOrder('purchase', { with: 'PAINTCO', lines: byHand.filter((_, i) => i % 5 === n).map((item) => ({ item, quantity: round, expected_on: inDays(30) })) }, buyers[n])));
      const answers: Answer[] = [];
      await Promise.all([
        ...drafts.map(async ({ id }, n) => {
          await later(Math.random() * 600);
          expect(await room.press('erp_purchase_order', 'erp_confirm_purchase_order', id, buyers[n])).toMatchObject({ ok: true });
        }),
        ...buyers.slice(5, 15).map(async (buyer) => {
          await later(Math.random() * 600);
          answers.push(await order(buyer, ids));
        }),
      ]);
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, SUGGESTIONS_NOT_ACCEPTED: 9 });
      expect(await ordered(), `round ${round}`).toEqual(asNeeded());
    }
    await room.ordersAddUp();
  }, 600_000);
});
