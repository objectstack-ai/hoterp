import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postCount } from '../logic/stock/post-count.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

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
  handler: postCount,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
