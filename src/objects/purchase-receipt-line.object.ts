import { F } from '@objectstack/spec';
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
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'batch', 'quantity', 'unit', 'order_line'],
  fieldGroups: movedLineGroups('purchase_receipt'),
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.purchase_receipt.receipt_number + ' · ' + string(record.line_number)` },
    purchase_receipt: {
      type: 'master_detail',
      label: 'Receipt',
      reference: 'erp_purchase_receipt',
      required: true,
      deleteBehavior: 'cascade',
      // In the order of the work, and narrow enough that barcode, order line and quantity are on a phone together.
      // `autofill: false`: only the item and the unit come from the order line, as the field declares it. The grid would copy the quantity too,
      // and what has come or gone out is typed.
    },
    ...movedLine('erp_purchase_order_line', 'erp_purchase_receipt_line', { field: 'supplier', from: 'purchase_receipt.supplier' }),
    hold: holdOfLine,
  },
  validations: lineValidations,
  // By order line: the sums of what is in force, and what drafts already hold. By returned line: what other returns brought.
  indexes: [{ fields: ['purchase_receipt', 'line_number'] }, { fields: ['order_line'] }, { fields: ['returned_line'] }, { fields: ['hold'] }],
});
