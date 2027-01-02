import type { Role } from '../fixtures/stock-company';
import { MOVED } from '../shelves/who-may-press';

const INSPECTS: Role[] = ['inspector', 'qualityManager'];
const DECIDES: Role[] = ['qualityManager'];
const HOLDS: Role[] = [...INSPECTS, 'clerk', 'manager', 'fetchesMaterials'];

/**
 * Who may press which button of quality: the table *Who may do what* of docs/stages/06-quality/design.md. The object it is on, the state in which the test presses it,
 * and what its dialog requires. A plan is written by its code. What a rule adds is tested with the rule.
 */
export const PRESSED: Record<string, { on: string; may: Role[]; params?: Record<string, unknown> }> = {
  erp_start_inspection: { on: 'erp_inspection', may: INSPECTS },
  erp_finish_inspection: { on: 'erp_inspection', may: INSPECTS },
  erp_accept_inspections: { on: 'erp_inspection', may: INSPECTS },
  erp_split_inspection: { on: 'erp_inspection', may: INSPECTS, params: { quantity: 1 } },
  erp_choose_inspection_plan: { on: 'erp_inspection', may: DECIDES, params: { plan: 'LOOK', note: 'No caliper today' } },
  erp_inspect_goods: { on: 'erp_stock_balance', may: INSPECTS, params: { quantity: 1, plan: 'LOOK' } },
  erp_hold_goods: { on: 'erp_stock_balance', may: HOLDS, params: { quantity: 1, reason: 'material' } },
  erp_held_goods_good_after_all: { on: 'erp_hold', may: DECIDES },
  erp_held_goods_use_as_is: { on: 'erp_hold', may: DECIDES, params: { note: 'For the back of a desk' } },
  erp_held_goods_inspect_again: { on: 'erp_hold', may: DECIDES },
  erp_held_goods_scrap: { on: 'erp_hold', may: DECIDES },
  erp_held_goods_return_to_supplier: { on: 'erp_hold', may: DECIDES },
  erp_held_goods_rework: { on: 'erp_hold', may: DECIDES, params: { work_order: 'any' } },
  erp_held_goods_take_back: { on: 'erp_hold_decision', may: DECIDES },
  ...MOVED,
  erp_block_batch: { on: 'erp_batch', may: DECIDES, params: { why: 'It does not dry' } },
  erp_unblock_batch: { on: 'erp_batch', may: DECIDES },
};
/** Links to pages. Whoever may read the inspection or the hold may print it, and the form of an inspection is filled in by who may save it. */
export const LINKS = ['erp_fill_in_inspection', 'erp_print_inspection', 'erp_print_inspection_label', 'erp_print_held_label', 'erp_print_complaint'];
export const QUALITY_BUTTONS = [...Object.keys(PRESSED), ...LINKS];
