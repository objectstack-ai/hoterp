import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { POSTING_REFUSALS, postingBody } from '../posting/posting.js';
import { NOT_BUILT_YET, refusals } from '../posting/refusals.js';

export const PostMovement = defineAction({
  name: 'erp_post_movement',
  label: 'Post',
  objectName: 'erp_stock_movement',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_movement'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.movement_number }}? A posted movement can no longer be changed, only reversed.',
  successMessage: '{{ record.movement_number }} is posted.',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft stock movement (receipt, issue or transfer): changes what is on hand and writes the stock ledger. A posted movement cannot be edited, only reversed.',
  },
  refusals: refusals(
    'NOT_BUILT_YET',
    'DOCUMENT_NOT_FOUND',
    'REASON_NOT_ALLOWED',
    'QUANTITY_NOT_ABOVE_ZERO',
    'UNIT_NOT_OF_ITEM',
    'TOO_MANY_DECIMALS',
    'NOT_WHOLE',
    'ROUNDS_TO_ZERO',
    'ALREADY_POSTED',
    'SAME_WAREHOUSE',
    'NO_LINES',
    'TOO_MANY_LINES',
    'ITEM_INACTIVE',
    'WAREHOUSE_INACTIVE',
    'DATE_IN_FUTURE',
    'BATCH_MISSING',
    'BATCH_NOT_USED',
    'BATCH_OF_ANOTHER_ITEM',
    'BATCH_EXPIRED',
    ...POSTING_REFUSALS,
  ),
  body: postingBody(NOT_BUILT_YET),
});
