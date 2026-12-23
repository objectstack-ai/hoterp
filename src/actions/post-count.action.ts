import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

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
  refusals: refusals(
    'NOT_BUILT_YET',
    'DOCUMENT_NOT_FOUND',
    'ALREADY_POSTED',
    'NO_LINES',
    'TOO_MANY_LINES',
    'TOO_MANY_DECIMALS',
    'BATCH_MISSING',
    'BATCH_NOT_USED',
    'BATCH_OF_ANOTHER_ITEM',
    'WAREHOUSE_INACTIVE',
    'DATE_IN_FUTURE',
    'NOTHING_COUNTED',
    'COUNT_AGAIN',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(NOT_BUILT_YET),
});
