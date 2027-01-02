import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { forMaterial, namesOneOfThem } from './making.js';
import { LONGEST_DESCRIPTION } from './longest-description.js';
import { lineValidations, orderedItem, orderLinesToPick, requestQuantities, searchText } from './order-lines.js';

const { line_number, item, item_code, description, quantity, unit, base_units_per_unit, base_quantity, base_unit, warehouse } = orderedItem();

/** One thing that is asked for. Rule 46: it has an item, or says in words what is not in the item list yet. */
export const PurchaseRequestLine = ObjectSchema.create({
  name: 'erp_purchase_request_line',
  label: 'Purchase Request Line',
  pluralLabel: 'Purchase Request Lines',
  description: 'One item on a purchase request, with what has been ordered for it and what is still open.',
  icon: 'list',
  color: 'amber',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  searchableFields: ['search_text', 'description'],
  relatedLists: [{ list: 'erp_purchase_order_line', label: 'Ordered for It' }, '*'],
  // A picker shows the first two after the name, as far as they fit beside it.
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
    // A purchase order line picks it by this. A picker is narrow and keeps only the name whole, so the item is in it.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.purchase_request.request_number + ' · ' + string(record.line_number) + ' · ' + record.item.?code.orValue(coalesce(record.description, ''))` },
    purchase_request: {
      type: 'master_detail',
      label: 'Request',
      reference: 'erp_purchase_request',
      required: true,
      deleteBehavior: 'cascade',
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
      lookupFilters: orderLinesToPick,
      inlineHelpText: 'The order this is needed for. The purchase order gets the link too.',
    },
    // Rule 128: the same for a material of a work order.
    work_order_material: forMaterial('The material this is needed for. The purchase order gets the link too.'),
    ...requestQuantities,
    // *Set Item* writes it, and it goes when somebody changes the item: rule 346 of docs/stages/07/design.md.
    item_set: { type: 'boolean', label: 'Item Set by Purchasing', readonly: true, hidden: true, defaultValue: false },
    // For who picks the line on a purchase order. Submit and *Set Item* write it.
    search_text: searchText,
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
