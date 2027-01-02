import { defineView } from '@objectstack/spec';

/** Rule 386 of docs/stages/07/design.md. In no menu: they are on the page of an item and of a shelf, and are imported here. */
export const UsualShelfViews = defineView({
  list: {
    label: 'Usual Shelves',
    type: 'grid',
    data: { provider: 'object', object: 'erp_usual_shelf' },
    columns: [{ field: 'item', link: true, width: 260 }, { field: 'warehouse' }, { field: 'shelf' }],
    userFilters: { element: 'dropdown', fields: [{ field: 'item' }, { field: 'warehouse' }] },
    // No search box: it would look in the row's own texts only and find no item.
    userActions: { search: false },
  },
});
