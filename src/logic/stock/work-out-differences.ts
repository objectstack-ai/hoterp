import type { ActionContext } from '@objectstack/spec/ui';
import { refuseUnseen } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { blockersOf } from './blockers.js';
import { compareWithSystem, namesOfLines, readCount, writeSystemQuantities } from './counting.js';
import { balanceKey, balancesOf, changesOf, closedThrough, daysBelowZero, groupKey, stockBusy, writeBalances } from './posting.js';

/**
 * The button *Work Out Differences* of a count. Rule 20: writes what the system held on every counted line of a draft count, as Post would, and posts nothing.
 *
 * It keeps the order of writes: the status, still a draft, then the balances as they are, and only then the ledger. So a posting beside it
 * is in both or in neither. Where Post would refuse lines, by rule 13, 22, 23 or 217, the numbers are written all the same and the answer
 * names the lines. Anything else that Post refuses is refused here too.
 *
 * Goods the system does not know have no balance to hold, and get none here. Should their first receipt come between the two readings,
 * the numbers would not fit together, and all of it starts again.
 */
export const workOutDifferences = async (_input: unknown, ctx: ActionContext<'erp_stock_count', unknown>) => {
  refuseUnseen(ctx);
  const id = ctx.recordId!;
  const Count = ctx.api.object('erp_stock_count');
  let arrived: string | undefined;
  const workOut = () => ctx.api.transaction(async () => {
    if ((await Count.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } })) !== 1) {
      const count = await Count.findOne({ where: { id } });
      throw count ? { code: 'ALREADY_POSTED', params: { document: count.count_number! } } : { code: 'DOCUMENT_NOT_FOUND' };
    }
    const { today, lines } = await readCount(ctx, id);
    const changes = changesOf(lines.map(({ item, warehouse, batch, shelf, unit }) => ({ item, warehouse, batch, shelf, unit, date: today, quantity: 0 })));
    const { written } = await writeBalances(ctx, changes, today);
    const balances = new Map(written.map((balance) => [balanceKey(balance), { ...balance, on_hand: fromWhole(balance.before) }]));
    const refused = await compareWithSystem(ctx, lines, balances);
    const unknown = new Map([...changes].filter(([key]) => !balances.has(key)));
    arrived = unknown.size ? [...(await balancesOf(ctx, unknown)).keys()].find((key) => unknown.has(key)) : undefined;
    if (arrived) throw await stockBusy(ctx, unknown.get(arrived)!);
    const corrected = lines.map((line) => {
      const change = line.counted - line.system!;
      return { ...line, change, after: whole(balances.get(balanceKey(line))?.on_hand ?? 0) + change };
    });
    const closed_through = await closedThrough(ctx);
    refused.push(...corrected.filter(({ change, date }) => change !== 0 && closed_through && date <= closed_through));
    // More is missing than there was: now on the shelf, or in the warehouse at the end of any day since. Then every line of the item and batch is counted again.
    const missing = new Set([...corrected.filter(({ change, after }) => change < 0 && after < 0), ...(await daysBelowZero(ctx, corrected, false))].map(groupKey));
    refused.push(...corrected.filter((line) => missing.has(groupKey(line))));
    const again = new Set(refused.map((line) => line.id));
    // Rule 217 of docs/stages/06-quality/design.md: less would be left than waits for inspection and is held. Counting these again changes nothing.
    const below = corrected.filter((line) => {
      const { waiting = 0, held = 0 } = balances.get(balanceKey(line)) ?? {};
      return !again.has(line.id) && line.change < 0 && line.after < whole(waiting) + whole(held);
    });
    const kept: string[] = [];
    for (const [i, line] of below.entries()) {
      const { inspections, holds } = i < 20 ? await blockersOf(ctx, line) : { inspections: '', holds: '' };
      kept.push(line.name + (i < 20 ? ' (' + [inspections, holds].filter(Boolean).join(', ') + ')' : ''));
    }

    await writeSystemQuantities(ctx, lines);
    return {
      ...(again.size || kept.length ? { outcome: !kept.length ? 'count_again' : again.size ? 'count_again_and_below_held' : 'below_held' } : {}),
      ...(again.size ? { count_again: namesOfLines(lines.filter((line) => again.has(line.id))) } : {}),
      ...(kept.length ? { below_held: kept.join(', ') } : {}),
    };
  }, { require: true });
  for (let tries = 1; ; tries++) {
    arrived = undefined;
    try {
      return await workOut();
    } catch (refusal) {
      if (!arrived || tries === 5) throw refusal;
    }
  }
};
