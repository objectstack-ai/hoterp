import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_suggestion' };
const filters = (...fields: string[]) => ({ element: 'dropdown' as const, fields: fields.map((field) => ({ field })) });
const once = (name: string, label: string, icon: string, needs: string) => ({ name, operation: 'custom' as const, execution: 'aggregate' as const, requiredPermissions: [needs], label, icon });
const ofKind = (value: 'order' | 'make') => [{ field: 'status', operator: 'equals' as const, value: 'open' }, { field: 'kind', operator: 'equals' as const, value }];
/** What waits and what is late first. A phone shows the first of the columns. */
const columns = [
  { field: 'item', link: true },
  { field: 'quantity' },
  { field: 'start_on' },
  { field: 'needed_on' },
  { field: 'ready_on' },
  { field: 'late_by' },
  { field: 'what_for' },
  { field: 'waits_for' },
  { field: 'minimum_only' },
  { field: 'item_code' },
  { field: 'warehouse' },
];
const toOrder = [once('erp_order_suggestions', 'Order', 'shopping-cart', 'erp_keep_purchase_orders'), once('erp_request_suggestions', 'Request', 'hand-helping', 'erp_work_with_plan')];
const toMake = [once('erp_make_suggestions', 'Make', 'factory', 'erp_keep_work_orders')];
const nothing = { title: 'Nothing suggested', message: 'What an item needs is here when it is planned by need and the plan has been calculated.' };
const mostUrgentFirst = { field: 'urgency', order: 'desc' as const };
const byDay = [{ field: 'start_on', order: 'asc' as const }, { field: 'item_code', order: 'asc' as const }];

export const SuggestionViews = defineView({
  list: {
    label: 'All Suggestions',
    type: 'grid',
    data,
    columns: [columns[0], { field: 'kind' }, ...columns.slice(1), { field: 'status' }],
    userFilters: filters('kind', 'status', 'item', 'warehouse', 'start_on'),
    sort: [mostUrgentFirst, ...byDay],
    userActions: { editInline: false },
    emptyState: nothing,
    bulkActionDefs: [...toOrder, ...toMake],
  },
  listViews: {
    to_order: {
      label: 'To Order',
      type: 'grid',
      data,
      columns: [...columns.slice(0, 3), { field: 'supplier' }, ...columns.slice(3)],
      filter: ofKind('order'),
      userFilters: filters('supplier', 'item', 'warehouse', 'start_on'),
      sort: [mostUrgentFirst, { field: 'supplier_name', order: 'asc' }, ...byDay],
      userActions: { editInline: false },
      emptyState: nothing,
      bulkActionDefs: toOrder,
    },
    to_make: {
      label: 'To Make',
      type: 'grid',
      data,
      columns,
      filter: ofKind('make'),
      userFilters: filters('item', 'warehouse', 'start_on'),
      sort: [mostUrgentFirst, ...byDay],
      userActions: { editInline: false },
      emptyState: nothing,
      bulkActionDefs: toMake,
    },
  },
});
