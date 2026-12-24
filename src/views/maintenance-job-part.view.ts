import { defineView } from '@objectstack/spec';

/** No menu opens it. The parts on the page of a job take their order from it. */
export const MaintenanceJobPartViews = defineView({
  list: {
    label: 'All Job Parts',
    type: 'grid',
    data: { provider: 'object', object: 'erp_maintenance_job_part' },
    columns: [
      { field: 'maintenance_job', link: true },
      { field: 'line_number' },
      { field: 'item' },
      { field: 'quantity' },
      { field: 'movement_line' },
    ],
    sort: [{ field: 'position', order: 'asc' }],
  },
});
