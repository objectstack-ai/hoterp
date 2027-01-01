import { day, type Role } from '../fixtures/stock-company';

const MANAGER: Role[] = ['accountsManager'];
const ACCOUNTS: Role[] = ['accounts', ...MANAGER];
/**
 * Who may press which button of costs, closing and export: the table *Who may do what* of docs/stages/03/design.md. `on` is the record it is pressed on; a button without one is above the list. What Post does depends
 * on the kind of the entry. `says`: the answer to who may.
 */
export const PRESSED: { action: string; object: string; on?: 'added' | 'set' | 'posted' | 'reopening' | 'export' | 'cost' | 'settings'; asks?: Record<string, unknown>; may: Role[]; says: object }[] = [
  // Card 12
  { action: 'erp_post_cost_entry', object: 'erp_cost_entry', on: 'added', may: ACCOUNTS, says: { code: 'NO_LINES' } },
  { action: 'erp_post_cost_entry', object: 'erp_cost_entry', on: 'set', may: ['manager', ...MANAGER], says: { code: 'NO_LINES' } },
  { action: 'erp_reverse_cost_entry', object: 'erp_cost_entry', on: 'posted', may: MANAGER, says: { ok: true } },
  // Card 13
  { action: 'erp_what_it_costs', object: 'erp_item_cost', on: 'cost', may: ['manager', 'seesCosts', ...ACCOUNTS], says: { ok: true } },
  { action: 'erp_received_not_billed_on', object: 'erp_value_ledger', asks: { day: day(-1) }, may: ACCOUNTS, says: { ok: true } },
  { action: 'erp_billed_not_here_on', object: 'erp_value_ledger', asks: { day: day(-1) }, may: ACCOUNTS, says: { ok: true } },
  { action: 'erp_delivered_not_billed_on', object: 'erp_value_ledger', asks: { day: day(-1) }, may: ACCOUNTS, says: { code: 'COMPANY_CURRENCY_MISSING' } },
  { action: 'erp_delivered_not_billed_at_closing', object: 'erp_accounts_closing', on: 'reopening', may: ACCOUNTS, says: { code: 'COMPANY_CURRENCY_MISSING' } },
  // Card 14
  { action: 'erp_close_accounts', object: 'erp_accounts_closing', asks: { closed_through: day(-1) }, may: MANAGER, says: { code: 'ACCOUNTS_NOT_CLOSED' } },
  { action: 'erp_running_month', object: 'erp_accounts_closing', may: ACCOUNTS, says: { code: 'COMPANY_CURRENCY_MISSING' } },
  { action: 'erp_month_of_closing', object: 'erp_accounts_closing', on: 'reopening', may: ACCOUNTS, says: { code: 'REOPENING_WITHOUT_FIGURES' } },
  // Card 15
  { action: 'erp_make_accounting_export', object: 'erp_accounting_export', asks: { through: day(-1) }, may: ACCOUNTS, says: { ok: true } },
  { action: 'erp_take_export_back', object: 'erp_accounting_export', on: 'export', may: MANAGER, says: { code: 'EXPORT_NOT_MADE' } },
  // Outside work: rule 293 of docs/stages/05/design.md
  { action: 'erp_services_elsewhere', object: 'erp_settings', on: 'settings', may: ACCOUNTS, says: { ok: true } },
];
export const COST_BUTTONS = [...new Set(PRESSED.map(({ action }) => action))];
