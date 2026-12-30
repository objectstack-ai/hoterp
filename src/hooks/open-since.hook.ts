import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { openSinceAnew } from '../logic/accounts/open-since.js';

/** Rule 411 of docs/stages/07/design.md: the reminder goes with the closing. As the system, because whoever closes stock does not read the closings of the accounts. */
const anew = { runAs: 'system' as const, onError: 'abort' as const, handler: openSinceAnew, capabilities: ['api.read' as const, 'api.write' as const], timeoutMs: 30_000 };
export const StockClosedAnew = defineHook({ ...anew, name: 'erp_stock_open_since', label: 'Stock is open since another day after a closing', object: 'erp_stock_closing', events: ['afterInsert'] });
export const AccountsClosedAnew = defineHook({ ...anew, name: 'erp_accounts_open_since', label: 'Accounts are open since another day after a closing', object: 'erp_accounts_closing', events: ['afterInsert'] });
export const OtherDaysToRemind = defineHook({
  ...anew, name: 'erp_other_days_to_remind', label: 'The reminder to close follows Settings', object: 'erp_settings', events: ['afterUpdate'],
  condition: P`record.remind_stock_after != previous.remind_stock_after || record.remind_accounts_after != previous.remind_accounts_after`,
});
