import type { Ctx } from '../context.js';
import { valueTogether } from './average-days.js';
import type { Force } from './average.js';
import { ownOf, readTogether } from './joined.js';
import { byConversion, CONVERSION, conversionsOf, itemsOf } from './lines-of-conversions.js';
import { rowsBy } from './reading.js';
import { JOINING } from './ring-days.js';

/** Whether the items of this conversion were converted into each other on its day until nothing was left of them: rule 365 of docs/stages/07/design.md. Without the conversions that were reversed since, or by the day `through`. */
export const isOfAnEmptyRing = async (ctx: Ctx, id: string, day: string, items: string[], force: Force, through?: string) => {
  const all = new Set(items);
  for (let fresh = [...all]; fresh.length;) {
    const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', fresh, ['source_record'], { source_object: CONVERSION, reverses: null, ledger_date: day });
    fresh = (await itemsOf(ctx, [...new Set(rows.map(({ source_record }) => source_record))])).filter((item) => !all.has(item));
    for (const item of fresh) all.add(item);
  }
  const { read, first } = await readTogether(ctx, [...all], { from: day, force, through: day });
  const lines = byConversion([...read.values()].flatMap(({ ledger }) => [...ledger.values()]), day);
  for (const { reverses } of await rowsBy(ctx, CONVERSION, 'reverses', lines.keys(), ['reverses'], through ? { conversion_date: { $lte: through } } : {})) lines.delete(reverses!);
  const conversions = await conversionsOf(ctx, lines);
  const own = new Set(lines.get(id)?.map((row) => row.id));
  let empty = false;
  valueTogether({ items: new Map([...read].map(([item, some]) => [item, ownOf(some, first)])), conversions, first, from: day, open: '' }, {
    ...JOINING,
    workOutRing: (unit, on, some) => {
      const changed = JOINING.workOutRing(unit, on, some);
      if (unit.ring.some((conv) => conv.lines.some((row) => own.has(row.id)))) empty = Boolean(unit.empty);
      return changed;
    },
  });
  return empty;
};
