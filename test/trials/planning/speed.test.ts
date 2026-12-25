import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../../kit/app';
import { runStockroom } from '../../movements/stockroom';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
const seconds = (milliseconds: number) => `${(milliseconds / 1000).toFixed(1)} s`;

/**
 * What *To try in the skeleton PRs* of docs/stages/05/design.md asks about time and size: a run in the job with its transaction beside 20 people who post, how long 20,000 rows hold up others, a second
 * server that would take over a run which is silent because it writes, and the largest plan rule 262 allows, 30,000 items with 100,000 suggestions, with 256 MB. The races are in test/postgres/planning.test.ts. What came out is in docs/stages/05/trials.md.
 */
describe('a large plan', () => {
  let room: Awaited<ReturnType<typeof runStockroom>>;
  let buyer: User;
  let clerks: User[];
  let steering: string;
  beforeAll(async () => {
    room = await runStockroom('test/planning/objectstack.config.ts');
    clerks = await room.app.users(20, 'erp_stock_clerk');
    [buyer] = await room.app.users(1, 'erp_purchasing');
    const [{ id }] = await room.rows('erp_settings');
    expect(await room.call('masterData', 'PATCH', `/data/erp_settings/${id}`, { main_warehouse: room.idOf('MAIN') })).toMatchObject({ ok: true });
    steering = (await room.create('masterData', 'erp_item', { code: 'STEER', name: 'How the calculation goes', base_unit: 'H87', decimals: 0 })).id;
  });
  afterAll(() => room?.close());

  /** Written past the app, like test/fixtures/volume.ts: the items from `first` to `last`, planned by need. */
  const loadItems = async (first: number, last: number) => {
    await room.app.database.query(`
      insert into erp_item (id, organization_id, created_by, updated_by, code, name, base_unit, decimals, batch_tracked, active, planned_by, get_it_by, days_to_get_it, days_together)
      select 'planned-' || i, organization_id, keeper, keeper, 'P' || lpad(i::text, 5, '0'), 'Planned ' || i, 'H87', 0, false, true, 'need', 'buying', 5, 0
      from generate_series(${first}, ${last}) i, (select organization_id, keeper from erp_warehouse limit 1) w`);
    await room.app.database.query('analyze');
  };
  const steer = (how: Record<string, unknown>) => room.call('masterData', 'PATCH', `/data/erp_item/${steering}`, { description: JSON.stringify(how) });
  const lastRun = async () => (await room.app.database.query('select *, tries::int as tries, attempt::int as attempt, items::int as items, suggestions::int as suggestions from erp_planning_run order by run_number desc limit 1'))[0] as Record<string, any>;
  /** *Calculate* until the run has ended: how long each part took, and the run. */
  const plan = async (how: Record<string, unknown> = {}) => {
    await steer(how);
    expect(await buyer.action('erp_suggestion', 'erp_calculate_plan', {})).toMatchObject({ ok: true });
    let [started, writes] = [0, 0];
    for (;;) {
      const run = await lastRun();
      if (run.slot === 'running') started ||= Date.now();
      if (!writes && started) writes = (await room.rows('erp_plan'))[0].writing_run ? Date.now() : 0;
      if (!run.slot) return { run, before: seconds(writes - started), writing: seconds(Date.now() - writes), all: seconds(Date.now() - started) };
      await later(100);
    }
  };
  /** Twenty people receive goods, each again as soon as the last is posted, until `over` is done. Answers how long each took. */
  const post = async (over: Promise<unknown>) => {
    let done = false;
    void over.finally(() => (done = true));
    const took: number[] = [];
    await Promise.all(clerks.map(async (clerk, i) => {
      while (!done) {
        const began = Date.now();
        await room.moved({ type: 'receipt', to: 'MAIN', lines: [{ item: ['DESK', 'LEG', 'TOP', 'BOARD'][i % 4], quantity: 1 }] }, clerk);
        took.push(Date.now() - began);
      }
    }));
    took.sort((a, b) => a - b);
    return `${took.length} receipts, half within ${seconds(took[Math.floor(took.length / 2)])}, 19 of 20 within ${seconds(took[Math.floor(took.length * 0.95)])}, the longest ${seconds(took.at(-1)!)}`;
  };

  it('20,000 rows in one transaction, beside 20 people who post', async () => {
    await loadItems(1, 10_000);
    console.log(`without a run: ${await post(later(15_000))}`);
    const running = plan();
    const posted = await post(running);
    const { run, ...took } = await running;
    expect(run).toMatchObject({ status: 'done', tries: 1, suggestions: 10_000 });
    console.log(`beside a run: ${posted}; the run: ${JSON.stringify(took)}`);
    await room.addsUp();
    const { run: again, ...second } = await plan();
    expect(again.status).toBe('done');
    console.log(`nothing new: ${JSON.stringify(second)}`);
  }, 600_000);

  it('a second server leaves a run alone that is silent because it writes', async () => {
    await room.app.startAnother();
    const { run, ...took } = await plan({ quantity: 2 }); // every suggestion is another one: 10,000 rows go and 10,000 come
    console.log(`with a second server: ${JSON.stringify({ ...took, tries: run.tries, attempt: run.attempt, status: run.status })}`);
    expect(run.status).toBe('done');
    expect(await room.app.database.query('select quantity::float as quantity, count(*)::int as count from erp_suggestion group by 1')).toEqual([{ quantity: 2, count: 10_000 }]);
  }, 600_000);

  it('30,000 items with 256 MB', async () => {
    await loadItems(10_001, 30_000);
    const { run, ...took } = await plan({ quantity: 2 });
    console.log(`30,000 items: ${JSON.stringify({ ...took, status: run.status, why: run.why_it_failed, items: run.items, tries: run.tries })}`);
    expect(run.status).toBe('done');
  }, 900_000);

  it.each([
    ['written for the first time', { quantity: 3 }],
    ['each changed', { quantity: 3, late: 1 }],
    ['each exchanged', { quantity: 4 }],
  ])('100,000 suggestions, %s', async (what, how) => {
    if (!(await room.rows('erp_item', { code: 'P30000' })).length) await loadItems(1, 30_000);
    const { run, ...took } = await plan({ total: 100_000, ...how });
    console.log(`100,000 suggestions, ${what}: ${JSON.stringify({ ...took, status: run.status, why: run.why_it_failed, tries: run.tries, suggestions: run.suggestions })}`);
    expect(run).toMatchObject({ status: 'done', tries: 1, suggestions: 100_000 });
  }, 1_800_000);
});
