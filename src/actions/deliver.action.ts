import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { notBuiltYet } from './not-built-yet.js';
import { TICKED_ROWS } from './ticked.js';

/** Card 7: rule 36. From an order, and once for ticked lines of several orders: the view *To Deliver* names that one (`bulkActionDefs`). */
export const Deliver = defineAction({
  name: 'erp_deliver',
  label: 'Deliver',
  objectName: 'erp_sales_order',
  icon: 'truck',
  type: 'script',
  variant: 'primary',
  order: 2,
  locations: ['record'],
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.status == 'confirmed'`,
  description: 'Makes a draft delivery of what can leave now.',
  successMessage: '{{ result.delivery_number }} is a draft with what can leave now.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_delivery/record/${result.id}' },
  ai: {
    exposed: true,
    requiresConfirmation: true,
    description:
      'Makes a draft delivery from a confirmed sales order with what can leave now, one for each warehouse. Nothing leaves stock until the delivery is posted.',
  },
  ...notBuiltYet(['erp_enter_deliveries']),
});

export const DeliverLines = defineAction({
  name: 'erp_deliver_lines',
  label: 'Deliver',
  objectName: 'erp_sales_order_line',
  icon: 'truck',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_enter_deliveries'],
  visible: P`record.open_quantity > 0`,
  description: 'Makes draft deliveries of what can leave now of the ticked lines: one for each customer, address and warehouse.',
  successMessage: 'Draft deliveries are made: {{ result.deliveries }}.',
  refreshAfter: true,
  ...notBuiltYet(['erp_enter_deliveries'], 'ticked lines'),
});
