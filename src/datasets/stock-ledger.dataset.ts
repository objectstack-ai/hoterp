import { defineDataset } from '@objectstack/spec/ui';

export const StockLedgerDataset = defineDataset({
  name: 'erp_stock_ledger',
  label: 'Stock Ledger',
  object: 'erp_stock_ledger',
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that moved.', synonyms: ['product', 'article'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it moved.', synonyms: ['location', 'store'] },
    { name: 'ledger_date', field: 'ledger_date', type: 'date', label: 'Date', description: 'The day of the document.', synonyms: ['day'] },
    { name: 'reason', field: 'reason', type: 'string', label: 'Reason', description: 'Why it came in or went out.', synonyms: ['cause'] },
  ],
  measures: [
    {
      name: 'quantity',
      aggregate: 'sum',
      field: 'quantity',
      label: 'Quantity',
      description: "What came in less what went out, in each item's base unit. Up to a day, it is the stock at the end of that day.",
      synonyms: ['stock', 'on hand'],
    },
  ],
});
