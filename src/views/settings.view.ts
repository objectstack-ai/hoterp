import { defineView } from '@objectstack/spec';

/** One row: it is opened from here. */
export const SettingsViews = defineView({
  list: {
    label: 'Settings',
    type: 'grid',
    data: { provider: 'object', object: 'erp_settings' },
    columns: [{ field: 'key', link: true }, { field: 'main_warehouse' }, { field: 'too_early_days' }, { field: 'less_needed_percent' }, { field: 'reserve_days_ahead' }],
    userActions: { editInline: false },
  },
});
