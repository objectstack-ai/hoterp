import { defineReport } from '@objectstack/spec/ui';

/** Rule 82 of docs/stages/03/design.md. They open without a period, as Stock on a Past Date does, and both ends have to be entered. */
const margins = {
  type: 'summary' as const,
  dataset: 'erp_sales_margin',
  values: ['amount', 'cost', 'margin', 'left_out'],
  dateRange: { dimension: 'margin_date', defaultRange: 'custom' as const, allowCustomRange: true },
  exportOptions: { formats: ['xlsx' as const, 'csv' as const] },
};
const LEFT_OUT = 'Without tax. Lines whose cost is missing are left out of the amounts and counted beside them.';

export const MarginsByCustomer = defineReport({
  ...margins, name: 'erp_margins_by_customer', label: 'Margins by Customer', description: LEFT_OUT, rows: ['customer'], order: [{ by: 'customer', direction: 'asc' }],
});
export const MarginsByItem = defineReport({
  ...margins, name: 'erp_margins_by_item', label: 'Margins by Item', description: LEFT_OUT, rows: ['item', 'item_code'], order: [{ by: 'item_code', direction: 'asc' }],
});
export const MarginsByMonth = defineReport({
  ...margins, name: 'erp_margins_by_month', label: 'Margins by Month', description: LEFT_OUT, rows: ['month'], order: [{ by: 'month', direction: 'desc' }],
});
