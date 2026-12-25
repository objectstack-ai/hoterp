import { defineView } from '@objectstack/spec';

const grid = (object: string) => ({ type: 'grid' as const, data: { provider: 'object' as const, object }, userActions: { editInline: false } });
const filters = (...fields: string[]) => ({ element: 'dropdown' as const, fields: fields.map((field) => ({ field })) });
const messages = [
  { field: 'document', link: true },
  { field: 'kind' },
  { field: 'item' },
  { field: 'quantity' },
  { field: 'day' },
  { field: 'wanted_on' },
  { field: 'wanted_quantity' },
  { field: 'warehouse' },
];
const SEEN = { name: 'erp_see_plan_messages', operation: 'custom' as const, execution: 'aggregate' as const, label: 'Seen', icon: 'eye' };
const byKind = [{ field: 'kind', order: 'asc' as const }, { field: 'item_code', order: 'asc' as const }, { field: 'day', order: 'asc' as const }];

/** One row: when the plan that stands was calculated, and which warehouses it covers. */
export const PlanViews = defineView({
  list: { ...grid('erp_plan'), label: 'The Plan', columns: [{ field: 'key', link: true }, { field: 'calculated_at' }, { field: 'places' }, { field: 'left_out' }] },
});

export const PlanningRunViews = defineView({
  list: {
    ...grid('erp_planning_run'),
    label: 'All Runs',
    columns: [
      { field: 'run_number', link: true }, { field: 'status' }, { field: 'ended_at' }, { field: 'why_it_failed' }, { field: 'asked_by' }, { field: 'asked_at' }, { field: 'items' },
      { field: 'suggestions' }, { field: 'messages' }, { field: 'not_planned' },
    ],
    sort: [{ field: 'asked_at', order: 'desc' }],
  },
});

export const PlanMessageViews = defineView({
  list: { ...grid('erp_plan_message'), label: 'All Messages', columns: [...messages, { field: 'seen_by' }, { field: 'seen_at' }], userFilters: filters('kind', 'item', 'warehouse'), sort: byKind },
  listViews: {
    to_see: {
      ...grid('erp_plan_message'),
      label: 'Messages',
      columns: messages,
      filter: [{ field: 'seen_at', operator: 'is_null' }],
      userFilters: filters('kind', 'item', 'warehouse'),
      sort: byKind,
      bulkActionDefs: [SEEN],
    },
  },
});

export const PlanLateLineViews = defineView({
  list: {
    ...grid('erp_plan_late_line'),
    label: 'Late for Customers',
    columns: [
      { field: 'document', link: true }, { field: 'customer' }, { field: 'day' }, { field: 'possible_on' }, { field: 'item' }, { field: 'quantity' }, { field: 'waits_for' }, { field: 'warehouse' },
    ],
    userFilters: filters('customer', 'item', 'warehouse'),
    sort: [{ field: 'day', order: 'asc' }, { field: 'document', order: 'asc' }],
  },
});

const items = [{ field: 'item', link: true }, { field: 'item_code' }, { field: 'warehouse' }];
export const PlanItemViews = defineView({
  list: { ...grid('erp_plan_item'), label: 'All Planned Items', columns: [...items, { field: 'cover' }, { field: 'problem' }], userFilters: filters('item', 'warehouse'), sort: [{ field: 'item_code', order: 'asc' }] },
  listViews: {
    could_not_be_planned: {
      ...grid('erp_plan_item'),
      label: 'Could Not Be Planned',
      columns: [items[0], { field: 'problem' }, ...items.slice(1), { field: 'cover' }],
      filter: [{ field: 'problem', operator: 'is_not_null' }],
      userFilters: filters('item', 'warehouse'),
      sort: [{ field: 'item_code', order: 'asc' }],
    },
  },
});
