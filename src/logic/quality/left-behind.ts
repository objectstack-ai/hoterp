import type { Ctx } from '../context.js';
import { numbersOf } from '../goods/documents.js';
import { inDecimals, whole } from '../quantities.js';
import { inChunks } from '../records.js';
import { blockersOf } from '../stock/blockers.js';

/**
 * What waits or is held of a receipt line goes back to the supplier only from its hold: rule 213 of docs/stages/06-quality/design.md. For *Return* and Post of a return.
 *
 * Whoever makes a hold, ends one or decides about it takes the receipt first (`takeSource`). ⛔ So Post reads this only after it has taken the receipt too.
 */

interface Behind {
  waiting: number;
  held: number;
}

/** What waits and what is held of these receipt lines, by their id and as whole numbers. A line of which nothing does is not in it. */
export const leftBehind = async (ctx: Ctx, lines: { id: string; purchase_receipt: string }[]): Promise<Map<string, Behind>> => {
  const behind = new Map<string, Behind>();
  const add = (as: keyof Behind, sums: { source_line?: string | null; sum?: unknown }[]) => {
    for (const { source_line, sum } of sums) {
      const of = behind.get(source_line!) || { waiting: 0, held: 0 };
      of[as] += whole(sum as number);
      behind.set(source_line!, of);
    }
  };
  for (const some of inChunks(lines, 100)) {
    const where = { source_record: { $in: [...new Set(some.map((line) => line.purchase_receipt))] }, source_line: { $in: some.map(({ id }) => id) } };
    add('waiting', await ctx.api.object('erp_inspection').aggregate({
      where: { ...where, status: { $in: ['open', 'in_progress'] } }, groupBy: ['source_line', 'unit'], aggregations: [{ function: 'sum', field: 'quantity', alias: 'sum' }],
    }));
    add('held', await ctx.api.object('erp_hold').aggregate({
      where: { ...where, status: { $in: ['open'] } }, groupBy: ['source_line', 'unit'], aggregations: [{ function: 'sum', field: 'left_quantity', alias: 'sum' }],
    }));
  }
  return behind;
};

/** Which sentence of a refusal says it. */
export const waitsOrHeld = ({ waiting, held }: { waiting: number | string; held: number | string }) => (waiting && held ? 'waiting_and_held' : waiting ? 'waiting' : 'held');

interface OneLine {
  /** The receipt line, and the receipt it is on. */
  sent: { id: string; line_number: number };
  receipt: { id: string; number: string; warehouse: string };
  item: { code: string; decimals: number | string | null };
  /** The lines of the return that bring back something of it. */
  lines: { line: { line_number: number; hold?: string | null }; base_quantity: number }[];
  /** What came with it, what of that has gone back, as whole numbers, and with which returns. */
  most: number;
  returned: number;
  returns: { number: string }[];
  stays: Behind | undefined;
}
/** For Post of a return. What the document takes from holds itself is still among what is held: Post takes it off afterwards. */
export const refuseLeftBehind = async (ctx: Ctx, { sent, receipt, item, lines, most, returned, returns, stays }: OneLine) => {
  const inWords = (count: number) => inDecimals(count, Number(item.decimals));
  const sumOf = (some: OneLine['lines']) => some.reduce((sum, { base_quantity }) => sum + whole(base_quantity), 0);
  const numbersIn = (some: OneLine['lines']) => some.map(({ line }) => line.line_number).join(', ');
  const [fromHolds, freely] = [lines.filter(({ line }) => line.hold), lines.filter(({ line }) => !line.hold)];
  if (fromHolds.length && returned && sumOf(fromHolds) + returned > most) throw { code: 'RECEIPT_LINE_HAS_LESS', reason: most > returned ? 'post_less' : 'post', params: {
    line: numbersIn(fromHolds), item: item.code, left: inWords(Math.max(0, most - returned)), returned: inWords(returned), receipt_line: String(sent.line_number),
    original: receipt.number, returns: numbersOf(returns),
  } };
  if (stays && freely.length && returned < most && sumOf(freely) + returned + stays.waiting + stays.held > most) throw { code: 'GOES_BACK_FROM_HOLD', reason: waitsOrHeld(stays), params: {
    line: numbersIn(freely), item: item.code, quantity: inWords(sumOf(freely)), original: receipt.number, left: inWords(most - returned),
    waiting: inWords(stays.waiting), held: inWords(stays.held), ...(await blockersOf(ctx, { warehouse: receipt.warehouse, source_record: receipt.id, source_line: sent.id })),
  } };
};
