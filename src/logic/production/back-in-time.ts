import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { inDecimals, whole } from '../quantities.js';
import { allOf, byId, inChunks } from '../records.js';

/**
 * Rules 113 and 120 of docs/stages/04/design.md: through no day has more of an item and batch come back for a work order than had left for it. Issues and what reports took have left, returns have come
 * back, each on the day of its document. What was reversed counts as never having been there, whatever the date of the reversal.
 *
 * What was posted before this rule stays, so a posting is refused only when it makes a day worse than it was.
 */

type LedgerRow = Pick<AppRecord<'erp_stock_ledger'>, 'item' | 'batch' | 'quantity'> & { ledger_date?: string | Date | null; source_record?: string | null; posted_at?: string | Date | null };
interface Moved {
  item: string;
  batch: string | null;
  day: string;
  /** Above zero what left, below zero what came back. */
  count: number;
  /** The number of the return. */
  document?: string;
  posted: number;
}
export interface Changes {
  work_order: string;
  order_number: string;
  /** The number of what is posted or reversed. */
  document: string;
  /** The return that is being posted, with its day: what comes back with it. */
  comes?: { day: string; rows: LedgerRow[] };
  /** The ledger rows of what is being reversed. Its status has changed already. */
  goes?: LedgerRow[];
}

const keyOf = ({ item, batch }: { item: string; batch?: string | null }) => `${item}|${batch || '-'}`;

/** What left for the order and came back, of these items and of every document that is posted. The order has to be held. */
const movedFor = async (ctx: Ctx, work_order: string, items: string[]): Promise<Moved[]> => {
  const found: Moved[] = [];
  const read = async (source_object: 'erp_material_issue' | 'erp_production_report', documents: { id: string; issue_number?: string | null }[]) => {
    const numbers = new Map(documents.map((one) => [one.id, one.issue_number]));
    for (const some of inChunks(documents, 100))
      for (const row of await allOf(ctx, 'erp_stock_ledger', { source_object, source_record: { $in: some.map(({ id }) => id) }, item: { $in: items } }, ['item', 'batch', 'quantity', 'ledger_date', 'source_record', 'posted_at'])) {
        const count = -whole(row.quantity);
        // What a report made is not material that came back, also where it is the same item.
        if (source_object === 'erp_production_report' && count < 0) continue;
        found.push({ item: row.item, batch: row.batch || null, day: dayText(row.ledger_date), count, document: numbers.get(row.source_record!) ?? undefined, posted: Number(new Date(row.posted_at!)) });
      }
  };
  await read('erp_material_issue', await allOf(ctx, 'erp_material_issue', { work_order, status: 'posted' }, ['issue_number']));
  await read('erp_production_report', await allOf(ctx, 'erp_production_report', { work_order, status: 'posted' }, ['report_number']));
  return found;
};

/** What had left and what had come back through a day. */
const through = (moved: Moved[], day: string) => {
  let [left, back] = [0, 0];
  for (const one of moved) if (one.day <= day) { if (one.count > 0) left += one.count; else back -= one.count; }
  return { left, back };
};

export const refuseBackTooEarly = async (ctx: Ctx, { work_order, order_number, document, comes, goes = [] }: Changes): Promise<void> => {
  const gone = goes.filter(({ quantity }) => Number(quantity) < 0);
  const items = [...new Set([...(comes?.rows ?? []), ...gone].map(({ item }) => item))];
  if (!items.length) return;
  const stays = await movedFor(ctx, work_order, items);
  const added = (comes?.rows ?? []).map(({ item, batch, quantity }): Moved => ({ item, batch: batch || null, day: comes!.day, count: -whole(quantity), document, posted: Infinity }));
  const taken = gone.map(({ item, batch, quantity, ledger_date }): Moved => ({ item, batch: batch || null, day: dayText(ledger_date), count: -whole(quantity), posted: 0 }));

  for (const key of new Set([...added, ...taken].map(keyOf))) {
    const own = (rows: Moved[]) => rows.filter((row) => keyOf(row) === key);
    const [before, after] = [own([...stays, ...taken]), own([...stays, ...added])];
    const over = (rows: Moved[], day: string) => { const { left, back } = through(rows, day); return Math.max(0, back - left); };
    const day = [...new Set([...before, ...after].map((row) => row.day))].sort().find((one) => over(after, one) > over(before, one));
    if (!day) continue;
    const { left, back } = through(after, day);
    // Of several on one day the one that was posted last.
    const last = after.filter((row) => row.count < 0 && row.day <= day).reduce((a, b) => (b.day > a.day || (b.day === a.day && b.posted >= a.posted) ? b : a));
    const { item, batch } = last;
    const { code, decimals } = (await byId(ctx, 'erp_item', [item], ['code', 'decimals'])).get(item)!;
    const [name] = batch ? [(await byId(ctx, 'erp_batch', [batch], ['batch_number'])).get(batch)!.batch_number!] : [];
    const inWords = (count: number) => inDecimals(count, Number(decimals));
    const reason = goes.length ? (name ? 'reversing_batch' : 'reversing') : name ? 'batch' : undefined;
    throw {
      code: 'CAME_BACK_TOO_EARLY', ...(reason && { reason }),
      params: { document, item: code!, order: order_number, day, left: inWords(left), back: inWords(back), return: last.document!, ...(name && { batch: name }) },
    };
  }
};
