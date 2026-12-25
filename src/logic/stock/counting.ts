import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { baseQuantity, fromWhole, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { checkBatch, linesToPost } from './lines.js';
import { balanceKey, CORRECTIONS, refuseInactive } from './posting.js';

/**
 * What Post and Work Out Differences of a count share: rules 10, 12, 15, 19 to 22. The numbers of a line are whole, as in quantities.ts.
 *
 * What the system held is what is on hand less what was posted since. The two are read one after the other, so they fit together only
 * when nobody can change these balances meanwhile.
 */

/** A line that somebody counted. */
export interface CountedLine {
  id: string;
  item: string;
  warehouse: string;
  batch: string | null;
  /** The item's base unit. */
  unit: string;
  /** Item and batch, for people. */
  name: string;
  number: number;
  counted: number;
  /** When it was counted, and on which day. */
  moment: number;
  date: string;
  /** The system quantity that stands on the line. */
  written: number | null;
  /** What the system held at that moment, once `compareWithSystem` has worked it out. */
  system?: number;
}
/** What is on hand now and when it was last counted, by `balanceKey`. */
type BalancesNow = Map<string, { on_hand?: number | null; last_counted_at?: string | null }>;
type LedgerRow = AppRecord<'erp_stock_ledger'>;

/** Reads the count and checks all that needs no ledger. Answers the counted lines, each with the moment it was counted and that day as its `date`. */
export const readCount = async (ctx: Ctx, id: string) => {
  const count = await ctx.api.object('erp_stock_count').findOne({ where: { id } });
  if (!count) throw { code: 'DOCUMENT_NOT_FOUND' };
  const today = dayText(count.today);
  const { counted_at } = count;
  const document = count.count_number!;
  const warehouses = await byId(ctx, 'erp_warehouse', [count.warehouse]);
  refuseInactive(warehouses);
  const warehouse = warehouses.get(count.warehouse)!;
  if (counted_at && Date.parse(counted_at) > Date.now()) throw { code: 'DATE_IN_FUTURE', reason: 'counted_at' };

  const counted = (await linesToPost(ctx, 'erp_stock_count_line', { stocktake: id }, document)).filter((line) => line.counted_quantity != null);
  if (!counted.length) throw { code: 'NOTHING_COUNTED', params: { document } };

  const items = await byId(ctx, 'erp_item', counted.map((line) => line.item));
  const batches = await byId(ctx, 'erp_batch', counted.map((line) => line.batch));
  const lines = counted.map((line): CountedLine => {
    const item = items.get(line.item!)!;
    const batch = line.batch ? batches.get(line.batch)! : null;
    checkBatch(line, item, batch);
    // A count line is in the base unit, and none may have been there.
    const { refusal } = whole(line.counted_quantity) === 0 ? {} : baseQuantity({ line_number: line.line_number!, quantity: line.counted_quantity }, item);
    if (refusal) throw refusal;
    const moment = Date.parse((counted_at || line.counted_on)!);
    return {
      id: line.id, item: item.id, warehouse: warehouse.id, batch: line.batch || null, unit: item.base_unit,
      name: item.code + (batch ? ' (' + batch.batch_number + ')' : ''),
      number: line.line_number!, counted: whole(line.counted_quantity), moment, date: dayOf(ctx, moment),
      written: line.system_quantity == null ? null : whole(line.system_quantity),
    };
  });
  return { document, today, lines, warehouse: warehouse.code };
};

/** Writes on each line as `system` what the system held when it was counted. Answers the lines that rule 22 has counted again. */
export const compareWithSystem = async (ctx: Ctx, lines: CountedLine[], balances: BalancesNow): Promise<CountedLine[]> => {
  const again: CountedLine[] = [];
  for (const some of inChunks(lines, 100)) {
    const first = Math.min(...some.map((line) => line.moment));
    const since = new Map(some.map((line) => [balanceKey(line), [] as LedgerRow[]]));
    for (let page: LedgerRow[] | undefined; !page || page.length === 1000; ) {
      page = await ctx.api.object('erp_stock_ledger').find({
        where: {
          warehouse: some[0].warehouse, item: { $in: some.map((line) => line.item) }, posted_at: { $gt: new Date(first).toISOString() },
          ...(page ? { id: { $gt: page[page.length - 1].id } } : {}),
        },
        fields: ['id', 'item', 'warehouse', 'batch', 'quantity', 'ledger_date', 'posted_at', 'reason', 'reverses', 'source_object'],
        orderBy: [{ field: 'id', order: 'asc' }],
        limit: 1000,
      });
      for (const row of page) since.get(balanceKey(row))?.push(row);
    }
    for (const line of some) {
      const rows = since.get(balanceKey(line))!.filter((row) => Date.parse(row.posted_at!) > line.moment);
      const enteredLate = ({ posted_at, ledger_date }: LedgerRow) => {
        const day = dayText(ledger_date);
        return dayOf(ctx, posted_at!) > day && day <= line.date;
      };
      const { on_hand = 0, last_counted_at } = balances.get(balanceKey(line)) ?? {};
      // A later counting that found no difference has no row.
      const countedLater = last_counted_at && Date.parse(last_counted_at) > line.moment;
      if (countedLater || rows.some((row) => row.source_object === 'erp_stock_count' || row.reverses || CORRECTIONS[row.reason!] || enteredLate(row)))
        again.push(line);
      line.system = whole(on_hand) - rows.reduce((sum, row) => sum + whole(row.quantity), 0);
    }
  }
  return again;
};

export const namesOfLines = (lines: CountedLine[]) => lines.map((line) => line.name).join(', ');

/**
 * Saves `system` on the lines where another number stands, and on no other: a line that is written with the number it has already would start the line hook, 30 ms
 * for each.
 */
export const writeSystemQuantities = async (ctx: Ctx, lines: CountedLine[]) => {
  // Many at once: a body that waits for one call after the other loses some milliseconds at each.
  for (const some of inChunks(lines.filter(({ system, written }) => system !== written), 100))
    await Promise.all(some.map(({ id, system }) => ctx.api.object('erp_stock_count_line').update({ id, system_quantity: fromWhole(system!) })));
};

