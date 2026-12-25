import type { ActionContext } from '@objectstack/spec/ui';

/** What the platform hands over for ticked rows. It is no parameter that anybody declares. */
export interface Ticked {
  _selectedIds?: string[];
}
type Pressed = { recordId?: string; record?: unknown; recordLoadDenied?: true; input: Ticked } & Pick<ActionContext, 'user'>;

/**
 * The ids an action works on that is for ticked rows and for one row by itself, sorted. The definition spreads `TICKED_ROWS` of src/actions/ticked.ts, which says why there are both.
 * The platform has read every one of them as the caller. Checked here is that they hold the capability.
 */
export const tickedBy = (ctx: Pressed, capability: string) => {
  const { _selectedIds: ticked } = ctx.input;
  const ids = ticked?.length ? ticked : ctx.recordId && ctx.record && !ctx.recordLoadDenied ? [ctx.recordId] : [];
  if (!ctx.user || !ids.length) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!(ctx.user.systemPermissions ?? []).includes(capability)) throw { code: 'NOT_ALLOWED' };
  return [...new Set(ids)].sort();
};
