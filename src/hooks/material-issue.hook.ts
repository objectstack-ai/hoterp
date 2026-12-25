import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { SENT_ISSUE_REFUSALS } from '../outside/sending.js';
import { MATERIAL_ISSUE, MOVED_LINE_WRITTEN_BY_HAND, draftOnly, lineOfDraft } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { issueAsSaved, issueLineAsSaved } from '../production/issues-as-saved.js';

/** Rule 8 for an issue or a return and its lines. ⛔ Card 6 writes in the shared texts and not here. A new refusal is the one thing to add to this file. */
export const KeepIssueWithDraft = defineHook({
  name: 'erp_material_issue_of_draft',
  label: 'An issue or a return changes only while it is a draft',
  object: 'erp_material_issue',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous != null || record.posted_at == null`, // not one of the demo company that was posted long ago
  refusals: refusals('JUST_POSTED', 'WORK_ORDER_NOT_RELEASED', ...SENT_ISSUE_REFUSALS),
  runAs: 'system', // the status is read-only for a person
  body: { language: 'js', source: draftOnly(MATERIAL_ISSUE) + issueAsSaved, capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});

export const KeepIssueLineWithDraft = defineHook({
  name: 'erp_material_issue_line_of_draft',
  label: 'A line changes only while its issue or return is a draft',
  object: 'erp_material_issue_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: MOVED_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'SERVICE_NOT_IN_STOCK',
    'MATERIAL_NOT_OF_ORDER', 'NOT_THE_MATERIALS_ITEM',
  ),
  runAs: 'system',
  body: {
    language: 'js',
    source: lineOfDraft(MATERIAL_ISSUE) + issueLineAsSaved,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same issue, for which this one waits.
    timeoutMs: 30_000,
  },
});
