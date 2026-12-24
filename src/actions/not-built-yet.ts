import { refusals } from '../posting/refusals.js';
import { TICKED } from './ticked.js';

/** When what the button is pressed on is not the caller's to see. */
const HIDDEN = { 'one record': '!ctx.record || ctx.recordLoadDenied', 'ticked lines': '!ticked.length', 'no record': 'false' };

/**
 * Body and refusals of an action that a later card of stage 2A or 6E-1 writes. It checks what every action here checks first, so that the rights
 * table holds from the start, and then answers "This is not built yet."
 *
 * An action body has the system's rights. So it checks for the caller that they may see the record, which the platform read as the
 * caller for `ctx.record`, or the ticked lines, which it refuses by itself when one is not theirs to read; and that they hold the capability. An action without a capability is for
 * everyone who may see the record.
 * ⛔ The file goes when the last card has landed.
 */
export const notBuiltYet = (capabilities: string[], record: keyof typeof HIDDEN = 'one record') => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET'),
  body: {
    language: 'js' as const,
    source: `${record === 'ticked lines' ? TICKED : ''}
      if (!ctx.user || ${HIDDEN[record]}) throw { code: 'DOCUMENT_NOT_FOUND' };
      const needed = ${JSON.stringify(capabilities)};
      if (needed.length && !(ctx.user.systemPermissions ?? []).some((capability) => needed.includes(capability))) throw { code: 'NOT_ALLOWED' };
      throw { code: 'NOT_BUILT_YET' };
    `,
    timeoutMs: 30_000,
  },
});
