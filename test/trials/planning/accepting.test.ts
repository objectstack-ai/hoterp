import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { User } from '../../kit/app';
import { runBigCompany } from './big-company';

const later = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/**
 * *Speed the stage is held to* of docs/stages/05/design.md: 100 suggestions are accepted within 5 seconds, 500 are the most in one press, which may take 30, and *Plan* on an item answers within 2.
 * What came out is in docs/stages/05/trials.md.
 */
describe('accepting in a company with 10,000 planned items', () => {
  let room: Awaited<ReturnType<typeof runBigCompany>>;
  let people: Record<'order' | 'make', User>;
  beforeAll(async () => {
    room = await runBigCompany();
    people = { order: (await room.app.users(1, 'erp_purchasing'))[0], make: (await room.app.users(1, 'erp_production'))[0] };
    // The components of the lowest level are bought here.
    await room.app.database.query(`update erp_item set get_it_by = 'buying', preferred_supplier = 'volume-s' where id like 'volume-i%' and code > 'V09000'`);
    await room.app.database.query(`update erp_supplier set currency = 'USD' where id = 'volume-s'`);
    expect(await people.order.action('erp_suggestion', 'erp_calculate_plan', {})).toMatchObject({ ok: true });
    for (;;) {
      const [last] = await room.app.database.query<Record<string, any>>('select * from erp_planning_run order by run_number desc limit 1');
      if (!last.slot) {
        expect(last, last.why_it_failed).toMatchObject({ status: 'done' });
        break;
      }
      await later(200);
    }
    await room.app.database.query('analyze');
  }, 900_000);
  afterAll(() => room?.close());

  /** The first open ones by item, each with all earlier ones of its item. */
  const open = async (kind: 'order' | 'make', most: number, from = '') =>
    (await room.app.database.query<{ id: string }>(`select id from erp_suggestion where status = 'open' and kind = '${kind}' and item_code > '${from}' order by item_code, needed_on limit ${most}`)).map(({ id }) => id);
  const press = async (what: string, kind: 'order' | 'make', ids: string[], within: number, refused?: string) => {
    const began = Date.now();
    const answer = await room.call(people[kind], 'POST', `/actions/erp_suggestion/erp_${kind}_suggestions`, { params: { _selectedIds: ids } });
    const took = (Date.now() - began) / 1000;
    const accepted = (await room.app.database.query<{ count: number }>(`select count(*)::int as count from erp_suggestion where status = 'accepted' and id in (${ids.map((id) => `'${id}'`).join()})`))[0].count;
    console.log(`${what}: ${took.toFixed(1)} s, ${accepted} of ${ids.length} accepted`);
    expect(answer.ok ? undefined : answer.code, answer.message).toBe(refused);
    if (!process.env.MEASURE) expect(took).toBeLessThan(within);
    return accepted;
  };

  it('100 and 500 suggestions', async () => {
    for (const kind of ['order', 'make'] as const) {
      expect(await press(`${kind} 100`, kind, await open(kind, 100), 5)).toBe(100);
      expect(await press(`${kind} 500`, kind, await open(kind, 500), 30)).toBe(500);
      // Somebody has found 5 of each meanwhile. So each is planned once more, less of it is suggested, and none is accepted.
      const ids = await open(kind, 100);
      await room.app.database.query(`update erp_stock_balance set on_hand = on_hand + 5 where warehouse = 'volume-w5' and item in (select item from erp_suggestion where id in (${ids.map((id) => `'${id}'`).join()}))`);
      expect(await press(`${kind} 100 of which there is more in stock now`, kind, ids, 5, 'SUGGESTIONS_NOT_ACCEPTED')).toBe(0);
    }
  }, 600_000);

  it('four people who each make 500 at the same moment', async () => {
    const makers = await room.app.users(4, 'erp_production');
    const ids = await open('make', 2000);
    const began = Date.now();
    const said = await Promise.all(makers.map(async (by, i) => {
      const { ok, code, message } = await room.call(by, 'POST', '/actions/erp_suggestion/erp_make_suggestions', { params: { _selectedIds: ids.slice(i * 500, (i + 1) * 500) } });
      return `${((Date.now() - began) / 1000).toFixed(1)} s: ${ok ? 'made' : `${code} ${message}`}`;
    }));
    console.log(said.sort((a, b) => parseFloat(a) - parseFloat(b)).join('\n'));
    expect(said.filter((one) => !/: made$|: PLAN_IS_BEING_WRITTEN /.test(one))).toEqual([]);
  }, 300_000);

  it('Plan on the page of an item', async () => {
    const [most] = await room.app.database.query<{ item: string }>(`select item from erp_suggestion group by item order by count(*) desc limit 1`);
    for (const item of ['volume-i20', 'volume-i6000', 'volume-i9500', most.item]) {
      const began = Date.now();
      const answer = await room.call(people.order, 'POST', `/actions/erp_item/erp_plan_of_item/${item}`, { params: {} });
      const took = (Date.now() - began) / 1000;
      expect(answer.ok, answer.message).toBe(true);
      console.log(`Plan of ${item}: ${took.toFixed(2)} s, ${(answer.data.result ?? answer.data).rows.length} rows`);
      if (!process.env.MEASURE) expect(took).toBeLessThan(2);
    }
  });
});
