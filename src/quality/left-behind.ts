/**
 * What waits or is held of a receipt line goes back to the supplier only from its hold: rule 213 of docs/stages/06-quality/design.md. For *Return* and Post of a return, and for *Return to
 * Supplier*. The source texts go behind the posting routine. ⛔ Never copy them by hand.
 *
 * Whoever makes a hold, ends one or decides about it takes the receipt first (`takeSource`). ⛔ So Post reads this only after it has taken the receipt too.
 */
export interface LeftBehind {
  /** What waits and what is held of these receipt lines, by their id and as whole numbers. A line of which nothing does is not in it. */
  leftBehind(lines: { id: string; purchase_receipt: string }[]): Promise<Map<string, { waiting: number; held: number }>>;
  /** Which sentence of a refusal says it. */
  waitsOrHeld(of: { waiting: number; held: number }): 'waiting' | 'held' | 'waiting_and_held';
}

export const LEFT_BEHIND = `
const leftBehind = async (lines) => {
  const behind = new Map();
  for (const some of inChunks(lines, 100)) {
    const where = { source_record: { $in: [...new Set(some.map((line) => line.purchase_receipt))] }, source_line: { $in: some.map(({ id }) => id) } };
    for (const [as, object, field, status] of [['waiting', 'erp_inspection', 'quantity', ['open', 'in_progress']], ['held', 'erp_hold', 'left_quantity', ['open']]])
      for (const { source_line, sum } of await ctx.api.object(object).aggregate({
        where: { ...where, status: { $in: status } }, groupBy: ['source_line', 'unit'], aggregations: [{ function: 'sum', field, alias: 'sum' }],
      })) {
        const of = behind.get(source_line) || { waiting: 0, held: 0 };
        of[as] += whole(sum);
        behind.set(source_line, of);
      }
  }
  return behind;
};
const waitsOrHeld = ({ waiting, held }) => (waiting && held ? 'waiting_and_held' : waiting ? 'waiting' : 'held');
`;
