import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { later, twentyBuyers } from '../planning/twenty-buyers';

const ROUNDS = 20;
/** How far a run is, from its rows: it waits to be worked, it reads and calculates, it has the plan to itself and writes, it is over. */
const STATES = ['waiting', 'reading', 'writing', 'over'] as const;
/** When each of the ten presses. The first five have ten suggestions each, and the other five the same ones, so each two press in different states. */
const PRESSES_WHEN = ['waiting', 'waiting', 'reading', 'reading', 'reading', 'reading', 'writing', 'writing', 'writing', 'writing'] as const;

describe('accepting what the plan suggests while a run writes', () => {
  let company: Awaited<ReturnType<typeof twentyBuyers>>;
  beforeAll(async () => void (company = await twentyBuyers()));
  afterAll(() => company?.room.close());

  it(`EX-05-74 beside a run nothing is ordered twice and nothing is forgotten, ${ROUNDS} rounds`, async () => {
    const { room, buyers, run, daysLater, suggested, order, linesOf, ordered, everything, asNeeded } = company;
    const count: Record<string, number> = {};
    const lastRun = async () =>
      (await room.app.database.query<{ run_number: string; slot: string | null; writes: boolean }>(
        `select run_number, slot, exists (select 1 from erp_plan where writing_run = r.id) as writes from erp_planning_run r order by run_number desc limit 1`,
      ))[0];
    /** Waits until the run after `before` is so far, or further. By the clock a fast machine would be done before the run writes, and a slow one before it begins. */
    const runIs = async (state: (typeof STATES)[number], before: string) => {
      for (const until = Date.now() + 60_000; Date.now() < until; await later(5)) {
        const { run_number, slot, writes } = await lastRun();
        if (run_number === before) continue;
        const now = slot === 'waiting' ? 'waiting' : !slot ? 'over' : writes ? 'writing' : 'reading';
        if (STATES.indexOf(now) >= STATES.indexOf(state)) return;
      }
      throw new Error(`The run was never ${state}`);
    };
    for (let round = 1; round <= ROUNDS; round++) {
      const ids = await suggested(round);
      await daysLater(round);
      const presses: { ids: string[]; answer: Answer; there: unknown[] }[] = [];
      const press = async (buyer: (typeof buyers)[number], ticked: string[]) => {
        const answer = await order(buyer, ticked);
        // Looked up at once: later the new plan may have taken away what was still there when somebody was told that it is not.
        const there = answer.code === 'RECORD_NOT_FOUND' ? await room.app.database.query(`select id, status from erp_suggestion where id in (${ticked.map((id) => `'${id}'`).join(', ')})`) : [];
        presses.push({ ids: ticked, answer, there });
      };
      const { run_number } = await lastRun();
      await Promise.all([
        run(),
        ...PRESSES_WHEN.map(async (state, i) => {
          const buyer = buyers[i];
          await runIs(state, run_number);
          await press(buyer, ids.slice((i % 5) * 10, (i % 5) * 10 + 10));
        }),
      ]);
      // And somebody whose list is older than the new plan, which has no suggestion any more that was accepted before it.
      const first = presses.find(({ answer }) => answer.ok);
      if (first) await press(buyers[10], first.ids);
      const answers = presses.map(({ answer }) => answer);
      // The platform misses a ticked suggestion that is gone before the button runs, and refuses the whole press (src/docs/erp_planning_accepting.md). That is right only for ten that
      // somebody else has ordered in this round and that the new plan has taken away, all of them. ⛔ Otherwise it is a fault.
      for (const { ids: ticked, there } of presses.filter(({ answer }) => answer.code === 'RECORD_NOT_FOUND')) {
        expect(presses.filter(({ ids: others, answer }) => answer.ok && String(others) === String(ticked)), 'ordered by somebody else, once').toHaveLength(1);
        expect(there, 'still there').toEqual([]);
      }
      const { ok = 0, RECORD_NOT_FOUND = 0, PLAN_IS_BEING_WRITTEN = 0, SUGGESTIONS_NOT_ACCEPTED = 0, ...others } = outcomes(answers);
      expect(others).toEqual({});
      for (const [what, times] of Object.entries({ ok, PLAN_IS_BEING_WRITTEN, SUGGESTIONS_NOT_ACCEPTED, RECORD_NOT_FOUND })) count[what] = (count[what] ?? 0) + times;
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
    expect(count.RECORD_NOT_FOUND).toBeGreaterThan(0);
    expect(count.PLAN_IS_BEING_WRITTEN, 'pressed while the run wrote').toBeGreaterThan(0);
  }, 600_000);
});
