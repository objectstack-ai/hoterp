import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { later, twentyBuyers } from '../planning/twenty-buyers';

const ROUNDS = 20;

describe('accepting what the plan suggests while a run writes', () => {
  let company: Awaited<ReturnType<typeof twentyBuyers>>;
  beforeAll(async () => void (company = await twentyBuyers()));
  afterAll(() => company?.room.close());

  it(`EX-05-74 beside a run nothing is ordered twice and nothing is forgotten, ${ROUNDS} rounds`, async () => {
    const { room, buyers, run, daysLater, suggested, order, linesOf, ordered, everything, asNeeded } = company;
    const count: Record<string, number> = {};
    for (let round = 1; round <= ROUNDS; round++) {
      const ids = await suggested(round);
      await daysLater(round);
      const answers: Answer[] = [];
      await Promise.all([
        run(),
        // Two have the same ten each.
        ...buyers.slice(0, 10).map(async (buyer, i) => {
          await later(Math.random() * 1_800);
          answers.push(await order(buyer, ids.slice((i % 5) * 10, (i % 5) * 10 + 10)));
        }),
      ]);
      const { ok = 0, PLAN_IS_BEING_WRITTEN = 0, SUGGESTIONS_NOT_ACCEPTED = 0, ...others } = outcomes(answers);
      expect(others).toEqual({});
      for (const [what, times] of Object.entries({ ok, PLAN_IS_BEING_WRITTEN, SUGGESTIONS_NOT_ACCEPTED })) count[what] = (count[what] ?? 0) + times;
      expect(linesOf(answers)).toEqual(Array(ok).fill(10));
      // The run has read again whatever was accepted while it read: so its plan and the drafts are what is needed, without another run.
      expect(await everything(), `round ${round}`).toEqual(asNeeded());
      await run();
      expect(await everything(), `round ${round}, after the next run`).toEqual(asNeeded());
      const rest = (await room.app.database.query<{ id: string }>(`select id from erp_suggestion where status = 'open' and item_code like 'N%'`)).map(({ id }) => id);
      if (rest.length) expect(await order(buyers[0], rest)).toMatchObject({ ok: true });
      expect(await ordered(), `round ${round}`).toEqual(asNeeded());
    }
    console.log(`${ROUNDS} rounds of ten who order beside a run: ${JSON.stringify(count)}`);
    expect(count.ok).toBeGreaterThan(ROUNDS);
  }, 600_000);
});
