import { defineReport } from '@objectstack/spec/ui';

/** Rules 301 to 309 of docs/stages/07/design.md: what was there, what came and went and why, and what is there at the end. Read from the ledgers when it is opened; nothing is stored. */
const EXPORT = { formats: ['xlsx' as const, 'csv' as const] };
/** Quantities are never added up over items, so these are lists without totals. */
const quantities = {
  type: 'tabular' as const,
  dataset: 'erp_stock_summary',
  // Rule 306: a line whose every number is 0 is left out.
  hideZeroRows: true,
  dateRange: { dimension: 'ledger_date', defaultRange: 'this_month' as const, allowCustomRange: true },
  exportOptions: EXPORT,
};
const KINDS = ['bought', 'made', 'other_in', 'sold', 'used_in_making', 'other_out'];
const SUMMARY = ['at_start', ...KINDS, 'at_end'];
const inOrder = (...names: string[]) => names.map((by) => ({ by, direction: 'asc' as const }));

export const StockSummary = defineReport({
  ...quantities,
  name: 'erp_stock_summary',
  label: 'Stock Summary',
  description: 'A number is below zero when more was taken back than came or went. Goods moved between warehouses are left out.',
  rows: ['item', 'item_code', 'unit'],
  values: SUMMARY,
  order: inOrder('item_code'),
  userFilters: { dimensions: ['item', 'item_group'] },
});

export const StockSummaryByWarehouse = defineReport({
  ...quantities,
  name: 'erp_stock_summary_by_warehouse',
  label: 'Stock Summary by Warehouse',
  description: 'A number is below zero when more was taken back than came or went.',
  rows: ['item', 'item_code', 'warehouse', 'unit'],
  values: ['at_start', ...KINDS, 'moved_in', 'moved_out', 'at_end'],
  order: inOrder('item_code', 'warehouse'),
  userFilters: { dimensions: ['item', 'item_group', 'warehouse'] },
});

export const StockSummaryByBatch = defineReport({
  ...quantities,
  name: 'erp_stock_summary_by_batch',
  label: 'Stock Summary by Batch',
  description: 'Only items with batches. A number is below zero when more was taken back than came or went. Goods moved between warehouses are left out.',
  rows: ['item', 'item_code', 'batch', 'unit'],
  values: SUMMARY,
  runtimeFilter: { batch: { $ne: null } },
  order: inOrder('item_code', 'batch'),
  userFilters: { dimensions: ['item', 'item_group'] },
});

/** Rule 305: the values have a total, the quantities have none. PLATFORM-GAP objectstack-ai/objectstack#46774: the name and the code of an item each get a heading and a subtotal of their own. */
export const StockSummaryAtCost = defineReport({
  type: 'summary',
  name: 'erp_stock_summary_at_cost',
  label: 'Stock Summary at Cost',
  description: 'What was posted a short while ago may still be missing: costs are worked out every ten minutes. Until then the quantities can differ from Stock Summary.',
  dataset: 'erp_stock_summary_at_cost',
  rows: ['item', 'item_code', 'unit'],
  values: ['quantity_at_start', 'value_at_start', 'quantity_in', 'value_in', 'quantity_out', 'value_out', 'quantity_at_end', 'value_at_end'],
  hideZeroRows: true,
  order: inOrder('item_code'),
  dateRange: { dimension: 'value_date', defaultRange: 'this_month', allowCustomRange: true },
  userFilters: { dimensions: ['item', 'item_group'] },
  exportOptions: EXPORT,
});
