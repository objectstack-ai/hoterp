import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { groupSaved } from '../logic/items/groups.js';
import { refusals } from '../posting/refusals.js';

/**
 * A group does not belong to itself, directly or through the groups it belongs to: whatever follows the tree would never end.
 *
 * PLATFORM-CANDIDATE: a `tree` field accepts such a loop (objectstack-ai/objectstack#43730). This hook goes when the
 * platform refuses it.
 */
export const KeepItemGroupTree = defineHook({
  name: 'erp_item_group_tree',
  label: 'A group does not belong to itself',
  object: 'erp_item_group',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`record.parent_group != null && (previous == null || record.parent_group != previous.parent_group)`,
  refusals: refusals('GROUP_INSIDE_ITSELF'),
  handler: groupSaved,
  capabilities: ['api.read'],
  timeoutMs: 5_000,
});
