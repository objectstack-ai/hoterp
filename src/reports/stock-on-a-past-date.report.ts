import { defineReport } from '@objectstack/spec/ui';

/**
 * The ledger summed up to a chosen day: what was in stock at the end of it. It opens without a period, which shows what is on hand now.
 * The date picker counts nothing out before both ends are entered (docs/stages/01/trials.md).
 * A table without totals: a summary would add pieces and kilograms, which the platform refuses.
 */
export const StockOnAPastDate = defineReport({
  name: 'erp_stock_on_a_past_date',
  label: 'Stock on a Past Date',
  description: 'What was in stock at the end of a day, by item and warehouse. Choose Custom, enter a start before your first movement and the day as the end.',
  type: 'tabular',
  dataset: 'erp_stock_ledger',
  rows: ['item', 'warehouse', 'unit'],
  values: ['quantity'],
  dateRange: { dimension: 'ledger_date', defaultRange: 'custom', allowCustomRange: true },
  exportOptions: { formats: ['xlsx', 'csv'] },
});
