import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { madeQuantity } from './making.js';
import { lineValidations, movedLine, movedLineGroups, ofDocument, orderOfLine } from './order-lines.js';
import { onShelf, shelfPlace } from './shelf-fields.js';
import { holdOfLine } from './quality-fields.js';
import { scrapReasons } from './production-report.object.js';
import { atMostFiveDecimals } from './quantity.js';

const OUTSIDE_WORK = P`has(record.outside_work) && record.outside_work == true`;

export const PurchaseReceiptLine = ObjectSchema.create({
  name: 'erp_purchase_receipt_line',
  label: 'Purchase Receipt Line',
  pluralLabel: 'Purchase Receipt Lines',
  description: 'One order line, and one batch of its item, that comes from a supplier, or goes back to them.',
  icon: 'list',
  color: 'green',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'batch', 'shelf', 'quantity', 'unit', 'order_line'],
  fieldGroups: movedLineGroups('purchase_receipt', ['scrapped_quantity', 'scrap_reason', 'batch_number', 'report_anyway', 'production_report']),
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
    purchase_order: orderOfLine('erp_purchase_order'),
    ...ofDocument('purchase_receipt', 'receipt_date'),
    shelf: { ...onShelf('purchase_receipt.warehouse'), inlineHelpText: 'Where it is put. A new line proposes the usual shelf of the item.' },
    shelf_place: shelfPlace,
    hold: holdOfLine,
    // Whether the order line is for outside work, for the fields below. Whatever writes `order_line` writes it too. ⛔ Not a formula: quality reads receipts and not the order line, and a rule over a formula that
    // names a field which the reader may not see is dropped, so its fields would always show. Empty or no on lines of goods. ⛔ No default, as on the order line.
    outside_work: { type: 'boolean', label: 'Outside Work', readonly: true, hidden: true, fieldHistory: false },
    // Stage 5B, rule 276 of docs/stages/05/design.md: for a line of outside work, whose quantity is the good pieces. Posting makes the report from them.
    scrapped_quantity: { ...madeQuantity('Scrapped', 'For outside work: pieces that the supplier lost or spoiled. In the base unit.'), min: 0, defaultValue: 0, visibleWhen: OUTSIDE_WORK },
    scrap_reason: { type: 'select', label: 'Reason for the Scrap', options: scrapReasons, visibleWhen: OUTSIDE_WORK, inlineHelpText: 'Only when pieces were scrapped.' },
    batch_number: {
      type: 'text',
      label: 'Batch Number',
      maxLength: 100,
      visibleWhen: OUTSIDE_WORK,
      inlineHelpText: "For outside work, when it is the last operation of a product that is kept in batches. Left empty, it is the work order's number.",
    },
    report_anyway: {
      type: 'boolean',
      label: 'Report Anyway',
      defaultValue: false,
      visibleWhen: OUTSIDE_WORK,
      inlineHelpText: 'For outside work: take what is there of the materials, although the stock does not have all of them. The next receipt takes the rest.',
    },
    production_report: {
      type: 'lookup',
      label: 'Production Report',
      reference: 'erp_production_report',
      readonly: true,
      deleteBehavior: 'restrict',
      relatedList: false,
      visibleWhen: OUTSIDE_WORK,
      inlineHelpText: 'What this line reported when the receipt was posted.',
    },
  },
  validations: [...lineValidations, atMostFiveDecimals('scrapped_quantity', 'Line {{ record.line_number }}: the scrapped quantity')],
  // By order line: the sums of what is in force, and what drafts already hold. By returned line: what other returns brought.
  indexes: [{ fields: ['purchase_receipt', 'line_number'] }, { fields: ['order_line'] }, { fields: ['purchase_order'] }, { fields: ['returned_line'] }, { fields: ['hold'] }],
});
