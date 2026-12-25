import { defineReport } from '@objectstack/spec/ui';

export const StandstillsByMonth = defineReport({
  name: 'erp_standstills_by_month',
  label: 'Standstills by Month',
  description: 'How long and how often each machine stood still. All hours count in the month in which a standstill began.',
  type: 'summary',
  dataset: 'erp_equipment_standstill',
  rows: ['month', 'equipment'],
  values: ['hours', 'breakdowns', 'standstills'],
  // Every machine has a row in every month between the first and the last. Those without a standstill are left out.
  hideZeroRows: true,
  order: [{ by: 'month', direction: 'desc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
