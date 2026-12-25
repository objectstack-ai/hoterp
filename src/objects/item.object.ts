import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { aboveZeroOrEmpty, PLANNING_OF_ITEM, planningOfItem } from './planning-fields.js';
import { activePlan } from './quality-fields.js';

/** Something that is kept in stock, or a service, which never is (rule 50). An item from before there were services has no kind and counts as stock. */
export const Item = ObjectSchema.create({
  name: 'erp_item',
  label: 'Item',
  pluralLabel: 'Items',
  description: 'What the company buys, makes, keeps and sells.',
  icon: 'package',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  imageField: 'picture',
  highlightFields: ['code', 'name', 'item_group', 'base_unit', 'active'],
  searchableFields: ['code', 'name', 'barcode'],
  relatedLists: [
    { list: 'erp_stock_balance', columns: ['warehouse', 'batch', 'on_hand', 'waiting', 'held', 'expires_on'] },
    // What it costs, for who may see it.
    { list: 'erp_item_cost', columns: ['average', 'value', 'quantity', 'cost_missing', 'valued_through'] },
    { list: 'erp_stock_ledger', columns: ['source_document_number', 'ledger_date', 'quantity', 'warehouse', 'batch', 'reason'] },
    'erp_batch',
    'erp_reorder_level',
    'erp_sales_order_line',
    'erp_purchase_order_line',
    'erp_purchase_request_line',
    { list: 'erp_sales_price', columns: ['customer', 'unit', 'price', 'currency', 'valid_from'] },
    { list: 'erp_supplier_item', label: 'Suppliers', columns: ['supplier', 'supplier_code', 'unit', 'price', 'currency'] },
    { list: 'erp_bill_of_materials', columns: ['name', 'version', 'status', 'makes'] },
    { list: 'erp_bill_of_materials_line', label: 'Used In', columns: ['bill', 'quantity', 'how_taken'] },
    { list: 'erp_work_order', label: 'Open Work Orders', columns: ['order_number', 'status', 'quantity', 'open_quantity', 'due_on'] },
    'erp_inspection',
    'erp_hold',
  ],
  fieldGroups: [
    { key: 'item', label: 'Item', fields: ['code', 'name', 'item_group', 'barcode', 'active', 'picture', 'description'] },
    { key: 'stock', label: 'How It Is Kept', fields: ['kind', 'base_unit', 'decimals', 'batch_tracked', 'shelf_life_days'] },
    { key: 'trade', label: 'Buying and Selling', fields: ['preferred_supplier', 'may_exceed_percent', 'tax_rate'] },
    { key: 'planning', label: 'Planning', fields: PLANNING_OF_ITEM },
    { key: 'quality', label: 'Quality', fields: ['inspect_when_received', 'inspect_when_returned', 'inspect_when_made'] },
    {
      key: 'units',
      label: 'Other Units',
      relatedList: 'erp_item_unit',
      tableColumns: ['unit', 'base_units_per_unit', 'barcode'],
      // The unit is set on create and then fixed. A line grid locks it on a new line too, a form does not.
      inlineEdit: 'form',
    },
  ],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    item_group: { type: 'lookup', label: 'Group', reference: 'erp_item_group', deleteBehavior: 'restrict' },
    kind: {
      type: 'select',
      label: 'Kind',
      defaultValue: 'stock',
      options: [
        { value: 'stock', label: 'Stock', color: 'blue' },
        { value: 'service', label: 'Service', color: 'purple' },
      ],
      inlineHelpText: 'A service is bought and sold but never in stock. The kind cannot change once an order or a purchase request names the item.',
    },
    base_unit: {
      type: 'text',
      label: 'Base Unit',
      required: true, // the quantities of planning point at it, which makes it the code of a unit
      inlineHelpText: 'Stock is kept in this unit. It cannot change once the item has moved, or an order or a purchase request names it.',
    },
    decimals: {
      type: 'number',
      label: 'Decimals',
      required: true,
      defaultValue: 0,
      scale: 0,
      min: 0,
      max: 5,
      inlineHelpText: 'How many decimals a quantity in the base unit may have: 0 for pieces, 3 for kilograms kept to the gram.',
    },
    tax_rate: {
      type: 'lookup', label: 'Tax Rate', reference: 'erp_tax_rate', deleteBehavior: 'restrict', relatedList: false, descriptionField: 'percentage', lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'For lines of customers and suppliers that have no rate of their own.',
    },
    batch_tracked: {
      type: 'boolean',
      label: 'Kept in Batches',
      defaultValue: false,
      inlineHelpText: 'Every receipt, issue and count then names the batch.',
    },
    // Rule 118: when a batch that we make expires. An item without it has batches that do not.
    shelf_life_days: {
      type: 'number',
      label: 'Shelf Life in Days',
      scale: 0,
      min: 1,
      visibleWhen: P`has(record.batch_tracked) && record.batch_tracked == true`,
      inlineHelpText: 'For the batches we make: how many days after it was made a batch expires.',
    },
    preferred_supplier: {
      type: 'lookup',
      label: 'Preferred Supplier',
      reference: 'erp_supplier',
      deleteBehavior: 'set_null',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'From whom it is ordered when it runs low.',
    },
    may_exceed_percent: {
      type: 'percent',
      label: 'May Exceed the Order By',
      precision: 5,
      scale: 2,
      min: 0,
      max: 100,
      defaultValue: 0,
      percentDisplay: 'plain',
      inlineHelpText: 'How much more than ordered may be received or delivered, in percent.',
    },
    ...planningOfItem,
    // Rule 202: goods that come in this way wait until somebody has inspected them by this plan. The quality manager sets these, and whoever keeps the item reads them.
    inspect_when_received: { ...activePlan, label: 'Inspect When Received', inlineHelpText: 'What a supplier delivers waits until it is inspected.' },
    inspect_when_returned: { ...activePlan, label: 'Inspect When a Customer Returns It', inlineHelpText: 'What a customer sends back waits until it is inspected.' },
    inspect_when_made: { ...activePlan, label: 'Inspect When Made', inlineHelpText: 'What the last operation of a work order makes waits until it is inspected, unless that operation has a plan of its own. Nothing is inspected by it yet.' },
    barcode: { type: 'text', label: 'Barcode', unique: 'organization', maxLength: 100 },
    picture: { type: 'image', label: 'Picture' },
    description: { type: 'textarea', label: 'Description', maxLength: 4000 },
    active: {
      type: 'boolean',
      label: 'Active',
      defaultValue: true,
      inlineHelpText: 'An inactive item can still be issued, moved and counted, but no longer received.',
    },
  },
  validations: [
    {
      name: 'erp_service_not_in_batches',
      type: 'script',
      condition: P`record.kind == 'service' && record.batch_tracked == true`,
      message: 'A service is never in stock, so it is not kept in batches. Untick Kept in Batches, or choose the kind Stock.',
    },
    // Rules 50 and 251
    {
      name: 'erp_service_not_by_need',
      type: 'script',
      condition: P`record.kind == 'service' && has(record.planned_by) && record.planned_by == 'need'`,
      message: 'A service is never in stock, so it is not planned by need. Choose Planned By Level first.',
    },
    aboveZeroOrEmpty('smallest_order', 'The smallest order'),
    aboveZeroOrEmpty('in_multiples_of', 'What it comes in multiples of'),
  ],
  indexes: [{ fields: ['planned_by'] }],
});
