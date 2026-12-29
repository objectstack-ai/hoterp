import { counted, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { moment, rowsBy, sortedBy } from './reading.js';
import type { SetCost } from './set-costs.js';

/** What cost entries say about goods that came in: rules 75 and 76 of docs/stages/03/design.md. */

/** What an added cost gave a line when it was posted. */
export interface AddedCost {
  day: string;
  /** The day from which its reversal counts. */
  reversed: string | null;
  /** In coins of the company's currency. */
  share: bigint;
  /** The line of the entry, and what it says about the goods now. */
  id: string;
  goods_gone: boolean;
}
export interface OfEntries {
  set: SetCost[];
  added: AddedCost[];
}
export const NAMES = { erp_purchase_receipt_line: 'receipt_line', erp_stock_movement_line: 'movement_line', erp_stock_count_line: 'count_line', erp_conversion_line: 'conversion_line' } as const;
export type Goods = keyof typeof NAMES;

/** Those that are posted and those that were reversed since, by the id of the line of a receipt, a movement, a count or a conversion that they name. Each list is in the order in which they were posted. */
export const entriesAbout = async (ctx: Ctx, goods: Goods, ids: Iterable<string>, company: string): Promise<Map<string, OfEntries>> => {
  const field = NAMES[goods];
  const about = new Map<string, OfEntries>();
  const lines = await rowsBy(ctx, 'erp_cost_entry_line', field, ids, ['cost_entry', field, 'unit_cost', 'share', 'goods_gone']);
  if (!lines.length) return about;
  const entries = await rowsBy(ctx, 'erp_cost_entry', 'id', lines.map((line) => line.cost_entry), ['kind', 'entry_date', 'entry_number', 'posted_at'], { status: { $in: ['posted', 'reversed'] } });
  const reversals = await rowsBy(ctx, 'erp_cost_entry', 'reverses', entries.map(({ id }) => id), ['reverses', 'entry_date']);
  const reversedOn = new Map(reversals.map((entry) => [entry.reverses!, dayText(entry.entry_date)]));
  for (const entry of sortedBy(entries, ({ posted_at }) => moment(posted_at), ({ entry_number }) => entry_number ?? '')) {
    const [day, reversed] = [dayText(entry.entry_date), reversedOn.get(entry.id) ?? null];
    for (const line of lines.filter((some) => some.cost_entry === entry.id)) {
      const goodsLine = line[field]!;
      const own = about.get(goodsLine) ?? { set: [], added: [] };
      about.set(goodsLine, own);
      if (entry.kind === 'set_cost') own.set.push({ day, reversed, unit_cost: counted(line.unit_cost) });
      else own.added.push({ day, reversed, share: inCoins(line.share ?? 0, company), id: line.id, goods_gone: Boolean(line.goods_gone) });
    }
  }
  return about;
};
