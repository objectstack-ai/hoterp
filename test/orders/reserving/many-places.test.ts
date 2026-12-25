import { afterAll, beforeAll, expect, it } from 'vitest';
import { openReserving, type Reservingroom } from './acts';

let room: Reservingroom;
beforeAll(async () => {
  room = await openReserving();
  await room.start();
});
afterAll(() => room?.close());

// Rule 41. The sums are asked for 200 places at a time, and the answer for one part also names places of the other.
it('an order for 101 items from each of two warehouses reserves what is there, and none of it twice', async () => {
  const items = Array.from({ length: 101 }, (_, i) => `X${100 + i}`);
  for (const code of items) room.know(code, (await room.create('masterData', 'erp_item', { code, name: code, base_unit: 'H87', decimals: 0 })).id);
  const warehouses = ['MAIN', 'SHOP'] as const;
  for (const warehouse of warehouses) await room.receive(warehouse, items.map((item) => ({ item, quantity: 5 })));
  const { lines } = await room.confirmed('sales', { with: 'NORTH', lines: warehouses.flatMap((warehouse) => items.map((item) => ({ item, quantity: 10, warehouse }))) } as never);
  const saved = (await room.rows('erp_sales_order_line', {})).filter((line) => lines.includes(line.id));
  expect(saved.length).toBe(202);
  expect(saved.filter((line) => Number(line.reserved_quantity) !== 5).map((line) => [room.codeOf(line.item), room.codeOf(line.warehouse), line.reserved_quantity])).toEqual([]);
}, 120_000);
