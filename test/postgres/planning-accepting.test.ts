import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { allAtOnce, outcomes } from '../kit/concurrency';
import { runOrderroom } from '../orders/orderroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const ROUNDS = 20;
const ITEMS = Array.from({ length: 50 }, (_, i) => `N${String(i).padStart(2, '0')}`);
/** So many others have a minimum only, so that a run has something to read and to write. */
const OTHERS = 600;

/** Rules 263 to 265 of docs/stages/05/design.md: several people accept, and somebody works beside them. Whatever they do, what is ordered and what is still suggested are together what is needed. */
describe('accepting what the plan suggests, by twenty people', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  let buyers: User[];
  /** What customers have ordered of each of the 50. */
  let needed = 0;
  beforeAll(async () => {
    room = await runOrderroom('test/planning/every-second.config.ts');
    buyers = await room.app.users(20, 'erp_purchasing');
    const [{ id }] = await room.rows('erp_settings');
    expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${id}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
    const item = { base_unit: 'H87', decimals: 0 };
    room.know('STEER', (await room.create('masterData', 'erp_item', { ...item, code: 'STEER', name: 'How the calculation goes' })).id);
    for (const code of ITEMS)
      room.know(code, (await room.create('masterData', 'erp_item', { ...item, code, name: code, planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5, preferred_supplier: room.idOf('MILL') })).id);
    // Written past the app, like test/fixtures/volume.ts.
    const by = 'insert into %s (id, organization_id, created_by, updated_by, ';
    const from = `from generate_series(1, ${OTHERS}) i, (select id as main, organization_id, keeper from erp_warehouse where code = 'MAIN') w`;
    await room.app.database.query(`${by.replace('%s', 'erp_item')} code, name, base_unit, decimals, batch_tracked, active, planned_by, get_it_by, days_to_get_it, days_together)
      select 'other-' || i, organization_id, keeper, keeper, 'O' || i, 'Other ' || i, 'H87', 0, false, true, 'need', 'buying', 5, 0 ${from}`);
    await room.app.database.query(`${by.replace('%s', 'erp_reorder_level')} item, item_code, warehouse, unit, minimum, target)
      select 'other-l' || i, organization_id, keeper, keeper, 'other-' || i, 'O' || i, main, 'H87', 10, 10 ${from}`);
  });
  afterAll(() => room?.close());

  const run = async () => {
    expect(await buyers[0].action('erp_suggestion', 'erp_calculate_plan', {})).toMatchObject({ ok: true });
    for (const until = Date.now() + 60_000; Date.now() < until; await later(30)) {
      const [last] = await room.app.database.query<Record<string, any>>('select * from erp_planning_run order by run_number desc limit 1');
      if (last.slot) continue;
      expect(last, last.why_it_failed).toMatchObject({ status: 'done' });
      return;
    }
    throw new Error('The run does not end');
  };
  /** Days pass between two runs, so that the days of all that is there for a minimum are written again. */
  const daysLater = async (days: number) =>
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('STEER')}`, { description: JSON.stringify({ later: days }) })).toMatchObject({ ok: true });
  /** A customer orders so many of each, and a run suggests them. Answers the ids of the suggestions by item. */
  const suggested = async (quantity: number) => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [] });
    await Promise.all(ITEMS.map(async (item) => expect(await room.addOrderLine('sales', order.id, { item, quantity, promised_on: inDays(60) })).toMatchObject({ ok: true })));
    expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', order.id, 'sales')).toMatchObject({ ok: true });
    needed += quantity;
    await run();
    const rows = await room.app.database.query<{ code: string; id: string; quantity: number }>(
      `select item_code as code, id, quantity::float as quantity from erp_suggestion where status = 'open' and item_code like 'N%' order by 1`,
    );
    expect(rows.map(({ code, quantity }) => [code, quantity])).toEqual(ITEMS.map((code) => [code, quantity]));
    return rows.map(({ id }) => id);
  };
  const byItem = async (what: string) => Object.fromEntries((await room.app.database.query<{ code: string; quantity: number }>(what)).map(({ code, quantity }) => [code, quantity]));
  const ordered = () => byItem(`select i.code, sum(l.base_quantity)::float as quantity from erp_purchase_order_line l join erp_item i on i.id = l.item group by 1`);
  const everything = () => byItem(`select code, sum(quantity)::float as quantity from (
    select i.code, l.base_quantity as quantity from erp_purchase_order_line l join erp_item i on i.id = l.item
    union all select item_code, quantity from erp_suggestion where status = 'open' and item_code like 'N%') all_of_it group by 1`);
  const asNeeded = () => Object.fromEntries(ITEMS.map((item) => [item, needed]));
  const order = (by: User, ids: string[]) => room.pressTicked('erp_suggestion', 'erp_order_suggestions', ids, by);
  const linesOf = (answers: Answer[]) => answers.filter(({ ok }) => ok).flatMap(({ data }) => (data.result ?? data).made as { lines: string }[]).map(({ lines }) => Number(lines));

  it(`EX-05-27 the same 50 suggestions are each on one draft, ${ROUNDS} rounds`, async () => {
    for (let round = 1; round <= ROUNDS; round++) {
      const ids = await suggested(round);
      const answers = await allAtOnce(buyers, (buyer, i) => order(buyer, [...ids.slice(i), ...ids.slice(0, i)]));
      expect(outcomes(answers), `round ${round}`).toEqual({ ok: 1, SUGGESTIONS_NOT_ACCEPTED: 19 });
      expect(linesOf(answers)).toEqual([50]);
      expect(answers.find(({ ok }) => !ok)!.message).toMatch(/this has been accepted already, see PO-/);
      expect(await ordered(), `round ${round}`).toEqual(asNeeded());
    }
  }, 600_000);

  it(`EX-05-74 beside a run nothing is ordered twice and nothing is forgotten, ${ROUNDS} rounds`, async () => {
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

  it(`what somebody has ordered by hand is seen while they confirm it, ${ROUNDS} rounds`, async () => {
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
