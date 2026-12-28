import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING } from './costs.js';
import { amountIn } from './money.js';
import { PRICE, QUANTITY } from './quantity.js';

/**
 * Bills to customers in the layout that QuickBooks Online imports: rule 92 of docs/stages/03/design.md. The platform writes the label of a field as the heading of its column, so ⛔ the English labels here are the
 * headings of the maker's own example, with the star on those it requires (docs/stages/03/trials.md says where that is). They are translated on the screen only.
 */
export const ExportInvoiceRow = ObjectSchema.create({
  name: 'erp_export_invoice_row',
  label: 'Invoice Row for QuickBooks Online',
  pluralLabel: 'Invoice Rows for QuickBooks Online',
  description: 'Bills to customers as QuickBooks Online imports them.',
  icon: 'table',
  color: 'purple',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'name',
  highlightFields: ['invoice_no', 'customer', 'invoice_date', 'due_date', 'item_amount'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.invoice_no + ' · ' + string(record.row_number)` },
    accounting_export: { type: 'lookup', label: 'Export', reference: 'erp_accounting_export', required: true, deleteBehavior: 'cascade' },
    export_file: { type: 'lookup', label: 'File of the Export', reference: 'erp_export_file', deleteBehavior: 'cascade' },
    // At most 100 invoices and fewer than 1,000 rows in a file.
    file_number: { type: 'number', label: 'File', scale: 0, required: true },
    row_number: { type: 'number', label: 'Row', scale: 0, required: true },
    invoice_no: { type: 'text', label: '*InvoiceNo', maxLength: 100, required: true },
    customer: { type: 'text', label: '*Customer', maxLength: 200, required: true },
    invoice_date: { type: 'date', label: '*InvoiceDate', required: true },
    due_date: { type: 'date', label: '*DueDate', required: true },
    terms: { type: 'text', label: 'Terms', maxLength: 200 },
    memo: { type: 'text', label: 'Memo', maxLength: 1000 },
    item: { type: 'text', label: 'Item(Product/Service)', maxLength: 200 },
    item_description: { type: 'text', label: 'ItemDescription', maxLength: 4000 },
    item_quantity: { ...QUANTITY, label: 'ItemQuantity' },
    item_rate: { ...PRICE, label: 'ItemRate' },
    item_amount: amountIn('currency', '*ItemAmount', { required: true }),
    item_tax_code: { type: 'text', label: 'ItemTaxCode', maxLength: 50 },
    currency: { type: 'text', label: 'Currency', valueDomain: 'iso_4217_currency' },
  },
  indexes: [{ fields: ['accounting_export', 'file_number', 'row_number'], unique: 'organization' }, { fields: ['export_file', 'row_number'] }],
});
