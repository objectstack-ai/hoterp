import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { issueMaterials, returnMaterials } from '../logic/production/issue-materials.js';
import { fillInIssue } from '../logic/stock/fill-in-batches.js';
import { postIssue, reverseIssue } from '../logic/production/post-issue.js';
import { SENT_REFUSALS } from '../outside/sending.js';
import { LINE_REFUSALS } from '../posting/lines.js';
import { POSTING_REFUSALS } from '../posting/posting.js';
import { refusals, type RefusalCode } from '../posting/refusals.js';
import { WORK_ORDER_REFUSALS } from '../production/work-orders.js';

/** What a button here may refuse with: these codes, and those of the functions that all of them use. */
const mayRefuse = (...codes: RefusalCode[]) => refusals(...new Set<RefusalCode>([...WORK_ORDER_REFUSALS, 'NOT_ALLOWED', 'DOCUMENT_BUSY', ...POSTING_REFUSALS, ...codes]));

export const IssueMaterials = defineAction({
  name: 'erp_issue_materials',
  label: 'Issue',
  objectName: 'erp_work_order',
  icon: 'package-open',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`record.status == 'released'`,
  description: 'Makes draft issues of the materials that are issued by hand: what is still needed, as far as it is there.',
  successMessage: 'Draft issues are made: {{ result.issues }}.',
  outcomeMessages: {
    partly: 'Draft issues are made: {{ result.issues }}. This much is not in the stock, is reserved, or is on other drafts: {{ result.missing }}.',
    partly_and_aside:
      'Draft issues are made: {{ result.issues }}. This much is missing: {{ result.missing }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}.',
    // Rule 274 of docs/stages/05/design.md. sent: 'HANGER (20 Coat)'
    sent: 'Draft issues are made: {{ result.issues }}. These go to a supplier, so use Send on the operation: {{ result.sent }}.',
    partly_and_sent:
      'Draft issues are made: {{ result.issues }}. This much is not in the stock, is reserved, or is on other drafts: {{ result.missing }}. These go to a supplier, so use Send on the operation: {{ result.sent }}.',
    partly_and_aside_and_sent:
      'Draft issues are made: {{ result.issues }}. This much is missing: {{ result.missing }}. Not usable now, because it waits for inspection, is held or is of a blocked batch: {{ result.aside }}. These go to a supplier, so use Send on the operation: {{ result.sent }}.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes draft issues for a released work order, one for each warehouse: of each material that is issued by hand what is still needed, as far as it is in stock. Nothing leaves stock until the issue is posted.',
  },
  refusals: mayRefuse('NOTHING_TO_ISSUE'),
  handler: issueMaterials,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReturnMaterials = defineAction({
  name: 'erp_return_materials',
  label: 'Return',
  objectName: 'erp_work_order',
  icon: 'corner-down-left',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`record.status == 'released'`,
  description: 'Makes draft returns of everything that was issued and has not been brought back. What came from held goods has a line of its own, and is held again. Lower or delete what stays.',
  successMessage: 'Draft returns are made: {{ result.issues }}. Lower or delete what was used.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  refusals: mayRefuse('NOTHING_TO_BRING_BACK'),
  handler: returnMaterials,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

/** Rule 17 on a draft issue. */
export const FillInIssueBatches = defineAction({
  name: 'erp_fill_in_issue_batches',
  label: 'Fill in Batches',
  objectName: 'erp_material_issue',
  icon: 'layers',
  type: 'script',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_issues'],
  visible: P`record.status == 'draft' && record.kind == 'issue'`,
  description: 'Splits each line without a batch over the batches on hand, the one that expires first coming first.',
  successMessage: 'Batches are filled in.',
  outcomeMessages: {
    partly: 'Not every line has a batch. Lines still without one: {{ result.left }}.',
    nothing: 'No line needs a batch.',
  },
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'ALREADY_POSTED', 'NOTHING_TO_FILL', 'TOO_MANY_LINES'),
  handler: fillInIssue,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const PostMaterialIssue = defineAction({
  name: 'erp_post_material_issue',
  label: 'Post',
  objectName: 'erp_material_issue',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record'],
  requiredPermissions: ['erp_post_issues'],
  visible: P`record.status == 'draft'`,
  confirmText: 'Post {{ record.issue_number }}? It can no longer be changed then, only reversed.',
  successMessage: '{{ record.issue_number }} is posted.',
  outcomeMessages: {
    count_again: '{{ record.issue_number }} is posted. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft issue or return of materials: changes what is on hand, writes the stock ledger, and changes what the work order has used and still needs. It cannot be edited afterwards, only reversed.',
  },
  refusals: mayRefuse(
    ...LINE_REFUSALS, ...SENT_REFUSALS, 'ALREADY_POSTED', 'SERVICE_NOT_IN_STOCK', 'MATERIAL_NOT_OF_ORDER', 'NOT_THE_MATERIALS_ITEM', 'TOO_MANY_MATERIALS', 'LESS_USED_THAN_ZERO', 'CAME_BACK_TOO_EARLY',
    'HELD_LINE_STAYS', 'HELD_GOODS_GONE', 'OUT_FROM_HOLD',
  ),
  handler: postIssue,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const ReverseMaterialIssue = defineAction({
  name: 'erp_reverse_material_issue',
  label: 'Reverse',
  objectName: 'erp_material_issue',
  icon: 'undo-2',
  type: 'script',
  order: 9,
  locations: ['record'],
  requiredPermissions: ['erp_reverse_movement'],
  visible: P`record.status == 'posted'`,
  description: 'For an issue or a return that should never have been posted. Materials that really came back are a return.',
  submitText: 'Reverse',
  params: [{ name: 'issue_date', label: 'Date', type: 'date', helpText: 'Leave empty for today. Not earlier than the document and not later than today.' }],
  successMessage: '{{ record.issue_number }} is reversed by {{ result.issue_number }}.',
  outcomeMessages: {
    count_again:
      '{{ record.issue_number }} is reversed by {{ result.issue_number }}. It may already have been part of a count, so count these again: {{ result.count_again }}.',
  },
  refreshAfter: true,
  refusals: mayRefuse('NOT_POSTED', 'ALREADY_REVERSED', 'IS_A_REVERSAL', 'REVERSED_TOO_EARLY', 'LESS_USED_THAN_ZERO', 'CAME_BACK_TOO_EARLY', 'HELD_GOODS_GONE', 'OUT_FROM_HOLD', ...SENT_REFUSALS),
  handler: reverseIssue,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
