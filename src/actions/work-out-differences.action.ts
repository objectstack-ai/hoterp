import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { COUNTING } from '../posting/counting.js';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 20: writes what the system held on every counted line of a draft count, as Post would, and posts nothing.
 *
 * It keeps the order of writes: the status, still a draft, then the balances as they are, and only then the ledger. So a posting beside it
 * is in both or in neither. Where Post would refuse lines, by rule 13, 22 or 23, the numbers are written all the same and the answer names
 * the lines. Anything else that Post refuses is refused here too.
 *
 * Goods the system does not know have no balance to hold, and get none here. Should their first receipt come between the two readings,
 * the numbers would not fit together, and all of it starts again.
 */
const WORK_OUT = `
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
let arrived;
const workOut = () => ctx.api.transaction(async () => {
  if ((await Count.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } })) !== 1) {
    const count = await Count.findOne({ where: { id } });
    throw count ? { code: 'ALREADY_POSTED', params: { document: count.count_number } } : { code: 'DOCUMENT_NOT_FOUND' };
  }
  const { today, lines } = await readCount();
  const changes = changesOf(lines.map(({ item, warehouse, batch, unit }) => ({ item, warehouse, batch, unit, date: today, quantity: 0 })));
  const { written } = await writeBalances(changes, today);
  const balances = new Map(written.map((balance) => [balanceKey(balance), { ...balance, on_hand: fromWhole(balance.before) }]));
  const refused = await compareWithSystem(lines, balances);
  const unknown = new Map([...changes].filter(([key]) => !balances.has(key)));
  arrived = unknown.size ? [...(await balancesOf(unknown)).keys()].find((key) => unknown.has(key)) : undefined;
  if (arrived) throw await stockBusy(unknown.get(arrived));
  const corrected = lines.map((line) => {
    const change = line.counted - line.system;
    return { ...line, change, after: whole(balances.get(balanceKey(line))?.on_hand ?? 0) + change };
  });
  const closed_through = await closedThrough();
  refused.push(...corrected.filter(({ change, date }) => change !== 0 && closed_through && date <= closed_through));
  // More is missing than there was: now, or at the end of any day since.
  refused.push(...(await daysBelowZero(corrected)));
  const again = new Set(refused.map((line) => line.id));

  await writeSystemQuantities(lines);
  if (again.size) return { outcome: 'count_again', count_again: namesOfLines(lines.filter((line) => again.has(line.id))) };
}, { require: true });
for (let tries = 1; ; tries++) {
  arrived = undefined;
  try {
    return await workOut();
  } catch (refusal) {
    if (!arrived || tries === 5) throw refusal;
  }
}
`;

export const WorkOutDifferences = defineAction({
  name: 'erp_work_out_differences',
  label: 'Work Out Differences',
  objectName: 'erp_stock_count',
  icon: 'calculator',
  type: 'script',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_post_count'],
  visible: P`record.status == 'draft'`,
  description: 'Shows on every counted line what the system held and by how much the count differs. Nothing is posted.',
  successMessage: 'The differences are worked out. Nothing is posted yet.',
  outcomeMessages: {
    count_again:
      'The differences are worked out, but Post would refuse the count until these are counted again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    description:
      'Works out, on a draft stock count, what the system held when each line was counted and by how much the count differs. Posts nothing. When it answers `count_again`, Post would refuse the count until the goods it names are counted again.',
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
    'WAREHOUSE_INACTIVE',
    'TIME_ZONE_NOT_IN_SETTINGS',
    'DATE_IN_FUTURE',
    'NOTHING_COUNTED',
    // Of these it throws STOCK_BUSY only, but the platform asks for every code in the source.
    ...POSTING_REFUSALS,
  ),
  body: postingBody(COUNTING + WORK_OUT),
});
