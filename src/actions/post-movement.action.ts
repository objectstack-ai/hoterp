import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { postMovement } from '../logic/stock/post-movement.js';
import { approvedLines, ASKING_REFUSALS, asked, ASKS_FIRST, shownOnPage } from '../posting/approvals.js';
import { LINE_REFUSALS } from '../posting/lines.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';
import { toInspectMessages } from '../quality/what-is-inspected.js';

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
  description: 'Post {{ record.movement_number }}? A posted movement can no longer be changed, only reversed.',
  submitText: 'Post',
  params: shownOnPage('line_count'),
  successMessage: '{{ record.movement_number }} is posted.',
  outcomeMessages: {
    ...asked('movement_number', 'Post'),
    count_again:
      '{{ record.movement_number }} is posted. What it moved may already have been part of a count, so count these again: {{ result.count_again }}.',
    ...toInspectMessages('movement_number'),
    approved: approvedLines('movement_number', 'posted'),
    approved_and_count_again: `${approvedLines('movement_number', 'posted')} What it moved may already have been part of a count, so count these again: {{ result.count_again }}.`,
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft stock movement (receipt, issue or transfer): changes what is on hand and writes the stock ledger. A posted movement cannot be edited, only reversed. When it answers `count_again`, the goods it names have to be counted again. `to_inspect` is the number of lines whose goods nobody can use before they are inspected.' + ASKS_FIRST,
  },
  refusals: refusals(
    'DOCUMENT_NOT_FOUND',
    'REASON_NOT_ALLOWED',
    'REASON_NOT_OF_TYPE',
    'NOTE_MISSING',
    'WAREHOUSE_MISSING',
    'ALREADY_POSTED',
    'SAME_WAREHOUSE',
    'DOCUMENT_BUSY',
    'CUSTOMER_ON_HOLD',
    'HELD_LINE_STAYS',
    'HELD_GOODS_GONE',
    ...ASKING_REFUSALS,
    ...LINE_REFUSALS,
    ...POSTING_REFUSALS,
  ),
  handler: postMovement,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
