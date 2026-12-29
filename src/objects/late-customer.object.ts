import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 85a of docs/stages/03/design.md: what the page of a draft of a sales order says the customer has overdue. Nothing is ever stored here. Whoever asks for the row of an order gets one that
 * `src/hooks/late-customer.hook.ts` works out at that moment.
 *
 * ⛔ Not a field of the order: an object with a hook on reading loses the platform's way to filter others by it in the database, so with more than 1,000 orders every list and number that asks for
 * something of an order (`sales_order.…`) would be refused. For the same reason nothing may ever point to this object.
 */
export const LateCustomer = ObjectSchema.create({
  name: 'erp_late_customer',
  label: 'Late in Paying',
  pluralLabel: 'Late in Paying',
  description: 'What the customer of a draft order has overdue. It is worked out when somebody opens the order, and never stored.',
  icon: 'clock-alert',
  color: 'amber',
  managedBy: 'engine-owned',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'sales_order',
  fieldGroups: [{ key: 'late', label: 'Late in Paying', fields: ['sales_order', 'customer', 'late'] }],
  fields: {
    // The id as text: a lookup would make a list of these beside each order.
    sales_order: { type: 'text', label: 'Sales Order', required: true },
    // The page asks again when it is opened or refreshed, and not when another customer is saved on the order. So it says whom it means.
    customer: { type: 'text', label: 'Customer', requiredPermissions: ['erp_see_credit'] },
    late: { type: 'textarea', label: 'Overdue', requiredPermissions: ['erp_see_credit'] },
  },
});
