import type { Ctx } from '../context.js';
import { aroundOn, JOINED, withoutCostAlone, type Force } from './average.js';
import { workedOut } from './joined.js';

/** What of these receipts had no cost on a day, and at how much it came in (average.ts), also where conversions join the item with others: then all of them are worked out (rule 364 of docs/stages/07/design.md). */
export const withoutCostOn = async (ctx: Ctx, item: string, from: string, through: string, force: Force) => {
  try {
    return await withoutCostAlone(ctx, item, from, through, force);
  } catch (error) {
    if (error !== JOINED) throw error;
  }
  const { valued } = await workedOut(ctx, [item], { from: through, reach: from, through, force, round: aroundOn(through) });
  return new Map(valued.get(item)!.missing.map((some) => [some.row, some]));
};
