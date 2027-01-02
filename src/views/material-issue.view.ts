import { defineView } from '@objectstack/spec';
import { CORRECTS } from './corrections.js';

const data = { provider: 'object' as const, object: 'erp_material_issue' };
const columns = [
  { field: 'issue_number', link: true }, { field: 'work_order' }, { field: 'kind' }, { field: 'status' }, { field: 'issue_date' }, { field: 'warehouse' }, { field: 'reverses' }, { field: 'corrects' }, { field: 'corrected_by' },
];
const sort = [{ field: 'issue_number', order: 'desc' as const }];

export const MaterialIssueViews = defineView({
  list: { label: 'All Issues and Returns', type: 'grid', data, columns, sort },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }] },
    corrections: { label: 'Corrections Not Posted', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }, CORRECTS] },
  },
});

/** No menu opens it. The lines on the page of the document take their order from it. */
export const MaterialIssueLineViews = defineView({
  list: {
    label: 'All Lines',
    type: 'grid',
    data: { provider: 'object', object: 'erp_material_issue_line' },
    columns: [
      { field: 'material_issue', link: true }, { field: 'line_number' }, { field: 'item' }, { field: 'batch' }, { field: 'quantity' }, { field: 'base_quantity' }, { field: 'material' },
    ],
    sort: [{ field: 'line_number', order: 'asc' }],
  },
});
