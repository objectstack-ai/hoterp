/** What the platform gives a button: whoever pressed it, and the record it was pressed on, as that person may read it. */
interface Pressed {
  user?: { systemPermissions?: string[] } | null;
  record?: unknown;
  recordLoadDenied?: boolean;
}

/**
 * What a button checks first of all, so that the rights table holds from the start: that the caller may see the record it is pressed on, and holds the capability. A button on a list has no record.
 */
export const mayPress = (ctx: Pressed, capabilities: string[], on: 'record' | 'list' = 'record') => {
  if (!ctx.user || (on === 'record' && (!ctx.record || ctx.recordLoadDenied))) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!(ctx.user.systemPermissions ?? []).some((capability) => capabilities.includes(capability))) throw { code: 'NOT_ALLOWED' };
};
/** ⛔ It goes when the last card of stage 3 has landed. */
export const notBuiltYet = (): never => {
  throw { code: 'NOT_BUILT_YET' };
};
