import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 6: rules 109 to 113, 120 and 121. */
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
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes draft issues for a released work order, one for each warehouse: of each material that is issued by hand what is still needed, as far as it is in stock. Nothing leaves stock until the issue is posted.',
  },
  ...notBuiltYet(['erp_enter_issues']),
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
  description: 'Makes a draft return of everything that was issued and has not been brought back. Lower or delete what stays.',
  successMessage: '{{ result.issue_number }} is a draft return. Lower or delete what was used.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_material_issue/record/${result.id}' },
  ...notBuiltYet(['erp_enter_issues']),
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
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_issues']),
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
  refreshAfter: true,
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Posts a draft issue or return of materials: changes what is on hand, writes the stock ledger, and changes what the work order has used and still needs. It cannot be edited afterwards, only reversed.',
  },
  ...notBuiltYet(['erp_post_issues']),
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
  refreshAfter: true,
  ...notBuiltYet(['erp_reverse_movement']),
});
