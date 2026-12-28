import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { later, twentyBuyers } from '../planning/twenty-buyers';

/** Rule 264: of several who accept at the same moment one is after the other. In a big press that takes seconds, so somebody may get their turn when too little of their 30 seconds is left. */
describe('accepting, when others were first for a long time', () => {
  let company: Awaited<ReturnType<typeof twentyBuyers>>;
  beforeAll(async () => void (company = await twentyBuyers()));
  afterAll(() => company?.room.close());

  /** Holds the plan as others do who accept before one, for so many seconds. It writes nothing. */
  const holdPlan = (seconds: number) => company.room.app.database.query(`begin; select 1 from erp_plan where key = 'plan' for update; select pg_sleep(${seconds}); rollback`);

  it('says to try again, makes nothing, and works then', async () => {
    const { buyers, suggested, order, linesOf, ordered, asNeeded } = company;
    const ids = await suggested(1);
    // 50 suggestions may need 3 seconds. After 28 of the 30 there are 2.
    const held = holdPlan(29);
    await later(500);
    const answer = await order(buyers[0], ids);
    await held;
    expect(answer).toMatchObject({ ok: false, code: 'PLAN_IS_BEING_WRITTEN', message: expect.stringContaining('Try again in a minute.') });
    expect(await ordered()).toEqual({});
    // Who waits for less than that is served.
    const short = holdPlan(5);
    await later(500);
    expect(linesOf([await order(buyers[0], ids)])).toEqual([50]);
    await short;
    expect(await ordered()).toEqual(asNeeded());
  }, 180_000);

  it('EX-05-131: makes nothing of the others when a run takes one away while the button waits, and says how many are gone', async () => {
    const { room, buyers, suggested, order, linesOf, ordered } = company;
    const ids = await suggested(1);
    const before = await ordered();
    const run = room.app.database.query(`begin; select 1 from erp_plan where key = 'plan' for update; select pg_sleep(3); delete from erp_suggestion where id in ('${ids[0]}', '${ids[1]}'); commit`);
    await later(500);
    const answer = await order(buyers[0], ids);
    await run;
    expect(answer).toMatchObject({ ok: false, code: 'SUGGESTIONS_NOT_ACCEPTED', message: expect.stringContaining('2 of the 50 suggestions that you ticked are not in it any more') });
    expect(await ordered()).toEqual(before);
    expect(linesOf([await order(buyers[0], ids.slice(2))])).toEqual([48]);
  }, 180_000);
});
