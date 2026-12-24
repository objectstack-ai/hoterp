import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_work_order_operation' };

/** *To Do*: what can be done now, the earliest due date first and orders without one last. Both numbers are zero unless the order is released. Card 8 owns this file. */
export const WorkOrderOperationViews = defineView({
  // No menu opens this one. The operations on an order's page take their order from it.
  list: {
    label: 'All Operations',
    type: 'grid',
    data,
    columns: [
      { field: 'work_order', link: true }, { field: 'operation_number' }, { field: 'name' }, { field: 'work_center' }, { field: 'good_quantity' }, { field: 'scrapped_quantity' },
      { field: 'ready_quantity' }, { field: 'left_to_do_quantity' },
    ],
    sort: [{ field: 'operation_number', order: 'asc' }],
  },
  listViews: {
    to_do: {
      label: 'To Do',
      type: 'grid',
      data,
      // A phone shows the first of them.
      columns: [
        { field: 'title', link: true }, { field: 'product' }, { field: 'ready_quantity' }, { field: 'due_on' }, { field: 'work_center' }, { field: 'work_order' }, { field: 'left_to_do_quantity' },
      ],
      filter: [
        { field: 'reported', operator: 'equals', value: true },
        { field: 'ready_quantity', operator: 'greater_than', value: 0 },
        { field: 'left_to_do_quantity', operator: 'greater_than', value: 0 },
      ],
      userFilters: { element: 'dropdown', fields: [{ field: 'work_center' }, { field: 'due_on', type: 'date-range' }] },
      sort: [{ field: 'due_on', order: 'asc' }],
      userActions: { editInline: false },
    },
  },
});
