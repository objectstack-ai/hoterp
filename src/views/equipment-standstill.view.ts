import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_equipment_standstill' };
const columns = [
  { field: 'equipment', link: true },
  { field: 'started_at' },
  { field: 'ended_at' },
  { field: 'hours' },
  { field: 'cause' },
  { field: 'maintenance_job' },
];
const sort = [{ field: 'started_at', order: 'desc' as const }];

export const EquipmentStandstillViews = defineView({
  list: {
    label: 'All Standstills',
    type: 'grid',
    data,
    columns,
    userFilters: { element: 'dropdown', fields: [{ field: 'equipment' }, { field: 'cause' }, { field: 'started_at', type: 'date-range' }] },
    sort,
  },
  listViews: {
    going_on: { label: 'Going On', type: 'grid', data, columns, filter: [{ field: 'ended_at', operator: 'is_null' }], sort },
  },
});
