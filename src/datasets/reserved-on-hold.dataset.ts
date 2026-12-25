import { defineDataset } from '@objectstack/spec/ui';

/**
 * What stays reserved for customers on hold: rule 85 of docs/stages/03/design.md. ⛔ A dataset of its own: one is refused whole to whoever may not see one of its fields, and the credit of customers is for
 * Sales and Accounts.
 */
export const ReservedOnHoldDataset = defineDataset({
  name: 'erp_reserved_on_hold',
  label: 'Reserved for Customers on Hold',
  object: 'erp_sales_order_line',
  include: ['sales_order', 'customer'],
  dimensions: [
    { name: 'customer', field: 'customer', type: 'lookup', label: 'Customer', description: 'Who ordered it.' },
    { name: 'sales_order', field: 'sales_order', type: 'lookup', label: 'Order', description: 'The order that holds it.' },
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'What is reserved.' },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is reserved.' },
    { name: 'base_unit', field: 'base_unit', type: 'lookup', label: 'Unit', description: 'The base unit of the item.' },
    { name: 'on_hold', field: 'customer.on_hold', type: 'boolean', label: 'On Hold', description: 'Whether the customer is on hold.' },
    { name: 'approved_at', field: 'sales_order.credit_approved_at', type: 'date', label: 'Credit Approved At', description: 'Empty while the accounts manager has not approved the order.' },
  ],
  measures: [
    { name: 'lines_on_hold', aggregate: 'count', label: 'Order Lines', description: 'Lines of orders.' },
    { name: 'reserved', aggregate: 'sum', field: 'reserved_quantity', label: 'Reserved', description: 'How much is reserved, in the base unit of the item.' },
  ],
});
