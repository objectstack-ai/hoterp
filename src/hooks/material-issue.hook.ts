import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { issueLineSaved, issueSaved } from '../logic/production/issues-as-saved.js';
import { SENT_ISSUE_REFUSALS } from '../outside/sending.js';
import { MOVED_LINE_WRITTEN_BY_HAND } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for an issue or a return and its lines. ⛔ Card 6 writes in the shared texts and not here. A new refusal is the one thing to add to this file. */
export const KeepIssueWithDraft = defineHook({
  name: 'erp_material_issue_of_draft',
  label: 'An issue or a return changes only while it is a draft',
  object: 'erp_material_issue',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? record.posted_at == null : record.corrected_by == previous.corrected_by`, // not one of the demo company that was posted long ago
  refusals: refusals('JUST_POSTED', 'WORK_ORDER_NOT_RELEASED', 'HELD_LINE_STAYS', ...SENT_ISSUE_REFUSALS),
  runAs: 'system', // the status is read-only for a person
  handler: issueSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});

export const KeepIssueLineWithDraft = defineHook({
  name: 'erp_material_issue_line_of_draft',
  label: 'A line changes only while its issue or return is a draft',
  object: 'erp_material_issue_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'SERVICE_NOT_IN_STOCK',
    'MATERIAL_NOT_OF_ORDER', 'NOT_THE_MATERIALS_ITEM', 'HELD_LINE_STAYS', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE',
  ),
  runAs: 'system',
  handler: issueLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
