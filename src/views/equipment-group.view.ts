import { defineView } from '@objectstack/spec';

export const EquipmentGroupViews = defineView({
  list: {
    label: 'All Groups',
    type: 'grid',
    data: { provider: 'object', object: 'erp_equipment_group' },
    columns: [{ field: 'name', link: true }],
    sort: [{ field: 'name', order: 'asc' }],
  },
});
