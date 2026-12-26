import { defineReport } from '@objectstack/spec/ui';

/**
 * Rule 219: finished inspections of what was received, not those of goods that were inspected again, and none whose receipt was reversed. Goods without a supplier are
 * in a row of their own. Pieces of outside work are what the workshop made and what a supplier delivered, so they are here too, under the product. Both reports are tables, because these have no totals: those of a summary would add pieces to litres.
 */
export const SupplierQuality = defineReport({
  name: 'erp_supplier_quality',
  label: 'Supplier Quality',
  description: 'How much of what each supplier delivered was inspected, and how much of it was not OK in the end.',
  type: 'tabular',
  dataset: 'erp_inspection',
  rows: ['supplier', 'item', 'unit', 'month'],
  values: ['inspected', 'not_ok', 'not_ok_share'],
  runtimeFilter: { status: 'done', hold: null, source_reversed: { $ne: true }, $or: [{ kind: 'received' }, { kind: 'made', supplier: { $ne: null } }] },
  order: [{ by: 'supplier', direction: 'asc' }, { by: 'item', direction: 'asc' }, { by: 'month', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});

/**
 * What a second inspection held was counted before. Goods and pieces are apart, because the second are no stock. A hold by hand has no inspection, and a filter on what
 * its inspection says would leave it out.
 */
export const HoldReasons = defineReport({
  name: 'erp_hold_reasons',
  label: 'Reasons',
  description: 'Why goods were held, without what turned out to be good after all.',
  type: 'tabular',
  dataset: 'erp_hold',
  rows: ['reason', 'kind', 'unit', 'month'],
  values: ['held', 'holds'],
  runtimeFilter: { status: { $ne: 'cancelled' }, $or: [{ inspection: null }, { 'inspection.hold': null }] },
  order: [{ by: 'month', direction: 'asc' }, { by: 'reason', direction: 'asc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
