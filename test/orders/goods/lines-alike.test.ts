import { expect, it } from 'vitest';
import { KeepPurchaseOrderLineWithDraft } from '../../../src/hooks/purchase-order-line.hook';
import { KeepSalesOrderLineWithDraft } from '../../../src/hooks/sales-order-line.hook';
import type { Ctx } from '../../../src/logic/context';
import { moveOrderLines, writeOrderLines } from '../../../src/logic/goods/moving';
import type { OrderLine, TakenOrder } from '../../../src/logic/goods/orders';
import { whole } from '../../../src/logic/quantities';
import { writeAlike } from '../../../src/logic/write-each';

/** How posting writes the lines of a document and of its orders: one write for all that get the same values (#694). */
type Write = { values: Record<string, unknown>; ids: string[] };
const recorder = (counted = (ids: string[]) => ids.length) => {
  const writes: Write[] = [];
  const update = async (values: Write['values'], { multi, where }: { multi: true; where: { id: { $in: string[] } } }) => {
    expect(multi).toBe(true);
    writes.push({ values, ids: where.id.$in });
    return counted(where.id.$in);
  };
  return { writes, ctx: { api: { object: () => ({ update }) }, timezone: 'UTC' } as unknown as Ctx };
};

it('lines with the same values are written together, 100 at a time and in the order of their ids', async () => {
  const { writes, ctx } = recorder();
  // The last first. Every third line gets 2, the others 1.
  const lines = Array.from({ length: 450 }, (_, i) => ({ id: `line-${1449 - i}`, values: { base_quantity: (449 - i) % 3 ? 1 : 2 } }));
  await writeAlike(ctx, 'erp_delivery_line', lines);
  expect(writes.map(({ values, ids }) => [values.base_quantity, ids.length])).toEqual([[1, 100], [1, 100], [1, 100], [2, 100], [2, 50]]);
  for (const quantity of [1, 2])
    expect(writes.filter(({ values }) => values.base_quantity === quantity).flatMap(({ ids }) => ids))
      .toEqual(lines.filter(({ values }) => values.base_quantity === quantity).map(({ id }) => id).reverse());
});

it('a line that is gone stops the posting', async () => {
  const { ctx } = recorder((ids) => ids.length - 1);
  await expect(writeAlike(ctx, 'erp_delivery_line', [{ id: 'A', values: { base_quantity: 1 } }, { id: 'B', values: { base_quantity: 1 } }]))
    .rejects.toThrow('Of 2 lines of erp_delivery_line 1 were written');
});

const orderLine = (values: Partial<OrderLine>) => ({
  id: 'LINE', line_number: 1, item: 'BOLT', warehouse: 'MAIN', base_unit: 'H87', ordered_quantity: 10, delivered_quantity: 0, returned_quantity: 0, to_replace_quantity: 0, open_quantity: 10,
  billed_quantity: 0, to_bill_quantity: 0, to_credit_quantity: 0, ...values,
}) as OrderLine;
const moved = (order_line: OrderLine, delivered: number) => moveOrderLines(
  [{ line_number: 1, order_line, order: { id: 'ORDER', order_number: 'O-1', status: 'confirmed', ready: true } as TakenOrder, item: { code: 'BOLT', decimals: 0, may_exceed_percent: 0, may_be_delivered_above_percent: 0 }, delivered, returned: 0, to_replace: 0 }],
  'MAIN',
);
/** Half of the 10 that are ordered. */
const HALF = whole(5);

it('an order line that keeps all its values is not written, and an empty quantity is not 0', async () => {
  const { writes, ctx } = recorder();
  // As the database may give them: a number as text.
  const kept = orderLine({ id: 'KEPT', ordered_quantity: '10' as never, open_quantity: '10.0' as never });
  const empty = orderLine({ id: 'EMPTY', to_credit_quantity: null });
  await writeOrderLines(ctx, 'erp_sales_order_line', [...moved(kept, 0), ...moved(empty, 0), ...moved(orderLine({ id: 'MOVED' }), HALF)]);
  expect(writes.map(({ ids }) => ids)).toEqual([['EMPTY'], ['MOVED']]);
});

it('the hook for what a person writes knows every field that a posting changes', () => {
  // Otherwise it runs where only that field changes, and what it adds to one line goes to all that are written with it.
  for (const [hook, line] of [
    [KeepSalesOrderLineWithDraft, orderLine({ sales_order: 'ORDER', reserved_quantity: 10 })],
    [KeepPurchaseOrderLineWithDraft, orderLine({ purchase_order: 'ORDER' })],
  ] as const) {
    const condition = JSON.stringify(hook.condition);
    const fields = Object.keys(moved(line, HALF)[0].change);
    expect(fields).toContain('to_credit_quantity');
    expect(fields.filter((field) => !condition.includes(`record.${field} == previous.${field}`)), hook.name).toEqual([]);
  }
});
