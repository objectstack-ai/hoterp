import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';

/** Card 5: rules 104 to 108. A live order is one that is released, or that was released and is a draft again. */
const onOrder = { objectName: 'erp_work_order', type: 'script' as const, locations: ['record' as const], requiredPermissions: ['erp_keep_work_orders'], refreshAfter: true };

export const LoadBill = defineAction({
  ...onOrder,
  name: 'erp_load_bill',
  // Not *Load Bill*: a bill alone is what a supplier sends.
  label: 'Load Bill of Materials',
  icon: 'list-restart',
  order: 5,
  visible: P`record.status == 'draft' && record.first_released_at == null && record.bill != null`,
  confirmText: 'Replace the materials and operations of {{ record.order_number }} by those of its bill of materials?',
  successMessage: 'The materials and operations are those of the bill of materials.',
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const ReleaseWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_release_work_order',
  // Not *Release*: on a sales order that gives a reservation back.
  label: 'Release Order',
  icon: 'play',
  variant: 'primary',
  order: 1,
  visible: P`record.status == 'draft'`,
  confirmText: 'Release {{ record.order_number }}? Materials can then be issued and pieces reported. To change it afterwards, reopen it.',
  successMessage: '{{ record.order_number }} is released.',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Releases a draft work order: from then on materials can be issued and production reported for it. Answers which materials are short, which does not stop it. To change a released order, reopen it and release it again.',
  },
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const ReopenWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_reopen_work_order',
  label: 'Reopen',
  icon: 'rotate-ccw',
  order: 6,
  visible: P`record.status in ['released', 'finished']`,
  confirmText: 'Reopen {{ record.order_number }}? Until it is released again, nothing can be issued or reported for it.',
  successMessage: '{{ record.order_number }} can be changed. Release it afterwards.',
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const FinishWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_finish_work_order',
  label: 'Finish',
  icon: 'flag',
  order: 4,
  visible: P`record.status == 'released' || (record.status == 'draft' && record.first_released_at != null)`,
  description: 'What is still open on {{ record.order_number }} will not be made.',
  submitText: 'Finish',
  params: [
    {
      name: 'finish_anyway',
      label: 'Finish Anyway',
      type: 'boolean',
      defaultValue: false,
      helpText: 'Also when materials are still owed, or when none of a material was issued.',
    },
  ],
  successMessage: '{{ record.order_number }} is finished.',
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Finishes a released work order: what is open is not made any more. It is refused while a material is owed or none of a material was issued, unless finish_anyway is set. Set that only when the user says it is right.',
  },
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const CancelWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_cancel_work_order',
  label: 'Cancel Order',
  icon: 'ban',
  order: 9,
  visible: P`record.status in ['draft', 'released']`,
  confirmText: 'Cancel {{ record.order_number }}? That is for good.',
  successMessage: '{{ record.order_number }} is cancelled.',
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const CopyWorkOrder = defineAction({
  ...onOrder,
  name: 'erp_copy_work_order',
  label: 'Copy',
  icon: 'copy',
  order: 10,
  description: 'Makes a new draft with the same product, quantity, materials and operations, without dates.',
  successMessage: '{{ result.order_number }} is a new draft with the same materials and operations.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_work_order/record/${result.id}' },
  ...notBuiltYet(['erp_keep_work_orders']),
});

export const ChangeWorkOrderDates = defineAction({
  ...onOrder,
  name: 'erp_change_work_order_dates',
  label: 'Change Dates',
  icon: 'calendar',
  order: 7,
  visible: P`record.status == 'released'`,
  description: 'Sets the dates and the note of {{ record.order_number }} without reopening it.',
  submitText: 'Save',
  params: [
    { field: 'start_on', defaultFromRow: true },
    { field: 'due_on', defaultFromRow: true },
    { field: 'note', defaultFromRow: true },
  ],
  successMessage: 'The dates of {{ record.order_number }} are changed.',
  ...notBuiltYet(['erp_keep_work_orders']),
});
