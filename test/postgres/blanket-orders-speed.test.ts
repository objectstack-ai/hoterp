import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { onThisMachine } from '../kit/in-time';
import { blankets } from '../orders/blanket/acts';
import { runOrderroom } from '../orders/orderroom';

/** docs/stages/07/design.md, *Speed the part is held to*: Confirm of an order whose lines all name blanket order lines takes no longer than stage 2 allows. */
describe('Blanket orders of 500 lines', () => {
  const open = async () => {
    const orders = await runOrderroom();
    return { ...orders, ...blankets(orders) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  let items: string[];
  beforeAll(async () => {
    room = await open();
    items = await many('masterData', 'erp_item', Array.from({ length: 500 }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
  }, 300_000);
  afterAll(() => room?.close());

  const many = async (by: 'masterData' | 'sales', object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await room.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer, answer.message).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  const timed = async (press: () => Promise<{ ok: boolean }>) => {
    const start = performance.now();
    expect(await press()).toMatchObject({ ok: true });
    return Math.round(performance.now() - start);
  };

  it('orders taken from one are confirmed in time, and so is a draft that gets another customer', async () => {
    const took: Record<string, number> = {};
    for (const customer of ['NORTH', 'SOUTH']) {
      const blanket = await room.blanket('sales', { with: customer, confirm: false, lines: [] });
      await many('sales', 'erp_blanket_sales_order_line', items.map((item, i) => ({ blanket_sales_order: blanket.id, item, quantity: 1000, price: customer === 'NORTH' ? (500 + i) / 100 : 6 })));
      took[`blanket order of ${customer}`] = await timed(() => room.pressBlanket('sales', 'confirm', blanket));
    }
    for (const [lines, most] of [[20, 1000], [100, 4000], [500, 15_000]]) {
      const { id } = await room.draftOrder('sales', { with: 'NORTH', lines: [] });
      const start = performance.now();
      await many('sales', 'erp_sales_order_line', items.slice(0, lines).map((item, i) => ({ sales_order: id, item, warehouse: room.idOf('MAIN'), quantity: 1 + i })));
      took[`saving ${lines}`] = Math.round(performance.now() - start);
      if (lines === 500) {
        took['another customer'] = await timed(() => room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { customer: room.idOf('SOUTH') }));
        expect(new Set((await room.rows('erp_sales_order_line', { sales_order: id })).map(({ price }) => Number(price)))).toEqual(new Set([6]));
        took['and back'] = await timed(() => room.call('sales', 'PATCH', `/data/erp_sales_order/${id}`, { customer: room.idOf('NORTH') }));
        expect(took['another customer']).toBeLessThan(onThisMachine(15_000));
      }
      took[`confirming ${lines}`] = await timed(() => room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales'));
      const named = await room.rows('erp_sales_order_line', { sales_order: id });
      expect(named.filter((line) => line.blanket_order_line && Number(line.takes_quantity) === Number(line.ordered_quantity))).toHaveLength(lines);
      expect(took[`confirming ${lines}`]).toBeLessThan(onThisMachine(most));
    }
    await room.ordersAddUp();
  }, 300_000);

  // The target is 2 s for 5,000 order lines. Making those takes ten minutes, so here is a fifth of both.
  it('What Has Come of It opens in time for 100 lines that 1,000 order lines are taken from', async () => {
    const blanket = await room.blanket('sales', { with: 'SOUTH', confirm: false, lines: [] });
    const some = await many('masterData', 'erp_item', Array.from({ length: 100 }, (_, i) => ({ code: `COME-${i}`, name: `Come ${i}`, base_unit: 'H87', decimals: 0 })));
    await many('sales', 'erp_blanket_sales_order_line', some.map((item) => ({ blanket_sales_order: blanket.id, item, quantity: 1000, price: 6 })));
    await room.didBlanket('sales', 'confirm', blanket);
    for (let order = 0; order < 2; order++) {
      const { id } = await room.draftOrder('sales', { with: 'SOUTH', lines: [] });
      await many('sales', 'erp_sales_order_line', Array.from({ length: 500 }, (_, i) => ({ sales_order: id, item: some[i % 100], warehouse: room.idOf('MAIN'), quantity: 2 })));
      expect(await room.press('erp_sales_order', 'erp_confirm_sales_order', id, 'sales')).toMatchObject({ ok: true });
    }
    let told: any;
    const took = await timed(async () => (told = await room.press('erp_blanket_sales_order', 'erp_what_has_come_of_blanket_sales_order', blanket.id, 'sales')));
    expect(told.data.lines).toHaveLength(100);
    expect(new Set(told.data.lines.map(({ taken, left }: { taken: string; left: string }) => `${taken} ${left}`))).toEqual(new Set(['20 980']));
    expect(took).toBeLessThan(onThisMachine(400));
  }, 300_000);
});
