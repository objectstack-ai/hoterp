import type { HookContext } from '@objectstack/spec/data';

/**
 * A group does not belong to itself, directly or through the groups it belongs to: whatever follows the tree would never end.
 *
 * PLATFORM-CANDIDATE: a `tree` field accepts such a loop (objectstack-ai/objectstack#43730). This hook goes when the
 * platform refuses it.
 */
export const groupSaved = async (ctx: HookContext<'erp_item_group', 'beforeInsert' | 'beforeUpdate'>) => {
  const { id, name: group, parent_group } = { ...ctx.previous, ...ctx.input };
  if (!id) return; // nothing can belong to a group that is not there yet
  const seen = new Set<string>();
  let parent: string | undefined;
  for (let above = parent_group; above && !seen.has(above); ) {
    if (above === id) throw { code: 'GROUP_INSIDE_ITSELF', ...(parent ? { reason: 'through' } : {}), params: { group: group!, parent: parent || group! } };
    seen.add(above);
    const found = await ctx.api.object('erp_item_group').findOne({ where: { id: above } });
    parent = parent || found?.name;
    above = found?.parent_group;
  }
};
