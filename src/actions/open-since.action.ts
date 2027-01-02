import { defineAction } from '@objectstack/spec/ui';

/** Rule 411 of docs/stages/07/design.md: from the reminder to the closing. A tile cannot link anywhere but to what it counts. */
const link = { type: 'url' as const, icon: 'lock', variant: 'primary' as const, locations: ['record' as const] };
export const GoToStockClosings = defineAction({ ...link, name: 'erp_go_to_stock_closings', label: 'Close Stock', objectName: 'erp_stock_open', target: '/apps/erp_app/erp_stock_closing', description: 'Opens the closings of stock.' });
export const GoToAccountsClosings = defineAction({ ...link, name: 'erp_go_to_accounts_closings', label: 'Close Accounts', objectName: 'erp_accounts_open', target: '/apps/erp_app/erp_accounts_closing', description: 'Opens the closings of the accounts.' });
