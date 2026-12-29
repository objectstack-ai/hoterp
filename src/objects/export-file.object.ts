import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { EXPORT_SHEETS, type ExportSheet } from '../logic/accounts/sheet-names.js';
import { WRITTEN_BY_POSTING } from './costs.js';

/** What people read. ⛔ Not beside the names: whatever exports would carry them, and it may have 128 KB. */
const LABELS: Record<ExportSheet, string> = {
  customers: 'Customers',
  suppliers: 'Suppliers',
  sales_bills: 'Bills to Customers',
  sales_bill_lines: 'Lines of Bills to Customers',
  sales_bill_taxes: 'Tax on Bills to Customers',
  purchase_bills: "Suppliers' Bills",
  purchase_bill_lines: "Lines of Suppliers' Bills",
  purchase_bill_taxes: "Tax on Suppliers' Bills",
  customer_payments: 'Payments Received',
  supplier_payments: 'Payments Made',
  matches: 'Matches and Write-Offs',
  cost_journal: 'Cost Journal',
  quickbooks_invoices: 'Invoices for QuickBooks Online',
  quickbooks_by_hand: 'By Hand in QuickBooks Online',
};

/** One file of an export that can be downloaded, as CSV or for Excel. What it holds stays as it was when the export was made. */
export const ExportFile = ObjectSchema.create({
  name: 'erp_export_file',
  label: 'File of an Export',
  pluralLabel: 'Files of Exports',
  description: 'The spreadsheets of an export, to download.',
  icon: 'file-spreadsheet',
  color: 'purple',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'sheet',
  highlightFields: ['sheet', 'part', 'rows', 'accounting_export'],
  relatedLists: [
    { list: 'erp_export_row', label: 'Rows' },
    { list: 'erp_export_invoice_row', label: 'Invoice Rows' },
  ],
  fields: {
    accounting_export: { type: 'lookup', label: 'Export', reference: 'erp_accounting_export', required: true, deleteBehavior: 'cascade' },
    sheet: { type: 'select', label: 'File', required: true, options: EXPORT_SHEETS.map((value) => ({ value, label: LABELS[value] })) },
    part: { type: 'number', label: 'Part', scale: 0, required: true, inlineHelpText: 'A long spreadsheet comes in several files.' },
    rows: { type: 'number', label: 'Rows', scale: 0, required: true },
    // For the buttons, which download only what is finished.
    export_status: { type: 'formula', label: 'Export Status', returnType: 'text', expression: F`record.accounting_export.status`, hidden: true },
    // For the order of the list.
    position: { type: 'number', label: 'Position', scale: 0, required: true, hidden: true },
    // Where the next part goes on, and empty on the last one: src/logic/accounts/files.ts.
    next: { type: 'number', label: 'Next', scale: 0, hidden: true },
    // Which columns the file has, in their order.
    columns: { type: 'text', label: 'Columns', required: true, maxLength: 1000, hidden: true },
  },
  indexes: [{ fields: ['accounting_export', 'sheet', 'part'], unique: 'organization' }],
});
