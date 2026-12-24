import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Card 7: rule 36. From an order, and once for ticked lines of several orders: the view *To Receive* names that one (`bulkActionDefs`). */
export const Receive = defineAction({
  name: 'erp_receive',
  label: 'Receive',
  objectName: 'erp_purchase_order',
  icon: 'package-check',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.status == 'confirmed'`,
  description: 'Makes a draft receipt of what is still open.',
  successMessage: '{{ result.receipt_number }} is a draft with what is open.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_receipt/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes a draft receipt from a confirmed purchase order with what is still open, one for each warehouse. Nothing comes into stock until the receipt is posted.',
  },
  ...notBuiltYet(['erp_enter_receipts']),
});

export const ReceiveLines = defineAction({
  name: 'erp_receive_lines',
  label: 'Receive',
  objectName: 'erp_purchase_order_line',
  icon: 'package-check',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_enter_receipts'],
  visible: P`record.open_quantity > 0`,
  description: 'Makes draft receipts of what is open of the ticked lines: one for each supplier and warehouse.',
  successMessage: 'Draft receipts are made: {{ result.receipts }}.',
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_receipts'], 'ticked lines'),
});
