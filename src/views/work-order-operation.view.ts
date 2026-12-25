import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_work_order_operation' };

/**
 * *Outside Work* of docs/stages/05/design.md, *Screens*: four lists of outside operations, by supplier. A phone shows the first columns. **Card 10 of 5B owns the
 * four**, and says exactly what is on them: a list compares a field with a value and not with another field, so *what is left less what is on order* and *at the
 * supplier* have to be numbers of their own first.
 */
const outside = (label: string, columns: string[], ...filter: { field: string; operator: 'greater_than' | 'equals'; value: number }[]) => ({
  label,
  type: 'grid' as const,
  data,
  columns: [{ field: 'title', link: true }, ...['product', 'supplier', ...columns, 'work_order', 'service'].map((field) => ({ field }))],
  filter: [{ field: 'service', operator: 'is_not_null' as const }, ...filter],
  userFilters: { element: 'dropdown' as const, fields: [{ field: 'supplier' }, { field: 'work_center' }, { field: 'due_on', type: 'date-range' as const }] },
  sort: [{ field: 'supplier', order: 'asc' as const }, { field: 'due_on', order: 'asc' as const }],
  userActions: { editInline: false },
});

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
        { field: 'service', operator: 'is_null' }, // an outside operation is reported by its receipt (rule 277 of docs/stages/05/design.md)
        { field: 'reported', operator: 'equals', value: true },
        { field: 'ready_quantity', operator: 'greater_than', value: 0 },
        { field: 'left_to_do_quantity', operator: 'greater_than', value: 0 },
      ],
      userFilters: { element: 'dropdown', fields: [{ field: 'work_center' }, { field: 'due_on', type: 'date-range' }] },
      sort: [{ field: 'due_on', order: 'asc' }],
      userActions: { editInline: false },
    },
    outside_to_order: {
      ...outside('Outside: To Order', ['left_to_do_quantity', 'on_order_quantity', 'due_on'], { field: 'left_to_do_quantity', operator: 'greater_than', value: 0 }),
      bulkActionDefs: [{ name: 'erp_order_outside_work', operation: 'custom', execution: 'aggregate', label: 'Order Outside Work', icon: 'shopping-cart' }],
    },
    outside_to_send: outside('Outside: To Send', ['ready_quantity', 'sent_quantity', 'due_on'], { field: 'ready_quantity', operator: 'greater_than', value: 0 }),
    outside_at_supplier: outside('Outside: At the Supplier', ['sent_quantity', 'good_quantity', 'scrapped_quantity', 'due_on'], { field: 'sent_quantity', operator: 'greater_than', value: 0 }),
    outside_not_needed: outside(
      'Outside: Not Needed Any More', ['on_order_quantity', 'left_to_do_quantity'],
      { field: 'on_order_quantity', operator: 'greater_than', value: 0 }, { field: 'left_to_do_quantity', operator: 'equals', value: 0 },
    ),
  },
});
