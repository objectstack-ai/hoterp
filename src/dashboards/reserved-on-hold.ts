import type { Dashboard } from '@objectstack/spec/ui';

/** On the overviews of Accounts and of Sales: what stays reserved for customers on hold until somebody releases it or approves the order (rule 85 of docs/stages/03/design.md). */
export const reservedOnHold = (y: number): NonNullable<Dashboard['widgets']>[number] => ({
  id: 'reserved_on_hold',
  type: 'table',
  title: 'Reserved for Customers on Hold',
  description: 'It stays reserved until somebody releases it. The accounts manager can approve the order instead.',
  emptyState: { title: 'Nothing is reserved for a customer on hold' },
  dataset: 'erp_reserved_on_hold',
  dimensions: ['customer', 'sales_order', 'item', 'warehouse', 'base_unit'],
  values: ['reserved'],
  filter: { 'customer.on_hold': true, 'sales_order.credit_approved_total': null, reserved_quantity: { $gt: 0 } },
  // With a limit the table has no line of totals, which would add up different items.
  options: { sortBy: 'customer', sortOrder: 'asc', limit: 500 },
  layout: { x: 0, y, w: 12, h: 4 },
});
