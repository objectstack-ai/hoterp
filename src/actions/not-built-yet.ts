import { refusals } from '../posting/refusals.js';

/**
 * Body and refusals of an action that a later card of stage 2A or 6E-1 writes. It checks what every action here checks first, so that the rights
 * table holds from the start, and then answers "This is not built yet."
 *
 * An action body has the system's rights. So it checks for the caller that they may see the record, which the platform read as the
 * caller for `ctx.record`, or the ticked lines, which it refuses by itself when one is not theirs to read; and that they hold the capability. An action without a capability is for
 * everyone who may see the record.
 * ⛔ The file goes when the last card has landed.
 */
export const notBuiltYet = (capabilities: string[], record: 'one record' | 'ticked lines' = 'one record') => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET'),
  body: {
    language: 'js' as const,
    source: `
      if (!ctx.user${record === 'one record' ? ' || !ctx.record || ctx.recordLoadDenied' : ' || !(input._selectedIds ?? []).length'}) throw { code: 'DOCUMENT_NOT_FOUND' };
      const needed = ${JSON.stringify(capabilities)};
      if (needed.length && !(ctx.user.systemPermissions ?? []).some((capability) => needed.includes(capability))) throw { code: 'NOT_ALLOWED' };
      throw { code: 'NOT_BUILT_YET' };
    `,
    timeoutMs: 30_000,
  },
});
