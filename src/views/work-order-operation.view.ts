import { defineView } from '@objectstack/spec';
import { DELETE_TICKED } from './buttons-of-all.js';

const data = { provider: 'object' as const, object: 'erp_work_order_operation' };

/**
 * *Outside Work* of docs/stages/05/design.md, *Screens*: four lists of outside operations, by the supplier's name. A phone shows the
 * operation, its order, the supplier and the first number, and the rest on its page. A list compares a field with a value and not with another field, so what each asks for is a number of its own (`numbersOf` in
 * src/production/order-numbers.ts). ⛔ Sorted by the name and not by the supplier: a list sorts a link by its id.
 */
const outside = (label: string, columns: string[], filter: { field: string; operator: 'greater_than'; value: number } | { field: string; operator: 'equals'; value: boolean }) => ({
  label,
  type: 'grid' as const,
  data,
  columns: [{ field: 'title', link: true }, ...['work_order', 'supplier_name', columns[0], 'product', ...columns.slice(1), 'service'].map((field) => ({ field }))],
  filter: [{ field: 'service', operator: 'is_not_null' as const }, filter],
  userFilters: { element: 'dropdown' as const, fields: [{ field: 'supplier' }, { field: 'work_center' }, { field: 'due_on', type: 'date-range' as const }] },
  sort: [{ field: 'supplier_name', order: 'asc' as const }, { field: 'due_on', order: 'asc' as const }],
  userActions: { editInline: false },
});

const bulkActionDefs = [{ name: 'erp_order_outside_work', operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: ['erp_keep_purchase_orders'], label: 'Order Outside Work', icon: 'shopping-cart' }];

/** *To Do*: what can be done now, the earliest due date first and orders without one last. Both numbers are zero unless the order is released. Card 8 owns this file. */
export const WorkOrderOperationViews = defineView({
  // No menu opens this one. The operations on an order's page take their order from it.
  list: {
    label: 'All Operations',
    type: 'grid',
    data,
    columns: [
      { field: 'work_order', link: true }, { field: 'operation_number' }, { field: 'name' }, { field: 'work_center' }, { field: 'good_quantity' }, { field: 'scrapped_quantity' },
      { field: 'to_inspect_quantity' }, { field: 'held_quantity' }, { field: 'ready_quantity' }, { field: 'left_to_do_quantity' },
    ],
    sort: [{ field: 'operation_number', order: 'asc' }],
    bulkActionDefs: [...bulkActionDefs, DELETE_TICKED],
  },
  listViews: {
    to_do: {
      label: 'To Do',
      type: 'grid',
      data,
      // A phone shows the first of them.
      columns: [
        { field: 'title', link: true }, { field: 'work_order' }, { field: 'product' }, { field: 'ready_quantity' }, { field: 'due_on' }, { field: 'work_center' },
        { field: 'to_inspect_quantity' }, { field: 'held_quantity' }, { field: 'left_to_do_quantity' },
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
      ...outside('Outside: To Order', ['to_order_quantity', 'left_to_do_quantity', 'on_order_quantity', 'due_on'], { field: 'to_order_quantity', operator: 'greater_than', value: 0 }),
      bulkActionDefs,
    },
    outside_to_send: outside('Outside: To Send', ['to_send_quantity', 'due_on', 'on_order_quantity'], { field: 'something_to_send', operator: 'equals', value: true }),
    outside_at_supplier: outside(
      'Outside: At the Supplier', ['at_supplier_quantity', 'at_supplier_since', 'expected_on', 'materials_out', 'due_on'], { field: 'at_supplier_quantity', operator: 'greater_than', value: 0 },
    ),
    outside_not_needed: {
      ...outside('Outside: Not Needed Any More', ['not_needed_quantity', 'on_order_quantity', 'left_to_do_quantity'], { field: 'not_needed_quantity', operator: 'greater_than', value: 0 }),
      // ⛔ No filter by service: an operation that is done in the house by now can still be on order (rule 278).
      filter: [{ field: 'not_needed_quantity', operator: 'greater_than', value: 0 }],
    },
  },
});
