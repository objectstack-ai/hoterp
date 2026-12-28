import { expect, it } from 'vitest';
import type { Ctx } from '../../../src/logic/context';
import { exposureOf } from '../../../src/logic/money/exposure';

/** Rule 29 confirms at most 500 lines of an order, so no order fills a page of 2,000. If one ever does, that is said, and it is not read for ever. */
it('names an order that has more lines than a page', async () => {
  const lines = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), sales_order: 'the-order' }));
  const objects: Record<string, object> = { erp_sales_order_line: { find: async () => lines } };
  const ctx = { currency: 'USD', timezone: 'UTC', api: { object: (name: string) => objects[name] ?? { count: async () => 0 } } } as unknown as Ctx;
  await expect(exposureOf(ctx, ['NORTH'])).rejects.toThrow('sales_order the-order has 2000 lines or more');
});
