import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { forMaterial, namesOneOfThem } from './making.js';
import { lineValidations, orderLineGroups, orderQuantities, orderedItem, partyOfLine, priceOfLine } from './order-lines.js';

export const PurchaseOrderLine = ObjectSchema.create({
  name: 'erp_purchase_order_line',
  label: 'Purchase Order Line',
  pluralLabel: 'Purchase Order Lines',
  description: 'One item on a purchase order, with what has come and what is still open.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'open_quantity', 'expected_on', 'supplier', 'warehouse', 'sales_order_line'],
  fieldGroups: orderLineGroups('purchase_order', 'supplier', ['supplier_code', 'expected_on', 'purchase_request_line', 'sales_order_line', 'work_order_material']),
  fields: {
    // A receipt picks its lines by this.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.purchase_order.order_number + ' · ' + string(record.line_number)` },
    purchase_order: {
      type: 'master_detail',
      label: 'Order',
      reference: 'erp_purchase_order',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // Narrow enough that item, quantity and unit are on a phone together.
      // `autofill: false`: the grid would copy the fields that both records have. The sales price would become the purchase price, and what the
      // company notes about an item for itself would be printed for the supplier.
      inlineColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'price', width: 100 },
        { name: 'discount', width: 90 },
        { name: 'delivered_quantity', width: 110 },
        { name: 'expected_on', width: 130 },
        { name: 'warehouse', width: 140 },
        { name: 'sales_order_line', width: 160, autofill: false },
        { name: 'work_order_material', width: 160, autofill: false },
        { name: 'purchase_request_line', width: 160, autofill: false },
        { name: 'description', width: 200 },
        { name: 'supplier_code', width: 160 },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['line_number', 'item', 'quantity', 'open_quantity', 'expected_on', 'price', 'amount', 'sales_order_line'],
    },
    supplier: partyOfLine('Supplier'),
    ...orderedItem(),
    // *Their Code* of the supplier item, under a name that the supplier too understands on the paper. The line hook and Confirm write it.
    supplier_code: {
      type: 'text',
      label: "Supplier's Code",
      maxLength: 100,
      readonly: true,
      inlineHelpText: 'What the supplier calls the item: Their Code of the supplier item. Confirm takes the one of that moment.',
    },
    ...priceOfLine('purchase_order', 'Received', 'erp_see_costs'),
    expected_on: { type: 'date', label: 'Expected On', inlineHelpText: 'When the supplier says it comes.' },
    // Rule 46: what it orders counts for that line.
    purchase_request_line: {
      type: 'lookup',
      label: 'For Request Line',
      reference: 'erp_purchase_request_line',
      deleteBehavior: 'set_null',
      descriptionField: 'description',
      relatedListTitle: 'Ordered for It',
      inlineHelpText: 'The purchase request this is ordered for.',
    },
    // Rule 45: what is received for it is reserved for that line at once.
    sales_order_line: {
      type: 'lookup',
      label: 'For Sales Order Line',
      reference: 'erp_sales_order_line',
      deleteBehavior: 'set_null',
      descriptionField: 'description',
      relatedListTitle: 'Bought for It',
      inlineHelpText: 'The order this is bought for. What comes in is reserved for it.',
    },
    // Rule 128: the same for a material of a work order.
    work_order_material: forMaterial('Bought for It', 'The material this is bought for. What comes in is reserved for it.'),
    ...orderQuantities('Received'),
  },
  validations: [...lineValidations, namesOneOfThem('Line {{ record.line_number }}: it is bought')],
  indexes: [
    { fields: ['purchase_order', 'line_number'] },
    { fields: ['item', 'warehouse'] }, // what is on order of an item
    { fields: ['sales_order_line'] },
    { fields: ['work_order_material'] },
    { fields: ['purchase_request_line'] },
    { fields: ['open_quantity', 'expected_on'] }, // To Receive
  ],
});
