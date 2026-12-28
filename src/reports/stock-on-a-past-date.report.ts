import { defineReport } from '@objectstack/spec/ui';

/**
 * The ledger summed up to a chosen day: what was in stock at the end of it. It opens without a period, which shows what is on hand now.
 * An end without a beginning counts everything through that day.
 * A table without totals: a summary would add pieces and kilograms, which the platform refuses.
 */
export const StockOnAPastDate = defineReport({
  name: 'erp_stock_on_a_past_date',
  label: 'Stock on a Past Date',
  // Short enough to be read in full on a screen of 1280, because it says what to do.
  description: 'Enter only the second date: the day you want. With the first one too, it shows the change between them.',
  type: 'tabular',
  dataset: 'erp_stock_ledger',
  rows: ['item', 'item_code', 'warehouse', 'unit'],
  values: ['quantity'],
  // What came and went again by that day was not in stock.
  hideZeroRows: true,
  order: [{ by: 'item_code', direction: 'asc' }],
  dateRange: { dimension: 'ledger_date', defaultRange: 'custom', allowCustomRange: true },
  exportOptions: { formats: ['xlsx', 'csv'] },
});
