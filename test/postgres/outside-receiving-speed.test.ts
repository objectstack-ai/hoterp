import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UNITS, type Role } from '../fixtures/stock-company';
import { onThisMachine } from '../kit/in-time';
import { ordering } from '../outside/ordering';
import { receiving } from '../outside/receiving';
import { runShop } from '../outside/shop';

const MATERIALS = 5;

const open = async () => {
  const shop = await runShop();
  return { ...shop, ...ordering(shop), ...receiving(shop) };
};
/** docs/stages/05/design.md, *Speed*: a receipt for 10 outside operations with 5 materials each is posted within 3 seconds. */
describe('A receipt of outside work that takes materials', () => {
  let room: Awaited<ReturnType<typeof open>>;
  const items: string[] = [];
  const many = async (by: Role, object: string, rows: Record<string, unknown>[]) => {
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const answer = await room.call(by, 'POST', '/batch', { operations: rows.slice(i, i + 100).map((data) => ({ object, action: 'create', data })), atomic: true });
      expect(answer, answer.message).toMatchObject({ ok: true });
      ids.push(...answer.data.results.map((one: { id?: string; data?: { id: string } }) => one.id ?? one.data!.id));
    }
    return ids;
  };
  beforeAll(async () => {
    room = await open();
    await room.ready();
    items.push(...(await many('masterData', 'erp_item', Array.from({ length: 50 * MATERIALS }, (_, i) => ({ code: `FAST-${i}`, name: `Fast ${i}`, base_unit: UNITS.piece, decimals: 0 })))));
    items.forEach((id, i) => room.know(`FAST-${i}`, id));
    const receipt = await room.draft({ type: 'receipt', to: 'MAIN', lines: [] });
    await many('clerk', 'erp_stock_movement_line', items.map((item) => ({ stock_movement: receipt.id, item, quantity: 1000 })));
    await room.good(room.post(receipt.id));
  }, 300_000);
  afterAll(() => room?.close());

  it.each([[10, 3000], [50, 15_000]])('for %i operations is posted and reversed in time', async (operations, most) => {
    const works: string[] = [];
    for (let at = 0; at < operations; at++) {
      const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20, bill: null });
      await room.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 20, name: 'Coat', service: room.idOf('COATING'), supplier: room.idOf('Bright Coating') });
      await many('production', 'erp_work_order_material', items.slice(at * MATERIALS, (at + 1) * MATERIALS).map((item) => ({ work_order: id, item, base_quantity: 1, how_taken: 'when_reported', warehouse: room.idOf('MAIN') })));
      await room.good(room.release(id));
      works.push(id);
    }
    const { lines } = await room.confirmedPurchase('Bright Coating', works.map((work) => ({ for: [work], quantity: 20 })));
    const receipt = await room.draftReceipt(lines.map((line) => ({ for: line, good: 10 })));
    const took: Record<string, number> = {};
    for (const [what, press] of Object.entries({ Post: () => room.postReceipt(receipt.id), Reverse: () => room.tryReverse(receipt.id) })) {
      const start = performance.now();
      await room.good(press());
      took[what] = Math.round(performance.now() - start);
      expect((await room.made(works.at(-1)!))[0]).toBe(what === 'Post' ? 10 : 0);
    }
    console.log(`${operations} operations with ${MATERIALS} materials each, in milliseconds: ${JSON.stringify(took)}`);
    for (const [what, milliseconds] of Object.entries(took)) expect(milliseconds, what).toBeLessThan(onThisMachine(most));
    await room.addsUp();
  }, 300_000);
});
