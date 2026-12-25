import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { activateBills, newBillVersion } from '../logic/production/bill-buttons.js';
import { refusals } from '../posting/refusals.js';

export const ActivateBill = defineAction({
  name: 'erp_activate_bill',
  label: 'Activate',
  objectName: 'erp_bill_of_materials',
  icon: 'check',
  type: 'script',
  variant: 'primary',
  order: 1,
  locations: ['record', 'record_row'],
  requiredPermissions: ['erp_keep_bills'],
  visible: P`record.status != 'active'`,
  confirmText: 'Activate this version? New work orders take it from then on, and it can no longer be changed. The version that is active now is retired.',
  successMessage: 'Activated: {{ result.bills }}.',
  refreshAfter: true,
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'BILL_ALREADY_ACTIVE', 'BILL_NOT_ACTIVATED'),
  handler: activateBills,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});

export const NewBillVersion = defineAction({
  name: 'erp_new_bill_version',
  label: 'New Version',
  objectName: 'erp_bill_of_materials',
  icon: 'copy-plus',
  type: 'script',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_keep_bills'],
  visible: P`record.status != 'draft'`,
  description: 'Makes a draft with the same materials and operations and the next version number.',
  successMessage: 'Version {{ result.version }} is a new draft with the same materials and operations.',
  outcomeMessages: {
    attachments_stay:
      'Version {{ result.version }} is a new draft with the same materials and operations. Its attachments stay with version {{ result.old_version }}; add those that still apply.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_bill_of_materials/record/${result.id}' },
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'DOCUMENT_BUSY', 'BILL_IS_DRAFT'),
  handler: newBillVersion,
  capabilities: ['api.read', 'api.write', 'api.transaction'],
  timeoutMs: 30_000,
});
