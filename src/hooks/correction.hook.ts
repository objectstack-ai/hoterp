import { defineHook } from '@objectstack/spec/data';
import { showCorrection } from '../logic/correct/proposing.js';

/** Rules 408 and 409 of docs/stages/07/design.md: what the window of *Correct* proposes. It asks as the reader. ⛔ As the system it would answer for a document that they may not open. */
export const ShowCorrection = defineHook({
  name: 'erp_correction_shown', label: 'What Correct proposes for a document', object: 'erp_correction', events: ['afterFind'],
  onError: 'log', handler: showCorrection, capabilities: ['api.read'], timeoutMs: 10_000,
});
