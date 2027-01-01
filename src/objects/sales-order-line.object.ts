import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { takenFromBlanket, WITH_CUSTOMER } from './blanket.js';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { billedBy } from './money.js';
import { lastConfirmedOnLine, pricedLineValidations, orderLineGroups, orderQuantities, orderedItem, partyOfLine, priceOfLine, taxRateOfLine, reservedQuantity, reservesFrom } from './order-lines.js';

export const SalesOrderLine = ObjectSchema.create({
  name: 'erp_sales_order_line',
  label: 'Sales Order Line',
  pluralLabel: 'Sales Order Lines',
  description: 'One item on a sales order, with what is delivered, reserved and still open.',
  icon: 'list',
  color: 'teal',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  // A picker shows the first two after the name, as far as they fit beside it.
  highlightFields: ['item', 'customer', 'open_quantity', 'reserved_quantity', 'promised_on', 'warehouse'],
  searchableFields: ['search_text'],
  relatedLists: [{ list: 'erp_purchase_request_line', label: 'Requested for It' }, { list: 'erp_purchase_order_line', label: 'Bought for It' }, { list: 'erp_work_order', label: 'Made for It', columns: ['order_number', 'status', 'quantity', 'open_quantity', 'due_on'] }, billedBy('sales', 'Bills'), '*'],
  fieldGroups: orderLineGroups('sales_order', 'customer', ['wanted_on', 'promised_on'], ['reserved_quantity', 'reserves_from']),
  fields: {
    // A delivery picks its lines by this. A picker is narrow and keeps only the name whole, so the item is in it.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.sales_order.order_number + ' · ' + string(record.line_number) + ' · ' + record.item.code` },
    sales_order: {
      type: 'master_detail',
      label: 'Order',
      reference: 'erp_sales_order',
      required: true,
      deleteBehavior: 'cascade',
      // Narrow enough that item, quantity and unit are on a phone together.
      // `autofill: false`: the grid would copy the item's description, and what the company notes for itself would be printed for the customer.
    },
    customer: partyOfLine('Customer'),
    ...orderedItem(),
    ...priceOfLine('sales_order', 'Delivered', 'erp_see_sales_prices'),
    ...taxRateOfLine('erp_see_sales_prices'),
    ...lastConfirmedOnLine('erp_see_sales_prices'),
    wanted_on: { type: 'date', label: 'Wanted On', inlineHelpText: 'When the customer would like it.' },
    promised_on: { type: 'date', label: 'Promised On', inlineHelpText: 'When the customer was told it comes. What becomes free goes to the line promised earliest.' },
    ...takenFromBlanket(WITH_CUSTOMER),
    ...orderQuantities('Delivered'),
    reserved_quantity: reservedQuantity,
    reserves_from: reservesFrom('Reserves From', {
      waits: `record.sales_order.status == 'confirmed' && record.sales_order.reserve_stock == 'when_confirmed' && record.warehouse != null && record.open_quantity > record.reserved_quantity`,
      day: 'coalesce(record.promised_on, record.wanted_on)',
      ahead: 'record.sales_order.reserve_days_ahead',
    }, 'The day is too far ahead: from this one on the line takes what is free. Empty: it does so already.'),
  },
  validations: pricedLineValidations,
  indexes: [
    { fields: ['sales_order', 'line_number'] },
    { fields: ['item', 'warehouse'] }, // what is reserved and open of an item, asked by every posting
    { fields: ['open_quantity', 'promised_on'] }, // To Deliver, and what still waits
    { fields: ['to_bill_quantity'] },
    { fields: ['to_credit_quantity'] },
    { fields: ['blanket_order_line'] }, // what is taken of a blanket order
    { fields: ['blanket_order'] },
  ],
});
