import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { corrections, replaces } from './corrects.js';
import { POSTED_CLOSED_STATES, forBodies, postedAt, postedStatus } from './order-lines.js';
import { QUALITY_LISTS } from './quality-fields.js';

/** Goods that go to a customer for one or more of their orders, or come back from them. Posted and reversed like a stock movement. */
export const Delivery = ObjectSchema.create({
  name: 'erp_delivery',
  label: 'Delivery',
  pluralLabel: 'Deliveries',
  description: 'Goods that go to a customer for their orders, or come back.',
  icon: 'truck',
  color: 'green',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'delivery_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['delivery_number', 'customer', 'status', 'delivery_date', 'warehouse', 'kind', 'reverses'],
  searchableFields: ['delivery_number', 'note'],
  enable: { files: true, clone: false },
  relatedLists: [{ list: 'erp_delivery_line', label: 'Lines', columns: ['line_number', 'item', 'batch', 'shelf', 'quantity', 'base_quantity', 'order_line'] }, ...QUALITY_LISTS, { list: 'erp_delivery', label: 'Reversed By' }, '*'],
  fieldGroups: [
    { key: 'delivery', label: 'Delivery', fields: ['delivery_number', 'status', 'kind', 'customer', 'delivery_date', 'warehouse', 'reverses', 'corrects', 'corrected_by', 'posted_at', 'on_shelves'] },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_delivery_line',
      formColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'order_line', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'item', width: 140 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140 },
        { name: 'shelf', width: 140 },
      ],
    },
    { key: 'address', label: 'Address', fields: ['delivery_address', 'note'] },
  ],
  fields: {
    delivery_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'DL-{000000}' },
    status: postedStatus,
    // A return is made with Return, from a posted delivery.
    kind: {
      type: 'select',
      label: 'Kind',
      readonly: true,
      defaultValue: 'delivery',
      options: [
        { value: 'delivery', label: 'Delivery', color: 'blue' },
        { value: 'return', label: 'Return', color: 'orange' },
      ],
    },
    customer: {
      type: 'lookup',
      label: 'Customer',
      reference: 'erp_customer',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
    },
    delivery_address: {
      type: 'textarea',
      label: 'Delivery Address',
      maxLength: 1000,
      inlineHelpText: 'From the order of the first line when it is empty. It can be changed.',
    },
    delivery_date: {
      type: 'date',
      label: 'Date',
      required: true,
      defaultValue: cel`today()`,
      inlineHelpText: 'The day the goods moved. It may be earlier than today, not later.',
    },
    // For the button Fill In (rule 385 of docs/stages/07/design.md).
    on_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.warehouse.?has_shelves.orValue(false)` },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'Where the goods leave from, or come back to. Not needed for services only.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    posted_at: postedAt,
    ...forBodies,
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_delivery',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
    ...corrections('erp_delivery'),
    ...replaces('delivery_number', ['customer']),
  },
  indexes: [{ fields: ['status', 'delivery_date'] }, { fields: ['customer', 'status'] }],
});
