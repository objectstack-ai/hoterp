import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_shelf' };
/** The walking order (rule 382 of docs/stages/07/design.md). */
const sort = [{ field: 'place', order: 'asc' as const }];

export const ShelfViews = defineView({
  // The page of each, and the drawer beside the list, says what lies there.
  list: {
    label: 'By Shelf',
    type: 'grid',
    data,
    columns: [{ field: 'code', link: true }, { field: 'path' }, { field: 'warehouse' }, { field: 'name' }, { field: 'walk_number' }, { field: 'used' }, { field: 'active' }],
    sort,
    userFilters: { element: 'dropdown', fields: [{ field: 'warehouse' }, { field: 'active' }] },
    rowActions: ['erp_what_lies_here'],
  },
  listViews: {
    tree: {
      label: 'Tree',
      type: 'tree',
      data,
      columns: [{ field: 'code' }, { field: 'warehouse' }, { field: 'name' }, { field: 'walk_number' }, { field: 'active' }],
      tree: { parentField: 'stands_in', labelField: 'code', fields: ['warehouse', 'name', 'walk_number', 'active'], defaultExpandedDepth: 0 },
      sort,
      pagination: { pageSize: 2000 }, // as many as the platform loads for a tree, and 100 without this
    },
  },
});
