import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';
import { QUALITY_LOCKS } from '../quality/locks.js';
import { rowFilledIn, rowOf } from '../quality/rows.js';

/**
 * Rule 206. The rows are the program's: Start makes them, and no permission set lets a person add or delete one. ⛔ Card 3 writes in `rowFilledIn` and not here; a new
 * refusal is the one thing to add to this file.
 */
export const FillInInspectionCheck = defineHook({
  name: 'erp_inspection_check_filled_in',
  label: 'A check is filled in while its inspection is in progress',
  object: 'erp_inspection_check',
  events: ['beforeUpdate'],
  refusals: refusals('LINE_STAYS', 'CHECK_NOT_OPEN', 'RESULT_NOT_POSSIBLE', 'DEVICE_NOT_USABLE', 'DOCUMENT_BUSY'),
  runAs: 'system', // the status of the inspection and the result are read-only for a person
  body: { language: 'js', source: QUALITY_LOCKS + rowOf + rowFilledIn, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});
