import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';

/**
 * How much waits for inspection that was bought for each of these order lines: *Request What Is Missing* and *Make What Is Missing* subtract it, because it is expected to
 * pass (rule 218 of docs/stages/06-quality/design.md).
 *
 * `field` is the one with which a purchase order line names the line it was ordered for, such as `sales_order_line`. What was bought for a line that has another item by now
 * counts for nothing, as in rule 49. As rule 48 has it for what is projected, nothing counts
 * of a batch that has expired by `today` or is blocked. Read it after what is still to come and before the stock: goods that move on meanwhile then count twice and are
 * never missed (stock/projected.ts).
 */

type Naming = 'sales_order_line' | 'work_order_material';

/** Of these lines with the item that they have now: sums by the id of the line, as whole numbers. A line for which nothing waits is not in the Map. */
export const waitingFor = async (ctx: Ctx, field: Naming, lines: { id: string; item: string }[], today: string): Promise<Map<string, number>> => {
  const sums = new Map<string, number>();
  const itemOf = new Map(lines.map(({ id, item }) => [id, item]));
  for (const some of inChunks([...itemOf.keys()], 100)) {
    const bought = (await allOf(ctx, 'erp_purchase_order_line', { [field]: { $in: some } }, [field, 'item'])).filter((line) => line.item === itemOf.get(line[field]!));
    const ordered = new Map(bought.map((line) => [line.id, line[field]!]));
    const came = new Map<string, string>();
    for (const part of inChunks([...ordered.keys()], 100))
      for (const line of await allOf(ctx, 'erp_purchase_receipt_line', { order_line: { $in: part } }, ['order_line'])) came.set(line.id, ordered.get(line.order_line!)!);
    const waiting: Pick<AppRecord<'erp_inspection'>, 'source_line' | 'quantity' | 'batch'>[] = [];
    for (const part of inChunks([...came.keys()], 100))
      waiting.push(...(await allOf(ctx, 'erp_inspection', { source_object: 'erp_purchase_receipt', source_line: { $in: part }, status: { $in: ['open', 'in_progress'] }, operation: null }, ['source_line', 'quantity', 'batch'])));
    const batches = await byId(ctx, 'erp_batch', waiting.map(({ batch }) => batch));
    for (const { source_line, quantity, batch } of waiting) {
      const { blocked_since, expires_on } = (batch && batches.get(batch)) || {};
      if (blocked_since || (expires_on && dayText(expires_on) < today)) continue;
      const line = came.get(source_line!)!;
      sums.set(line, (sums.get(line) || 0) + whole(quantity));
    }
  }
  return sums;
};
