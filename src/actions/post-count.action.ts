import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { COUNTING } from '../posting/counting.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

/**
 * Posts one count: rules 19 to 23, and rule 217 of docs/stages/06-quality/design.md. Like a movement, whatever it refuses, it refuses by what it reads after the status has changed.
 *
 * What the system held at the counting time is what is on hand less what was posted since. Both are read before the balances are written,
 * to know the differences, and again after, when nobody can change them any more. Should a posting have come between the two readings of
 * the first time, the second finds another quantity, and all of it starts again.
 */
const POST = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
const countAgain = ({ warehouse }, lines, reason = 'since') => {
  throw { code: 'COUNT_AGAIN', reason, params: { warehouse, items: namesOfLines(lines) } };
};
/** Rule 217 of docs/stages/06-quality/design.md: the count would leave less than waits for inspection and is held there. */
const refuseBelowHeld = async (shortages) => {
  const names = await namesOf(shortages);
  const found = [];
  for (const [i, { asked, on_hand, waiting, held, ...goods }] of shortages.entries()) {
    const { item, batch, decimals } = names[i];
    const inWords = (quantity) => inDecimals(whole(quantity), decimals);
    const reason = (waiting && held ? 'waiting_and_held' : waiting ? 'waiting' : 'held') + (batch ? '_batch' : '');
    // Only the first five are named, so whose goods they are is looked up for no more.
    const { inspections, holds } = i < 5 ? await blockersOf(goods) : {};
    const left = inDecimals(whole(on_hand) - whole(asked), decimals);
    found.push({ reason, params: { item, ...(batch ? { batch } : {}), left, waiting: inWords(waiting), held: inWords(held), inspections, holds } });
  }
  refuseAll('COUNT_BELOW_HELD', found, {}, null);
};
const compare = async (count, balances) => {
  const again = await compareWithSystem(count.lines, balances);
  if (again.length) countAgain(count, again);
};
/** The count with the rows it would write. Lines without a difference are among them: see posting.ts. */
const prepare = async () => {
  const count = await readCount();
  await compare(count, await balancesOf(new Map(count.lines.map((line) => [balanceKey(line), line]))));
  const rows = count.lines.map(({ item, warehouse, batch, unit, counted, system, date, moment, id: line, number: line_number }) => ({
    item, warehouse, batch, unit, date, quantity: fromWhole(counted - system), reason: 'count', counted_at: new Date(moment).toISOString(),
    source: { object: 'erp_stock_count', record: id, line, line_number, document_number: count.document },
  }));
  return { ...count, rows };
};

// Goods the system did not know may need a balance row. A count that is refused gets none, or its item could not be deleted any more.
if (ctx.record.status === 'draft') {
  const draft = await prepare().catch((refusal) => { if (refusal && refusal.code) return null; throw refusal; });
  if (draft) await createMissingBalances(draft.rows);
}
for (let tries = 1; ; tries++) {
  let changed;
  try {
    await ctx.api.transaction(async () => {
      if ((await Count.update({ status: 'posted' }, { multi: true, where: { id, status: 'draft' } })) !== 1) {
        const count = await Count.findOne({ where: { id } });
        throw count ? { code: 'ALREADY_POSTED', params: { document: count.count_number } } : { code: 'DOCUMENT_NOT_FOUND' };
      }
      const count = await prepare();
      const linesOf = (rows) => {
        const keys = new Set(rows.map(balanceKey));
        return count.lines.filter((line) => keys.has(balanceKey(line)));
      };
      await postRows({
        today: count.today,
        date: null, // every line has the day it was counted
        rows: count.rows,
        check: async (balances) => {
          const before = count.lines.map((line) => line.system);
          await compare(count, new Map(balances.map((balance) => [balanceKey(balance), { ...balance, on_hand: balance.before }])));
          changed = count.lines.find((line, i) => line.system !== before[i]);
          if (changed) throw { code: 'STOCK_BUSY', params: { item: changed.name, warehouse: count.warehouse } };
        },
        refuseShortages: async (shortages) => {
          if (!shortages[0].day) {
            const negative = shortages.filter(({ asked, on_hand }) => whole(on_hand) < whole(asked));
            if (negative.length) countAgain(count, linesOf(negative), 'negative');
            await refuseBelowHeld(shortages);
          }
          const days = new Map(shortages.map((row) => [balanceKey(row), row.day.date]));
          const found = linesOf(shortages).map((line) => ({ reason: 'then', params: { item: line.name, date: days.get(balanceKey(line)) } }));
          refuseAll('COUNT_AGAIN', found, { warehouse: count.warehouse }, 'negative_then');
        },
        refuseClosed: async (closed_through, rows) => {
          throw { code: 'PERIOD_CLOSED', reason: 'count', params: { closed_through, items: namesOfLines(linesOf(rows)) } };
        },
      });
      await writeSystemQuantities(count.lines);
    }, { require: true });
    break;
  } catch (refusal) {
    if (!changed || tries === 5) throw refusal;
  }
}
`;

export const PostCount = defineAction({
  name: 'erp_post_count',
  label: 'Post',
  objectName: 'erp_stock_count',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_count'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.count_number }}? It corrects what is on hand by the differences and can no longer be changed.',
  successMessage: '{{ record.count_number }} is posted.',
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft stock count: corrects what is on hand by the difference between what was counted and what the system held at the time of counting. A posted count can be neither edited nor reversed.',
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND',
    'ALREADY_POSTED',
    'NO_LINES',
    'TOO_MANY_LINES',
    'TOO_MANY_DECIMALS',
    'BATCH_MISSING',
    'BATCH_NOT_USED',
    'BATCH_OF_ANOTHER_ITEM',
    'NOTHING_COUNTED',
    'COUNT_AGAIN',
    'COUNT_BELOW_HELD',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(COUNTING + POST),
});
