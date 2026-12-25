import type { Role } from '../fixtures/stock-company';

/** The buttons of planning and who may press them: the role table of docs/stages/05/design.md, part 5A. */
export const PLANNING_BUTTONS: Record<string, Role[]> = {
  erp_calculate_plan: ['purchasing', 'production'],
  erp_calculate_plan_again: ['purchasing', 'production'],
  erp_order_suggestions: ['purchasing'],
  erp_request_suggestions: ['purchasing', 'production'],
  erp_make_suggestions: ['production'],
  erp_see_plan_messages: ['purchasing', 'production'],
  erp_plan_of_item: ['manager', 'purchasing', 'production'],
};
