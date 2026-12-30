import { defineView } from '@objectstack/spec';

/** What a click on the reminder to close lists: rule 411 of docs/stages/07/design.md. */
const openSince = (object: 'erp_stock_open' | 'erp_accounts_open') => defineView({
  list: {
    label: 'All', type: 'grid', data: { provider: 'object', object }, columns: [{ field: 'open_since', link: true }, { field: 'closed_through' }, { field: 'remind_from' }],
    emptyState: { title: 'Nothing was posted yet', message: 'Since when it is open is said from the first document on.' },
  },
});
export const StockOpenViews = openSince('erp_stock_open');
export const AccountsOpenViews = openSince('erp_accounts_open');
