import { defineView } from '@objectstack/spec';

/** No menu opens it. The steps on the page of a job take their order from it. */
export const MaintenanceJobStepViews = defineView({
  list: {
    label: 'All Job Steps',
    type: 'grid',
    data: { provider: 'object', object: 'erp_maintenance_job_step' },
    columns: [
      { field: 'maintenance_job', link: true },
      { field: 'line_number' },
      { field: 'what' },
      { field: 'result' },
      { field: 'note' },
      { field: 'repair' },
    ],
    sort: [{ field: 'position', order: 'asc' }],
  },
});
