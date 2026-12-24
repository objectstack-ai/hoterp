import { defineReport } from '@objectstack/spec/ui';

/**
 * PLATFORM-GAP: 19.0.0 lists every machine in every month between the first and the last, with zeros where it did not stand still. `hideZeroRows: true` leaves
 * those rows out as soon as the platform has it (objectstack-ai/objectstack#44467).
 */
export const StandstillsByMonth = defineReport({
  name: 'erp_standstills_by_month',
  label: 'Standstills by Month',
  description: 'How long and how often each machine stood still. All hours count in the month in which a standstill began.',
  type: 'summary',
  dataset: 'erp_equipment_standstill',
  rows: ['month', 'equipment'],
  values: ['hours', 'breakdowns', 'standstills'],
  order: [{ by: 'month', direction: 'desc' }],
  exportOptions: { formats: ['xlsx', 'csv'] },
});
