import { defineView } from '@objectstack/spec';

export const StockLedgerViews = defineView({
  list: {
    label: 'All Rows',
    type: 'grid',
    data: { provider: 'object', object: 'erp_stock_ledger' },
    columns: [
      { field: 'posted_at' },
      { field: 'source_document_number', link: true },
      { field: 'item', width: 200 },
      { field: 'item_code' },
      { field: 'warehouse' },
      // A screen of 1280 shows the columns up to this one in full.
      { field: 'quantity' },
      { field: 'ledger_date' },
      { field: 'batch' },
      { field: 'reason' },
      // For the export, which writes a quantity without its unit.
      { field: 'unit', hidden: true },
      { field: 'source_line_number', hidden: true },
      { field: 'source_line', hidden: true },
      { field: 'reverses', hidden: true },
      { field: 'posted_by', hidden: true },
    ],
    sort: [{ field: 'posted_at', order: 'desc' }],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }, { field: 'reason' }] },
    userActions: { editInline: false },
  },
});
