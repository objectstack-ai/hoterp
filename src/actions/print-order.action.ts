import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';

/** The pages are in src/pages. A sales order that was never confirmed prints as an offer, a purchase order only once it is confirmed. */
export const PrintSalesOrder = defineAction({
  name: 'erp_print_sales_order',
  label: 'Print Confirmation',
  objectName: 'erp_sales_order',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_sales_order/record/${ctx.recordId}/page/erp_sales_order_print',
  locations: ['record'],
  // Not while a confirmed order is reopened: what is printed then is agreed with nobody.
  visible: P`record.status in ['confirmed', 'closed'] || (record.status == 'draft' && isBlank(record.first_confirmed_at))`,
  description: 'The order confirmation for the customer, or an offer while the order was never confirmed.',
});

export const PrintPurchaseOrder = defineAction({
  name: 'erp_print_purchase_order',
  label: 'Print Order',
  objectName: 'erp_purchase_order',
  icon: 'printer',
  type: 'url',
  order: 20,
  target: '/apps/erp_app/erp_purchase_order/record/${ctx.recordId}/page/erp_purchase_order_print',
  locations: ['record'],
  visible: P`record.status in ['confirmed', 'closed']`,
  description: 'The order for the supplier.',
});
