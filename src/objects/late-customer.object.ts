import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

/** Otherwise the page of the order would show both without a value, once somebody presses *Show empty fields*. */
const IS_LATE = P`has(record.late) && record.late != null`;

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
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  // ⛔ Not the customer: a page leaves the name of its record out, and this one has to say whose money it is.
  nameField: 'sales_order',
  fieldGroups: [{ key: 'late', label: 'Late in Paying', fields: ['sales_order', 'customer', 'late'] }],
  // ⛔ Whatever is added here about money needs `erp_see_credit` too. The hook cannot ask for the right, because the platform does not give a hook the rights of its reader.
  fields: {
    sales_order: { type: 'master_detail', label: 'Sales Order', reference: 'erp_sales_order', required: true, deleteBehavior: 'cascade', relatedList: false },
    // The page asks again when it is opened or refreshed, and not when another customer is saved on the order. So it says whom it means.
    customer: { type: 'text', label: 'Customer', visibleWhen: IS_LATE, requiredPermissions: ['erp_see_credit'] },
    late: { type: 'textarea', label: 'Overdue', visibleWhen: IS_LATE, requiredPermissions: ['erp_see_credit'] },
  },
});
