import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 61a of docs/stages/03/design.md: what the page of a sales order says is missing of its deposit. Nothing is ever stored here. Whoever asks for the row of an order gets one that `src/hooks/order-deposit.hook.ts` works out
 * at that moment.
 *
 * ⛔ Not a field of the order: an object with a hook on reading loses the platform's way to filter others by it in the database, so with more than 1,000 orders every list and number that asks for something of an order
 * (`sales_order.…`) would be refused. For the same reason nothing may ever point to this object.
 */
export const OrderDeposit = ObjectSchema.create({
  name: 'erp_order_deposit',
  label: 'Deposit of an Order',
  pluralLabel: 'Deposits of Orders',
  description: 'What is missing of the deposit of an order. It is worked out when somebody opens the order, and never stored.',
  icon: 'hand-coins',
  color: 'amber',
  managedBy: 'engine-owned',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'sales_order',
  fieldGroups: [{ key: 'deposit', label: 'Deposit', fields: ['sales_order', 'missing', 'currency'] }],
  fields: {
    sales_order: { type: 'master_detail', label: 'Sales Order', reference: 'erp_sales_order', required: true, deleteBehavior: 'cascade', relatedList: false },
    currency: { type: 'text', label: 'Currency', valueDomain: 'iso_4217_currency' },
    missing: {
      type: 'currency', label: 'Still Missing', currencyConfig: { currencyMode: 'record', currencyField: 'currency' }, requiredPermissions: ['erp_see_credit'],
      visibleWhen: P`has(record.missing) && record.missing != null`, inlineHelpText: 'Of the deposit that the last Confirm asks for. Zero: the deposit is in. Only money that was paid for this order counts.',
    },
  },
});
