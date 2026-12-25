import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

// Rule 215. The two buttons are the quality manager's alone, and so is the capability to decide on held goods.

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
  successMessage: 'Batch {{ record.batch_number }} is blocked.',
  refreshAfter: true,
  ...notBuiltYet(['erp_decide_on_held_goods']),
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
  ...notBuiltYet(['erp_decide_on_held_goods']),
});
