import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer, User } from '../kit/app';
import { outcomes } from '../kit/concurrency';
import { runWorkshop } from '../making/workshop';

const jitter = (milliseconds = 25) => new Promise((done) => setTimeout(done, Math.random() * milliseconds));
const said = (answers: Answer[]) => [...new Set(answers.filter(({ ok }) => !ok).map(({ code, message }) => `${code} ${message}`))].join('\n');

// Rule 215 and *Order of writes* of docs/stages/06-quality/design.md.
describe('A batch is blocked while others use it, on PostgreSQL', () => {
  let room: Awaited<ReturnType<typeof runWorkshop>>;
  let clerks: User[];
  let makers: User[];
  let quality: User;
  beforeAll(async () => {
    room = await runWorkshop();
    clerks = await room.app.users(40, 'erp_stock_clerk');
    makers = await room.app.users(4, 'erp_shop_floor');
    [quality] = await room.app.users(1, 'erp_quality_manager');
    holder = new Client({ connectionString: room.app.database.url });
    await holder.connect();
  });
  afterAll(async () => {
    await holder?.end();
    if (room) {
      await room.addsUp();
      await room.workAddsUp();
    }
    await room?.close();
  });
  const block = (batch: string) => quality.action('erp_batch', 'erp_block_batch', { why: 'It does not dry' }, room.idOf(batch));
  const unblock = (batch: string) => quality.action('erp_batch', 'erp_unblock_batch', {}, room.idOf(batch));
  const onHand = async (batch: string) => Object.fromEntries((await room.rows('erp_stock_balance', { batch: room.idOf(batch) })).map((row) => [room.codeOf(row.warehouse), Number(row.on_hand)]));

  /** Somebody holds the balances of a batch until those who want them wait, so that on any machine they meet. */
  let holder: Client;
  const hold = async (batch: string) => {
    await holder.query('begin');
    return (await holder.query('select 1 from erp_stock_balance where batch = $1 for update', [room.idOf(batch)])).rowCount;
  };
  const waiting = (sessions: number) =>
    expect.poll(async () => (await room.app.database.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")).length, { timeout: 20_000, interval: 20 })
      .toBe(sessions);

  it('EX-06-135 forty people issue 3 each of 200, and nobody gets any once it is blocked', async () => {
    const seen = { posted: 0, refused: 0 };
    for (let round = 0; round < 5; round++) {
      const batch = `L${round}`;
      await room.batch('GLUE', batch);
      await room.receive('MAIN', [{ item: 'GLUE', quantity: 200, batch }]);
      const drafts = await Promise.all(clerks.map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 3, batch }] }, by)));
      // Four have read a batch that is not blocked and wait for its balance, and Block Batch waits behind them. 26 more press while it does, and the other ten when it is blocked.
      let blockedAt = Infinity;
      const issue = (i: number) => room.post(drafts[i].id, clerks[i]);
      expect(await hold(batch)).toBe(1);
      const before = [0, 1, 2, 3].map(issue);
      await waiting(4);
      const blocking = block(batch).then((answer) => ((blockedAt = Date.now()), answer));
      await waiting(5);
      const behind = Array.from({ length: 26 }, (_, i) => issue(4 + i));
      await holder.query('commit');
      const [during, blocked] = await Promise.all([Promise.all([...before, ...behind]), blocking]);
      const late = await Promise.all(clerks.slice(30).map((_, i) => issue(30 + i)));
      expect(blocked.ok, blocked.message).toBe(true);
      const answers = [...during, ...late];
      const { ok: posted = 0, BATCH_BLOCKED: refused = 0 } = outcomes(answers);
      expect(posted + refused, said(answers)).toBe(40);
      expect(outcomes(late)).toEqual({ BATCH_BLOCKED: 10 });
      const out = (await room.rows('erp_stock_ledger', { batch: room.idOf(batch) })).filter(({ quantity }) => Number(quantity) < 0);
      expect(out).toHaveLength(posted);
      for (const { posted_at } of out) expect(Date.parse(posted_at)).toBeLessThanOrEqual(blockedAt);
      // What the message said is what is left, for good.
      expect(blocked.data.on_hand).toBe(`${(200 - 3 * posted).toFixed(3)} @ MAIN`);
      expect(await onHand(batch)).toEqual({ MAIN: 200 - 3 * posted });
      seen.posted += posted;
      seen.refused += refused;
    }
    // Some got theirs, and some of the thirty were refused too: it was blocked while they pressed.
    expect(seen.posted).toBeGreaterThan(0);
    expect(seen.refused).toBeGreaterThan(50);
  }, 200_000);

  // The report writes the batch too: it dates it. Both write the batch first and its balances after it, and whoever does it the other way round meets the other in the middle.
  // On a fast machine they never meet by themselves. So somebody holds the balances until all of them wait, and in every second round Block Batch is the first.
  it('twenty rounds of Block Batch beside reports that date the batch, without a deadlock', async () => {
    const { id: VARNISH } = await room.create('masterData', 'erp_item', { code: 'VARNISH', name: 'Varnish', base_unit: 'H87', decimals: 0, batch_tracked: true, shelf_life_days: 90 });
    room.know('VARNISH', VARNISH);
    for (let round = 0; round < 20; round++) {
      const batch = `P${round}`;
      await room.batch('VARNISH', batch);
      // It has balance rows, and nothing in it: so the first report dates it, and Block Batch writes these rows.
      for (const warehouse of ['MAIN', 'SHOP'] as const) {
        const { id } = await room.receive(warehouse, [{ item: 'VARNISH', quantity: 5, batch }]);
        expect(await room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager')).toMatchObject({ ok: true });
      }
      const steps = await Promise.all(makers.map(async (_, i) => {
        const { id } = await room.draftWorkOrder({ product: 'VARNISH', quantity: 3, bill: null, product_warehouse: room.idOf(i % 2 ? 'MAIN' : 'SHOP') });
        const step = await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Mix', reported: true });
        expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
        return step.id as string;
      }));
      const pressBlock = () => [block(batch)];
      const pressReports = () => steps.map((step, i) => room.press('erp_work_order_operation', 'erp_report_operation', step, makers[i], { good_quantity: 3, batch_number: batch }));
      expect(await hold(batch)).toBe(2);
      const blockFirst = round % 2 === 1;
      const first = blockFirst ? pressBlock() : pressReports();
      await waiting(first.length);
      const second = blockFirst ? pressReports() : pressBlock();
      await waiting(5);
      await holder.query('commit');
      const [blocks, reports] = await Promise.all(blockFirst ? [Promise.all(first), Promise.all(second)] : [Promise.all(second), Promise.all(first)]);
      expect(outcomes(blocks), `round ${round}: ${said(blocks)}`).toEqual({ ok: 1 });
      expect(outcomes(reports), `round ${round}: ${said(reports)}`).toEqual({ ok: 4 });
      const [{ made_on, blocked_since }] = await room.rows('erp_batch', { id: room.idOf(batch) });
      expect([made_on, blocked_since]).toEqual([expect.anything(), expect.anything()]);
      expect(await onHand(batch)).toEqual({ MAIN: 6, SHOP: 6 });
    }
    expect(room.app.serverLog()).not.toMatch(/deadlock detected/i);
  }, 300_000);

  it('it is moved both ways between two warehouses while it is blocked and unblocked again', async () => {
    await room.batch('GLUE', 'MOVED');
    for (const warehouse of ['MAIN', 'SHOP'] as const) await room.receive(warehouse, [{ item: 'GLUE', quantity: 100, batch: 'MOVED' }]);
    for (let round = 0; round < 5; round++) {
      const moves = await Promise.all(clerks.slice(0, 20).map((by, i) => room.draft(
        { type: 'transfer', from: i % 2 ? 'MAIN' : 'SHOP', to: i % 2 ? 'SHOP' : 'MAIN', lines: [{ item: 'GLUE', quantity: 1, batch: 'MOVED' }] }, by,
      )));
      const [switched, ...answers] = await Promise.all([jitter().then(() => (round % 2 ? unblock : block)('MOVED')), ...moves.map(({ id }, i) => jitter().then(() => room.post(id, clerks[i])))]);
      expect(switched.ok, switched.message).toBe(true);
      expect(outcomes(answers), said(answers)).toEqual({ ok: 20 });
      expect(await onHand('MOVED')).toEqual({ MAIN: 100, SHOP: 100 });
    }
    expect(room.app.serverLog()).not.toMatch(/deadlock detected/i);
  }, 200_000);

  it('pressed five times at once, it is blocked once', async () => {
    await room.batch('GLUE', 'ONCE');
    expect(outcomes(await Promise.all(Array.from({ length: 5 }, () => block('ONCE'))))).toEqual({ ok: 1, BATCH_ALREADY_BLOCKED: 4 });
  });
});
