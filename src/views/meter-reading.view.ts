import { defineView } from '@objectstack/spec';

export const MeterReadingViews = defineView({
  list: {
    label: 'All Readings',
    type: 'grid',
    data: { provider: 'object', object: 'erp_meter_reading' },
    // A phone shows the first ones.
    columns: [{ field: 'equipment', link: true }, { field: 'read_on' }, { field: 'value' }, { field: 'run' }, { field: 'new_meter' }, { field: 'maintenance_job' }, { field: 'created_by' }],
    userFilters: { element: 'dropdown', fields: [{ field: 'equipment' }, { field: 'read_on', type: 'date-range' }] },
    sort: [{ field: 'read_on', order: 'desc' }, { field: 'entry', order: 'desc' }],
  },
});
