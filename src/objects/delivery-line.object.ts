import { ObjectSchema } from '@objectstack/spec/data';
import { lineValidations, movedLine, movedLineGroups } from './order-lines.js';

export const DeliveryLine = ObjectSchema.create({
  name: 'erp_delivery_line',
  label: 'Delivery Line',
  pluralLabel: 'Delivery Lines',
  description: 'One order line, and one batch of its item, that goes to a customer, or comes back from them.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  highlightFields: ['line_number', 'item', 'batch', 'quantity', 'unit', 'order_line'],
  fieldGroups: movedLineGroups('delivery'),
  fields: {
    delivery: {
      type: 'master_detail',
      label: 'Delivery',
      reference: 'erp_delivery',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Lines',
      // In the order of the work, and narrow enough that barcode, order line and quantity are on a phone together.
      // `autofill: false`: only the unit comes from the order line, as the field declares it. The grid would copy the quantity too, and what has
      // come or gone out is typed.
      inlineColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'order_line', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'item', width: 140 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140 },
      ],
      relatedListTitle: 'Lines',
      relatedListColumns: ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'order_line'],
    },
    ...movedLine('erp_sales_order_line', 'erp_delivery_line'),
  },
  validations: lineValidations,
  // By order line: the sums of what is in force, and what drafts already hold. By returned line: what other returns brought.
  indexes: [{ fields: ['delivery', 'line_number'] }, { fields: ['order_line'] }, { fields: ['returned_line'] }],
});
