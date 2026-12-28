import { ObjectSchema } from '@objectstack/spec/data';
import { plannedItem, plannedQuantity, resultOfRun, waitsFor } from './planning-fields.js';

/** Rule 259 of docs/stages/05/design.md: a line of a sales order that will not be served on its day, for whoever talks to the customer. */
export const PlanLateLine = ObjectSchema.create({
  name: 'erp_plan_late_line',
  label: 'Late Order Line',
  pluralLabel: 'Late for Customers',
  description: 'A line of a sales order that will not be served on its day, as of the last plan.',
  icon: 'calendar-x',
  color: 'pink',
  ...resultOfRun,
  nameField: 'document',
  highlightFields: ['customer', 'item', 'quantity', 'day', 'possible_on', 'waits_for'],
  fieldGroups: [
    { key: 'line', label: 'Order Line', fields: ['document', 'sales_order', 'customer', 'item', 'item_code', 'quantity', 'warehouse'] },
    { key: 'days', label: 'Days', fields: ['day', 'possible_on', 'waits_for'] },
  ],
  fields: {
    document: { type: 'text', label: 'Order Line', required: true, readonly: true, maxLength: 200 }, // number and line
    customer: { type: 'lookup', label: 'Customer', reference: 'erp_customer', readonly: true, deleteBehavior: 'set_null', descriptionField: 'code', relatedList: false },
    sales_order: { type: 'lookup', label: 'Sales Order', reference: 'erp_sales_order', readonly: true, deleteBehavior: 'set_null', relatedList: false },
    sales_order_line: { type: 'lookup', label: 'Sales Order Line', reference: 'erp_sales_order_line', readonly: true, hidden: true, deleteBehavior: 'set_null', relatedList: false },
    ...plannedItem,
    quantity: plannedQuantity('Quantity', 'What of the line is still to be delivered.'),
    day: { type: 'date', label: 'Its Day', required: true, readonly: true, inlineHelpText: 'Promised on, or else wanted on.' },
    possible_on: { type: 'date', label: 'Possible On', readonly: true, inlineHelpText: 'When the last of it is ready. Empty while it waits for an item that cannot be planned.' },
    waits_for: { ...waitsFor, readonly: true },
  },
  indexes: [{ fields: ['day'] }, { fields: ['customer'] }, { fields: ['item', 'warehouse'] }, { fields: ['warehouse'] }],
});
