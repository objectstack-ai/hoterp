import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { twentyBuyers } from '../planning/twenty-buyers';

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
});
