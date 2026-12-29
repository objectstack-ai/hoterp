import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
import { onThisMachine } from '../kit/in-time';
import { runReturns } from '../orders/returns/acts';

const LINES = 500;

/** docs/stages/02/design.md, *Speed*, for returns: one of 500 lines is made, posted and reversed within 15 seconds each. */
describe(`A return of ${LINES} lines, each of another item`, () => {
  let room: Awaited<ReturnType<typeof runReturns>>;
  beforeAll(async () => {
    room = await runReturns();
  }, 300_000);
  afterAll(() => room?.close());

  const many = async (by: 'masterData' | 'clerk' | 'sales' | 'purchasing', object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await room.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  const timed = async (press: () => Promise<Answer>) => {
    const start = performance.now();
    const answer = await press();
    expect(answer).toMatchObject({ ok: true });
    return { took: performance.now() - start, id: answer.data.id as string };
  };

  /** Saving 500 items and the lines of two orders takes longer than what is measured, so it has a time of its own. */
  const orders = {} as Record<'sales' | 'purchase', { id: string }>;
  beforeAll(async () => {
    const items = await many('masterData', 'erp_item', Array.from({ length: LINES }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    items.forEach((id, i) => room.know(`FAST-${i}`, id));
    const warehouse = room.idOf('MAIN');
    /** A confirmed order of every item. `links` are the lines of the sales order that a purchase order is for. */
    const ordered = async (side: 'sales' | 'purchase', links: string[] = []) => {
      const party = side === 'sales' ? 'NORTH' : 'MILL';
      const { id } = await room.draftOrder(side, { with: party, lines: [] });
      const lines = await many(side === 'sales' ? 'sales' : 'purchasing', `erp_${side}_order_line`,
        items.map((item, i) => ({ [`${side}_order`]: id, item, warehouse, quantity: 5, price: 1, ...(links.length && i % 2 ? { sales_order_line: links[i] } : {}) })));
      await room.did(side, 'confirm', { id });
      return { id, lines };
    };
    // The other lines find their goods here. If they waited, the job that shares out free stock would give them what goes back to the supplier.
    await room.receive('MAIN', items.flatMap((_, i) => (i % 2 ? [] : [{ item: `FAST-${i}`, quantity: 5, unit_cost: 1 }])));
    // Every second line is bought for a line of the sales order, so the return to the supplier also writes what those reserve.
    const sold = await ordered('sales');
    Object.assign(orders, { sales: sold, purchase: await ordered('purchase', sold.lines) });
  }, 300_000);

  it('goes to the supplier, comes from the customer and is reversed in time', async () => {
    /** Deliver or Receive on the order, and Post: both write 500 lines at once, which takes a tenth of the time of saving them as a person does. */
    const sent = async (side: 'sales' | 'purchase', { id }: { id: string }) => {
      const drafted = side === 'sales' ? await room.press('erp_sales_order', 'erp_deliver', id, 'clerk') : await room.press('erp_purchase_order', 'erp_receive', id, 'clerk');
      expect(drafted).toMatchObject({ ok: true });
      expect(await room.postGoods(side, drafted.data)).toMatchObject({ ok: true });
      return drafted.data as { id: string };
    };
    const times: Record<string, number> = {};
    const returned = async (what: string, side: 'sales' | 'purchase', document: { id: string }) => {
      const made = await timed(() => room.pressReturn(side, document));
      times[`${what}: made`] = made.took;
      times[`${what}: posted`] = (await timed(() => room.postGoods(side, made))).took;
      times[`${what}: reversed`] = (await timed(() => room.reverseGoods(side, made))).took;
    };
    await returned('to a supplier', 'purchase', await sent('purchase', orders.purchase));
    await returned('from a customer', 'sales', await sent('sales', orders.sales));
    for (const [what, took] of Object.entries(times)) expect(took, `${what}, ${JSON.stringify(times)}`).toBeLessThan(onThisMachine(15_000));
    await room.ordersAddUp();
    await room.addsUp();
  }, 300_000);
});
