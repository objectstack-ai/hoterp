import type { AppRecord } from '@objectstack/spec/data';
import { counted, divided, fromCounted, sum } from '../amounts.js';
import type { Ctx } from '../context.js';
import { rowsBy } from '../costs/reading.js';

/** A line of a conversion with its item and its quantity in base units. */
export interface Converted {
  line: { side: string | null };
  item: Pick<AppRecord<'erp_item'>, 'id' | 'code' | 'base_unit'>;
  base_quantity: number;
}

/** Several codes as one text, each once and in the order of the lines. */
export const codesOf = (lines: Pick<Converted, 'item'>[]) => [...new Set(lines.map(({ item }) => item.code))].join(', ') || null;

/**
 * Rule 362 of docs/stages/07/design.md: how much went out and came in, in one unit. Every line counts whose item has that unit, as its base unit or as another one, and the others are named. The figures are to be
 * read only. All of them are null where nothing is compared; the items are named all the same when somebody chose a unit that none of them has.
 */
export const lossOf = async (ctx: Ctx, lines: Converted[], compare_in: string | null) => {
  const bases = new Set(lines.map(({ item }) => item.base_unit));
  const unit = compare_in || (bases.size === 1 ? [...bases][0] : null);
  const holds = new Map<string, bigint>();
  if (unit) {
    const others = lines.filter(({ item }) => item.base_unit !== unit).map(({ item }) => item.id);
    for (const { item, base_units_per_unit } of await rowsBy(ctx, 'erp_item_unit', 'item', others, ['item', 'base_units_per_unit'], { unit })) holds.set(item, counted(base_units_per_unit));
    for (const { item } of lines) if (item.base_unit === unit) holds.set(item.id, 100_000n);
  }
  const compared = lines.filter(({ item }) => holds.has(item.id));
  const inUnit = (side: string) => sum(compared.filter(({ line }) => line.side === side).map(({ item, base_quantity }) => divided(counted(base_quantity) * 100_000n, holds.get(item.id)!)));
  const [out, came] = [inUnit('out'), inUnit('in')];
  const figures = compared.length
    ? { compared_in: unit, out_quantity: fromCounted(out), in_quantity: fromCounted(came), loss_quantity: fromCounted(out - came), loss_percentage: out ? Number(divided((out - came) * 10_000n, out)) / 100 : null }
    : { compared_in: null, out_quantity: null, in_quantity: null, loss_quantity: null, loss_percentage: null };
  const all = compared.length === lines.length;
  return { ...figures, listed_loss: all ? figures.loss_quantity : null, comparison: all ? null : ('not_compared' as const), left_out: unit && !all ? codesOf(lines.filter(({ item }) => !holds.has(item.id))) : null };
};
