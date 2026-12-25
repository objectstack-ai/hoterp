import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { inDays, ITEMS, later, twentyBuyers } from '../planning/twenty-buyers';

const ROUNDS = 20;

describe('accepting what the plan suggests, by twenty people', () => {
  let company: Awaited<ReturnType<typeof twentyBuyers>>;
  beforeAll(async () => void (company = await twentyBuyers()));
  afterAll(() => company?.room.close());

  it(`EX-05-27 the same 50 suggestions are each on one draft, ${ROUNDS} rounds`, async () => {
    const { buyers, suggested, order, linesOf, ordered, asNeeded } = company;
    for (let round = 1; round <= ROUNDS; round++) {
      const ids = await suggested(round);
      const answers = await allAtOnce(buyers, (buyer, i) => order(buyer, [...ids.slice(i), ...ids.slice(0, i)]));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, SUGGESTIONS_NOT_ACCEPTED: 19 });
      expect(linesOf(answers)).toEqual([50]);
      expect(answers.find(({ ok }) => !ok)!.message).toMatch(/this has been accepted already, see PO-/);
      expect(await ordered(), `round ${round}`).toEqual(asNeeded());
    }
  }, 600_000);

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
