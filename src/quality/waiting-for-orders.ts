/**
 * How much waits for inspection that was bought for each of these order lines: *Request What Is Missing* and *Make What Is Missing* subtract it, because it is expected to
 * pass (rule 218 of docs/stages/06-quality/design.md). The source text goes behind `QUANTITIES` and needs `inChunks`, `byId`, and `allOf(object, where, fields)`, which
 * reads every row. ⛔ Never copy it by hand.
 *
 * `field` is the one with which a purchase order line names the line it was ordered for, such as `sales_order_line`. As rule 48 has it for what is projected, nothing counts
 * of a batch that has expired by `today` or is blocked. Read it after what is still to come and before the stock: goods that move on meanwhile then count twice and are
 * never missed (src/posting/projected.ts).
 */
export interface WaitingForOrders {
  /** Sums by the id of the order line, as whole numbers. A line for which nothing waits is not in the Map. */
  waitingFor(field: string, lines: string[], today: string): Promise<Map<string, number>>;
}

export const WAITING_FOR_ORDERS = `
const waitingFor = async (field, ids, today) => {
  const sums = new Map();
  for (const some of inChunks(ids, 100)) {
    const ordered = new Map((await allOf('erp_purchase_order_line', { [field]: { $in: some } }, [field])).map((line) => [line.id, line[field]]));
    const came = new Map();
    for (const part of inChunks([...ordered.keys()], 100))
      for (const line of await allOf('erp_purchase_receipt_line', { order_line: { $in: part } }, ['order_line'])) came.set(line.id, ordered.get(line.order_line));
    const waiting = [];
    for (const part of inChunks([...came.keys()], 100))
      waiting.push(...(await allOf('erp_inspection', { source_object: 'erp_purchase_receipt', source_line: { $in: part }, status: { $in: ['open', 'in_progress'] }, operation: null }, ['source_line', 'quantity', 'batch'])));
    const batches = await byId('erp_batch', waiting.map(({ batch }) => batch).filter(Boolean));
    for (const { source_line, quantity, batch } of waiting) {
      const { blocked_since, expires_on } = (batch && batches.get(batch)) || {};
      if (blocked_since || (expires_on && String(expires_on).slice(0, 10) < today)) continue;
      const line = came.get(source_line);
      sums.set(line, (sums.get(line) || 0) + whole(quantity));
    }
  }
  return sums;
};
`;
