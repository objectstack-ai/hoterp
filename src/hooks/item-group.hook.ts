import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * A group does not belong to itself, directly or through the groups it belongs to: whatever follows the tree would never end.
 *
 * PLATFORM-CANDIDATE: a `tree` field accepts such a loop on ObjectStack 19.0.0 (objectstack-ai/objectstack#43730). This hook goes when the
 * platform refuses it.
 */
export const KeepItemGroupTree = defineHook({
  name: 'erp_item_group_tree',
  label: 'A group does not belong to itself',
  object: 'erp_item_group',
  events: ['beforeInsert', 'beforeUpdate'],
  condition: P`record.parent_group != null && (previous == null || record.parent_group != previous.parent_group)`,
  refusals: refusals('GROUP_INSIDE_ITSELF'),
  body: {
    language: 'js',
    source: `
      const { id, name: group, parent_group } = { ...ctx.previous, ...ctx.input };
      if (!id) return; // nothing can belong to a group that is not there yet
      const seen = new Set();
      let parent;
      for (let above = parent_group; above && !seen.has(above); ) {
        if (above === id) throw { code: 'GROUP_INSIDE_ITSELF', ...(parent ? { reason: 'through' } : {}), params: { group, parent: parent || group } };
        seen.add(above);
        const found = await ctx.api.object('erp_item_group').findOne({ where: { id: above } });
        parent = parent || found?.name;
        above = found?.parent_group;
      }
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
