import type { Role } from '../fixtures/stock-company';

/** Who may press which button of outside work: *Who may do what* of docs/stages/05/design.md, part 5B. */
export const PRESSED: Record<string, { may: Role[]; ticked: boolean }> = {
  erp_order_outside_work: { may: ['purchasing'], ticked: true },
  erp_send_outside_work: { may: ['production', 'clerk', 'manager', 'fetchesMaterials'], ticked: false },
};
export const OUTSIDE_BUTTONS = Object.keys(PRESSED);
