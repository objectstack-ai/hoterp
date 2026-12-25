import { defineReport } from '@objectstack/spec/ui';

/**
 * Rule 219: finished inspections of what was received, not those of goods that were inspected again, and none whose receipt was reversed. Goods without a supplier are
 * in a row of their own. ⛔ Card 6 finishes both reports.
 */
export const SupplierQuality = defineReport({
  name: 'erp_supplier_quality',
  label: 'Supplier Quality',
  description: 'How much of what each supplier delivered was inspected, and how much of it was not OK in the end.',
  type: 'summary',
  dataset: 'erp_inspection',
  rows: ['supplier', 'item', 'unit', 'month'],
  values: ['inspected', 'not_ok', 'not_ok_share'],
  runtimeFilter: { status: 'done', kind: 'received', hold: null, source_reversed: { $ne: true } },
  order: [{ by: 'supplier', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});

/** What a second inspection held was counted before. Goods and pieces are apart, because the second are no stock. */
export const HoldReasons = defineReport({
  name: 'erp_hold_reasons',
  label: 'Reasons',
  description: 'Why goods were held, without what turned out to be good after all.',
  type: 'summary',
  dataset: 'erp_hold',
  rows: ['reason', 'kind', 'unit', 'month'],
  values: ['held', 'holds'],
  runtimeFilter: { status: { $ne: 'cancelled' }, 'inspection.hold': null },
  order: [{ by: 'reason', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
