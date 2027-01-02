import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { lineValidations, movedLine, movedLineGroups, ofDocument, orderOfLine } from './order-lines.js';
import { onShelf, shelfPlace } from './shelf-fields.js';

export const DeliveryLine = ObjectSchema.create({
  name: 'erp_delivery_line',
  label: 'Delivery Line',
  pluralLabel: 'Delivery Lines',
  description: 'One order line, and one batch of its item, that goes to a customer, or comes back from them.',
  icon: 'list',
  color: 'green',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'batch', 'shelf', 'quantity', 'unit', 'order_line'],
  fieldGroups: movedLineGroups('delivery'),
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.delivery.delivery_number + ' · ' + string(record.line_number)` },
    delivery: {
      type: 'master_detail',
      label: 'Delivery',
      reference: 'erp_delivery',
      required: true,
      deleteBehavior: 'cascade',
      // In the order of the work, and narrow enough that barcode, order line and quantity are on a phone together.
      // `autofill: false`: only the item and the unit come from the order line, as the field declares it. The grid would copy the quantity too,
      // and what has come or gone out is typed.
    },
    ...movedLine('erp_sales_order_line', 'erp_delivery_line', { field: 'customer', from: 'delivery.customer' }),
    sales_order: orderOfLine('erp_sales_order'),
    ...ofDocument('delivery', 'delivery_date'),
    shelf: { ...onShelf('delivery.warehouse'), inlineHelpText: 'Where it is taken from, or put back. Fill In fills it in.' },
    shelf_place: shelfPlace,
  },
  validations: lineValidations,
  // By order line: the sums of what is in force, and what drafts already hold. By returned line: what other returns brought.
  indexes: [{ fields: ['delivery', 'line_number'] }, { fields: ['order_line'] }, { fields: ['sales_order'] }, { fields: ['returned_line'] }],
});
