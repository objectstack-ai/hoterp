import { defineReport } from '@objectstack/spec/ui';

/**
 * A report and not a list of batches: a list cannot leave out the batches that are used up, and a list of what is on hand cannot be
 * filtered by the expiry of the batch. A table without totals, like Stock on a Past Date.
 */
export const ExpiringBatches = defineReport({
  name: 'erp_expiring_batches',
  label: 'Batches Expiring Soon',
  description: 'Batches on hand that expire within 30 days, by warehouse. The one that expires first is at the top.',
  type: 'tabular',
  dataset: 'erp_stock_balance',
  rows: ['batch_expires_on', 'item', 'batch', 'warehouse', 'unit'],
  values: ['on_hand'],
  runtimeFilter: { on_hand: { $gt: 0 }, batch_expires_on: { $gte: '{today}', $lte: '{30_days_from_now}' } },
  order: [{ by: 'batch_expires_on', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
