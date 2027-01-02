import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import type { User } from '../kit/app';
import { issueRoom } from '../making/issues/issues';
import { jobsIn } from '../making/work-orders/jobs';
import { workshop } from '../making/workshop';

const CONFIG = 'test/costs/objectstack.config.ts';
type Row = Record<string, any>;
const by_hand = (...items: string[]) => ({ lines: items.map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true, setup_minutes: 1, minutes: 3 }], may_exceed_percent: 100 });

/** Rules 130 to 133 of docs/stages/04/design.md with two servers that work the costs out while people post, and with servers that end in the middle of it. */
describe('What products cost, at the same moment', () => {
  let room: Awaited<ReturnType<typeof open>>;
  const open = async () => {
    const costs = await runCosts(CONFIG);
    const shop = { ...costs, ...workshop(costs as never) };
    const jobs = jobsIn(shop as never);
    return { ...shop, ...jobs, ...issueRoom(jobs) };
  };
  let makers: User[];
  let keepers: User[];
  const servers: string[] = [];
  beforeAll(async () => {
    room = await open();
    [makers, keepers] = await Promise.all([room.app.users(6, 'erp_production'), room.app.users(6, 'erp_stock_manager')]);
    const center = await room.workCenter('BENCH');
    await room.app.database.query(`update erp_work_center set hourly_rate = 37.5 where id = '${center}'`);
    for (const item of ['BOARD', 'LEG', 'TOP', 'DESK']) await room.receive('MAIN', [{ item, quantity: 300, unit_cost: 7.31 }], { date: day(-6) });
    servers.push(await room.app.startAnother());
  });
  afterAll(() => room?.close());

  const query = <T,>(sql: string) => room.app.database.query<T>(sql);
  const runs = () => query<Row>(`select id, status, error, started_at, completed_at from sys_job_run where job_name = 'erp_work_out_costs' order by started_at`);
  /**
   * Waits until two runs that had the turn after this moment are done, the second wrote nothing, and no item waits for its orders. A run that found another one at work did nothing, so it does not count.
   */
  const settled = async () => {
    const written = async () => (await query<Row>(`select (select count(*) from erp_value_ledger) + (select count(*) from erp_production_loss) as n, (select count(*) from erp_item_cost where orders_from is not null) as waiting`))[0];
    const until = Date.now() + 240_000;
    let last = '';
    for (let quiet = 0; quiet < 2 || (JSON.parse(last).waiting !== '0' && Date.now() < until);) {
      const now = new Date().toISOString();
      await vi.waitFor(async () => expect(await query(`select id from erp_job_turn where taken_at > '${now}' and holder is null`)).toHaveLength(1), { timeout: 100_000, interval: 100 });
      const next = JSON.stringify(await written());
      quiet = next === last ? quiet + 1 : 0;
      last = next;
    }
    expect(JSON.parse(last).waiting).toBe('0');
    // A busy machine may keep a server from saying that it is at work. Nothing else may end a run.
    expect(await query(`select error from sys_job_run where job_name = 'erp_work_out_costs' and status not in ('success', 'running') and coalesce(error, '') not like '%Another server has taken this job over%'`)).toEqual([]);
  };
  const sums = () => query<Row>(`select stock_ledger, value_date::text as day, kind, sum(amount) as amount, sum(quantity) as quantity from erp_value_ledger group by 1, 2, 3 having sum(amount) <> 0 or sum(quantity) <> 0 order by 1, 2, 3`);
  const losses = () => query<Row>(`select kind, source_record, stock_ledger, sum(amount) as amount, max(quantity) as quantity from erp_production_loss group by 1, 2, 3 having sum(amount) <> 0 or kind = 'at_no_cost' order by 1, 2, 3`);
  const costs = () => query<Row>(`select work_order, material, work, total, made_value, in_progress from erp_work_order_cost order by 1`);
  /** It is as if the job had run once, after everything was posted, but for the expected cost: that is of the moment of its first run. */
  const asWorkedOutAfresh = async () => {
    await settled();
    const before = [await sums(), await costs(), await losses()];
    // Each report is valued once at the expected cost, and each order has one row.
    expect(await query(`select stock_ledger from erp_value_ledger where kind = 'material' and expected and quantity > 0 group by 1 having count(*) > 1`)).toEqual([]);
    expect(await query(`select l.id from erp_stock_ledger l left join (select stock_ledger, sum(quantity) as quantity from erp_value_ledger group by 1) v on v.stock_ledger = l.id where l.reason <> 'transfer' and v.quantity is distinct from l.quantity`)).toEqual([]);
    await query(`begin;
      delete from erp_value_ledger where kind in ('average', 'taken_off');
      delete from erp_value_ledger v using erp_production_report r, erp_work_order o where v.source_record = r.id and o.id = r.work_order and o.finished_on is not null and not v.expected and v.kind in ('material', 'work');
      delete from erp_production_loss; delete from erp_goods_without_cost; delete from erp_item_cost; update erp_work_order_cost set looked_at = null; commit`);
    await settled();
    expect([await sums(), await costs(), await losses()]).toEqual(before);
    // What went into the orders is in what they made, in progress or lost.
    for (const { work_order, total, made_value, in_progress } of before[1]) {
      const lost = before[2].filter((row) => row.source_record === work_order).reduce((sum, { amount }) => sum + Number(amount), 0);
      expect(Math.round((Number(total) - Number(made_value) - Number(in_progress ?? 0) - lost) * 100) + 0, work_order).toBe(0);
    }
  };

  /** Orders that make DESK and TOP from each other and from themselves, with everything that can be posted for them drafted, and then posted by twelve people at once. */
  const everybody = async (round: number) => {
    const drafts: { object: 'erp_material_issue' | 'erp_production_report'; id: string }[] = [];
    const orders: string[] = [];
    for (const [i, [product, item]] of ([['TOP', 'BOARD'], ['DESK', 'TOP'], ['DESK', 'DESK'], ['TOP', 'DESK']] as const).entries()) {
      const { id } = await room.released(product, 8, by_hand(item));
      orders.push(id);
      const [{ id: operation }] = await room.rows('erp_work_order_operation', { work_order: id });
      for (let n = 0; n < 3; n++) {
        const date = day(-((round + i + n) % 3));
        drafts.push({ object: 'erp_material_issue', id: await room.draftIssue(id, { date, lines: [{ item, quantity: 1 + n }] }) });
        drafts.push({ object: 'erp_production_report', id: (await room.create('production', 'erp_production_report', { work_order: id, operation, good_quantity: 1 + (n % 2), minutes: 7 + n, report_date: date })).id });
      }
    }
    const answers = await Promise.all(drafts.map(({ object, id }, i) =>
      object === 'erp_material_issue' ? room.press(object, 'erp_post_material_issue', id, keepers[i % 6]) : room.press(object, 'erp_post_production_report', id, makers[i % 6])));
    expect(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`)).toEqual([]);
    return { orders, drafts };
  };
  /** Some is reversed and some orders are finished, one of them reopened, also all at once. */
  const andBack = async ({ orders, drafts }: Awaited<ReturnType<typeof everybody>>, round: number) => {
    await Promise.all([
      room.press('erp_production_report', 'erp_reverse_production_report', drafts[3 + 6 * (round % 4)].id, makers[0]),
      room.press('erp_material_issue', 'erp_reverse_material_issue', drafts[2 + 6 * ((round + 1) % 4)].id, keepers[0]),
    ]);
    const finished = await Promise.all(orders.slice(0, 3).map((id, i) => room.press('erp_work_order', 'erp_finish_work_order', id, makers[i], { finish_anyway: true })));
    expect(finished.map(({ ok, code }) => ok || code)).toEqual([true, true, true]);
    if (round % 2) expect(await room.press('erp_work_order', 'erp_reopen_work_order', orders[round % 3], makers[3])).toMatchObject({ ok: true });
  };

  it('two servers work out what people are posting: nothing is valued twice, and it is as if the job had run once', async () => {
    for (let round = 0; round < 4; round++) await andBack(await everybody(round), round);
    await asWorkedOutAfresh();
  }, 600_000);

  it('a server that ends in the middle of the job leaves nothing half: the other one finishes it', async () => {
    let [ended, held] = [0, 0];
    for (let round = 0; round < 6; round++) {
      const posted = await everybody(round);
      const url = await room.app.startAnother();
      const back = andBack(posted, round);
      // At another moment each time, and while a run has the turn: one may be over within a second.
      await new Promise((resolve) => setTimeout(resolve, 3_000 + round * 450));
      await vi.waitFor(async () => expect(await query(`select id from erp_job_turn where holder is not null`)).not.toEqual([]), { timeout: 60_000, interval: 20 });
      ended += Number((await query<Row>(`select count(*) as n from sys_job_run where job_name = 'erp_work_out_costs' and completed_at is null`))[0].n);
      await room.app.kill(url);
      // As if it had not been heard of for three minutes. Where the other server is at work, the turn is taken from that one: then its run writes nothing more, and the next one goes on.
      held += (await query<Row>(`update erp_job_turn set held_until = now() - interval '1 second' where holder is not null returning id`)).length;
      await back;
    }
    expect(ended).toBeGreaterThan(0);
    expect(held).toBeGreaterThan(0);
    await asWorkedOutAfresh();
  }, 600_000);

  it('no server met a deadlock', () => {
    expect(room.app.serverLog()).not.toMatch(/deadlock/i);
  });
});
