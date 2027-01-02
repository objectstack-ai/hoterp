import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { movementSaved } from '../logic/stock/movement-as-saved.js';
import { refusals } from '../posting/refusals.js';

/** What each type of movement has no use for. This hook empties it, and Post what two people left on a movement at once. */
export const UNUSED_FIELDS = {
  receipt: ['from_warehouse'],
  issue: ['to_warehouse'],
  transfer: ['reason', 'supplier', 'customer', 'party_document_number'],
};

/**
 * Rule 8 for the movement itself: a reason, date or warehouse changed while someone posts is either posted or refused (EX-01-50),
 * and a movement deleted while someone posts is either posted or gone.
 *
 * How it was measured, and the body that held: docs/stages/01/trials.md.
 *
 * It writes to the movement on condition that it is still a draft. That write waits for a posting under way, and because it is in one
 * transaction with the change, posting waits for the change. The write of an action passes: an action does this by itself.
 *
 * It also empties what the type of the movement has no use for, and what the form therefore no longer shows: a transfer that began as
 * a sale would keep the reason and the customer. And a receipt whose lines have a cost stays a receipt.
 *
 * ⛔ The machine of a movement that names a job is `machineOfMovement`, in src/logic/maintenance/parts.ts.
 */
export const KeepMovementWithDraft = defineHook({
  name: 'erp_movement_of_draft',
  label: 'A movement changes only while it is a draft',
  object: 'erp_stock_movement',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || record.corrected_by == previous.corrected_by`,
  refusals: refusals('JUST_POSTED', 'WAITS_FOR_APPROVAL', 'COST_NOT_ON_RECEIPT', 'HELD_LINE_STAYS'),
  runAs: 'system', // the status is read-only for a person
  handler: movementSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});
