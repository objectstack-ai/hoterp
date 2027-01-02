import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_bill_of_materials' };
// Named by the product first: a phone shows the first columns.
const columns = [{ field: 'name', link: true }, { field: 'status' }, { field: 'item_code' }, { field: 'version' }, { field: 'makes' }, { field: 'note' }];
const sort = [
  { field: 'item_code', order: 'asc' as const },
  { field: 'version', order: 'desc' as const },
];
const bulkActionDefs = [{ name: 'erp_activate_bill', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_bills'], label: 'Activate', icon: 'check' }];

export const BillOfMaterialsViews = defineView({
  list: { label: 'Active Bills of Materials', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'active' }] },
  listViews: {
    drafts: { label: 'Drafts', type: 'grid', data, columns, sort, filter: [{ field: 'status', operator: 'equals', value: 'draft' }], bulkActionDefs },
    all: { label: 'All Bills of Materials', type: 'grid', data, columns, sort, bulkActionDefs },
  },
});

/** No menu opens these two. The lines and operations on the page of a bill take their order from them. */
export const BillOfMaterialsLineViews = defineView({
  list: {
    label: 'All Lines',
    type: 'grid',
    data: { provider: 'object', object: 'erp_bill_of_materials_line' },
    columns: [
      { field: 'bill', link: true }, { field: 'line_number' }, { field: 'item' }, { field: 'quantity' }, { field: 'waste_percent' }, { field: 'how_taken' }, { field: 'operation' },
    ],
    sort: [{ field: 'line_number', order: 'asc' }],
  },
});
export const BillOfMaterialsOperationViews = defineView({
  list: {
    label: 'All Operations',
    type: 'grid',
    data: { provider: 'object', object: 'erp_bill_of_materials_operation' },
    columns: [{ field: 'bill', link: true }, { field: 'operation_number' }, { field: 'name' }, { field: 'work_center' }, { field: 'setup_minutes' }, { field: 'minutes' }, { field: 'reported' }, { field: 'service' }],
    sort: [{ field: 'operation_number', order: 'asc' }],
  },
});
