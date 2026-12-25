import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { blockBatch, unblockBatch } from '../logic/stock/blocked-batches.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals } from '../posting/refusals.js';

export const BlockBatch = defineAction({
  name: 'erp_block_batch',
  label: 'Block Batch',
  objectName: 'erp_batch',
  icon: 'ban',
  type: 'script',
  variant: 'danger',
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`!has(record.blocked_since) || record.blocked_since == null`,
  description: 'Nobody can use anything of it in any warehouse, also what comes in later. It can still be scrapped, or returned to the supplier.',
  submitText: 'Block',
  params: [{ name: 'why', label: 'Why', type: 'textarea', required: true, helpText: 'Whoever is refused goods of this batch reads it.' }],
  successMessage: 'Batch {{ record.batch_number }} is blocked. On hand: {{ result.on_hand }}. Where Did It Go shows what has already been used or sold.',
  outcomeMessages: { nothing_on_hand: 'Batch {{ record.batch_number }} is blocked. Nothing of it is on hand. Where Did It Go shows what has already been used or sold.' },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'BLOCKING_NEEDS_REASON', 'BATCH_ALREADY_BLOCKED', ...POSTING_REFUSALS),
  handler: blockBatch,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const UnblockBatch = defineAction({
  name: 'erp_unblock_batch',
  label: 'Unblock Batch',
  objectName: 'erp_batch',
  icon: 'circle-check',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_decide_on_held_goods'],
  visible: P`has(record.blocked_since) && record.blocked_since != null`,
  confirmText: 'Unblock {{ record.batch_number }}? What of it waits for inspection or is held stays so.',
  successMessage: 'Batch {{ record.batch_number }} can be used again.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'BATCH_NOT_BLOCKED', ...POSTING_REFUSALS),
  handler: unblockBatch,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
