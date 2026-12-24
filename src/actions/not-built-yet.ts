import { refusals } from '../posting/refusals.js';
import { WRITER_ONLY } from '../posting/requests.js';
import { TICKED } from './ticked.js';

/** When what the button is pressed on is not the caller's to see. */
const HIDDEN = { 'one record': '!ctx.record || ctx.recordLoadDenied', 'ticked lines': '!ticked.length', 'no record': 'false' };

/**
 * Body and refusals of an action that a later card of stage 2 writes. It checks what every action here checks first, so that the rights
 * table holds from the start, and then answers "This is not built yet."
 *
 * An action body has the system's rights. So it checks for the caller that they may see the record, which the platform read as the
 * caller for `ctx.record`, or the ticked lines, which it refuses by itself when one is not theirs to read; and that they hold one of the capabilities, if any is
 * named. `onlyWriter` is for the button of a purchase request that is nobody's but its writer's.
 * ⛔ The file goes when the last card has landed.
 */
export const notBuiltYet = (capabilities: string[], record: keyof typeof HIDDEN = 'one record', onlyWriter = false) => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOT_BUILT_YET', ...(onlyWriter ? (['NOT_YOUR_REQUEST'] as const) : [])),
  body: {
    language: 'js' as const,
    source: `${record === 'ticked lines' ? TICKED : ''}
      if (!ctx.user || ${HIDDEN[record]}) throw { code: 'DOCUMENT_NOT_FOUND' };
${capabilities.length ? `
      if (!(ctx.user.systemPermissions ?? []).some((capability) => ${JSON.stringify(capabilities)}.includes(capability))) throw { code: 'NOT_ALLOWED' };` : ''}${onlyWriter ? `
      ${WRITER_ONLY}` : ''}
      throw { code: 'NOT_BUILT_YET' };
    `,
    timeoutMs: 30_000,
  },
});
