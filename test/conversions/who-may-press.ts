import type { Role } from '../fixtures/stock-company';

const STOCK: Role[] = ['clerk', 'manager'];
const COSTS: Role[] = ['manager', 'seesCosts', 'accounts', 'accountsManager'];
/** Who may press which button of conversions: *Who may do what* of part 7D of docs/stages/07/design.md. `on` is the record it is pressed on; the report is above the list. `says`: the answer to who may. */
export const PRESSED: { action: string; object: string; on?: 'draft' | 'posted' | 'balance'; may: Role[]; says: object }[] = [
  { action: 'erp_post_conversion', object: 'erp_conversion', on: 'draft', may: STOCK, says: { code: 'NO_LINES' } },
  { action: 'erp_fill_in_conversion_batches', object: 'erp_conversion', on: 'draft', may: STOCK, says: { ok: true } },
  { action: 'erp_fill_in_conversion', object: 'erp_conversion', on: 'draft', may: STOCK, says: { ok: true } },
  { action: 'erp_copy_conversion', object: 'erp_conversion', on: 'posted', may: STOCK, says: { ok: true } },
  { action: 'erp_reverse_conversion', object: 'erp_conversion', on: 'draft', may: ['manager'], says: { code: 'NOT_POSTED' } },
  { action: 'erp_convert_stock', object: 'erp_stock_balance', on: 'balance', may: STOCK, says: { ok: true } },
  { action: 'erp_add_cost_to_conversion', object: 'erp_conversion', on: 'posted', may: ['accounts', 'accountsManager'], says: { ok: true } },
  { action: 'erp_what_a_conversion_is_worth', object: 'erp_conversion', on: 'posted', may: COSTS, says: { ok: true } },
  { action: 'erp_conversion_costs', object: 'erp_conversion', may: COSTS, says: { ok: true } },
];
export const CONVERSION_BUTTONS = PRESSED.map(({ action }) => action);
