import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the movement itself: a reason, date or warehouse changed while someone posts is either posted or refused (EX-01-50),
 * and a movement deleted while someone posts is either posted or gone.
 *
 * How it was measured, and the body that held: docs/stages/01/trials.md.
 *
 * Not built yet: it lets every change through.
 */
export const KeepMovementWithDraft = defineHook({
  name: 'erp_movement_of_draft',
  label: 'A movement changes only while it is a draft',
  object: 'erp_stock_movement',
  events: ['beforeUpdate', 'beforeDelete'],
  refusals: refusals('JUST_POSTED'),
  body: { language: 'js', source: 'return;', capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});
