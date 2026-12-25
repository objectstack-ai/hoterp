import { defineView } from '@objectstack/spec';

const data = { provider: 'object' as const, object: 'erp_equipment' };
// A phone shows the first ones.
const columns = [
  { field: 'code', link: true },
  { field: 'name' },
  { field: 'standing_still_since' },
  { field: 'equipment_group' },
  { field: 'place' },
  { field: 'responsible' },
  { field: 'warranty_until' },
  { field: 'meter_value' },
  { field: 'meter_read_on' },
];
const filters = { element: 'dropdown' as const, fields: [{ field: 'equipment_group' }, { field: 'responsible' }] };
const sort = [{ field: 'code', order: 'asc' as const }];

export const EquipmentViews = defineView({
  list: {
    label: 'Active Equipment',
    type: 'grid',
    data,
    columns,
    filter: [{ field: 'active', operator: 'equals', value: true }],
    userFilters: filters,
    sort,
  },
  listViews: {
    standing_still: {
      label: 'Standing Still',
      type: 'grid',
      data,
      columns,
      filter: [{ field: 'standing_still_since', operator: 'is_not_null' }],
      sort: [{ field: 'standing_still_since', order: 'asc' }],
    },
    all: { label: 'All Equipment', type: 'grid', data, columns: [...columns, { field: 'active' }], userFilters: filters, sort },
  },
});
