import { ObjectSchema } from '@objectstack/spec/data';
import { plannedItem, plannedQuantity, resultOfRun, waitsFor } from './planning-fields.js';

const madeFromIt = (label: string, reference: string) => ({ type: 'lookup' as const, label, reference, readonly: true, deleteBehavior: 'set_null' as const, relatedList: false as const });

/** Rules 258 and 259 of docs/stages/05/design.md: a quantity that nobody has asked for yet and that the run says to order or to make. Rule 263 makes a draft of it. */
export const Suggestion = ObjectSchema.create({
  name: 'erp_suggestion',
  label: 'Suggestion',
  pluralLabel: 'Suggestions',
  description: 'What the plan says to order or to make, and when.',
  icon: 'lightbulb',
  color: 'green',
  ...resultOfRun,
  nameField: 'item_code',
  stageField: false,
  highlightFields: ['item', 'quantity', 'start_on', 'needed_on', 'ready_on', 'late_by', 'status'],
  fieldGroups: [
    { key: 'suggestion', label: 'Suggestion', fields: ['kind', 'item', 'item_code', 'quantity', 'warehouse', 'supplier', 'status'] },
    { key: 'days', label: 'Days', fields: ['start_on', 'needed_on', 'ready_on', 'late_by', 'waits_for'] },
    { key: 'why', label: 'What It Is For', fields: ['what_for', 'minimum_only', 'opened_by_minimum'] },
    { key: 'made', label: 'Made From It', fields: ['purchase_order', 'purchase_request', 'work_order'] },
  ],
  fields: {
    ...plannedItem,
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      readonly: true,
      options: [
        { value: 'order', label: 'Order', color: 'purple' },
        { value: 'make', label: 'Make', color: 'orange' },
      ],
    },
    quantity: plannedQuantity('Quantity'),
    needed_on: { type: 'date', label: 'Needed On', required: true, readonly: true },
    start_on: { type: 'date', label: 'Order or Start On', required: true, readonly: true, inlineHelpText: 'The day it is needed less the days to get it, but not before the day of the plan.' },
    ready_on: { type: 'date', label: 'Ready On', readonly: true, inlineHelpText: 'With what it needs taken into account. Empty while it waits for an item that cannot be planned.' },
    late_by: { type: 'number', label: 'Late By (Days)', scale: 0, readonly: true },
    // What waits, then what is late, comes first: a list is sorted by a stored number.
    urgency: { type: 'number', label: 'Urgency', scale: 0, readonly: true, hidden: true, defaultValue: 0 },
    waits_for: { ...waitsFor, readonly: true },
    supplier: { type: 'lookup', label: 'Supplier', reference: 'erp_supplier', readonly: true, deleteBehavior: 'set_null', descriptionField: 'code', relatedList: false, inlineHelpText: 'The preferred supplier of the item.' },
    // A list is sorted by what the row stores itself.
    supplier_name: { type: 'text', label: 'Name of the Supplier', maxLength: 200, readonly: true, hidden: true },
    what_for: { type: 'textarea', label: 'What It Is For', readonly: true, inlineHelpText: 'The first five needs that it covers.' },
    minimum_only: { type: 'boolean', label: 'For the Minimum Only', readonly: true, defaultValue: false, inlineHelpText: 'No order waits for it.' },
    opened_by_minimum: { type: 'boolean', label: 'Opened by the Minimum', readonly: true, defaultValue: false, inlineHelpText: 'Its day moves on every night until somebody accepts it.' },
    status: {
      type: 'select',
      label: 'Status',
      required: true,
      readonly: true,
      defaultValue: 'open',
      options: [
        { value: 'open', label: 'Open', color: 'blue' },
        { value: 'accepted', label: 'Accepted', color: 'green' },
      ],
    },
    purchase_order: madeFromIt('Purchase Order', 'erp_purchase_order'),
    purchase_request: madeFromIt('Purchase Request', 'erp_purchase_request'),
    work_order: madeFromIt('Work Order', 'erp_work_order'),
  },
  validations: [
    {
      name: 'erp_suggestion_accepted_once',
      type: 'state_machine',
      field: 'status',
      initialStates: ['open'],
      transitions: { open: ['accepted'], accepted: [] },
      message: 'This suggestion has been accepted already.',
    },
  ],
  indexes: [{ fields: ['kind', 'status', 'start_on'] }, { fields: ['item', 'warehouse'] }, { fields: ['item_code'] }, { fields: ['warehouse'] }, { fields: ['supplier', 'start_on'] }],
});
