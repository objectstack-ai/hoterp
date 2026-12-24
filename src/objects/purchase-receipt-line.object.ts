import { ObjectSchema } from '@objectstack/spec/data';
import { lineValidations, movedLine, movedLineGroups } from './order-lines.js';
import { holdOfLine } from './quality-fields.js';

export const PurchaseReceiptLine = ObjectSchema.create({
  name: 'erp_purchase_receipt_line',
  label: 'Purchase Receipt Line',
  pluralLabel: 'Purchase Receipt Lines',
  description: 'One order line, and one batch of its item, that comes from a supplier, or goes back to them.',
  icon: 'list',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  highlightFields: ['line_number', 'item', 'batch', 'quantity', 'unit', 'order_line'],
  fieldGroups: movedLineGroups('purchase_receipt'),
  fields: {
    purchase_receipt: {
      type: 'master_detail',
      label: 'Receipt',
      reference: 'erp_purchase_receipt',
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
    ...movedLine('erp_purchase_order_line', 'erp_purchase_receipt_line'),
    hold: holdOfLine,
  },
  validations: lineValidations,
  // By order line: the sums of what is in force, and what drafts already hold. By returned line: what other returns brought.
  indexes: [{ fields: ['purchase_receipt', 'line_number'] }, { fields: ['order_line'] }, { fields: ['returned_line'] }, { fields: ['hold'] }],
});
