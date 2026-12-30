import { defineReport } from '@objectstack/spec/ui';

/** The value ledger summed up to a chosen day, as Stock on a Past Date does it with the stock ledger. The quantities are in that report: a total over pieces and kilograms says nothing. */
export const StockValueOnADay = defineReport({
  name: 'erp_stock_value_on_a_day',
  label: 'Stock Value on a Day',
  description: 'Enter only the second date: the day you want. With the first one too, it shows the change between them.',
  type: 'summary',
  dataset: 'erp_value_ledger',
  rows: ['item', 'item_code'],
  hideSubtotals: true, // the code only describes the item
  values: ['value'],
  // What had all left by that day was worth nothing.
  hideZeroRows: true,
  order: [{ by: 'item_code', direction: 'asc' }],
  dateRange: { dimension: 'value_date', defaultRange: 'custom', allowCustomRange: true },
  exportOptions: { formats: ['xlsx', 'csv'] },
});
