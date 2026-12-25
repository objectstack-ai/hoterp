import { defineView } from '@objectstack/spec';

export const WorkCenterViews = defineView({
  list: {
    label: 'All Work Centers',
    type: 'grid',
    data: { provider: 'object', object: 'erp_work_center' },
    columns: [{ field: 'code', link: true }, { field: 'name' }, { field: 'hourly_rate' }, { field: 'supplier' }, { field: 'active' }],
    sort: [{ field: 'code', order: 'asc' }],
  },
});
