import { defineHook } from '@objectstack/spec/data';
import { requestLineSaved } from '../logic/requests/requests-as-saved.js';
import { orderLineWrittenByHand } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for the lines of a request, their numbers and the base unit they are kept in, which a line without an item does not have. The base quantity is
 * not written here: Submit computes it (rule 46).
 */
export const KeepRequestLineWithDraft = defineHook({
  name: 'erp_purchase_request_line_of_draft',
  label: 'A line changes only while its purchase request is a draft',
  object: 'erp_purchase_request_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: orderLineWrittenByHand('base_quantity', 'ordered_quantity', 'open_quantity'),
  refusals: refusals('REQUEST_JUST_CHANGED', 'WAITS_FOR_APPROVAL', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM'),
  runAs: 'system', // the status of the request is read-only for a person
  handler: requestLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
