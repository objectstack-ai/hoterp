import type { Role } from '../fixtures/stock-company';

const PRODUCTION: Role[] = ['production'];
const ISSUES: Role[] = ['production', 'clerk', 'manager', 'fetchesMaterials'];
const REPORTS: Role[] = ['production', 'shopFloor'];
/** The quality manager too, by docs/stages/06-quality: whoever blocks a batch has to find out who got it. */
const TRACES: Role[] = ['production', 'clerk', 'manager', 'qualityManager'];
const READS: Role[] = ['production', 'shopFloor', 'fetchesMaterials', 'clerk', 'manager', 'sales', 'purchasing'];

/**
 * Who may press which button of production: the table *Who may do what* of docs/stages/04/design.md. The object it is on, and the state in which the test
 * presses it: on a report, a draft is one that the caller has entered. What a rule adds, such as what rule 16 leaves to corrections, is tested with the rule.
 */
export const PRESSED: Record<string, { on: string; status: 'draft' | 'active' | 'released' | 'posted'; may: Role[] }> = {
  erp_activate_bill: { on: 'erp_bill_of_materials', status: 'draft', may: PRODUCTION },
  erp_new_bill_version: { on: 'erp_bill_of_materials', status: 'active', may: PRODUCTION },
  erp_load_bill: { on: 'erp_work_order', status: 'draft', may: PRODUCTION },
  erp_release_work_order: { on: 'erp_work_order', status: 'draft', may: PRODUCTION },
  erp_reopen_work_order: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_finish_work_order: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_cancel_work_order: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_copy_work_order: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_change_work_order_dates: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_reserve_materials: { on: 'erp_work_order', status: 'released', may: ['production', 'manager'] },
  erp_free_materials: { on: 'erp_work_order', status: 'released', may: ['production', 'manager'] },
  erp_free_material_lines: { on: 'erp_work_order_material', status: 'released', may: ['production', 'manager'] },
  erp_check_materials: { on: 'erp_work_order', status: 'released', may: READS },
  erp_short_materials: { on: 'erp_work_order', status: 'released', may: READS },
  erp_make_missing_materials: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_request_missing_materials: { on: 'erp_work_order', status: 'released', may: PRODUCTION },
  erp_issue_materials: { on: 'erp_work_order', status: 'released', may: ISSUES },
  erp_return_materials: { on: 'erp_work_order', status: 'released', may: ISSUES },
  erp_fill_in_issue_batches: { on: 'erp_material_issue', status: 'draft', may: ISSUES },
  erp_fill_in_issue: { on: 'erp_material_issue', status: 'draft', may: ISSUES },
  erp_post_material_issue: { on: 'erp_material_issue', status: 'draft', may: ['clerk', 'manager', 'fetchesMaterials'] },
  erp_reverse_material_issue: { on: 'erp_material_issue', status: 'posted', may: ['manager'] },
  erp_correct_material_issue: { on: 'erp_material_issue', status: 'posted', may: ['manager'] },
  erp_start_operation: { on: 'erp_work_order_operation', status: 'released', may: REPORTS },
  erp_report_operation: { on: 'erp_work_order_operation', status: 'released', may: REPORTS },
  erp_stop_work: { on: 'erp_production_report', status: 'draft', may: REPORTS },
  erp_post_production_report: { on: 'erp_production_report', status: 'draft', may: REPORTS },
  erp_reverse_production_report: { on: 'erp_production_report', status: 'posted', may: PRODUCTION },
  erp_where_did_it_go: { on: 'erp_batch', status: 'draft', may: TRACES },
  erp_what_is_in_it: { on: 'erp_batch', status: 'draft', may: TRACES },
};
/** A link to a page. Whoever may read the order may print it. */
export const PRINTED = ['erp_print_job_sheet', 'erp_print_material_list', 'erp_print_shipping_note'];
export const MAKING_BUTTONS = [...Object.keys(PRESSED), ...PRINTED];
