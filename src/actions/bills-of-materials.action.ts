import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 4: rules 101 to 103. The list of bills activates several at once, one after the other (`bulkActionDefs` in src/views/bill-of-materials.view.ts). */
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
  ...notBuiltYet(['erp_keep_bills'], 'ticked lines'),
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
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_bill_of_materials/record/${result.id}' },
  ...notBuiltYet(['erp_keep_bills']),
});
