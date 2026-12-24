import { defineDataset } from '@objectstack/spec/ui';

export const StockLedgerDataset = defineDataset({
  name: 'erp_stock_ledger',
  label: 'Stock Ledger',
  object: 'erp_stock_ledger',
  include: ['item'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that moved.', synonyms: ['product', 'article'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the item that moved.', synonyms: ['article number'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it moved.', synonyms: ['location', 'store'] },
    // Quantities are added per unit only, so whatever shows a quantity shows this too.
    { name: 'unit', field: 'unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
    { name: 'ledger_date', field: 'ledger_date', type: 'date', label: 'Date', description: 'The day of the document.', synonyms: ['day'] },
    { name: 'reason', field: 'reason', type: 'string', label: 'Reason', description: 'Why it came in or went out.', synonyms: ['cause'] },
  ],
  measures: [
    {
      name: 'quantity',
      aggregate: 'sum',
      field: 'quantity',
      // Without it a sum is cut to two decimals, on the screen and in the CSV. A quantity has up to five.
      format: '0,0.[00000]',
      label: 'Quantity',
      description: "What came in less what went out, in each item's base unit. Up to a day, it is the stock at the end of that day.",
      synonyms: ['stock', 'on hand'],
    },
  ],
});
