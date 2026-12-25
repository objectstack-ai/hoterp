import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { lineValidations, orderLineGroups, orderQuantities, orderedItem, partyOfLine, priceOfLine, taxRateOfLine, reservedQuantity } from './order-lines.js';

export const SalesOrderLine = ObjectSchema.create({
  name: 'erp_sales_order_line',
  label: 'Sales Order Line',
  pluralLabel: 'Sales Order Lines',
  description: 'One item on a sales order, with what is delivered, reserved and still open.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'open_quantity', 'reserved_quantity', 'customer', 'promised_on', 'warehouse'],
  fieldGroups: orderLineGroups('sales_order', 'customer', ['wanted_on', 'promised_on'], ['reserved_quantity']),
  fields: {
    // A delivery picks its lines by this.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.sales_order.order_number + ' · ' + string(record.line_number)` },
    sales_order: {
      type: 'master_detail',
      label: 'Order',
      reference: 'erp_sales_order',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // Narrow enough that item, quantity and unit are on a phone together.
      // `autofill: false`: the grid would copy the item's description, and what the company notes for itself would be printed for the customer.
      inlineColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'price', width: 100 },
        { name: 'discount', width: 90 },
        { name: 'delivered_quantity', width: 110 },
        { name: 'wanted_on', width: 130 },
        { name: 'promised_on', width: 130 },
        { name: 'warehouse', width: 140 },
        { name: 'description', width: 200 },
        { name: 'tax_rate', width: 120, autofill: false },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['line_number', 'item', 'quantity', 'open_quantity', 'reserved_quantity', 'promised_on', 'price', 'tax_rate', 'amount'],
    },
    customer: partyOfLine('Customer'),
    ...orderedItem(),
    ...priceOfLine('sales_order', 'Delivered', 'erp_see_sales_prices'),
    ...taxRateOfLine('erp_see_sales_prices'),
    wanted_on: { type: 'date', label: 'Wanted On', inlineHelpText: 'When the customer would like it.' },
    promised_on: { type: 'date', label: 'Promised On', inlineHelpText: 'When the customer was told it comes. What becomes free goes to the line promised earliest.' },
    ...orderQuantities('Delivered'),
    reserved_quantity: reservedQuantity,
  },
  validations: lineValidations,
  indexes: [
    { fields: ['sales_order', 'line_number'] },
    { fields: ['item', 'warehouse'] }, // what is reserved and open of an item, asked by every posting
    { fields: ['open_quantity', 'promised_on'] }, // To Deliver, and what still waits
    { fields: ['to_bill_quantity'] },
    { fields: ['to_credit_quantity'] },
  ],
});
