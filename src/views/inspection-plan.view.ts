import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_inspection_plan' };
const columns = [{ field: 'name', link: true }, { field: 'responsible' }, { field: 'look_at_percent' }, { field: 'look_at_least' }];
const sort = [{ field: 'name', order: 'asc' as const }];

export const InspectionPlanViews = defineView({
  list: { label: 'Active Inspection Plans', type: 'grid', data, columns, filter: [{ field: 'active', operator: 'equals', value: true }], sort },
  listViews: { all: { label: 'All Inspection Plans', type: 'grid', data, columns: [...columns, { field: 'active' }], sort } },
});

/** No menu opens these two. The checks on the page of a plan and of an inspection take their order from them. */
export const InspectionPlanCheckViews = defineView({
  list: {
    label: 'All Checks of Plans',
    type: 'grid',
    data: { provider: 'object', object: 'erp_inspection_plan_check' },
    columns: ['inspection_plan', 'line_number', 'what', 'kind', 'lowest', 'highest', 'unit', 'pieces', 'device_needed'].map((field) => ({ field, link: field === 'inspection_plan' })),
    sort: [{ field: 'position', order: 'asc' }],
  },
});
export const InspectionCheckViews = defineView({
  list: {
    label: 'All Checks',
    type: 'grid',
    data: { provider: 'object', object: 'erp_inspection_check' },
    columns: ['inspection', 'line_number', 'what', 'piece', 'value', 'result', 'lowest', 'highest', 'unit', 'device_needed', 'device', 'note'].map((field) => ({ field, link: field === 'inspection' })),
    sort: [{ field: 'position', order: 'asc' }],
  },
});
