import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { UNITS } from '../fixtures/stock-company';
import { makingMissing } from '../making/missing/acts';
import { workshop } from '../making/workshop';
import { runReserving } from '../orders/reserving/acts';

const open = async () => {
  const room = await runReserving();
  const work = { ...room, ...workshop(room) };
  return { ...work, ...makingMissing(work as never) };
};

/** An action has 30 seconds. The longest documents there are, each line of an item with a bill of five materials, and nothing of it is there. */
describe('Making what is missing for long orders', () => {
  let shop: Awaited<ReturnType<typeof open>>;
  let items: string[];
  const many = async (object: string, rows: Record<string, unknown>[], by: 'masterData' | 'manager' | 'production' | 'sales') => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await shop.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer, answer.message).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  beforeAll(async () => {
    shop = await open();
    items = await many('erp_item', Array.from({ length: 100 }, (_, i) => ({ code: `MADE-${i}`, name: `Made ${i}`, base_unit: UNITS.piece, decimals: 0 })), 'masterData');
    const bills = await many('erp_bill_of_materials', items.map((item) => ({ item })), 'production');
    await many('erp_bill_of_materials_line', bills.flatMap((bill) => ['TOP', 'LEG', 'SCREW', 'GLUE', 'BOARD'].map((item) => ({ bill, item: shop.idOf(item), quantity: 1 }))), 'production');
    expect(await shop.pressTicked('erp_bill_of_materials', 'erp_activate_bill', bills, 'production')).toMatchObject({ ok: true });
  }, 300_000);
  afterAll(() => shop?.close());

  /** So many lines or levels, five of each item. */
  const long = (count: number) => Array.from({ length: count }, (_, i) => items[i % items.length]);
  const timed = async (what: string, limit: number, press: () => Promise<Answer>) => {
    const start = performance.now();
    const answer = await press();
    const took = Math.round(performance.now() - start);
    console.log(`${what}: ${took} ms`);
    expect(answer, `${what}: ${answer.message}`).toMatchObject({ ok: true });
    expect(took, what).toBeLessThan(limit);
    return answer;
  };
  const drafts = async (field: string, ids: string[]) => (await shop.rows('erp_work_order')).filter((order) => ids.includes(order[field])).length;

  it('a sales order of 500 lines', async () => {
    const { id } = await shop.draftOrder('sales', { with: 'NORTH', lines: [] });
    const lines = await many('erp_sales_order_line', long(500).map((item) => ({ sales_order: id, item, quantity: 3, price: 1, warehouse: shop.idOf('MAIN') })), 'sales');
    expect(await shop.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
    await timed('Make What Is Missing for 500 lines', 20_000, () => shop.makeFor(id));
    expect(await drafts('sales_order_line', lines)).toBe(500);
  }, 200_000);

  it('a work order of 200 materials', async () => {
    const { id } = await shop.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null });
    const materials = await many('erp_work_order_material', long(200).map((item) => ({ work_order: id, item, base_quantity: 1 })), 'production');
    expect(await shop.press('erp_work_order', 'erp_release_work_order', id, 'production')).toMatchObject({ ok: true });
    await timed('Make What Is Missing for 200 materials', 20_000, () => shop.makeUnder(id));
    expect(await drafts('work_order_material', materials)).toBe(200);
  }, 200_000);

  it('500 ticked levels', async () => {
    const [{ keeper }] = await shop.rows('erp_warehouse', { code: 'MAIN' });
    const warehouses = await many('erp_warehouse', [1, 2, 3, 4, 5].map((n) => ({ code: `LOW-${n}`, name: `Low ${n}`, keeper })), 'masterData');
    const levels = await many('erp_reorder_level', warehouses.flatMap((warehouse) => items.map((item) => ({ item, warehouse, minimum: 5, target: 10 }))), 'manager');
    await timed('Make on 500 levels', 20_000, () => shop.makeLow(levels));
    expect(await drafts('product_warehouse', warehouses)).toBe(500);
  }, 200_000);
});
