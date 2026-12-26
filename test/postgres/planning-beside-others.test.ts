import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../kit/app';
import { runOrderroom } from '../orders/orderroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const ROUNDS = 20;
/** Three of each kind in a round for each of these. */
const BUSY = ['BUSY-0', 'BUSY-1', 'BUSY-2', 'BUSY-3'];
/** So many others have a minimum only, so that a run has something to read and to write. */
const OTHERS = 600;

/** Rules 253 and 262 of docs/stages/05/design.md: the calculation of the app beside people who confirm and post. How runs keep out of each other's way is in planning.test.ts. */
describe('a run beside people who work', () => {
  let room: Awaited<ReturnType<typeof runOrderroom>>;
  let people: Record<'sellers' | 'clerks' | 'buyers', User[]>;
  beforeAll(async () => {
    room = await runOrderroom('test/planning/every-second.config.ts');
    people = { sellers: await room.app.users(12, 'erp_sales'), clerks: await room.app.users(12, 'erp_stock_clerk'), buyers: await room.app.users(12, 'erp_purchasing') };
    const [{ id }] = await room.rows('erp_settings');
    expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${id}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
    const item = { base_unit: 'H87', decimals: 0 };
    room.know('STEER', (await room.create('masterData', 'erp_item', { ...item, code: 'STEER', name: 'How the calculation goes' })).id);
    for (const code of BUSY) room.know(code, (await room.create('masterData', 'erp_item', { ...item, code, name: code, planned_by: 'need', get_it_by: 'buying', days_to_get_it: 5 })).id);
    // Written past the app, like test/fixtures/volume.ts.
    const by = 'insert into %s (id, organization_id, created_by, updated_by, ';
    const from = `from generate_series(1, ${OTHERS}) i, (select id as main, organization_id, keeper from erp_warehouse where code = 'MAIN') w`;
    await room.app.database.query(`${by.replace('%s', 'erp_item')} code, name, base_unit, decimals, batch_tracked, active, planned_by, get_it_by, days_to_get_it, days_together)
      select 'other-' || i, organization_id, keeper, keeper, 'O' || i, 'Other ' || i, 'H87', 0, false, true, 'need', 'buying', 5, 0 ${from}`);
    await room.app.database.query(`${by.replace('%s', 'erp_reorder_level')} item, item_code, warehouse, unit, minimum, target)
      select 'other-l' || i, organization_id, keeper, keeper, 'other-' || i, 'O' || i, main, 'H87', 10, 10 ${from}`);
  });
  afterAll(() => room?.close());

  const lastRun = async () => (await room.app.database.query('select * from erp_planning_run order by run_number desc limit 1'))[0] as Record<string, any>;
  const run = async () => {
    expect(await people.buyers[0].action('erp_suggestion', 'erp_calculate_plan', {})).toMatchObject({ ok: true });
    for (const until = Date.now() + 60_000; Date.now() < until; await later(30)) {
      const last = await lastRun();
      if (last.slot) continue;
      expect(last, last.why_it_failed).toMatchObject({ status: 'done' });
      return { from: new Date(last.started_at).getTime(), to: new Date(last.ended_at).getTime() };
    }
    throw new Error(`The run does not end: ${JSON.stringify(await lastRun())}`);
  };
  /** Days pass between two runs, so that the days of all that is there for a minimum are written again. */
  const daysLater = async (days: number) =>
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('STEER')}`, { description: JSON.stringify({ later: days }) })).toMatchObject({ ok: true });
  const suggested = async () => {
    const rows = await room.app.database.query<{ code: string; quantity: number }>(
      `select item_code as code, sum(quantity)::float as quantity from erp_suggestion where status = 'open' and item_code like 'BUSY%' group by 1`,
    );
    return Object.fromEntries(rows.map(({ code, quantity }) => [code, quantity]));
  };

  it(`finds each document or not, and never twice, ${ROUNDS} rounds; the next run finds them all`, async () => {
    const { sellers, clerks, buyers } = people;
    const sale = (item: string, quantity: number, seller: User) => room.draftOrder('sales', { with: 'NORTH', lines: [{ item, quantity, promised_on: inDays(60) }] }, seller);
    const confirm = (side: 'sales' | 'purchase', { id }: { id: string }, by: User) => room.press(`erp_${side}_order`, `erp_confirm_${side}_order`, id, by);
    /** What each item needs beyond what is there or on order. */
    const wanted: Record<string, number> = {};
    for (const item of BUSY) {
      expect(await confirm('sales', await sale(item, 10_000, sellers[0]), sellers[0])).toMatchObject({ ok: true });
      wanted[item] = 10_000;
    }
    await run();
    expect(await suggested()).toEqual(wanted);

    let beside = 0;
    for (let round = 1; round <= ROUNDS; round++) {
      const each = sellers.map((_, i) => i);
      const of = (i: number) => BUSY[i % BUSY.length];
      const sales = await Promise.all(each.map((i) => sale(of(i), 7, sellers[i])));
      // A draft counts as on order like a confirmed one, so its confirming changes nothing, and it is read in two parts.
      const purchases = await Promise.all(each.map((i) => room.draftOrder('purchase', { with: 'MILL', lines: [{ item: of(i), quantity: 2, expected_on: inDays(30) }] }, buyers[i])));
      for (const item of BUSY) wanted[item] -= 3 * 2;
      await daysLater(round);
      const before = { ...wanted };
      const ended: number[] = [];
      const act = async (what: () => Promise<{ ok: boolean; message?: string } | void>) => {
        await later(Math.random() * 1_500);
        const answer = await what();
        if (answer) expect(answer.ok, answer.message).toBe(true);
        ended.push(Date.now());
      };
      const [{ from, to }] = await Promise.all([
        run(),
        ...each.flatMap((i) => [
          act(() => confirm('sales', sales[i], sellers[i])),
          act(() => confirm('purchase', purchases[i], buyers[i])),
          act(async () => void (await room.moved({ type: 'receipt', to: 'MAIN', lines: [{ item: of(i), quantity: 1 }] }, clerks[i]))),
        ]),
      ]);
      beside += ended.filter((at) => at > from && at < to).length;
      const during = await suggested();
      for (const item of BUSY) {
        expect(during[item], `round ${round}, ${item}`).toBeGreaterThanOrEqual(before[item] - 3 * 1);
        expect(during[item], `round ${round}, ${item}`).toBeLessThanOrEqual(before[item] + 3 * 7);
        wanted[item] += 3 * 7 - 3 * 1;
      }
      await run();
      expect(await suggested(), `round ${round}`).toEqual(wanted);
    }
    const others = await room.app.database.query(`select quantity::float as quantity, count(*)::int as count from erp_suggestion where status = 'open' and item_code like 'O%' group by 1`);
    expect(others).toEqual([{ quantity: 10, count: OTHERS }]);
    console.log(`${ROUNDS} rounds: ${beside} of ${ROUNDS * 36} documents while the run ran`);
    expect(beside).toBeGreaterThan(ROUNDS);
    await room.addsUp();
    await room.ordersAddUp();
  }, 600_000);
});
