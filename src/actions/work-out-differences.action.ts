import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { workOutDifferences } from '../logic/stock/work-out-differences.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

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
    below_held:
      'The differences are worked out, but Post would refuse the count, because it leaves less than waits for inspection or is held: {{ result.below_held }}. Finish these inspections with the missing goods rejected, and scrap them from the held goods. Then count again.',
    count_again_and_below_held:
      'The differences are worked out, but Post would refuse the count until these are counted again: {{ result.count_again }}. It also leaves less than waits for inspection or is held: {{ result.below_held }}. Finish these inspections with the missing goods rejected, and scrap them from the held goods. Then count again.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    description:
      'Works out, on a draft stock count, what the system held when each line was counted and by how much the count differs. Posts nothing. When it answers `count_again`, Post would refuse the count until the goods it names are counted again. When it answers `below_held`, more is missing than can be: the inspections and holds in brackets have to be settled first.',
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
    // Of these it throws STOCK_BUSY only, but the platform asks for every code in the source.
    ...POSTING_REFUSALS,
  ),
  handler: workOutDifferences,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
