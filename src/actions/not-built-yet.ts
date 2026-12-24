import { refusals } from '../posting/refusals.js';
import { TICKED } from './ticked.js';

/** When what the button is pressed on is not the caller's to see. */
const HIDDEN = { 'one record': '!ctx.record || ctx.recordLoadDenied', 'ticked lines': '!ticked.length', 'no record': 'false' };

/**
 * Body and refusals of an action that a later card of stage 2A or 4A writes. It checks what every action here checks first, so that the rights
 * table holds from the start, and then answers "This is not built yet."
 *
 * An action body has the system's rights. So it checks for the caller that they may see the record, which the platform read as the
 * caller for `ctx.record`, or the ticked lines, which it refuses by itself when one is not theirs to read; and that they hold the capability.
 * ⛔ The file goes when the last card has landed.
 */
export const notBuiltYet = (capabilities: string[], record: keyof typeof HIDDEN = 'one record') => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET'),
  body: {
    language: 'js' as const,
    source: `${record === 'ticked lines' ? TICKED : ''}
      if (!ctx.user || ${HIDDEN[record]}) throw { code: 'DOCUMENT_NOT_FOUND' };
      if (!(ctx.user.systemPermissions ?? []).some((capability) => ${JSON.stringify(capabilities)}.includes(capability))) throw { code: 'NOT_ALLOWED' };
      throw { code: 'NOT_BUILT_YET' };
    `,
    timeoutMs: 30_000,
  },
});
