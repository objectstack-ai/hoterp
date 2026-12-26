import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { User } from '../kit/app';
import { runStockroom } from '../movements/stockroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const ITEMS = 300;

/**
 * Rules 262 and 264 of docs/stages/05/design.md with two servers and several people: test/planning/steered.ts, in which a run may be silent for 8 seconds. How runs keep out of each
 * other's way: src/planning/run/protocol.ts.
 */
describe('planning with two servers and several people at once', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let buyers: User[];
  let steering: string;
  let second: string | undefined;
  beforeAll(async () => {
    room = await runStockroom('test/planning/objectstack.config.ts');
    buyers = await room.app.users(10, 'erp_purchasing');
    // On a new database the settings are there, and nothing is planned: MAIN and SHOP are two, so somebody has to choose.
    const [{ id }] = await room.rows('erp_settings');
    expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${id}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
    const item = { base_unit: UNITS.piece, decimals: 0 };
    steering = (await room.create('masterData', 'erp_item', { ...item, code: 'STEER', name: 'How the calculation goes' })).id;
    const planned = Array.from({ length: ITEMS }, (_, i) => ({ ...item, code: `N${String(i).padStart(3, '0')}`, name: `Nut ${i}`, planned_by: 'need', get_it_by: 'buying' }));
    // Every ten minutes a job looks whether anybody has asked for a plan since two o'clock, and asks for one itself if not. So one is asked for before anything is planned by need.
    await plan(1);
    for (let i = 0; i < ITEMS; i += 20) await Promise.all(planned.slice(i, i + 20).map((values) => room.create('masterData', 'erp_item', values)));
  });
  beforeEach(async () => {
    await steer({});
  });
  const stopSecond = async () => {
    if (second) await room.app.kill(second);
    second = undefined;
  };
  afterEach(stopSecond);
  afterAll(() => room?.close());

  const steer = async (how: { busy?: number; silent?: boolean; quantity?: number; only?: 'first' | 'second' }) =>
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${steering}`, { description: JSON.stringify(how) })).toMatchObject({ ok: true });
  const calculate = (by: User) => by.action('erp_suggestion', 'erp_calculate_plan', {});
  const lastRun = async () => (await room.app.database.query('select *, tries::int as tries, attempt::int as attempt, items::int as items, suggestions::int as suggestions from erp_planning_run order by run_number desc limit 1'))[0] as Record<string, any>;
  const until = async <T>(what: string, look: () => Promise<T | false | undefined>, seconds = 40): Promise<T> => {
    for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; await later(50)) {
      const found = await look();
      if (found) return found;
    }
    throw new Error(`Not within ${seconds} seconds: ${what}. The run: ${JSON.stringify(await lastRun())}\n${room.app.serverLog().split('\n').filter((line) => /planning|ERROR/i.test(line)).slice(-10).join('\n')}`);
  };
  const ended = () => until('the run ends', async () => { const run = await lastRun(); return !run.slot && run; });
  const plan = async (quantity: number) => {
    await steer({ quantity });
    expect(await calculate(buyers[0])).toMatchObject({ ok: true });
    expect(await ended()).toMatchObject({ status: 'done' });
  };
  /** The quantities of the open suggestions, each with how many there are: one plan has one. */
  const whatStands = async () =>
    Object.fromEntries((await room.app.database.query(`select quantity::float as quantity, count(*)::int as count from erp_suggestion where status = 'open' group by 1`)).map((row: any) => [row.quantity, row.count]));
  const thePlan = async () => (await room.rows('erp_plan'))[0];
  /** The other server has no users of its own: whoever is signed in is signed in there too. */
  const startSecond = async () => (second = await room.app.startAnother('test/planning/second/objectstack.config.ts'));

  it('EX-05-23 of people who press Calculate at once one gets a run, and the others are told that it waits', async () => {
    await steer({ only: 'second' }); // which is not there: so the run waits until all five have been answered
    const answers = await allAtOnce(buyers.slice(0, 5), calculate);
    expect(outcomes(answers)).toEqual({ ok: 1, PLAN_WAITS_ALREADY: 4 });
    await steer({});
    expect(await ended()).toMatchObject({ status: 'done', tries: 1, items: ITEMS, suggestions: ITEMS });
    expect(await whatStands()).toEqual({ 1: ITEMS });
  });

  it('a run is worked by one of two servers, ten times', async () => {
    await startSecond();
    const before = (await lastRun()).run_number;
    for (let round = 1; round <= 10; round++) {
      await steer({ quantity: round });
      expect(await calculate(buyers[0])).toMatchObject({ ok: true });
      expect(await ended()).toMatchObject({ status: 'done', tries: 1, attempt: 1 });
      expect(await whatStands()).toEqual({ [round]: ITEMS });
      expect(await room.rows('erp_plan_item')).toHaveLength(ITEMS);
    }
    expect(Number(before.slice(-6)) + 10).toBe(Number((await lastRun()).run_number.slice(-6)));
  }, 120_000);

  it('EX-05-22 a server that stops while it calculates: the old plan stands, and then the other server makes the new one', async () => {
    await plan(3);
    const { calculated_at } = await thePlan();
    await startSecond();
    await steer({ quantity: 4, busy: 30_000, only: 'second' });
    await calculate(buyers[0]);
    const { id } = await until('the second server has the run', async () => { const run = await lastRun(); return run.slot === 'running' && run; });
    await steer({ quantity: 5 });
    await stopSecond();
    expect([await whatStands(), (await thePlan()).calculated_at]).toEqual([{ 3: ITEMS }, calculated_at]);
    expect(await ended()).toMatchObject({ id, status: 'done', tries: 2 });
    expect(await whatStands()).toEqual({ 5: ITEMS });
  }, 120_000);

  it('EX-05-78 a server that stops while it writes: nothing of the new plan is there, and the old one can be used again once the run is given up', async () => {
    await plan(6);
    const { calculated_at } = await thePlan();
    await startSecond();
    await steer({ quantity: 7, only: 'second' });
    await calculate(buyers[0]);
    await until('the second server writes', async () => (await thePlan()).writing_run);
    await stopSecond();
    expect([await whatStands(), (await thePlan()).calculated_at]).toEqual([{ 6: ITEMS }, calculated_at]);
    const accept = async () => {
      const [{ id }] = await room.app.database.query<{ id: string }>(`select id from erp_suggestion where status = 'open' order by item_code limit 1`);
      return buyers[1].action('erp_suggestion', 'test_accept', {}, id);
    };
    expect(await accept()).toMatchObject({ code: 'PLAN_IS_BEING_WRITTEN' });
    await steer({ quantity: 8, busy: 4_000 });
    await until('the first server starts it again', async () => (await lastRun()).attempt === 2);
    expect(await accept()).toMatchObject({ ok: true });
    expect(await whatStands()).toEqual({ 6: ITEMS - 1 });
    expect(await ended()).toMatchObject({ status: 'done', tries: 2 });
    expect(await whatStands()).toEqual({ 8: ITEMS });
  }, 120_000);

  it('a run that was given up and still calculates writes nothing', async () => {
    await plan(9);
    await startSecond();
    await steer({ quantity: 10, busy: 14_000, silent: true, only: 'second' }); // longer than it may be silent
    await calculate(buyers[0]);
    await until('the second server has the run', async () => (await lastRun()).slot === 'running');
    const began = Date.now();
    await later(1_000); // until it has read how to go
    await steer({ quantity: 11 });
    const run = await ended();
    expect(run).toMatchObject({ status: 'done', tries: 2, attempt: 2 });
    expect(Date.now() - began).toBeLessThan(14_000);
    expect(await whatStands()).toEqual({ 11: ITEMS });
    const before = await thePlan();
    await later(began + 18_000 - Date.now()); // the second server has come to its end meanwhile
    expect(await whatStands()).toEqual({ 11: ITEMS });
    expect(await thePlan()).toEqual(before);
  }, 120_000);

  it('EX-05-74 somebody accepts while a run reads or writes: a draft or a refusal, and never half a plan, 20 rounds', async () => {
    let [accepted, refused, gone] = [0, 0, 0];
    for (let round = 1; round <= 20; round++) {
      await steer({ quantity: 100 + round, busy: 700 });
      await calculate(buyers[0]);
      await until('the run runs', async () => (await lastRun()).slot === 'running');
      const open = await room.app.database.query<{ id: string }>(`select id from erp_suggestion where status = 'open' order by item_code limit 5`);
      const drafts = (await room.rows('erp_purchase_request')).length;
      const answers = await Promise.all(open.map(({ id }, i) => later(Math.random() * 1_200).then(() => buyers[i].action('erp_suggestion', 'test_accept', {}, id))));
      // A suggestion that the new plan has replaced is missed by the platform, when it is gone before the button runs, or by the button itself.
      const { ok = 0, PLAN_IS_BEING_WRITTEN = 0, DOCUMENT_NOT_FOUND = 0, RECORD_NOT_FOUND = 0, ...others } = outcomes(answers);
      expect(others).toEqual({});
      [accepted, refused, gone] = [accepted + ok, refused + PLAN_IS_BEING_WRITTEN, gone + DOCUMENT_NOT_FOUND + RECORD_NOT_FOUND];
      const run = await ended();
      expect(run).toMatchObject({ status: 'done', tries: 1 });
      expect((await room.rows('erp_purchase_request')).length - drafts).toBe(ok);
      // Nothing that was accepted while it ran is missing from what it read: it began to read again after that, or the plan was accepted from after it had been written.
      const { calculated_at } = await thePlan();
      for (const answer of answers)
        if (answer.ok) {
          const at = new Date(answer.data.accepted_at);
          expect(at < new Date(calculated_at) || at >= new Date(new Date(run.ended_at).getTime() - 1_000), `${at.toISOString()} and ${calculated_at}`).toBe(true);
        }
      const stands = await whatStands();
      expect(Object.keys(stands)).toEqual([String(100 + round)]);
    }
    console.log(`20 rounds of 5 who accept beside a run: ${accepted} accepted, ${refused} told to try again, ${gone} gone`);
    expect(accepted).toBeGreaterThan(0);
  }, 240_000);

  it('two people who change what is planned with what at once cannot both be right', async () => {
    const [{ id: keeper }] = await room.rows('sys_user');
    for (let round = 0; round < 10; round++) {
      const [one, two] = await Promise.all(['A', 'B'].map(async (letter) => (await room.create('masterData', 'erp_warehouse', { code: `${letter}${round}`, name: letter, keeper, planned: 'by_itself' })).id as string));
      // Each is planned with the other: one of them has to be refused.
      const answers = await Promise.all([[one, two], [two, one]].map(([warehouse, planned_with]) => room.call('masterData', 'PATCH', `/data/erp_warehouse/${warehouse}`, { planned: 'with_another', planned_with })));
      expect(answers.map(({ ok }) => ok).sort(), answers.map(({ message }) => message).join()).toEqual([false, true]);
    }
  });
});
