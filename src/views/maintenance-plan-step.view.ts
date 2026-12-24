import { defineView } from '@objectstack/spec';

/** No menu opens it. The steps on the page of a plan take their order from it. */
export const MaintenancePlanStepViews = defineView({
  list: {
    label: 'All Plan Steps',
    type: 'grid',
    data: { provider: 'object', object: 'erp_maintenance_plan_step' },
    columns: [
      { field: 'maintenance_plan', link: true },
      { field: 'line_number' },
      { field: 'what' },
    ],
    sort: [{ field: 'position', order: 'asc' }],
  },
});
