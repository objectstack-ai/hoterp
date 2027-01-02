import type { Role } from '../fixtures/stock-company';

/** The buttons of part 7F of docs/stages/07/design.md, and who may press them beside an administrator. */
export const MAY: Record<string, { object: string; may: Role[] }> = {
  erp_check_now: { object: 'erp_check', may: ['manager', 'accountsManager'] },
  erp_check_before_closing: { object: 'erp_stock_closing', may: ['manager', 'accountsManager'] },
  erp_rebuild: { object: 'erp_difference', may: ['manager', 'accountsManager'] },
};
/** They open a list, whose own rights hold. */
const LINKS = ['erp_go_to_stock_closings', 'erp_go_to_accounts_closings'];
export const CHECK_BUTTONS = [...Object.keys(MAY), ...LINKS];
