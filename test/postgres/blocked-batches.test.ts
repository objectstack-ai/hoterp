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
  });
  afterAll(async () => {
    if (room) {
      await room.addsUp();
      await room.workAddsUp();
    }
    await room?.close();
  });
  const block = (batch: string) => quality.action('erp_batch', 'erp_block_batch', { why: 'It does not dry' }, room.idOf(batch));
  const unblock = (batch: string) => quality.action('erp_batch', 'erp_unblock_batch', {}, room.idOf(batch));
  const onHand = async (batch: string) => Object.fromEntries((await room.rows('erp_stock_balance', { batch: room.idOf(batch) })).map((row) => [room.codeOf(row.warehouse), Number(row.on_hand)]));

  it('EX-06-135 forty people issue 3 each of 200, and nobody gets any once it is blocked', async () => {
    const seen = { posted: 0, refused: 0, late: 0 };
    for (let round = 0; round < 5; round++) {
      const batch = `L${round}`;
      await room.batch('GLUE', batch);
      await room.receive('MAIN', [{ item: 'GLUE', quantity: 200, batch }]);
      const drafts = await Promise.all(clerks.map((by) => room.draft({ type: 'issue', from: 'MAIN', lines: [{ item: 'GLUE', quantity: 3, batch }] }, by)));
      let blockedAt = Infinity;
      const blocking = jitter(150).then(() => block(batch)).then((answer) => {
        blockedAt = Date.now();
        return answer;
      });
      const issuing = clerks.map(async (by, i) => {
        await jitter(600);
        const pressedAt = Date.now();
        return { pressedAt, answer: await room.post(drafts[i].id, by) };
      });
      const [blocked, issues] = await Promise.all([blocking, Promise.all(issuing)]);
      expect(blocked.ok, blocked.message).toBe(true);
      const answers = issues.map(({ answer }) => answer);
      const { ok: posted = 0, BATCH_BLOCKED: refused = 0 } = outcomes(answers);
      expect(posted + refused, said(answers)).toBe(40);
      const late = issues.filter(({ pressedAt }) => pressedAt > blockedAt);
      expect(late.filter(({ answer }) => answer.ok)).toEqual([]);
      const out = (await room.rows('erp_stock_ledger', { batch: room.idOf(batch) })).filter(({ quantity }) => Number(quantity) < 0);
      expect(out).toHaveLength(posted);
      for (const { posted_at } of out) expect(Date.parse(posted_at)).toBeLessThanOrEqual(blockedAt);
      // What the message said is what is left, for good.
      expect(blocked.data.on_hand).toBe(`${(200 - 3 * posted).toFixed(3)} @ MAIN`);
      expect(await onHand(batch)).toEqual({ MAIN: 200 - 3 * posted });
      seen.posted += posted;
      seen.refused += refused;
      seen.late += late.length;
    }
    console.log(JSON.stringify(seen));
    expect(Math.min(seen.posted, seen.refused, seen.late)).toBeGreaterThan(0);
  }, 200_000);

  // The report writes the batch too: it dates it. Both write the batch first and its balances after it.
  it('twenty rounds of Block Batch beside reports that date the batch, without a deadlock', async () => {
    const { id: PAINT } = await room.create('masterData', 'erp_item', { code: 'PAINT', name: 'Paint', base_unit: 'H87', decimals: 0, batch_tracked: true, shelf_life_days: 90 });
    room.know('PAINT', PAINT);
    for (let round = 0; round < 20; round++) {
      const batch = `P${round}`;
      await room.batch('PAINT', batch);
      // It has balance rows, and nothing in it: so the first report dates it, and Block Batch writes these rows.
      for (const warehouse of ['MAIN', 'SHOP'] as const) {
        const { id } = await room.receive(warehouse, [{ item: 'PAINT', quantity: 5, batch }]);
        expect(await room.press('erp_stock_movement', 'erp_reverse_movement', id, 'manager')).toMatchObject({ ok: true });
      }
      const steps = await Promise.all(makers.map(async (_, i) => {
        const { id } = await room.draftWorkOrder({ product: 'PAINT', quantity: 3, bill: null, product_warehouse: room.idOf(i % 2 ? 'MAIN' : 'SHOP') });
        const step = await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Mix', reported: true });
        expect(await room.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
        return step.id as string;
      }));
      const [blocked, ...reports] = await Promise.all([
        jitter().then(() => block(batch)),
        ...steps.map((step, i) => jitter().then(() => room.press('erp_work_order_operation', 'erp_report_operation', step, makers[i], { good_quantity: 3, batch_number: batch }))),
      ]);
      expect(blocked.ok, `round ${round}: ${blocked.message}`).toBe(true);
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
