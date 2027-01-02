import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { corrections } from './corrects.js';
import { POSTED_CLOSED_STATES, forBodies, postedAt, postedStatus } from './order-lines.js';
import { QUALITY_LISTS } from './quality-fields.js';

/** Goods that come from a supplier for one or more purchase orders, or go back to them. Posted and reversed like a stock movement. */
export const PurchaseReceipt = ObjectSchema.create({
  name: 'erp_purchase_receipt',
  label: 'Purchase Receipt',
  pluralLabel: 'Purchase Receipts',
  description: 'Goods that come from a supplier for purchase orders, or go back.',
  icon: 'package-check',
  color: 'green',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'receipt_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['receipt_number', 'supplier', 'status', 'receipt_date', 'warehouse', 'kind', 'reverses'],
  searchableFields: ['receipt_number', 'supplier_document_number', 'note'],
  enable: { files: true, clone: false },
  relatedLists: [{ list: 'erp_purchase_receipt_line', label: 'Lines', columns: ['line_number', 'item', 'batch', 'shelf', 'quantity', 'base_quantity', 'order_line'] }, ...QUALITY_LISTS, { list: 'erp_purchase_receipt', label: 'Reversed By' }, '*'],
  fieldGroups: [
    {
      key: 'receipt',
      label: 'Receipt',
      fields: ['receipt_number', 'status', 'kind', 'supplier', 'supplier_document_number', 'receipt_date', 'warehouse', 'reverses', 'corrects', 'corrected_by', 'posted_at', 'on_shelves'],
    },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_purchase_receipt_line',
      formColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'order_line', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'item', width: 140 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140, autofill: false },
        { name: 'shelf', width: 140 },
      ],
    },
    { key: 'more', label: 'More', fields: ['note'] },
  ],
  fields: {
    receipt_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'PR-{000000}' },
    status: postedStatus,
    // A return is made with Return, from a posted receipt.
    kind: {
      type: 'select',
      label: 'Kind',
      readonly: true,
      defaultValue: 'receipt',
      options: [
        { value: 'receipt', label: 'Receipt', color: 'green' },
        { value: 'return', label: 'Return', color: 'orange' },
      ],
    },
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
    },
    supplier_document_number: {
      type: 'text',
      label: 'Their Document Number',
      maxLength: 100,
      inlineHelpText: "The number on the supplier's delivery note.",
    },
    receipt_date: {
      type: 'date',
      label: 'Date',
      required: true,
      defaultValue: cel`today()`,
      inlineHelpText: 'The day the goods moved. It may be earlier than today, not later.',
    },
    // For the button Fill In (rule 385 of docs/stages/07/design.md).
    on_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.warehouse.?has_shelves.orValue(false)` },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'Where the goods come in, or leave from. Not needed for services only.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    posted_at: postedAt,
    ...forBodies,
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_purchase_receipt',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
    ...corrections('erp_purchase_receipt'),
  },
  indexes: [{ fields: ['status', 'receipt_date'] }, { fields: ['supplier', 'status'] }],
});
