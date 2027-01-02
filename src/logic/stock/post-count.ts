import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx } from '../context.js';
import { refuseUnseen } from '../pressed.js';
import { fromWhole, inDecimals, whole } from '../quantities.js';
import { refuseAll, type Finding } from '../refusals.js';
import { blockersOf } from './blockers.js';
import { compareWithSystem, namesOfLines, readCount, writeSystemQuantities, type CountedLine } from './counting.js';
import { namesOf } from './names.js';
import { useShelves } from '../shelves/shelves.js';
import { balanceKey, balancesOf, createMissingBalances, groupKey, postRows, type PostingRow, type Shortage } from './posting.js';

/**
 * The button *Post* of a count. Posts one count: rules 19 to 23, and rule 217 of docs/stages/06-quality/design.md. Like a movement, whatever it refuses, it refuses by what it reads after the status has changed.
 *
 * What the system held at the counting time is what is on hand less what was posted since. Both are read before the balances are written,
 * to know the differences, and again after, when nobody can change them any more. Should a posting have come between the two readings of
 * the first time, the second finds another quantity, and all of it starts again.
 */

type Counted = Awaited<ReturnType<typeof readCount>>;

const countAgain = ({ warehouse }: Counted, lines: CountedLine[], reason = 'since'): never => {
  throw { code: 'COUNT_AGAIN', reason, params: { warehouse, items: namesOfLines(lines) } };
};

const NOBODY = { inspections: '', holds: '' };
/** Rule 217 of docs/stages/06-quality/design.md: the count would leave less than waits for inspection and is held there. */
const refuseBelowHeld = async (ctx: Ctx, shortages: Shortage[]) => {
  const names = await namesOf(ctx, shortages);
  const found: Finding[] = [];
  for (const [i, { asked, on_hand, waiting, held, ...goods }] of shortages.entries()) {
    const { item, batch, decimals } = names[i];
    const inWords = (quantity: number) => inDecimals(whole(quantity), decimals);
    const reason = (waiting && held ? 'waiting_and_held' : waiting ? 'waiting' : 'held') + (batch ? '_batch' : '');
    // Only the first five are named, so whose goods they are is looked up for no more.
    const { inspections, holds } = i < 5 ? await blockersOf(ctx, goods) : NOBODY;
    const left = inDecimals(whole(on_hand) - whole(asked), decimals);
    found.push({ reason, params: { item, ...(batch ? { batch } : {}), left, waiting: inWords(waiting), held: inWords(held), inspections, holds } });
  }
  return refuseAll('COUNT_BELOW_HELD', found, {}, null);
};

const compare = async (ctx: Ctx, count: Counted, balances: Parameters<typeof compareWithSystem>[2]) => {
  const again = await compareWithSystem(ctx, count.lines, balances);
  if (again.length) countAgain(count, again);
};

export const postCount = async (_input: unknown, ctx: ActionContext<'erp_stock_count', unknown>): Promise<void> => {
  refuseUnseen(ctx);
  const id = ctx.recordId!;
  const Count = ctx.api.object('erp_stock_count');
  /** The count with the rows it would write. Lines without a difference are among them: see posting.ts. */
  const prepare = async () => {
    const count = await readCount(ctx, id);
    await compare(ctx, count, await balancesOf(ctx, new Map(count.lines.map((line) => [balanceKey(line), line]))));
    const rows: PostingRow[] = count.lines.map(({ item, warehouse, batch, shelf, unit, counted, system, date, moment, id: line, number: line_number }) => ({
      item, warehouse, batch, shelf, unit, date, quantity: fromWhole(counted - system!), reason: 'count', counted_at: new Date(moment).toISOString(),
      source: { object: 'erp_stock_count', record: id, line, line_number, document_number: count.document },
    }));
    return { ...count, rows };
  };
  // Goods the system did not know may need a balance row. A count that is refused gets none, or its item could not be deleted any more.
  if (ctx.record!.status === 'draft') {
    const draft = await prepare().catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
    if (draft) await createMissingBalances(ctx, draft.rows);
  }
  for (let tries = 1; ; tries++) {
    let changed: CountedLine | undefined;
    try {
      await ctx.api.transaction(async () => {
        if ((await Count.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } })) !== 1) {
          const count = await Count.findOne({ where: { id } });
          throw count ? { code: 'ALREADY_POSTED', params: { document: count.count_number! } } : { code: 'DOCUMENT_NOT_FOUND' };
        }
        const count = await prepare();
        // Rule 388 of docs/stages/07/design.md: on every shelf, because what the system took from one place may have left another.
        const linesOf = (rows: { item: string; warehouse: string; batch?: string | null }[]) => {
          const keys = new Set(rows.map(groupKey));
          return count.lines.filter((line) => keys.has(groupKey(line)));
        };
        // Also of a line that nobody counted: what a posted count names is used for good.
        await useShelves(ctx, count.shelves);
        await postRows(ctx, {
          today: count.today,
          date: null, // every line has the day it was counted
          rows: count.rows,
          check: async (balances) => {
            const before = count.lines.map((line) => line.system);
            await compare(ctx, count, new Map(balances.map((balance) => [balanceKey(balance), { ...balance, on_hand: balance.before }])));
            changed = count.lines.find((line, i) => line.system !== before[i]);
            if (changed) throw { code: 'STOCK_BUSY', params: { item: changed.name, warehouse: count.warehouse } };
          },
          refuseShortages: async (shortages) => {
            if (!shortages[0].day) {
              const negative = shortages.filter(({ asked, on_hand }) => whole(on_hand) < whole(asked));
              if (negative.length) countAgain(count, linesOf(negative), 'negative');
              await refuseBelowHeld(ctx, shortages);
            }
            const days = new Map(shortages.map((row) => [groupKey(row), row.day!.date]));
            const found = linesOf(shortages).map((line) => ({ reason: 'then', params: { item: line.name, date: days.get(groupKey(line))! } }));
            return refuseAll('COUNT_AGAIN', found, { warehouse: count.warehouse }, 'negative_then');
          },
          refuseClosed: async (closed_through, rows) => {
            const keys = new Set(rows.map(balanceKey));
            throw { code: 'PERIOD_CLOSED', reason: 'count', params: { closed_through, items: namesOfLines(count.lines.filter((line) => keys.has(balanceKey(line)))) } };
          },
        });
        await writeSystemQuantities(ctx, count.lines);
      }, { require: true });
      break;
    } catch (refusal) {
      if (!changed || tries === 5) throw refusal;
    }
  }
};
