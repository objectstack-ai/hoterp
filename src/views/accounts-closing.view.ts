import { defineView } from '@objectstack/spec';

export const AccountsClosingViews = defineView({
  list: {
    label: 'All Closings', type: 'grid', data: { provider: 'object', object: 'erp_accounts_closing' }, sort: [{ field: 'created_at', order: 'desc' }],
    columns: [{ field: 'closed_through', link: true }, { field: 'from_day' }, { field: 'reopens' }, { field: 'closed_anyway' }, { field: 'open_differences' }, { field: 'open_corrections' }, { field: 'note' }, { field: 'created_by' }, { field: 'created_at' }],
    emptyState: { title: 'No closings', message: 'Press Close Accounts, and no bill, payment or cost is posted through that day any more.' },
  },
});
