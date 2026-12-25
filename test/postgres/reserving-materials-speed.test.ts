import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { onThisMachine } from '../kit/in-time';
import { UNITS } from '../fixtures/stock-company';
import { runWorkshop } from '../making/workshop';

/** docs/stages/04/design.md, *Speed*: Release, a report and an issue of many materials, now that each of them also reserves or frees. */
describe('Work orders with many reserved materials', () => {
  let shop: Awaited<ReturnType<typeof runWorkshop>>;
  let items: string[];
  const many = async (object: string, rows: Record<string, unknown>[], by: 'masterData' | 'clerk' | 'production') => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await shop.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer, answer.message).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  beforeAll(async () => {
    shop = await runWorkshop();
    items = await many('erp_item', Array.from({ length: 200 }, (_, i) => ({ code: `HELD-${i}`, name: `Held ${i}`, base_unit: UNITS.piece, decimals: 0 })), 'masterData');
    const receipt = await shop.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    await many('erp_stock_movement_line', items.map((item) => ({ stock_movement: receipt.id, item, quantity: 1000 })), 'clerk');
    expect(await shop.post(receipt.id)).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => shop?.close());

  // The targets of a report, for every button that reserves or frees.
  it.each([[20, 1_000], [100, 3_000], [200, 6_000]])('%i materials: every button within %i ms, the middle of three', async (count, target) => {
    const took: Record<string, number[]> = {};
    const timed = async (what: string, press: Promise<Answer>) => {
      const start = performance.now();
      const answer = await press;
      (took[what] ??= []).push(Math.round(performance.now() - start));
      expect(answer, `${what}: ${answer.message}`).toMatchObject({ ok: true });
    };
    const button = (name: string, id: string, by: 'production' | 'manager' = 'production') => shop.press('erp_work_order', name, id, by);
    for (let i = 0; i < 3; i++) {
      const { id } = await shop.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
      const step = (await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 10, name: 'Make', reported: true })).id;
      await many('erp_work_order_material', items.slice(0, count).map((item) => ({ work_order: id, item, base_quantity: 1, how_taken: 'when_reported' })), 'production');
      await timed('Release', button('erp_release_work_order', id));
      expect((await shop.rows('erp_work_order_material', { work_order: id })).every(({ reserved_quantity }) => Number(reserved_quantity) === 10)).toBe(true);
      await timed('Report', shop.press('erp_work_order_operation', 'erp_report_operation', step, 'shopFloor', { good_quantity: 5 }));
      await timed('Free Materials', button('erp_free_materials', id));
      await timed('Reserve', button('erp_reserve_materials', id, 'manager'));
      await timed('Finish', button('erp_finish_work_order', id));
    }
    console.log(`${count} materials, in milliseconds: ${JSON.stringify(took)}`);
    for (const [what, times] of Object.entries(took)) expect([...times].sort((one, other) => one - other)[1], what).toBeLessThan(onThisMachine(target));
  }, 300_000);
});
