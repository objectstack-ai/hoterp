import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { forMaterial, namesOneOfThem } from './making.js';
import { lineValidations, LONGEST_DESCRIPTION, orderedItem, requestQuantities } from './order-lines.js';

const { line_number, item, item_code, description, quantity, unit, base_units_per_unit, base_quantity, base_unit, warehouse } = orderedItem();

/** One thing that is asked for. Rule 46: it has an item, or says in words what is not in the item list yet. */
export const PurchaseRequestLine = ObjectSchema.create({
  name: 'erp_purchase_request_line',
  label: 'Purchase Request Line',
  pluralLabel: 'Purchase Request Lines',
  description: 'One item on a purchase request, with what has been ordered for it and what is still open.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'open_quantity', 'needed_by', 'description', 'warehouse', 'sales_order_line'],
  fieldGroups: [
    {
      key: 'line',
      label: 'Line',
      fields: [
        'purchase_request', 'line_number', 'item', 'item_code', 'description', 'quantity', 'unit', 'base_quantity', 'base_units_per_unit', 'warehouse',
        'needed_by', 'sales_order_line', 'work_order_material',
      ],
    },
    { key: 'quantities', label: 'In Base Units', fields: ['ordered_quantity', 'open_quantity'] },
  ],
  fields: {
    // A purchase order line picks it by this.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.purchase_request.request_number + ' · ' + string(record.line_number)` },
    purchase_request: {
      type: 'master_detail',
      label: 'Request',
      reference: 'erp_purchase_request',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // As on an order: narrow enough for a phone, and nothing of the item is copied but its unit.
      inlineColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'description', width: 200 },
        { name: 'warehouse', width: 140 },
        { name: 'needed_by', width: 130 },
        { name: 'sales_order_line', width: 160, autofill: false },
        { name: 'work_order_material', width: 160, autofill: false },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['line_number', 'item', 'description', 'quantity', 'unit', 'warehouse', 'needed_by', 'ordered_quantity', 'open_quantity'],
    },
    // For the buttons of a line: an action's condition reads the line alone.
    request_status: { type: 'formula', label: 'Request Status', returnType: 'text', expression: F`record.purchase_request.status`, hidden: true },
    request_owner: { type: 'formula', label: 'Requested By', returnType: 'text', expression: F`record.purchase_request.owner_id`, hidden: true },
    line_number,
    item: { ...item, required: false },
    item_code,
    description: { ...description, inlineHelpText: 'Say here what you need if it is not in the item list yet.' },
    // Without its unit beside the number: the platform takes no quantity whose unit is empty, and that of a line without an item may be.
    quantity: { ...quantity, unitConfig: undefined },
    unit: { ...unit, unitConfig: { unitMode: 'code' }, inlineHelpText: "The item's base unit or one of its other units. Without an item, leave it empty for the base unit it will have." },
    base_units_per_unit: { ...base_units_per_unit, inlineHelpText: 'What the unit held when the request was submitted.' },
    base_quantity,
    base_unit,
    warehouse: { ...warehouse, inlineHelpText: 'Where it is needed. A service has none.' },
    needed_by: { type: 'date', label: 'Needed By' },
    sales_order_line: {
      type: 'lookup',
      label: 'For Sales Order Line',
      reference: 'erp_sales_order_line',
      deleteBehavior: 'set_null',
      descriptionField: 'description',
      relatedListTitle: 'Requested for It',
      inlineHelpText: 'The order this is needed for. The purchase order gets the link too.',
    },
    // Rule 128: the same for a material of a work order.
    work_order_material: forMaterial('Requested for It', 'The material this is needed for. The purchase order gets the link too.'),
    ...requestQuantities,
  },
  validations: [
    ...lineValidations,
    namesOneOfThem('Line {{ record.line_number }}: it is needed'),
    {
      name: 'erp_item_or_description',
      type: 'script',
      condition: P`isBlank(record.item) && isBlank(record.description)`,
      message: 'Line {{ record.line_number }}: choose an item, or describe what you need.',
    },
  ],
  indexes: [
    { fields: ['purchase_request', 'line_number'] },
    { fields: ['item', 'warehouse'] }, // what is asked for of an item
    { fields: ['sales_order_line'] },
    { fields: ['work_order_material'] },
    { fields: ['open_quantity', 'needed_by'] }, // To Order
  ],
});
