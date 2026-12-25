import { defineView } from '@objectstack/spec';

/** Card 15 of stage 3 owns this file. */
export const AccountingExportViews = defineView({
  list: {
    label: 'All Exports', type: 'grid', data: { provider: 'object', object: 'erp_accounting_export' }, sort: [{ field: 'export_number', order: 'desc' }],
    columns: [{ field: 'export_number', link: true }, { field: 'through' }, { field: 'status' }, { field: 'note' }, { field: 'closings' }, { field: 'created_by' }, { field: 'created_at' }],
    emptyState: { title: 'No exports', message: 'Press Export to collect what was posted for the accounting software.' },
  },
});
export const ExportMatchViews = defineView({
  list: {
    label: 'All Exported Matches', type: 'grid', data: { provider: 'object', object: 'erp_export_match' }, sort: [{ field: 'match_number', order: 'asc' }],
    columns: [{ field: 'match_number', link: true }, { field: 'accounting_export' }, { field: 'receivable_entry' }, { field: 'payable_entry' }],
  },
});
/** The columns in the order of the maker's example. A file is written with these headings, which are the labels of the fields, and in this order. */
export const ExportInvoiceRowViews = defineView({
  list: {
    label: 'All Invoice Rows', type: 'grid', data: { provider: 'object', object: 'erp_export_invoice_row' }, sort: [{ field: 'file_number', order: 'asc' }, { field: 'row_number', order: 'asc' }],
    columns: [
      { field: 'invoice_no', link: true }, { field: 'customer' }, { field: 'invoice_date' }, { field: 'due_date' }, { field: 'terms' }, { field: 'memo' }, { field: 'item' }, { field: 'item_description' },
      { field: 'item_quantity' }, { field: 'item_rate' }, { field: 'item_amount' }, { field: 'item_tax_code' }, { field: 'currency' },
    ],
  },
});
