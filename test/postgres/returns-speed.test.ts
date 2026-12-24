import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Answer } from '../kit/app';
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

  it('goes to the supplier, comes from the customer and is reversed in time', async () => {
    const items = await many('masterData', 'erp_item', Array.from({ length: LINES }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: 'H87', decimals: 0 })));
    items.forEach((id, i) => room.know(`FAST-${i}`, id));
    const warehouse = room.idOf('MAIN');
    /** An order of every item, and how a number of each is moved for it. `links` are the lines of the sales order that a purchase order is for. */
    const moved = async (side: 'sales' | 'purchase', quantity: number, links: string[] = []) => {
      const party = side === 'sales' ? 'NORTH' : 'MILL';
      const { id } = await room.draftOrder(side, { with: party, lines: [] });
      const lines = await many(side === 'sales' ? 'sales' : 'purchasing', `erp_${side}_order_line`,
        items.map((item, i) => ({ [`${side}_order`]: id, item, warehouse, quantity, price: 1, ...(links.length && i % 2 ? { sales_order_line: links[i] } : {}) })));
      await room.did(side, 'confirm', { id });
      return { lines, send: async (count: number) => {
        const saved = await room.draftGoods(side, { with: party, lines: [] });
        const [object, field] = side === 'sales' ? ['erp_delivery_line', 'delivery'] : ['erp_purchase_receipt_line', 'purchase_receipt'];
        await many('clerk', object, lines.map((order_line) => ({ [field]: saved.id, order_line, quantity: count })));
        expect(await room.postGoods(side, saved)).toMatchObject({ ok: true });
        return saved;
      } };
    };
    const times: Record<string, number> = {};
    const returned = async (what: string, side: 'sales' | 'purchase', document: { id: string }) => {
      const made = await timed(() => room.pressReturn(side, document));
      times[`${what}: made`] = made.took;
      times[`${what}: posted`] = (await timed(() => room.postGoods(side, made))).took;
      times[`${what}: reversed`] = (await timed(() => room.reverseGoods(side, made))).took;
    };
    // Every second line was bought for a line of the sales order, so the return to the supplier also writes what those reserve.
    const sold = await moved('sales', 5);
    await returned('to a supplier', 'purchase', await (await moved('purchase', 5, sold.lines)).send(5));
    await returned('from a customer', 'sales', await sold.send(2));
    for (const [what, took] of Object.entries(times)) expect(took, `${what}, ${JSON.stringify(times)}`).toBeLessThan(15_000);
    await room.ordersAddUp();
    await room.addsUp();
  }, 300_000);
});
