import { defineView } from '@objectstack/spec';

/** No menu opens it. The parts on the page of a plan take their order from it. */
export const MaintenancePlanPartViews = defineView({
  list: {
    label: 'All Plan Parts',
    type: 'grid',
    data: { provider: 'object', object: 'erp_maintenance_plan_part' },
    columns: [
      { field: 'maintenance_plan', link: true },
      { field: 'line_number' },
      { field: 'item' },
      { field: 'quantity' },
    ],
    sort: [{ field: 'position', order: 'asc' }],
  },
});
