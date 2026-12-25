import { PERMISSION_SETS, type Role } from '../fixtures/stock-company';

const EVERYBODY = Object.keys(PERMISSION_SETS) as Role[];
const WORKS: Role[] = ['technician', 'maintenanceManager'];
const MANAGES: Role[] = ['maintenanceManager'];

/**
 * Who may press which button of a machine, a plan or a maintenance job: the table *Who may do what* of docs/stages/06-equipment/design.md. The object it is on, and the
 * state of the job in which the test presses it, with what its dialog requires. A warehouse is written by its code. What a rule adds, such as that a technician does not cancel a job with a plan, is tested with the rule.
 */
export const PRESSED: Record<string, { on: string; status?: 'open' | 'done'; may: Role[]; params?: Record<string, unknown> }> = {
  erp_report_maintenance_fault: { on: 'erp_equipment', may: EVERYBODY, params: { what: 'It squeaks' } },
  erp_maintenance_stands_still: { on: 'erp_equipment', may: WORKS, params: { cause: 'other' } },
  erp_maintenance_runs_again: { on: 'erp_equipment', may: WORKS },
  erp_enter_maintenance_reading: { on: 'erp_equipment', may: EVERYBODY, params: { value: 5 } },
  erp_replace_maintenance_meter: { on: 'erp_equipment', may: MANAGES, params: { last_value: 5, first_value: 0 } },
  erp_copy_maintenance_plan: { on: 'erp_maintenance_plan', may: MANAGES, params: { machines: ['none'], first_due_on: '2030-01-01' } },
  erp_make_maintenance_job_now: { on: 'erp_maintenance_plan', may: WORKS },
  erp_start_maintenance: { on: 'erp_maintenance_job', status: 'open', may: WORKS },
  erp_finish_maintenance: { on: 'erp_maintenance_job', status: 'open', may: WORKS },
  erp_cancel_maintenance: { on: 'erp_maintenance_job', status: 'open', may: WORKS, params: { reason: 'Not needed' } },
  erp_ask_for_maintenance_parts: { on: 'erp_maintenance_job', status: 'open', may: WORKS, params: { from_warehouse: 'MAIN' } },
  erp_reopen_maintenance: { on: 'erp_maintenance_job', status: 'done', may: MANAGES },
  erp_enter_maintenance_cost: { on: 'erp_maintenance_job', status: 'done', may: MANAGES },
  erp_correct_maintenance_reading: { on: 'erp_maintenance_job', status: 'done', may: MANAGES, params: { value: 5 } },
};
/** A link to a page. Whoever may read the job may print it. */
export const PRINTED = ['erp_print_maintenance_job'];
export const MAINTENANCE_BUTTONS = [...Object.keys(PRESSED), ...PRINTED];
