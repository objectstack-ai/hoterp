import type { Ctx } from '../context.js';
import { rowsBy } from '../costs/reading.js';
import { whole } from '../quantities.js';
import { compare, inChunks } from '../records.js';

/** Goods that only changed their place: to another warehouse, or to another shelf of the same one (rule 384 of docs/stages/07/design.md). */
const ONLY_MOVED = ['transfer' as const, 'moved_within' as const];

/**
 * Rule 77 of docs/stages/03/design.md, for *Reverse* of a receipt, after it was posted: the items that have left since the receipt came, while there was nothing else of them on its day, neither on hand nor
 * coming in. The right receipt has to be dated that day, or nothing says what they cost when they left.
 *
 * What was reversed itself does not count, neither as coming in nor as leaving, and a transfer is neither, nor is a move to another shelf. What came back because its issue was reversed came in, unless it had left on that day only: then it
 * is the same goods.
 *
 * ⛔ Nothing about money here: whoever may not see costs reverses receipts too.
 */
export const leftSince = async (ctx: Ctx, { source_object, source_record, day }: { source_object: string; source_record: string; day: string }): Promise<string[]> => {
  const Ledger = ctx.api.object('erp_stock_ledger');
  const own = await Ledger.find({ where: { source_object, source_record, quantity: { $gt: 0 } }, fields: ['id', 'item'], limit: 1000 });
  const found: string[] = [];
  for (const some of inChunks([...new Set(own.map(({ item }) => item!))], 200)) {
    const came = (await rowsBy(ctx, 'erp_stock_ledger', 'item', some, ['item', 'reason', 'source_object', 'source_record', 'reverses'], { ledger_date: day, quantity: { $gt: 0 } }))
      .filter((row) => !ONLY_MOVED.some((reason) => reason === row.reason) && !(row.source_object === source_object && row.source_record === source_record));
    const reversed = new Set((await rowsBy(ctx, 'erp_stock_ledger', 'reverses', came.map(({ id }) => id), ['reverses'])).map(({ reverses }) => reverses));
    const leftThatDay = new Set((await rowsBy(ctx, 'erp_stock_ledger', 'id', came.flatMap(({ reverses }) => reverses ?? []), ['id'], { ledger_date: day })).map(({ id }) => id));
    const others = new Set(came.filter(({ id, reverses }) => !reversed.has(id) && !leftThatDay.has(reverses!)).map(({ item }) => item));
    const alone = some.filter((item) => !others.has(item));
    if (!alone.length) continue;
    // An item has one unit in the ledger, which the platform asks for.
    const sumsOf = async (where: Record<string, unknown>) =>
      new Map(((await Ledger.aggregate({ where: { item: { $in: alone }, ...where }, groupBy: ['item', 'unit'], aggregations: [{ function: 'sum', field: 'quantity', alias: 'quantity' }] })) as { item: string; quantity: number }[])
        .map(({ item, quantity }) => [item, whole(quantity)]));
    const before = await sumsOf({ ledger_date: { $lt: day } });
    const went = await sumsOf({ ledger_date: { $gte: day }, quantity: { $lt: 0 }, reason: { $nin: ONLY_MOVED }, reverses: null });
    const cameBack = await sumsOf({ quantity: { $gt: 0 }, reason: { $nin: ONLY_MOVED }, reverses: { ledger_date: { $gte: day }, quantity: { $lt: 0 } } });
    found.push(...alone.filter((item) => !before.get(item) && (went.get(item) ?? 0) + (cameBack.get(item) ?? 0) < 0));
  }
  if (!found.length) return [];
  return (await rowsBy(ctx, 'erp_item', 'id', found, ['code'])).map(({ code }) => code!).sort(compare);
};

/** The action's answer for them, with that of the goods to count again: an outcome names both when there are both. */
export const reversedAnswer = async (ctx: Ctx, receipt: { source_object: string; source_record: string; day: string } | null, counted: { outcome?: string; count_again?: string }) => {
  const left = receipt ? await leftSince(ctx, receipt) : [];
  return left.length ? { ...counted, outcome: counted.outcome ? `${counted.outcome}_and_date` : 'date', left_since: left.join(', '), right_date: receipt!.day } : counted;
};
