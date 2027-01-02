import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { bootStack } from '../kit/boot';
import config from '../fixtures/config';
import { bootCompany, day, type Company, type Role } from '../fixtures/stock-company';
import { uploaded } from '../kit/uploaded';
import { NOT_SERVED } from './not-served';

/** One row for the company: settings.test.ts and planning.test.ts. */
const ONE_ROW = ['erp_settings', 'erp_plan'];
/** Everybody sees and writes their own: requests.test.ts, and for statements, which nobody writes, test/money/credit/who-owes.test.ts. */
const PRIVATE = ['erp_purchase_request', 'erp_purchase_request_line', 'erp_statement', 'erp_statement_line'];

// The role table of docs/stages/01/design.md, and of stages 2, 3, 4, 5 and 6 below, as far as nothing has to be posted for it. Posting: roles.test.ts.
// r read, c create, e edit, d delete any, o delete only what one created. Movements and counts are drafts here.
const EVERYBODY_READS = { employee: 'r', clerk: 'r', manager: 'r', masterData: 'r', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' };
const NOBODY = { employee: '', clerk: '', manager: '', masterData: '', seesCosts: '', sales: '', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '' };
const READ_THE_PLAN = {
  employee: '', clerk: '', manager: 'r', masterData: '', seesCosts: '', sales: '', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: '',
};
const OF_QUALITY = {
  employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: '', maintenanceManager: '', accounts: '', accountsManager: '',
};
const COSTS = { ...NOBODY, manager: 'r', seesCosts: 'r', accounts: 'r', accountsManager: 'r' };
const TABLE: Record<string, Record<Role, string>> = {
  erp_item: { employee: 'r', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_item_group: { employee: 'r', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_item_unit: { employee: 'r', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_warehouse: { employee: 'r', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_shelf: { employee: 'r', clerk: 'r', manager: 'rce', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_usual_shelf: { employee: 'r', clerk: 'rced', manager: 'rced', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_batch: { employee: 'r', clerk: 'rc', manager: 'rce', masterData: 'rced', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'rc', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_reorder_level: { employee: 'r', clerk: 'r', manager: 'rced', masterData: 'r', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_customer: { employee: '', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: '', sales: 'r', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_supplier: { employee: '', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: '', sales: 'r', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_stock_balance: { employee: 'r', clerk: 'r', manager: 'r', masterData: 'r', seesCosts: 'r', sales: 'r', purchasing: 'r', production: 'r', shopFloor: 'r', fetchesMaterials: 'r', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_stock_ledger: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: '', purchasing: '', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_stock_movement: { employee: '', clerk: 'rceo', manager: 'rced', masterData: '', seesCosts: '', sales: '', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_stock_movement_line: { employee: '', clerk: 'rced', manager: 'rced', masterData: '', seesCosts: '', sales: '', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: 'r', maintenanceManager: 'r', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_stock_count: { employee: '', clerk: 'rce', manager: 'rced', masterData: '', seesCosts: '', sales: '', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: 'r' },
  erp_stock_count_line: { employee: '', clerk: 'rced', manager: 'rced', masterData: '', seesCosts: '', sales: '', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: 'r' },
  erp_stock_closing: { employee: '', clerk: 'r', manager: 'rc', masterData: '', seesCosts: '', sales: '', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: '' },
  // The role table of docs/stages/02/design.md
  erp_customer_address: { employee: '', clerk: 'r', manager: 'r', masterData: 'rced', seesCosts: '', sales: 'rce', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_sales_price: { employee: '', clerk: '', manager: '', masterData: 'rced', seesCosts: '', sales: 'r', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: '' },
  erp_supplier_item: { employee: '', clerk: 'r', manager: 'r', masterData: 'r', seesCosts: '', sales: '', purchasing: 'rced', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_sales_order: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'rced', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_sales_order_line: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'rced', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_purchase_order: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'rced', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_purchase_order_line: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'rced', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_delivery: { employee: '', clerk: 'rceo', manager: 'rced', masterData: '', seesCosts: '', sales: 'rceo', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_delivery_line: { employee: '', clerk: 'rced', manager: 'rced', masterData: '', seesCosts: '', sales: 'rced', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_purchase_receipt: { employee: '', clerk: 'rceo', manager: 'rced', masterData: '', seesCosts: '', sales: 'r', purchasing: 'rceo', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_purchase_receipt_line: { employee: '', clerk: 'rced', manager: 'rced', masterData: '', seesCosts: '', sales: 'r', purchasing: 'rced', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_reserved_beyond_notice: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: '' },
  erp_order_deposit: { employee: '', clerk: '', manager: '', masterData: '', seesCosts: '', sales: 'r', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_late_customer: { employee: '', clerk: '', manager: '', masterData: '', seesCosts: '', sales: 'r', purchasing: '', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  // What the window of *Correct* asks for (rule 409 of docs/stages/07/design.md): for whoever may reverse.
  erp_correction: { ...NOBODY, manager: 'r', accounts: '', accountsManager: 'r' },
  // The role table of docs/stages/04/design.md. `w` edits only what one created.
  erp_work_center: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'rced', shopFloor: 'r', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_bill_of_materials: { employee: '', clerk: '', manager: 'r', masterData: '', seesCosts: '', sales: '', purchasing: '', production: 'rced', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_bill_of_materials_line: { employee: '', clerk: '', manager: 'r', masterData: '', seesCosts: '', sales: '', purchasing: '', production: 'rced', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_bill_of_materials_operation: { employee: '', clerk: '', manager: 'r', masterData: '', seesCosts: '', sales: '', purchasing: '', production: 'rced', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: 'r', accounts: '', accountsManager: '' }, // and its plan: test/quality/workshop/plans.test.ts
  erp_work_order: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'rced', shopFloor: 'r', fetchesMaterials: 'r', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_work_order_material: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'rced', shopFloor: 'r', fetchesMaterials: 'r', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_work_order_operation: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'rced', shopFloor: 'r', fetchesMaterials: 'r', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' }, // and its plan: test/quality/workshop/plans.test.ts
  erp_material_issue: { employee: '', clerk: 'rced', manager: 'rced', masterData: '', seesCosts: '', sales: '', purchasing: '', production: 'rced', shopFloor: 'r', fetchesMaterials: 'rced', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_material_issue_line: { employee: '', clerk: 'rced', manager: 'rced', masterData: '', seesCosts: '', sales: '', purchasing: '', production: 'rced', shopFloor: 'r', fetchesMaterials: 'rced', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_production_report: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'r', production: 'rced', shopFloor: 'rcwo', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: 'r', qualityManager: 'r', accounts: '', accountsManager: '' },
  erp_production_report_cost: { employee: '', clerk: '', manager: 'r', masterData: '', seesCosts: 'r', sales: '', purchasing: 'r', production: '', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: '', accountsManager: '' },
  // The role table of docs/stages/06-equipment/design.md: every employee reads, and nobody deletes a job
  erp_equipment: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'rced' },
  erp_equipment_group: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'rced' },
  erp_maintenance_plan: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'rced' },
  erp_maintenance_plan_step: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'rced' },
  erp_maintenance_plan_part: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'rced' },
  erp_maintenance_job: { ...EVERYBODY_READS, technician: 'rce', maintenanceManager: 'rce' },
  erp_maintenance_job_step: { ...EVERYBODY_READS, technician: 'rced', maintenanceManager: 'rced' },
  erp_maintenance_job_part: { ...EVERYBODY_READS, technician: 'rced', maintenanceManager: 'rced' },
  erp_equipment_standstill: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'rced' },
  // Everybody enters a reading: the driver sees the kilometres. Nobody edits one.
  erp_meter_reading: { ...Object.fromEntries(Object.keys(EVERYBODY_READS).map((role) => [role, 'rc'])) as typeof EVERYBODY_READS, technician: 'rco', maintenanceManager: 'rcd' },
  // The role table of docs/stages/05/design.md, part 5A. How an item is planned, which Purchasing and Production write: planning.test.ts
  erp_planning_run: READ_THE_PLAN,
  erp_suggestion: READ_THE_PLAN,
  erp_plan_message: READ_THE_PLAN,
  erp_plan_late_line: { ...READ_THE_PLAN, sales: 'r' },
  erp_plan_item: READ_THE_PLAN,
  // The role table of docs/stages/06-quality/design.md: actions make inspections, holds and decisions, and whoever inspects or decides fills in what is left to a person.
  // What a quality manager sets on an item and on the item of a supplier has a test of its own below.
  erp_inspection_plan: { ...OF_QUALITY, masterData: 'r', sales: '', fetchesMaterials: '', inspector: 'r', qualityManager: 'rced' },
  erp_inspection_plan_check: { ...OF_QUALITY, sales: '', fetchesMaterials: '', purchasing: '', inspector: 'r', qualityManager: 'rced' },
  erp_inspection: { ...OF_QUALITY, inspector: 're', qualityManager: 're' },
  erp_inspection_check: { ...OF_QUALITY, inspector: 're', qualityManager: 're' },
  erp_hold: { ...OF_QUALITY, inspector: 'r', qualityManager: 're' },
  erp_hold_decision: { ...OF_QUALITY, inspector: 'r', qualityManager: 'r' },
  // The role table of docs/stages/07/design.md, part 7C. *Approver* and what it reads: test/approvals
  erp_approval_rule: { ...NOBODY, accounts: '', accountsManager: 'rced' },
  // The role table of docs/stages/07/design.md, part 7B. A contract has the prices in it: only who sees those of that side.
  erp_blanket_sales_order: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'rced', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_blanket_sales_order_line: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'rced', purchasing: 'r', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_blanket_sales_order_contract: { ...NOBODY, sales: 'rced', accounts: 'r', accountsManager: 'r' },
  erp_blanket_purchase_order: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'rced', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_blanket_purchase_order_line: { employee: '', clerk: 'r', manager: 'r', masterData: '', seesCosts: '', sales: 'r', purchasing: 'rced', production: 'r', shopFloor: '', fetchesMaterials: '', technician: '', maintenanceManager: '', inspector: '', qualityManager: '', accounts: 'r', accountsManager: 'r' },
  erp_blanket_purchase_order_contract: { ...NOBODY, manager: 'r', purchasing: 'rced', accounts: 'r', accountsManager: 'r' },
  // The role table of docs/stages/03/design.md. Its *write credit limit and hold* for the accounts manager is a test of its own: the change below is one of the name.
  erp_payment_terms: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'r', accountsManager: 'rced' },
  erp_tax_rate: { ...EVERYBODY_READS, technician: 'r', maintenanceManager: 'r', accountsManager: 'rced' },
  erp_bill_category: { ...NOBODY, sales: 'r', purchasing: 'r', masterData: 'r', accounts: 'r', accountsManager: 'rced' },
  erp_money_account: { ...NOBODY, sales: 'r', purchasing: 'r', masterData: 'r', accounts: 'r', accountsManager: 'rced' },
  erp_sales_bill: { ...NOBODY, sales: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_sales_bill_line: { ...NOBODY, sales: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_sales_bill_tax: { ...NOBODY, sales: 'r', accounts: 'r', accountsManager: 'r' },
  erp_customer_payment: { ...NOBODY, sales: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_customer_payment_line: { ...NOBODY, sales: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_receivable: { ...NOBODY, sales: 'r', accounts: 'r', accountsManager: 'r' },
  erp_receivable_entry: { ...NOBODY, sales: 'r', accounts: 'r', accountsManager: 'r' },
  erp_purchase_bill: { ...NOBODY, purchasing: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_purchase_bill_line: { ...NOBODY, purchasing: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_purchase_bill_tax: { ...NOBODY, purchasing: 'r', accounts: 're', accountsManager: 're' }, // typed over to match the paper
  erp_supplier_payment: { ...NOBODY, purchasing: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_supplier_payment_line: { ...NOBODY, purchasing: 'r', accounts: 'rced', accountsManager: 'rced' },
  erp_payable: { ...NOBODY, purchasing: 'r', accounts: 'r', accountsManager: 'r' },
  erp_payable_entry: { ...NOBODY, purchasing: 'r', accounts: 'r', accountsManager: 'r' },
  // What goods cost, closing the accounts and the export
  erp_value_ledger: COSTS,
  erp_item_cost: COSTS,
  erp_goods_without_cost: COSTS,
  erp_purchase_order_cost: COSTS,
  erp_work_order_cost: COSTS,
  erp_production_loss: COSTS,
  erp_outside_cost: COSTS,
  erp_cost_entry: { ...NOBODY, manager: 'rced', accounts: 'rced', accountsManager: 'rced' },
  erp_cost_entry_line: { ...NOBODY, manager: 'rced', accounts: 'rced', accountsManager: 'rced' },
  erp_sales_margin: { ...NOBODY, accounts: '', accountsManager: 'r' },
  erp_accounts_closing: { ...NOBODY, accounts: 'r', accountsManager: 'r' },
  erp_accounting_export: { ...NOBODY, accounts: 'r', accountsManager: 'r' },
  erp_export_match: { ...NOBODY, accounts: 'r', accountsManager: 'r' },
  erp_export_file: { ...NOBODY, accounts: 'r', accountsManager: 'r' },
  erp_export_row: { ...NOBODY, accounts: 'r', accountsManager: 'r' },
  erp_export_invoice_row: { ...NOBODY, accounts: 'r', accountsManager: 'r' },
  // The table of part 7F of docs/stages/07/design.md. Which differences each of them sees: test/checks/buttons.test.ts.
  erp_check: { ...NOBODY, manager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_difference: { ...NOBODY, clerk: 'r', manager: 'r', accounts: 'r', accountsManager: 'r' },
  erp_stock_open: { ...NOBODY, manager: 'r', accounts: '', accountsManager: '' },
  erp_accounts_open: { ...NOBODY, accounts: '', accountsManager: 'r' },
};
/** The program writes the tax rows of a bill. Whoever deletes a bill has the right to delete them, for they go with it. The API makes and deletes none by themselves, and changes those of suppliers only. */
const WITH_THEIR_BILL = ['erp_sales_bill_tax', 'erp_purchase_bill_tax'];
const MONEY = Object.keys(TABLE).slice(Object.keys(TABLE).indexOf('erp_payment_terms'));
const MAINTENANCE = Object.keys(TABLE).filter((object) => /^erp_(equipment|maintenance|meter)/.test(object));
const PLAN = ['erp_planning_run', 'erp_suggestion', 'erp_plan_message', 'erp_plan_late_line', 'erp_plan_item'];
const EXPORTS: Record<Role, string[]> = {
  employee: [],
  clerk: [],
  manager: Object.keys(TABLE).filter((object) => TABLE[object].manager && ![...MAINTENANCE, 'erp_payment_terms', 'erp_tax_rate', 'erp_blanket_purchase_order_contract', 'erp_correction'].includes(object)), // whatever they may read, but for machines, what is never stored, the names of rates and terms, and contracts
  masterData: ['erp_item', 'erp_customer', 'erp_supplier'],
  seesCosts: [],
  sales: ['erp_sales_order', 'erp_sales_order_line', 'erp_plan_late_line', 'erp_blanket_sales_order', 'erp_blanket_sales_order_line'],
  purchasing: ['erp_purchase_order', 'erp_purchase_order_line', ...PLAN, 'erp_blanket_purchase_order', 'erp_blanket_purchase_order_line'],
  production: [
    'erp_work_order', 'erp_work_order_material', 'erp_work_order_operation', 'erp_material_issue', 'erp_material_issue_line', 'erp_production_report', ...PLAN,
  ],
  shopFloor: [],
  fetchesMaterials: [],
  technician: [],
  maintenanceManager: MAINTENANCE,
  accounts: MONEY.filter((object) => TABLE[object].accounts),
  accountsManager: MONEY.filter((object) => TABLE[object].accountsManager),
  inspector: [],
  qualityManager: ['erp_inspection_plan', 'erp_inspection_plan_check', 'erp_inspection', 'erp_inspection_check', 'erp_hold', 'erp_hold_decision'],
};
const ROLES = Object.keys(EXPORTS) as Role[];

describe('Who may do what, before posting is built', () => {
  let stack: VerifyStack;
  let company: Company & { tokens: Record<Role, string> };
  let keeper: string;
  let next = 0;

  beforeAll(async () => {
    stack = await bootStack(config);
    company = await bootCompany(stack);
    const [{ organization_id }] = await stack.rows('erp_warehouse', { id: company.warehouses.MAIN });
    await stack.seed('sys_setting', [{ namespace: 'localization', key: 'currency', scope: 'tenant', value: 'USD', organization_id }]); // bills are converted into it
    keeper = String((await stack.rows('sys_user', { email: 'manager@example.com' }))[0].id);
  });
  afterAll(() => stack?.stop());

  const seed = async (object: string, values: Record<string, unknown>) => String((await stack.seed(object, [values]))[0].id);
  const call = async (role: Role, method: string, path: string, body?: unknown) => {
    const answer = await stack.apiAs(company.tokens[role], method, `/data/${path}`, body);
    const json = await answer.json().catch(() => ({}));
    return { status: answer.status, record: json.record ?? json.data?.record ?? json.data };
  };

  /** Values of a new record that nothing but a missing right refuses, and an edit of it. */
  const sample = async (object: string, role?: Role): Promise<[Record<string, unknown>, Record<string, unknown>]> => {
    const n = ++next;
    const { items, warehouses, customers, suppliers } = company;
    const parent = async (master: string) => seed(master, (await sample(master, role))[0]);
    const released = () => seed('erp_work_order', { product: items.DESK, quantity: 10, status: 'released', first_released_at: new Date().toISOString() });
    const newItem = () => seed('erp_item', { code: `P${n}`, name: `Part ${n}`, base_unit: 'H87', decimals: 0 });
    const named = [{ code: `C${n}`, name: `Name ${n}` }, { name: `Renamed ${n}` }] as const;
    switch (object) {
      case 'erp_item':
        return [{ ...named[0], base_unit: 'H87', decimals: 0 }, named[1]];
      case 'erp_item_group':
        return [{ name: `Group ${n}` }, named[1]];
      case 'erp_warehouse':
        return [{ ...named[0], keeper }, named[1]];
      case 'erp_shelf':
        return [{ warehouse: warehouses.MAIN, code: `S${n}` }, { name: `Renamed ${n}` }];
      case 'erp_usual_shelf':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, shelf: await parent('erp_shelf') }, { shelf: await parent('erp_shelf') }];
      case 'erp_item_unit':
        return [{ item: await newItem(), unit: 'XBX', base_units_per_unit: 10 }, { base_units_per_unit: 12 }];
      case 'erp_batch':
        return [{ item: items.GLUE, batch_number: `L${n}` }, { expires_on: day(90) }];
      case 'erp_reorder_level':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, minimum: 5, target: 10 }, { target: 20 }];
      case 'erp_reserved_beyond_notice':
        return [{ item: await newItem(), warehouse: warehouses.MAIN }, { told: true }];
      case 'erp_order_deposit':
        return [{ sales_order: await parent('erp_sales_order'), currency: 'USD' }, { currency: 'EUR' }];
      case 'erp_late_customer':
        return [{ sales_order: await parent('erp_sales_order'), customer: 'North' }, { customer: 'South' }];
      case 'erp_correction':
        return [{ document_object: 'erp_stock_movement', document: 'none' }, { counted: 'x' }];
      case 'erp_stock_balance':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, on_hand: 0, unit: 'H87' }, { on_hand: 5 }];
      case 'erp_stock_ledger':
        return [
          {
            ledger_date: day(), item: items.DESK, warehouse: warehouses.MAIN, quantity: 1, unit: 'H87', reason: 'purchase', posted_by: keeper,
            posted_at: new Date().toISOString(), source_object: 'erp_stock_movement', source_record: 'none', source_line: 'none',
            source_line_number: 1, source_document_number: 'none',
          },
          { quantity: 5 },
        ];
      case 'erp_stock_movement':
        return [{ movement_type: 'issue', reason: 'sale', from_warehouse: warehouses.MAIN }, { reason: 'sample' }];
      case 'erp_stock_movement_line': {
        const stock_movement = await seed('erp_stock_movement', (await sample('erp_stock_movement'))[0]);
        return [{ stock_movement, line_number: 1, item: items.DESK, quantity: 1, unit: 'H87' }, { quantity: 2 }];
      }
      case 'erp_approval_rule':
        return [{ kind: 'transfer', above: 0, approvers: [keeper], active: false }, { kind: 'issue' }];
      case 'erp_stock_count':
        return [{ warehouse: warehouses.MAIN }, { warehouse: warehouses.SHOP }];
      case 'erp_stock_count_line':
        return [{ stocktake: await seed('erp_stock_count', { warehouse: warehouses.MAIN }), line_number: 1, item: items.DESK }, { line_number: 2 }];
      case 'erp_stock_closing':
        return [{ closed_through: day(-400) }, { closed_through: day(-300) }];
      case 'erp_customer_address':
        return [{ customer: customers.NORTH, name: `Place ${n}`, address: { street: 'Mill Road 1' } }, named[1]];
      case 'erp_sales_price':
        return [{ item: await newItem(), unit: 'H87', currency: 'USD', price: 10 }, { valid_from: day(30) }];
      case 'erp_supplier_item':
        return [{ item: await newItem(), supplier: suppliers.MILL, unit: 'H87' }, { supplier_code: 'M-1' }];
      case 'erp_sales_order':
        return [{ customer: customers.NORTH, currency: 'USD' }, { note: 'Ring twice' }];
      case 'erp_purchase_order':
        return [{ supplier: suppliers.MILL, currency: 'USD' }, { note: 'Ring twice' }];
      case 'erp_blanket_sales_order':
        return [{ customer: customers.NORTH, currency: 'USD', valid_from: day(), valid_through: day(30) }, { note: 'Ring twice' }];
      case 'erp_blanket_purchase_order':
        return [{ supplier: suppliers.MILL, currency: 'USD', valid_from: day(), valid_through: day(30) }, { note: 'Ring twice' }];
      case 'erp_blanket_sales_order_line':
      case 'erp_blanket_purchase_order_line': {
        const master = object.replace('_line', '');
        return [{ [master.slice(4)]: await parent(master), item: items.DESK, quantity: 1, price: 10 }, { quantity: 2 }];
      }
      case 'erp_blanket_sales_order_contract':
      case 'erp_blanket_purchase_order_contract': {
        const master = object.replace('_contract', '');
        return [{ [master.slice(4)]: await parent(master), file: await uploaded({ stack, tokens: company.tokens }, role ?? 'sales', 'contract.pdf') }, { note: 'Signed' }];
      }
      case 'erp_delivery':
        return [{ customer: customers.NORTH }, { note: 'Ring twice' }];
      case 'erp_purchase_receipt':
        return [{ supplier: suppliers.MILL }, { note: 'Ring twice' }];
      case 'erp_sales_order_line':
        return [{ sales_order: await parent('erp_sales_order'), item: items.DESK, quantity: 1 }, { quantity: 2 }];
      case 'erp_purchase_order_line':
        return [{ purchase_order: await parent('erp_purchase_order'), item: items.DESK, quantity: 1 }, { quantity: 2 }];
      case 'erp_delivery_line':
        return [{ delivery: await parent('erp_delivery'), order_line: await parent('erp_sales_order_line'), quantity: 1 }, { quantity: 2 }];
      case 'erp_purchase_receipt_line':
        return [{ purchase_receipt: await parent('erp_purchase_receipt'), order_line: await parent('erp_purchase_order_line'), quantity: 1 }, { quantity: 2 }];
      case 'erp_bill_of_materials':
        return [{ item: await newItem(), version: 1 }, { note: 'For the export' }];
      case 'erp_bill_of_materials_line':
        return [{ bill: await parent('erp_bill_of_materials'), item: items.LEG, quantity: 4 }, { quantity: 5 }];
      case 'erp_bill_of_materials_operation':
        return [{ bill: await parent('erp_bill_of_materials'), operation_number: 10, name: 'Assemble', minutes: 12 }, { minutes: 15 }];
      case 'erp_work_order':
        return [{ product: items.DESK, quantity: 10 }, { note: 'For the export' }];
      case 'erp_work_order_material':
        return [{ work_order: await parent('erp_work_order'), item: items.LEG, base_quantity: 4 }, { base_quantity: 5 }];
      case 'erp_work_order_operation':
        return [{ work_order: await parent('erp_work_order'), operation_number: 10, name: 'Assemble', minutes: 12 }, { minutes: 15 }];
      case 'erp_material_issue':
        return [{ work_order: await released(), warehouse: warehouses.MAIN }, { note: 'By noon' }];
      case 'erp_material_issue_line': {
        const [work_order, warehouse] = [await released(), warehouses.MAIN];
        const material = await seed('erp_work_order_material', { work_order, item: items.LEG, base_quantity: 4 });
        return [{ material_issue: await seed('erp_material_issue', { work_order, warehouse }), material, item: items.LEG, quantity: 1 }, { quantity: 2 }];
      }
      case 'erp_production_report': {
        const work_order = await released();
        return [{ work_order, operation: await seed('erp_work_order_operation', { work_order, operation_number: 10, name: 'Assemble', reported: true }), good_quantity: 1 }, { good_quantity: 2 }];
      }
      case 'erp_production_report_cost':
        return [{ report: await parent('erp_production_report'), hourly_rate: 36 }, { hourly_rate: 40 }];
      case 'erp_work_order_cost': {
        const work_order = await released();
        return [{ work_order, order_number: 'WO-1', item: items.DESK, unit: 'H87' }, { total: 6 }];
      }
      case 'erp_outside_cost': {
        const work_order = await released();
        return [
          {
            value_date: day(), item: items.DESK, order_number: 'WO-1', work_order, work_order_operation: await seed('erp_work_order_operation', { work_order, operation_number: 10, name: 'Coat' }), receipt_line: await parent('erp_purchase_receipt_line'),
            quantity: 1, unit: 'H87', amount: 6, source_object: 'erp_purchase_receipt', source_record: 'x', source_document_number: 'GR-1', posted_at: new Date().toISOString(),
          },
          { amount: 7 },
        ];
      }
      case 'erp_production_loss':
        return [
          { loss_date: day(), kind: 'nothing_made', work_order: await released(), order_number: 'WO-1', amount: 5, source_object: 'erp_work_order', source_record: 'x', source_document_number: 'WO-1' },
          { amount: 6 },
        ];
      case 'erp_equipment':
        return [{ ...named[0], responsible: keeper }, named[1]];
      case 'erp_equipment_group':
        return [{ name: `Group ${n}` }, named[1]];
      case 'erp_maintenance_plan':
        return [{ equipment: await parent('erp_equipment'), name: `Plan ${n}`, every: 1, every_unit: 'months', first_due_on: day(30) }, { days_before: 7 }];
      case 'erp_maintenance_job':
        return [{ equipment: await parent('erp_equipment'), subject: 'It squeaks' }, { waiting_for: 'parts' }];
      case 'erp_equipment_standstill':
        return [{ equipment: await parent('erp_equipment'), cause: 'other', started_at: `${day(-2)}T08:00:00Z`, ended_at: `${day(-2)}T09:00:00Z` }, { cause: 'breakdown' }];
      case 'erp_meter_reading':
        return [{ equipment: await seed('erp_equipment', { ...(await sample('erp_equipment'))[0], meter_unit: 'HUR', last_reading: 0 }), read_on: day(), value: 5, entry: 1 }, { value: 6 }];
      case 'erp_maintenance_plan_step':
      case 'erp_maintenance_job_step': {
        const master = object.replace('_step', '');
        return [{ [master.slice(4)]: await parent(master), what: 'Check the chain' }, { what: 'Grease the mast' }];
      }
      case 'erp_maintenance_plan_part':
      case 'erp_maintenance_job_part': {
        const master = object.replace('_part', '');
        return [{ [master.slice(4)]: await parent(master), item: items.DESK, quantity: 1, unit: 'H87' }, { quantity: 2 }];
      }
      case 'erp_payment_terms':
        return [{ name: `Terms ${n}`, days: 30 }, { days: 14 }];
      case 'erp_tax_rate':
        return [{ name: `Rate ${n}`, percentage: 20 }, named[1]];
      case 'erp_bill_category':
        return [{ name: `Category ${n}` }, named[1]];
      case 'erp_money_account':
        return [{ name: `Account ${n}`, kind: 'bank', currency: 'USD' }, named[1]];
      case 'erp_sales_bill':
        return [{ customer: customers.NORTH }, { note: 'Ring twice' }];
      case 'erp_purchase_bill':
        return [{ supplier: suppliers.MILL }, { note: 'Ring twice' }];
      case 'erp_customer_payment':
        return [{ customer: customers.NORTH, money_account: await parent('erp_money_account'), amount: 5 }, { note: 'Ring twice' }];
      case 'erp_supplier_payment':
        return [{ supplier: suppliers.MILL, money_account: await parent('erp_money_account'), amount: 5 }, { note: 'Ring twice' }];
      case 'erp_sales_bill_line':
      case 'erp_purchase_bill_line': {
        const master = object.replace('_line', '');
        return [{ [master.slice(4)]: await parent(master), category: await parent('erp_bill_category'), price: 10 }, { price: 11 }];
      }
      case 'erp_sales_bill_tax':
      case 'erp_purchase_bill_tax': {
        const master = object.replace('_tax', '');
        return [{ [master.slice(4)]: await parent(master), tax_rate: await parent('erp_tax_rate'), percentage: 20, taxed_amount: 10, tax: 2 }, { tax: 2.01 }];
      }
      case 'erp_customer_payment_line':
      case 'erp_supplier_payment_line': {
        const master = object.replace('_line', '');
        return [{ [master.slice(4)]: await parent(master), amount: 5 }, { amount: 4 }];
      }
      case 'erp_receivable':
      case 'erp_payable':
        return [
          {
            ...(object === 'erp_receivable' ? { customer: customers.NORTH } : { supplier: suppliers.MILL }),
            source_object: 'none', source_record: 'none', source_document_number: `D${n}`, kind: 'bill', item_date: day(), currency: 'USD', amount: 5, open_amount: 5,
          },
          { open_amount: 1 },
        ];
      case 'erp_receivable_entry':
      case 'erp_payable_entry': {
        const item = object.replace('_entry', '');
        return [
          {
            [item.slice(4)]: await parent(item), entry_date: day(), amount: 5, currency: 'USD', kind: 'posted', source_object: 'none', source_record: 'none', source_document_number: `D${n}`,
            posted_by: keeper, posted_at: new Date().toISOString(),
          },
          { amount: 1 },
        ];
      }
      case 'erp_planning_run':
        return [{ asked_at: new Date().toISOString(), status: 'done' }, { status: 'failed' }];
      case 'erp_suggestion':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, base_unit: 'H87', kind: 'order', quantity: 5, needed_on: day(9), start_on: day() }, { quantity: 6 }];
      case 'erp_plan_message':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, base_unit: 'H87', kind: 'too_early', document: 'PO-1 · 1', quantity: 5, day: day(9) }, { quantity: 6 }];
      case 'erp_plan_late_line':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, base_unit: 'H87', document: 'SO-1 · 1', quantity: 5, day: day(9) }, { quantity: 6 }];
      case 'erp_plan_item':
        return [{ item: await newItem(), warehouse: warehouses.MAIN, base_unit: 'H87', cover: 5 }, { cover: 6 }];
      case 'erp_inspection_plan':
        return [{ name: `Plan ${n}`, responsible: keeper }, named[1]];
      case 'erp_inspection_plan_check':
        return [{ inspection_plan: await parent('erp_inspection_plan'), what: 'No scratches', kind: 'yes_or_no' }, { what: 'No dents' }];
      case 'erp_inspection':
        return [
          { kind: 'in_stock', status: 'in_progress', item: items.DESK, warehouse: warehouses.MAIN, unit: 'H87', quantity: 1, plan: await parent('erp_inspection_plan') },
          { note: 'By noon' },
        ];
      case 'erp_inspection_check':
        return [{ inspection: await parent('erp_inspection'), line_number: 1, position: 0, what: 'No scratches', kind: 'yes_or_no' }, { note: 'By noon' }];
      case 'erp_hold':
        return [
          { kind: 'goods', item: items.DESK, warehouse: warehouses.MAIN, unit: 'H87', quantity: 1, left_quantity: 1, reason: 'damaged_on_the_way', responsible: keeper },
          { cause: 'Bad straps' },
        ];
      case 'erp_hold_decision':
        return [{ hold: await parent('erp_hold'), decided_on: day(), decision: 'use_as_is', quantity: 1, unit: 'H87', note: 'Good enough', decided_by: keeper }, { note: 'No' }];
      case 'erp_value_ledger':
        return [
          {
            value_date: day(), ledger_date: day(), item: items.DESK, stock_ledger: await parent('erp_stock_ledger'), quantity: 1, unit: 'H87', amount: 5, kind: 'price', posted_at: new Date().toISOString(),
            source_object: 'none', source_record: 'none', source_document_number: 'none',
          },
          { amount: 6 },
        ];
      case 'erp_item_cost':
        return [{ item: await newItem(), unit: 'H87' }, { value: 6 }];
      case 'erp_goods_without_cost':
        return [
          {
            item_cost: await parent('erp_item_cost'), item: items.DESK, ledger_date: day(), quantity: 1, unit: 'H87', stock_ledger: await parent('erp_stock_ledger'), source_object: 'erp_stock_movement', source_record: 'x',
            source_line_number: 1, source_document_number: 'SM-1',
          },
          { quantity: 6 },
        ];
      case 'erp_purchase_order_cost':
        return [
          { purchase_order_line: await parent('erp_purchase_order_line'), valid_from: day(), amount: 5, currency: 'USD', ordered_quantity: 1, unit: 'H87', exchange_rate: 1, confirmed_at: new Date().toISOString() },
          { amount: 6 },
        ];
      case 'erp_cost_entry':
        // The stock manager writes one kind, and Accounts the other: test/costs/drafts.test.ts.
        return [{ kind: role === 'manager' ? 'set_cost' : 'added_cost' }, { note: 'Ring twice' }];
      case 'erp_cost_entry_line':
        return [{ cost_entry: await parent('erp_cost_entry') }, { unit_cost: 6 }];
      case 'erp_sales_margin':
        return [{ margin_date: day(), sales_bill_line: await parent('erp_sales_bill_line'), customer: customers.NORTH, amount: 5, posted_at: new Date().toISOString() }, { cost: 6 }];
      case 'erp_accounts_closing':
        return [{ closed_through: day(-500) }, { note: 'No' }];
      case 'erp_check':
        return [{ status: 'done', why: 'night', asked_at: new Date().toISOString() }, { status: 'failed' }];
      case 'erp_difference':
        return [{ record_name: 'DESK, MAIN', object: 'erp_stock_balance', kind: 'on_hand', whose: 'stock', found_at: new Date().toISOString(), key: `K${n}` }, { status: 'gone' }];
      case 'erp_stock_open':
      case 'erp_accounts_open':
        return [{ key: `open${n}`, open_since: day(-9) }, { open_since: day() }];
      case 'erp_accounting_export':
        return [{ through: day() }, { note: 'No' }];
      case 'erp_export_match':
        return [{ accounting_export: await parent('erp_accounting_export'), receivable_entry: await parent('erp_receivable_entry') }, { match_number: 'No' }];
      case 'erp_export_file':
        return [{ accounting_export: await parent('erp_accounting_export'), sheet: 'matches', part: 1, rows: 1, position: 1, columns: 'document' }, { rows: 2 }];
      case 'erp_export_row':
        return [{ export_file: await parent('erp_export_file'), row_number: 1, document: 'SB-1' }, { document: 'No' }];
      case 'erp_export_invoice_row':
        return [
          { accounting_export: await parent('erp_accounting_export'), file_number: 1, row_number: 1, invoice_no: 'SB-1', customer: 'North', invoice_date: day(), due_date: day(), item_amount: 5, currency: 'USD' },
          { memo: 'No' },
        ];
      default:
        return [...named];
    }
  };

  it('covers every object of the app', () => {
    expect([...Object.keys(TABLE), ...PRIVATE, ...ONE_ROW, ...Object.keys(NOT_SERVED)].sort()).toEqual(config.objects!.map((object) => object.name).sort());
  });

  // The answers below are the same with this right and without it.
  it.each(WITH_THEIR_BILL)('the right to delete %s is with the two sets that delete its bill, and with nobody else', (object) => {
    const may = (name: string) => config.permissions!.filter(({ objects }) => objects?.[name]?.allowDelete).map(({ name: set }) => set).sort();
    expect(may(object)).toEqual(['erp_accounts', 'erp_accounts_manager']);
    expect(may(object.replace('_tax', ''))).toEqual(may(object));
  });
  it('nobody has the right to make a tax row, and the two sets that enter suppliers\' bills have the right to change theirs', () => {
    const may = (name: string, right: 'allowCreate' | 'allowEdit') => config.permissions!.filter(({ objects }) => objects?.[name]?.[right]).map(({ name: set }) => set).sort();
    for (const object of WITH_THEIR_BILL) expect(may(object, 'allowCreate')).toEqual([]);
    expect(may('erp_sales_bill_tax', 'allowEdit')).toEqual([]);
    expect(may('erp_purchase_bill_tax', 'allowEdit')).toEqual(['erp_accounts', 'erp_accounts_manager']);
  });

  it.each(Object.keys(NOT_SERVED))('%s does not exist for anyone', async (object) => {
    for (const role of ROLES) {
      expect([role, (await call(role, 'GET', object)).status, (await call(role, 'POST', object, {})).status]).toEqual([role, 404, 404]);
    }
  });

  describe.each(Object.keys(TABLE))('%s', (object) => {
    it.each(ROLES)('for %s', async (role) => {
      const [values, change] = await sample(object, role);
      const someoneElses = await seed(object, values);
      const [mine, myChange] = await sample(object, role);
      const answers = {
        list: await call(role, 'GET', object),
        open: await call(role, 'GET', `${object}/${someoneElses}`),
        edit: await call(role, 'PATCH', `${object}/${someoneElses}`, change),
        delete: await call(role, 'DELETE', `${object}/${someoneElses}`),
        create: await call(role, 'POST', object, mine),
      };
      const own = answers.create.status === 201 && `${object}/${answers.create.record.id}`;
      const editsOwn = !!own && (await call(role, 'PATCH', own, myChange)).status === 200;
      const deletesOwn = !!own && (await call(role, 'DELETE', own)).status === 200;
      const statuses = Object.fromEntries(Object.entries(answers).map(([what, answer]) => [what, answer.status]));
      const rights = TABLE[object][role];
      expect({ ...statuses, editsOwn, deletesOwn }).toEqual({
        list: rights.includes('r') ? 200 : 403,
        open: rights.includes('r') ? 200 : 403,
        edit: object === 'erp_sales_bill_tax' ? 405 : rights.includes('e') ? 200 : 403,
        delete: WITH_THEIR_BILL.includes(object) ? 405 : rights.includes('d') ? 200 : 403,
        create: WITH_THEIR_BILL.includes(object) ? 405 : rights.includes('c') ? 201 : 403,
        editsOwn: rights.includes('c') && /[ew]/.test(rights),
        deletesOwn: /[do]/.test(rights),
      });
    });
  });

  it.each(ROLES)('%s exports what the table says', async (role) => {
    const allowed: string[] = [];
    for (const object of Object.keys(TABLE)) {
      const { status } = await stack.apiAs(company.tokens[role], 'GET', `/data/${object}/export?format=csv`);
      expect([200, 403]).toContain(status);
      if (status === 200) allowed.push(object);
    }
    expect(allowed).toEqual(EXPORTS[role]);
  });

  // Who reads what each price is, of those who read the record at all. The others get it without the prices. Before the test that gives the clerk Sees Costs.
  it.each([
    { objects: ['erp_sales_order', 'erp_sales_order_line'], sees: ['sales', 'accounts', 'accountsManager'], writes: 'sales' },
    { objects: ['erp_purchase_order', 'erp_purchase_order_line'], sees: ['manager', 'purchasing', 'accounts', 'accountsManager'], writes: 'purchasing' },
    { objects: ['erp_blanket_sales_order', 'erp_blanket_sales_order_line'], sees: ['sales', 'accounts', 'accountsManager'], writes: 'sales' },
    { objects: ['erp_blanket_purchase_order', 'erp_blanket_purchase_order_line'], sees: ['manager', 'purchasing', 'accounts', 'accountsManager'], writes: 'purchasing' },
    { objects: ['erp_supplier_item'], sees: ['manager', 'purchasing'], writes: 'purchasing' },
  ] as { objects: string[]; sees: Role[]; writes: Role }[])('prices of $objects are for $sees', async ({ objects, sees, writes }) => {
    const PRICES: Record<string, Record<string, number>> = { order: { total: 80, tax: 16, total_with_tax: 96 }, line: { price: 100, discount: 20, amount: 80 }, item: { price: 100 } };
    for (const object of objects) {
      const prices = object === 'erp_blanket_sales_order' || object === 'erp_blanket_purchase_order' ? { total: 80 } : PRICES[object.split('_').at(-1)!];
      const id = await seed(object, { ...(await sample(object))[0], ...(object === 'erp_supplier_item' ? { currency: 'USD' } : {}), ...prices });
      const path = `${object}/${id}`;
      const seen = (record: Record<string, unknown>) => Object.fromEntries(Object.keys(prices).filter((field) => field in record).map((field) => [field, Number(record[field])]));
      const readers = ROLES.filter((role) => TABLE[object][role].includes('r'));
      expect(readers).toEqual(expect.arrayContaining(sees));
      for (const role of readers) {
        expect(seen((await call(role, 'GET', path)).record), `${role}, ${object}`).toEqual(sees.includes(role) ? prices : {});
        const field = Object.keys(prices)[0];
        const asked = await stack.apiAs(company.tokens[role], 'GET', `/data/${object}?sort=${field}`);
        expect(asked.status, `${role} sorts ${object} by ${field}`).toBe(sees.includes(role) ? 200 : 403);
        if (role !== writes) await call(role, 'PATCH', path, { price: 1, discount: 1 });
      }
      const [row] = await stack.rows(object, { id });
      expect(seen(row), `${object}, after everybody tried`).toEqual(prices);
      if ('price' in prices) {
        expect((await call(writes, 'PATCH', path, { price: 90 })).status).toBe(200);
        expect(Number((await stack.rows(object, { id }))[0].price)).toBe(90);
      }
    }
  });

  it('a clerk neither reads nor writes the unit cost of a receipt line, unless they hold Sees Costs too', async () => {
    const stock_movement = await seed('erp_stock_movement', { movement_type: 'receipt', reason: 'purchase', to_warehouse: company.warehouses.MAIN });
    const values = { stock_movement, line_number: 1, item: company.items.DESK, quantity: 1, unit: 'H87', unit_cost: 100 };
    const line = await seed('erp_stock_movement_line', values);
    const path = `erp_stock_movement_line/${line}`;
    const cost = async () => Number((await stack.rows('erp_stock_movement_line', { id: line }))[0].unit_cost);

    expect((await call('clerk', 'GET', path)).record).not.toHaveProperty('unit_cost');
    await call('clerk', 'PATCH', path, { unit_cost: 1 });
    expect(await cost()).toBe(100);
    expect(Number((await call('manager', 'GET', path)).record.unit_cost)).toBe(100);
    expect((await call('manager', 'PATCH', path, { unit_cost: 90 })).status).toBe(200);
    expect(await cost()).toBe(90);

    const [clerk] = await stack.rows('sys_user', { email: 'clerk@example.com' });
    await stack.seed('sys_user_permission_set', [{ user_id: clerk.id, permission_set: 'erp_sees_costs' }]);
    expect(Number((await call('clerk', 'GET', path)).record.unit_cost)).toBe(90);
    expect((await call('clerk', 'PATCH', path, { unit_cost: 80 })).status).toBe(200);
    expect(await cost()).toBe(80);
  });

  it('a clerk who holds Sees Costs too reads the prices of purchase orders, and none of sales orders', async () => {
    const [bought, sold] = [await seed('erp_purchase_order_line', { ...(await sample('erp_purchase_order_line'))[0], price: 100 }), await seed('erp_sales_order_line', { ...(await sample('erp_sales_order_line'))[0], price: 100 })];
    const [clerk] = await stack.rows('sys_user', { email: 'clerk@example.com' });
    if (!(await stack.rows('sys_user_permission_set', { user_id: clerk.id, permission_set: 'erp_sees_costs' })).length)
      await stack.seed('sys_user_permission_set', [{ user_id: clerk.id, permission_set: 'erp_sees_costs' }]);
    expect(Number((await call('clerk', 'GET', `erp_purchase_order_line/${bought}`)).record.price)).toBe(100);
    expect((await call('clerk', 'GET', `erp_sales_order_line/${sold}`)).record).not.toHaveProperty('price');
  });

  it('what outside work cost is for the maintenance manager, and written by Enter Cost only', async () => {
    const id = await seed('erp_maintenance_job', { ...(await sample('erp_maintenance_job'))[0], outside_cost: 125.5 });
    for (const role of ROLES) {
      const { record } = await call(role, 'GET', `erp_maintenance_job/${id}`);
      expect('outside_cost' in record ? Number(record.outside_cost) : undefined, role).toBe(role === 'maintenanceManager' ? 125.5 : undefined);
      await call(role, 'PATCH', `erp_maintenance_job/${id}`, { outside_cost: 1 });
      expect(Number((await stack.rows('erp_maintenance_job', { id }))[0].outside_cost), role).toBe(125.5);
    }
  });

  it('who works on machines or inspects goods does not see the unit cost of a receipt line', async () => {
    const stock_movement = await seed('erp_stock_movement', { movement_type: 'receipt', reason: 'brought_back', to_warehouse: company.warehouses.MAIN });
    const line = await seed('erp_stock_movement_line', { stock_movement, line_number: 1, item: company.items.DESK, quantity: 1, unit: 'H87', unit_cost: 100 });
    for (const role of ['technician', 'maintenanceManager', 'inspector', 'qualityManager'] as const) {
      const { status, record } = await call(role, 'GET', `erp_stock_movement_line/${line}`);
      expect(status, role).toBe(200);
      expect(record, role).not.toHaveProperty('unit_cost');
    }
  });

  it('the credit limit of a customer is seen by whoever sells and by Accounts, *On Hold* by whoever reads the customer, and both are written by the accounts manager, who writes nothing else of a customer', async () => {
    const id = await seed('erp_customer', { code: 'CREDIT', name: 'Credit', credit_limit: 500, on_hold: true });
    const now = async () => {
      const [{ name, credit_limit, on_hold }] = await stack.rows('erp_customer', { id });
      return { name, credit_limit: Number(credit_limit), on_hold: Boolean(on_hold) };
    };
    for (const role of ROLES.filter((one) => TABLE.erp_customer[one].includes('r'))) {
      const { record } = await call(role, 'GET', `erp_customer/${id}`);
      expect(['credit_limit' in record, 'on_hold' in record], role).toEqual([['sales', 'accounts', 'accountsManager'].includes(role), true]);
      if (role !== 'accountsManager') await call(role, 'PATCH', `erp_customer/${id}`, { credit_limit: 1, on_hold: false });
    }
    expect(await now()).toEqual({ name: 'Credit', credit_limit: 500, on_hold: true });
    expect((await call('accountsManager', 'PATCH', `erp_customer/${id}`, { credit_limit: 900, on_hold: false })).status).toBe(200);
    await call('accountsManager', 'PATCH', `erp_customer/${id}`, { name: 'Other' });
    expect(await now()).toEqual({ name: 'Credit', credit_limit: 900, on_hold: false });
  });

  // Whoever keeps an item says all but what is inspected, and the quality manager says that and nothing else. Whoever holds both sets does both.
  it.each([
    { object: 'erp_item', keeps: 'masterData', plans: 'inspect_when_received', other: 'name' },
    { object: 'erp_item', keeps: 'masterData', plans: 'inspect_when_returned', other: 'name' },
    { object: 'erp_supplier_item', keeps: 'purchasing', plans: 'received_without_inspection', other: 'supplier_code' },
  ] as { object: string; keeps: Role; plans: string; other: string }[])('$plans of $object is for the quality manager', async ({ object, keeps, plans, other }) => {
    const inspected = object === 'erp_item' ? await seed('erp_inspection_plan', { name: `For ${plans}`, responsible: keeper }) : true;
    const id = await seed(object, (await sample(object))[0]);
    const [before] = await stack.rows(object, { id });
    const kept = async () => (({ [plans]: plan, [other]: rest }) => [plan, rest])((await stack.rows(object, { id }))[0]);
    for (const role of ROLES) {
      const [setPlan, setOther] = [role === 'qualityManager', role === keeps];
      expect((await call(role, 'PATCH', `${object}/${id}`, { [plans]: inspected })).status, `${role} sets the plan`).toBe(setPlan ? 200 : 403);
      expect((await call(role, 'PATCH', `${object}/${id}`, { [other]: `By ${role}` })).status, `${role} sets the rest`).toBe(setOther ? 200 : 403);
      expect((await call(role, 'PATCH', `${object}/${id}`, { [other]: 'Both', [plans]: inspected })).status, `${role} sets both`).toBe(403);
      expect(await kept(), role).toEqual([setPlan ? inspected : before[plans], setOther ? `By ${role}` : before[other]]);
      await stack.kernel.getService<any>('objectql').update(object, { id, [plans]: before[plans], [other]: before[other] }, { context: { isSystem: true } });
    }
    const [person] = await stack.rows('sys_user', { email: `${keeps.toLowerCase()}@example.com` });
    await stack.seed('sys_user_permission_set', [{ user_id: person.id, permission_set: 'erp_quality_manager' }]);
    expect((await call(keeps, 'PATCH', `${object}/${id}`, { [other]: 'Both', [plans]: inspected })).status, `${keeps}, a quality manager too`).toBe(200);
    expect(await kept()).toEqual([inspected, 'Both']);
    for (const { id: given } of await stack.rows('sys_user_permission_set', { user_id: person.id, permission_set: 'erp_quality_manager' }))
      await stack.kernel.getService<any>('objectql').delete('sys_user_permission_set', { where: { id: given }, context: { isSystem: true } });
  });

  it('a clerk does not see what the system holds on a count line', async () => {
    const stocktake = await seed('erp_stock_count', { warehouse: company.warehouses.MAIN });
    const line = await seed('erp_stock_count_line', { stocktake, line_number: 1, item: company.items.DESK, system_quantity: 10 });
    const hidden = (await call('clerk', 'GET', `erp_stock_count_line/${line}`)).record;
    expect(hidden).not.toHaveProperty('system_quantity');
    expect(hidden).not.toHaveProperty('difference');
    expect(Number((await call('manager', 'GET', `erp_stock_count_line/${line}`)).record.system_quantity)).toBe(10);
  });
});
