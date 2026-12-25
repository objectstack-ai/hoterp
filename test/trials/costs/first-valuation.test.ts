import { execFileSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { loadVolume } from '../../fixtures/volume';
import { User } from '../../kit/app';

/**
 * The first valuation of a customer's old data while people work: 10,000 items with 1,000,000 ledger rows, of which 500,000 came in with a unit cost. The job runs on the server that people use, as for a customer who has
 * one. The calculation is that of test/costs/probe-costing.ts, which reads all of an item and writes a row for each movement that took goods out, as the first valuation by the real one does: it says what the frame of the
 * job and its writes cost. What rules 77 to 79 add is work without the database.
 */
const PEOPLE = 4;
const PAUSE = 2_000;
describe('the first valuation of 1,000,000 ledger rows', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let people: User[];
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => {
    room = await runCosts();
    people = await room.app.users(PEOPLE, 'erp_stock_manager');
    await loadVolume(room.app);
    const stamp = 'organization_id, created_by, updated_by';
    await query(`
      insert into erp_stock_movement (id, ${stamp}, movement_number, movement_type, reason, status, movement_date, to_warehouse, posted_at)
        select distinct on (source_record) source_record, ${stamp}, source_document_number, 'receipt', 'purchase', 'posted', ledger_date, warehouse, posted_at from erp_stock_ledger where id like 'volume-l%' and quantity > 0
        order by source_record;
      insert into erp_stock_movement_line (id, ${stamp}, stock_movement, line_number, item, unit, quantity, base_units_per_unit, base_quantity, unit_cost)
        select source_line, ${stamp}, source_record, source_line_number, item, unit, quantity, 1, quantity, 1 + (source_line_number % 7) * 0.37 from erp_stock_ledger where id like 'volume-l%' and quantity > 0;
      analyze`);
  }, 900_000);
  afterAll(() => room?.close());

  const items = (n: number, code: (i: number) => number) => Array.from({ length: n }, (_, i) => `volume-i${code(i)}`);
  /** Everybody posts a receipt or an issue of 20 lines, waits two seconds and begins again, until `until`. Answers how long each posting took, in milliseconds. */
  const work = async (who: User[], until: number) => {
    const took: number[] = [];
    await Promise.all(who.map(async (by, p) => {
      for (; Date.now() < until; await new Promise((done) => setTimeout(done, PAUSE))) {
        const i = next++;
        const receipt = i % 2 === 0;
        const { id } = await by.create('erp_stock_movement', receipt ? { movement_type: 'receipt', reason: 'purchase', to_warehouse: `volume-w${(p % 5) + 1}` } : { movement_type: 'issue', reason: 'own_use', from_warehouse: `volume-w${(p % 5) + 1}` });
        const lines = items(20, (n) => 1 + ((i * 331 + n * 53) % 10_000)).map((item) => ({ object: 'erp_stock_movement_line', action: 'create', data: { stock_movement: id, item, quantity: 1, ...(receipt && { unit_cost: 3 }) } }));
        const saved = await by.call('POST', '/batch', { operations: lines, atomic: true });
        expect(saved, saved.message).toMatchObject({ ok: true });
        const start = performance.now();
        const answer = await by.action('erp_stock_movement', 'erp_post_movement', {}, id);
        took.push(performance.now() - start);
        expect(answer, `${answer.code} ${answer.message}`).toMatchObject({ ok: true });
      }
    }));
    return took.sort((a, b) => a - b);
  };
  let next = 0;
  const said = (took: number[]) => `${took.length} postings of 20 lines, half of them within ${Math.round(took[Math.floor(took.length / 2)])} ms, nine of ten within ${Math.round(took[Math.floor(took.length * 0.9)])}, all within ${Math.round(took[took.length - 1])}`;
  const valued = async () => Number((await query<{ n: string }>('select count(*) as n from erp_item_cost where valued_through is not null'))[0].n);
  /** Of the old movements. Each gets one. */
  const written = async () => Number((await query<{ n: string }>(`select count(*) as n from erp_value_ledger where stock_ledger like 'volume-l%'`))[0].n);
  /** No document and no item has a part of its rows. */
  const nothingByHalf = async () => {
    expect(await query(`select stock_ledger from erp_value_ledger where stock_ledger like 'volume-l%' group by stock_ledger having count(*) > 1 limit 5`)).toEqual([]);
    expect(await query(`
      select l.source_record, count(*) as lines, count(v.id) as priced from erp_stock_ledger l left join erp_value_ledger v on v.stock_ledger = l.id and v.kind = 'price' where l.id like 'volume-l%' and l.quantity > 0
      group by 1 having count(v.id) not in (0, count(*)) limit 5`)).toEqual([]);
    expect(await query(`
      select l.item, count(*) as rows, count(v.id) as valued, max(c.valued_through::text) as through from erp_stock_ledger l left join erp_value_ledger v on v.stock_ledger = l.id left join erp_item_cost c on c.item = l.item
      where l.id like 'volume-l%' group by 1 having case when max(c.valued_through) is null then count(v.id) filter (where l.quantity < 0) <> 0 else count(v.id) <> count(*) end limit 5`)).toEqual([]);
  };

  it('goes on beside people who post, on two servers, and when one of them is killed', async () => {
    const seconds = (n: number) => Date.now() + n * 1000;
    await work(people, seconds(5)); // the first calls of a server are slower
    console.log('nobody values:', said(await work(people, seconds(25))));
    const rate = async (what: string, during: () => Promise<unknown>) => {
      const [from, start] = [await written(), performance.now()];
      await during();
      const each = (await written() - from) / ((performance.now() - start) / 1000);
      console.log(`${what}: ${each.toFixed(0)} value rows in a second, 1,000,000 in ${Math.round(1_000_000 / each / 60)} minutes; ${await valued()} items valued`);
      return each;
    };
    const first = await room.app.startAnother('test/costs/objectstack.config.ts');
    const there = await Promise.all(people.map(async ({ email, password }) => {
      const { data } = await new User(first, email, password).call('POST', '/auth/sign-in/email', { email, password });
      return new User(first, email, password, data.token);
    }));
    await vi.waitFor(async () => expect(await written()).toBeGreaterThan(0), { timeout: 60_000, interval: 100 });
    const beside = await rate('beside people', async () => console.log('the job runs on their server:', said(await work(there, seconds(40)))));
    await rate('alone', () => new Promise((done) => setTimeout(done, 20_000)));
    expect.soft(1_000_000 / beside, 'seconds').toBeLessThan(7_200);
    await room.app.startAnother('test/costs/objectstack.config.ts');
    await rate('two servers', () => new Promise((done) => setTimeout(done, 20_000)));

    // Killed as a power cut does it, in the middle of an item.
    const { port } = new URL(first);
    const pids = execFileSync('pgrep', ['-f', '--', `--port ${port}`], { encoding: 'utf8' }).trim().split('\n').map(Number);
    for (const pid of pids) process.kill(pid, 'SIGKILL');
    const then = await written();
    await nothingByHalf();
    await vi.waitFor(async () => expect(await written()).toBeGreaterThan(then + 2_000), { timeout: 60_000, interval: 300 });
    await nothingByHalf();
    console.log(`killed one at ${then} value rows; the other went on to ${await written()}`);
    const runs = await query<{ status: string; error: string | null; n: string }>(`select status, error, count(*) as n from sys_job_run where job_name = 'erp_work_out_costs' group by 1, 2`);
    console.log('runs:', JSON.stringify(runs));
    expect(runs.filter(({ status }) => status !== 'success' && status !== 'running')).toEqual([]);
  }, 400_000);
});
