import { definePermissionSet } from '@objectstack/spec/security';
import { BillOfMaterialsOperation } from '../objects/bill-of-materials-operation.object.js';
import { Customer } from '../objects/customer.object.js';
import { ItemGroup } from '../objects/item-group.object.js';
import { Item } from '../objects/item.object.js';
import { PLANNING_OF_ITEM } from '../objects/planning-fields.js';
import { Settings } from '../objects/settings.object.js';
import { SupplierItem } from '../objects/supplier-item.object.js';
import { Supplier } from '../objects/supplier.object.js';
import { WorkOrderOperation } from '../objects/work-order-operation.object.js';

// The role tables of docs/stages/01/design.md, docs/stages/02/design.md, docs/stages/03/design.md, docs/stages/04/design.md, docs/stages/05/design.md,
// docs/stages/06-equipment/design.md, docs/stages/06-quality/design.md and docs/stages/07/design.md. An object is open to its whole organization (`sharingModel`), so what a set
// leaves out is what its holder cannot do. `allowDelete` alone removes only what one created: `deletesAll` adds the rest.
const read = { allowRead: true };
const enter = { allowRead: true, allowCreate: true, allowEdit: true };
const remove = { allowDelete: true };
const exportable = { allowExport: true };
const deletesAll = (...objects: string[]) =>
  objects.map((object) => ({ name: `${object}_delete_all`, object, operation: 'delete' as const, using: 'id != null' }));
/** The stock manager writes the cost entries that set a cost, Accounts those that add one, and the accounts manager both. With `check`, one does not become the other kind either. */
const costEntriesOf = (name: string, using: string) => [
  { name: `erp_cost_entry_create_${name}`, object: 'erp_cost_entry', operation: 'insert' as const, check: using },
  { name: `erp_cost_entry_edit_${name}`, object: 'erp_cost_entry', operation: 'update' as const, using, check: using },
  { name: `erp_cost_entry_delete_${name}`, object: 'erp_cost_entry', operation: 'delete' as const, using },
];

const masterData = {
  erp_item: read,
  erp_item_group: read,
  erp_item_unit: read,
  erp_warehouse: read,
  erp_shelf: read,
  erp_usual_shelf: read,
  erp_batch: read,
  erp_reorder_level: read,
  // Items, partners and orders name them. Without the right to read these, a person has *Restricted record* there, on the prints for a customer too.
  erp_payment_terms: read,
  erp_tax_rate: read,
};

/** Blanket orders (docs/stages/07/design.md, part 7B). Whoever reads orders reads these. ⛔ Their contracts, which have the prices in them, only who sees the prices of that side. */
const blanketOrders = { erp_blanket_sales_order: read, erp_blanket_sales_order_line: read, erp_blanket_purchase_order: read, erp_blanket_purchase_order_line: read };
/** What everyone who works with orders and their goods reads. A set that may do more with one of these says so after it. */
const orders = {
  erp_customer: read,
  erp_supplier: read,
  erp_customer_address: read,
  erp_sales_order: read,
  erp_sales_order_line: read,
  erp_purchase_order: read,
  erp_purchase_order_line: read,
  erp_delivery: read,
  erp_delivery_line: read,
  erp_purchase_receipt: read,
  erp_purchase_receipt_line: read,
  erp_reserved_beyond_notice: read,
  erp_settings: read,
  ...blanketOrders,
};
const deliveries = { erp_delivery: { ...enter, ...remove }, erp_delivery_line: { ...enter, ...remove } };
const receipts = { erp_purchase_receipt: { ...enter, ...remove }, erp_purchase_receipt_line: { ...enter, ...remove } };
/** Everybody writes requests, and sees their own: the object is private. No set may delete: src/actions/delete-request.action.ts says why. */
const requests = { erp_purchase_request: { ...enter, readScope: 'own' as const }, erp_purchase_request_line: enter };
/** Making (docs/stages/04/design.md): what everyone who works with work orders reads. A set that may do more with one of these says so after it. */
const workOrders = {
  erp_work_center: read,
  erp_work_order: read,
  erp_work_order_material: read,
  erp_work_order_operation: read,
};
const production = { ...workOrders, erp_material_issue: read, erp_material_issue_line: read, erp_production_report: read };
const bills = { erp_bill_of_materials: read, erp_bill_of_materials_line: read, erp_bill_of_materials_operation: read };
const issues = { erp_material_issue: { ...enter, ...remove }, erp_material_issue_line: { ...enter, ...remove } };
/** For whoever holds `erp_see_costs`: what an hour cost when a report was posted. */
const reportCosts = { erp_production_report_cost: read };
/** Every employee sees all machines, their plans, jobs and standstills (docs/stages/06-equipment/design.md, *Choices this design makes*). */
const maintenance = {
  erp_equipment: read,
  erp_equipment_group: read,
  erp_maintenance_plan: read,
  erp_maintenance_plan_step: read,
  erp_maintenance_plan_part: read,
  erp_maintenance_job: read,
  erp_maintenance_job_step: read,
  erp_maintenance_job_part: read,
  erp_equipment_standstill: read,
  // Whoever drives the van sees its kilometres. A reading is never edited, only deleted and entered again (rule 154).
  erp_meter_reading: { allowRead: true, allowCreate: true },
};
/** Nobody deletes a job. The hooks of its steps and parts say which of them may go, whoever added them. */
const jobs = {
  erp_maintenance_job: enter,
  erp_maintenance_job_step: { ...enter, ...remove },
  erp_maintenance_job_part: { ...enter, ...remove },
};
/** What parts and outside work need. The unit cost on a line is for who holds `erp_see_costs`. */
const partsAndFirms = { erp_supplier: read, erp_stock_movement: read, erp_stock_movement_line: read };
// Bills and payments (docs/stages/03/design.md).
const ENTERED = { ...enter, ...remove };
const moneyMasterData = { erp_payment_terms: read, erp_tax_rate: read, erp_bill_category: read, erp_money_account: read };
/** Written by the button *Statement*. Everybody sees their own only. Whoever makes those of suppliers makes those of customers too. */
const statements = { erp_statement: read, erp_statement_line: read };
const customersMoney = <R extends object>(documents: R) => ({
  erp_sales_bill: documents, erp_sales_bill_line: documents, erp_sales_bill_tax: 'allowDelete' in documents ? { ...read, ...remove } : read, erp_customer_payment: documents, erp_customer_payment_line: documents,
  erp_receivable: read, erp_receivable_entry: read, ...statements,
});
/** The tax by rate can be typed over on a supplier's bill (rule 69), and the hooks make its rows. */
const suppliersMoney = <R extends object>(documents: R) => ({
  erp_purchase_bill: documents, erp_purchase_bill_line: documents, erp_purchase_bill_tax: 'allowEdit' in documents ? { ...read, allowEdit: true, ...remove } : read,
  erp_supplier_payment: documents, erp_supplier_payment_line: documents, erp_payable: read, erp_payable_entry: read,
});
/** What Accounts reads beside its own documents. The prices on orders are for whoever holds the capabilities for them. */
const behindMoney = {
  erp_order_deposit: read,
  erp_late_customer: read,
  erp_customer: read, erp_customer_address: read, erp_supplier: read, erp_sales_order: read, erp_sales_order_line: read, erp_purchase_order: read, erp_purchase_order_line: read,
  erp_delivery: read, erp_delivery_line: read, erp_purchase_receipt: read, erp_purchase_receipt_line: read,
  erp_stock_movement: read, erp_stock_movement_line: read, erp_stock_ledger: read, erp_settings: read,
  ...blanketOrders, erp_blanket_sales_order_contract: read, erp_blanket_purchase_order_contract: read,
  // The platform's own object: how much of another currency one unit of the company's buys, from a day on.
  sys_exchange_rate: read,
};
// What goods cost, closing the accounts and the export (docs/stages/03/design.md, parts 3C and 3D). Clerks and Purchasing get none of it.
const costs = { erp_value_ledger: read, erp_item_cost: read, erp_goods_without_cost: read, erp_purchase_order_cost: read, erp_work_order_cost: read, erp_production_loss: read, erp_outside_cost: read };
const costEntries = { erp_cost_entry: ENTERED, erp_cost_entry_line: ENTERED };
/** Rule 406 of docs/stages/07/design.md. Who holds a set for stock and one for money reads all differences: what the sets let read is added up, and only when each of them says what that is. */
const readsDifferences = (whose: 'stock' | 'all') => ({
  name: `erp_difference_read_${whose}`, object: 'erp_difference', operation: 'select' as const, using: whose === 'stock' ? "whose == 'stock'" : 'id != null',
});
const closingAndExport = { erp_accounts_closing: read, erp_accounting_export: read, erp_export_match: read, erp_export_file: read, erp_export_row: { ...read, ...exportable }, erp_export_invoice_row: { ...read, ...exportable } };
/**
 * What the accounts manager alone writes on records that master data keeps: the credit of a customer (rule 85), from what amount an approval is needed (rule 95), whether goods wait for the deposit (rule 61a), whether approvers decide their own documents (rule 345), and the accounts in the accounting
 * software. Whoever reads the record reads these too, but for the credit limit, which asks for `erp_see_credit`. The amounts of rule 95 and the switches of rules 61a and 345 ask for `erp_see_approval_limits`, which each set that reads Settings has. *On Hold* asks for `erp_see_customer_hold`, which each set that reads customers has, and
 * *Hold Payments* (rule 95a) for `erp_see_supplier_hold`, which each set that reads suppliers has. Each
 * field needs an entry, because the platform lets a set that names no field write every one. Where one person holds several sets, those that name a field decide, and one that
 * lets it be written is enough: so *Master Data* names every field, and each set that only reads customers, suppliers or Settings says so of these.
 */
const APPROVED_ABOVE = ['approve_payments_above', 'approve_bills_above', 'deliver_after_deposit', 'own_documents_too'];
const OF_ACCOUNTS = {
  erp_customer: ['credit_limit', 'on_hold'],
  erp_supplier: ['payments_on_hold', 'payments_held_because', 'payments_held_at'],
  erp_item_group: ['sales_account', 'purchase_account'],
  erp_settings: Object.keys(Settings.fields).filter((field) => field.endsWith('_account') || field === 'remind_accounts_after' || APPROVED_ABOVE.includes(field)),
};
const keptByMasterData = { erp_customer: Object.keys(Customer.fields), erp_supplier: Object.keys(Supplier.fields), erp_item_group: Object.keys(ItemGroup.fields), erp_settings: Object.keys(Settings.fields) };
const fieldsAs = (object: string, fields: string[], editable: (field: string) => boolean) => Object.fromEntries(fields.map((field) => [`${object}.${field}`, { readable: true, editable: editable(field) }]));
const sharedWithAccounts = (who: 'master data' | 'accounts manager') =>
  Object.assign({}, ...(Object.keys(OF_ACCOUNTS) as (keyof typeof OF_ACCOUNTS)[]).map((object) =>
    fieldsAs(object, keptByMasterData[object], (field) => OF_ACCOUNTS[object].includes(field) === (who === 'accounts manager'))));
const READS_CREDIT = fieldsAs('erp_customer', OF_ACCOUNTS.erp_customer, () => false);
const READS_HOLD = fieldsAs('erp_supplier', OF_ACCOUNTS.erp_supplier, () => false);
const READS_LIMITS = fieldsAs('erp_settings', APPROVED_ABOVE, () => false);
/** The plan (docs/stages/05/design.md, part 5A). Only a run and the actions write it. Sales reads which orders of customers will be late and nothing else of it. */
const lateForCustomers = { erp_plan_late_line: { ...read, ...exportable } };
const thePlan = Object.fromEntries(
  ['erp_plan', 'erp_planning_run', 'erp_suggestion', 'erp_plan_message', 'erp_plan_late_line', 'erp_plan_item'].map((object) => [object, { ...read, ...exportable }]),
);
const plansItems = { erp_item: { allowRead: true, allowEdit: true } };
/**
 * Quality (docs/stages/06-quality/design.md): what everyone who works with goods reads. Nobody makes or deletes an inspection or a hold by hand, and who inspects fills
 * in the rows. Whoever names an item's plan reads the plan too.
 */
const plan = { erp_inspection_plan: read };
const inspections = { erp_inspection: read, erp_inspection_check: read, erp_hold: read, erp_hold_decision: read };
const quality = { ...plan, erp_inspection_plan_check: read, ...inspections };
const fillIn = { allowRead: true, allowEdit: true };
/** What the two sets of quality have in common. No price and no cost: those are for who holds `erp_see_costs` or `erp_see_sales_prices`. */
const inspecting = {
  ...masterData,
  erp_stock_balance: read,
  erp_customer: read,
  erp_supplier: read,
  erp_supplier_item: read,
  erp_stock_movement: read,
  erp_stock_movement_line: read,
  erp_purchase_receipt: read,
  erp_purchase_receipt_line: read,
  erp_delivery: read,
  erp_delivery_line: read,
  ...production,
  ...maintenance,
  ...quality,
  erp_inspection: fillIn,
  erp_inspection_check: fillIn,
};
/**
 * The inspection plans of an item and whom it is received from without inspection are the quality manager's, and everything else about the two is for whoever keeps them.
 * Purchasing and Production write how an item is planned, and nothing else of it. Somebody may hold several of these sets.
 * ⛔ The platform then asks every set that names the field, and one that says nothing gives nothing: so each of them names every field.
 */
const PLANS_OF = {
  erp_item: ['inspect_when_received', 'inspect_when_returned', 'inspect_when_made'],
  erp_supplier_item: ['received_without_inspection'],
  erp_bill_of_materials_operation: ['plan'],
  erp_work_order_operation: ['plan'],
};
const fieldsOf = {
  erp_item: Object.keys(Item.fields),
  erp_supplier_item: Object.keys(SupplierItem.fields),
  erp_bill_of_materials_operation: Object.keys(BillOfMaterialsOperation.fields),
  erp_work_order_operation: Object.keys(WorkOrderOperation.fields),
};
const plansItem = Object.fromEntries(fieldsOf.erp_item.map((field) => [`erp_item.${field}`, { readable: true, editable: (PLANNING_OF_ITEM as readonly string[]).includes(field) }]));
const writes = (object: keyof typeof PLANS_OF, what: 'plans' | 'rest') =>
  Object.fromEntries(fieldsOf[object].map((field) => [`${object}.${field}`, { readable: true, editable: PLANS_OF[object].includes(field) === (what === 'plans') }]));
/** An operation is Production's with all it says. The quality manager sets its plan, and nothing else of it. */
const operations = ['erp_bill_of_materials_operation', 'erp_work_order_operation'] as const;
const writesOperations = Object.fromEntries(operations.flatMap((object) => fieldsOf[object].map((field) => [`${object}.${field}`, { readable: true, editable: true }])));
const plansOperations = Object.assign({}, ...operations.map((object) => writes(object, 'plans')));
/**
 * The operation of the bill that an operation of a work order was copied from. Who reads no bills would be shown a restricted record there, so the field is not for them.
 * ⛔ Every set that reads operations of work orders names the field, because one that says nothing gives nothing to somebody who holds a second set that hides it.
 */
const COPIED_FROM = 'erp_work_order_operation.bill_operation';
const READS_NO_BILLS = { [COPIED_FROM]: { readable: false, editable: false } };
const READS_BILLS = { [COPIED_FROM]: { readable: true, editable: false } };
/**
 * The same for the inspection plans of an item: who reads no plans is shown none of them (docs/stages/06-quality/design.md, *Who may do what*).
 */
const plansOfItems = (readable: boolean) => Object.fromEntries(PLANS_OF.erp_item.map((field) => [`erp_item.${field}`, { readable, editable: false }]));
const READS_PLANS = plansOfItems(true);
const READS_NO_PLANS = plansOfItems(false);

/** Whoever works with orders reads blanket orders too. An approver reads the orders alone (docs/stages/07/design.md, part 7C). */
const FROM_BLANKET = (side: 'sales' | 'purchase') => ({
  blanket_order: `erp_blanket_${side}_order`, blanket_order_line: `erp_blanket_${side}_order_line`, confirmed_blanket_order_line: `erp_blanket_${side}_order_line`,
});
/**
 * Fields that name a record of another object, which not everybody who reads the first may read: they would be shown *Restricted record* there, and get its id. A button may use them in its code. One that
 * names them outside it, as a field of its window does, is hidden with them: every set of ours that lets somebody press it shows them. test/roles/restricted-records.test.ts finds a field that is missing here.
 */
const NAMES_A_RECORD: Record<string, Record<string, string>> = {
  erp_delivery_line: { order_line: 'erp_sales_order_line', sales_order: 'erp_sales_order' },
  erp_purchase_receipt_line: {
    order_line: 'erp_purchase_order_line', purchase_order: 'erp_purchase_order', hold: 'erp_hold', production_report: 'erp_production_report',
  },
  erp_stock_balance: { last_stocktake: 'erp_stock_count' },
  erp_stock_movement: { customer: 'erp_customer' },
  erp_stock_movement_line: { hold: 'erp_hold', customer: 'erp_customer' },
  erp_item: { preferred_supplier: 'erp_supplier' },
  erp_purchase_request_line: { sales_order_line: 'erp_sales_order_line', work_order_material: 'erp_work_order_material' },
  erp_sales_order_line: FROM_BLANKET('sales'),
  erp_purchase_order_line: { work_order_material: 'erp_work_order_material', work_order_operation: 'erp_work_order_operation', ...FROM_BLANKET('purchase') },
  erp_work_order: { bill: 'erp_bill_of_materials', sales_order_line: 'erp_sales_order_line' },
  erp_work_order_operation: { plan: 'erp_inspection_plan', supplier: 'erp_supplier', work_center: 'erp_work_center' },
  erp_production_report: { receipt_line: 'erp_purchase_receipt_line' },
  erp_inspection: { plan: 'erp_inspection_plan', customer: 'erp_customer', supplier: 'erp_supplier', ledger_row: 'erp_stock_ledger' },
  erp_hold: { supplier: 'erp_supplier' },
  erp_hold_decision: { ledger_row: 'erp_stock_ledger' },
  erp_work_center: { supplier: 'erp_supplier' },
  erp_equipment: { supplier: 'erp_supplier' },
  erp_maintenance_job: { supplier: 'erp_supplier' },
  erp_maintenance_job_part: { movement_line: 'erp_stock_movement_line' }, // on no screen, but its id was answered
  erp_sales_bill_line: { movement_line: 'erp_stock_movement_line' },
  erp_purchase_bill_line: { movement_line: 'erp_stock_movement_line' },
  erp_cost_entry: { purchase_bill_line: 'erp_purchase_bill_line' },
  erp_cost_entry_line: { count_line: 'erp_stock_count_line' },
  erp_production_report_cost: { report: 'erp_production_report' },
  erp_purchase_order_cost: { purchase_order_line: 'erp_purchase_order_line' },
  erp_work_order_cost: { work_order: 'erp_work_order' },
  // The number of the document is told to them, as that of a value row is.
  erp_outside_cost: { work_order: 'erp_work_order', work_order_operation: 'erp_work_order_operation', receipt_line: 'erp_purchase_receipt_line', source_record: 'erp_purchase_receipt', source_line: 'erp_purchase_receipt' },
  erp_difference: { found_by: 'erp_check' },
  // The source of a cost is a document of any kind, and its id is kept as text. Whoever reads the stock ledger sees the documents of the movements there too.
  // A value row can also name an order, a bill or a cost entry, which the stock ledger does not: its id is told to them as well.
  erp_goods_without_cost: { stock_ledger: 'erp_stock_ledger', source_record: 'erp_stock_ledger' },
  erp_value_ledger: { stock_ledger: 'erp_stock_ledger', source_record: 'erp_stock_ledger', source_line: 'erp_stock_ledger' },
  // The order, or a report or an issue of one: whoever reads orders reads these numbers there.
  erp_production_loss: { work_order: 'erp_work_order', stock_ledger: 'erp_stock_ledger', source_record: 'erp_work_order' },
};
type Rights = Record<string, { allowRead?: boolean; allowCreate?: boolean; allowEdit?: boolean }>;
/**
 * What a set says of these fields: readable for who reads the record that is named. ⛔ A set that reads only one of the two says so as well, because one that says nothing gives nothing to somebody
 * who holds a second set that hides the field. Whoever enters the object gets all of them as editable, also those that the object keeps for the system (`readonly`): what is sent for these is left out as
 * before, and not refused. A set that does not enter the object says editable too, for whoever enters it by a second set. ⛔ Not of the objects of `PLANS_OF`: who enters those writes some of their fields only.
 */
const recordsNamed = (objects: Rights) =>
  Object.fromEntries(Object.entries(NAMES_A_RECORD).flatMap(([object, fields]) => Object.entries(fields).flatMap(([field, of]) => {
    const [own, named] = [objects[object], objects[of]];
    if (!own?.allowRead && !named?.allowRead) return [];
    const readable = Boolean(named?.allowRead);
    return [[`${object}.${field}`, { readable, editable: readable && (!(object in PLANS_OF) || Boolean(own?.allowEdit || own?.allowCreate)) }]];
  })));
const defineSet = (set: Parameters<typeof definePermissionSet>[0]) => definePermissionSet({ ...set, fields: { ...recordsNamed(set.objects as Rights), ...set.fields } });

/** Every one of these can be exported too. */
const exported = <O extends object>(objects: O) =>
  Object.fromEntries(Object.entries(objects).map(([object, rights]) => [object, { ...rights, ...exportable }]));

export const EmployeePermissions = defineSet({
  name: 'erp_employee',
  label: 'Employee',
  description: 'Sees items, warehouses, what is on hand, and the machines with their maintenance, writes purchase requests, reports faults and reads meters. Every member has it.',
  isDefault: true,
  objects: { ...masterData, ...requests, erp_stock_balance: read, ...maintenance },
  fields: READS_NO_PLANS,
});

export const StockClerkPermissions = defineSet({
  name: 'erp_stock_clerk',
  label: 'Stock Clerk',
  description: 'Receives, issues, moves, delivers and counts goods.',
  objects: {
    ...masterData,
    erp_batch: { allowRead: true, allowCreate: true },
    erp_usual_shelf: { ...enter, ...remove },
    ...orders,
    ...deliveries,
    ...receipts,
    erp_stock_balance: read,
    erp_stock_ledger: read,
    erp_stock_movement: { ...enter, ...remove },
    erp_stock_movement_line: { ...enter, ...remove },
    erp_stock_count: enter,
    erp_stock_count_line: { ...enter, ...remove },
    erp_stock_closing: read,
    erp_difference: read,
    ...production,
    ...issues,
    ...quality,
    erp_supplier_item: read,
  },
  fields: { ...READS_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_LIMITS, ...READS_NO_BILLS },
  systemPermissions: [
    'erp_enter_stock', 'erp_post_movement', 'erp_enter_deliveries', 'erp_enter_receipts', 'erp_see_free_stock',
    'erp_enter_issues', 'erp_post_issues', 'erp_trace_batches', 'erp_see_short_materials', 'erp_hold_goods', 'erp_move_goods',
    'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits',
  ],
  // A draft issue is deleted by whoever may make one.
  rowLevelSecurity: [readsDifferences('stock'), ...deletesAll('erp_material_issue', 'erp_usual_shelf')],
});

export const StockManagerPermissions = defineSet({
  name: 'erp_stock_manager',
  label: 'Stock Manager',
  description: 'Everything a clerk does, and posts corrections and counts, reverses, closes periods and sees costs.',
  objects: {
    erp_item: { ...read, ...exportable },
    erp_item_group: { ...read, ...exportable },
    erp_item_unit: { ...read, ...exportable },
    erp_warehouse: { ...read, ...exportable },
    erp_shelf: { ...enter, ...exportable },
    erp_usual_shelf: { ...enter, ...remove, ...exportable },
    ...exported({ ...orders, ...deliveries, ...receipts, erp_supplier_item: read }),
    erp_batch: { ...enter, ...exportable },
    erp_reorder_level: { ...enter, ...remove, ...exportable },
    erp_stock_balance: { ...read, ...exportable },
    erp_stock_ledger: { ...read, ...exportable },
    erp_stock_movement: { ...enter, ...remove, ...exportable },
    erp_stock_movement_line: { ...enter, ...remove, ...exportable },
    erp_stock_count: { ...enter, ...remove, ...exportable },
    erp_stock_count_line: { ...enter, ...remove, ...exportable },
    erp_stock_closing: { allowRead: true, allowCreate: true, ...exportable },
    ...exported({ erp_check: read, erp_difference: read, erp_stock_open: read }),
    erp_correction: read,
    ...exported({ ...bills, ...production, ...issues, ...reportCosts, ...quality, ...costs, ...costEntries }),
    ...thePlan,
    erp_blanket_purchase_order_contract: read,
  },
  fields: { ...READS_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_LIMITS, ...READS_BILLS },
  systemPermissions: [
    'erp_enter_stock',
    'erp_post_movement',
    'erp_post_correction',
    'erp_reverse_movement',
    'erp_post_count',
    'erp_see_costs',
    'erp_set_costs',
    'erp_enter_deliveries',
    'erp_enter_receipts',
    'erp_reserve_stock',
    'erp_reserve_materials',
    'erp_see_free_stock',
    'erp_enter_issues',
    'erp_post_issues',
    'erp_trace_batches',
    'erp_see_short_materials',
    'erp_see_plan',
    'erp_hold_goods', 'erp_move_goods',
    'erp_check_now', 'erp_rebuild_stock',
    'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits',
  ],
  // `closedStates` keeps posted and reversed documents from being deleted by anyone.
  rowLevelSecurity: [readsDifferences('stock'), ...deletesAll('erp_stock_movement', 'erp_stock_count', 'erp_reorder_level', 'erp_usual_shelf', 'erp_delivery', 'erp_purchase_receipt', 'erp_material_issue'), ...costEntriesOf('set_cost', "kind == 'set_cost'")],
});

export const MasterDataPermissions = defineSet({
  name: 'erp_master_data',
  label: 'Master Data',
  description: 'Keeps items, warehouses, batches, customers, suppliers and sales prices.',
  objects: {
    erp_item: { ...enter, ...remove, ...exportable },
    erp_item_group: { ...enter, ...remove },
    erp_item_unit: { ...enter, ...remove },
    erp_warehouse: { ...enter, ...remove },
    erp_shelf: { ...enter, ...remove },
    erp_usual_shelf: { ...enter, ...remove },
    erp_batch: { ...enter, ...remove },
    erp_customer: { ...enter, ...remove, ...exportable },
    erp_supplier: { ...enter, ...remove, ...exportable },
    erp_customer_address: { ...enter, ...remove },
    erp_sales_price: { ...enter, ...remove },
    erp_supplier_item: read,
    erp_reorder_level: read,
    erp_stock_balance: read,
    ...moneyMasterData,
    erp_settings: { allowRead: true, allowEdit: true }, // the one row is there from the start
    ...plan,
  },
  fields: { ...sharedWithAccounts('master data'), ...writes('erp_item', 'rest') },
  systemPermissions: ['erp_see_sales_prices', 'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits'],
  rowLevelSecurity: deletesAll(
    'erp_item',
    'erp_item_group',
    'erp_warehouse',
    'erp_shelf',
    'erp_usual_shelf',
    'erp_batch',
    'erp_customer',
    'erp_supplier',
    'erp_customer_address',
    'erp_sales_price',
  ),
});

export const SalesPermissions = defineSet({
  name: 'erp_sales',
  label: 'Sales',
  description: 'Takes and confirms sales orders, reserves stock for them and prepares deliveries.',
  objects: {
    ...masterData,
    erp_stock_balance: read,
    ...orders,
    erp_customer_address: enter,
    erp_sales_price: read,
    ...deliveries,
    erp_sales_order: { ...enter, ...remove, ...exportable },
    erp_sales_order_line: { ...enter, ...remove, ...exportable },
    erp_blanket_sales_order: { ...enter, ...remove, ...exportable },
    erp_blanket_sales_order_line: { ...enter, ...remove, ...exportable },
    erp_blanket_sales_order_contract: { ...enter, ...remove },
    ...workOrders,
    erp_production_report: read,
    ...moneyMasterData,
    ...customersMoney(read),
    erp_order_deposit: read,
    ...lateForCustomers,
    erp_late_customer: read,
    ...inspections,
  },
  fields: { ...READS_NO_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_LIMITS, ...READS_NO_BILLS },
  systemPermissions: ['erp_keep_sales_orders', 'erp_see_sales_prices', 'erp_see_credit', 'erp_reserve_stock', 'erp_enter_deliveries', 'erp_see_free_stock', 'erp_see_short_materials', 'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits'],
  // `closedStates` and the hook of the order keep every order that was confirmed once.
  rowLevelSecurity: deletesAll('erp_sales_order', 'erp_blanket_sales_order', 'erp_blanket_sales_order_contract'),
});

export const PurchasingPermissions = defineSet({
  name: 'erp_purchasing',
  label: 'Purchasing',
  description: 'Decides on purchase requests, orders from suppliers, keeps what they ask, and prepares receipts.',
  objects: {
    ...masterData,
    erp_stock_balance: read,
    ...orders,
    erp_supplier_item: { ...enter, ...remove },
    // Everybody's to read, and their own to write.
    erp_purchase_request: { ...enter, readScope: 'org' },
    erp_purchase_request_line: enter,
    ...receipts,
    erp_purchase_order: { ...enter, ...remove, ...exportable },
    erp_purchase_order_line: { ...enter, ...remove, ...exportable },
    erp_blanket_purchase_order: { ...enter, ...remove, ...exportable },
    erp_blanket_purchase_order_line: { ...enter, ...remove, ...exportable },
    erp_blanket_purchase_order_contract: { ...enter, ...remove },
    ...workOrders,
    erp_production_report: read,
    ...reportCosts,
    ...moneyMasterData,
    ...suppliersMoney(read),
    ...plansItems,
    ...thePlan,
    ...plan,
    ...inspections,
  },
  fields: { ...READS_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_LIMITS, ...READS_NO_BILLS, ...writes('erp_supplier_item', 'rest'), ...plansItem },
  systemPermissions: [
    'erp_keep_purchase_orders', 'erp_accept_differences', 'erp_decide_on_requests', 'erp_see_costs', 'erp_enter_receipts', 'erp_see_free_stock', 'erp_see_short_materials', 'erp_see_plan', 'erp_work_with_plan', 'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits',
  ],
  rowLevelSecurity: deletesAll('erp_purchase_order', 'erp_supplier_item', 'erp_blanket_purchase_order', 'erp_blanket_purchase_order_contract'),
});

export const ProductionPermissions = defineSet({
  name: 'erp_production',
  label: 'Production',
  description: 'Keeps work centers, bills of materials and work orders, reserves and asks for materials, prepares issues, and reports and reverses what was made. Sees orders without prices.',
  objects: {
    ...masterData,
    erp_batch: { allowRead: true, allowCreate: true },
    erp_stock_balance: read,
    erp_stock_ledger: read,
    // What it makes and buys for whom.
    ...orders,
    // Everybody's to read, and their own to write: *Request What Is Missing* makes one of theirs.
    erp_purchase_request: { ...enter, readScope: 'org' },
    erp_purchase_request_line: enter,
    erp_settings: read,
    erp_work_center: { ...enter, ...remove },
    erp_bill_of_materials: { ...enter, ...remove },
    erp_bill_of_materials_line: { ...enter, ...remove },
    erp_bill_of_materials_operation: { ...enter, ...remove },
    ...exported({
      erp_work_order: { ...enter, ...remove },
      erp_work_order_material: { ...enter, ...remove },
      erp_work_order_operation: { ...enter, ...remove },
      ...issues,
      erp_production_report: { ...enter, ...remove },
    }),
    ...plansItems,
    ...thePlan,
    ...quality,
  },
  fields: { ...READS_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_LIMITS, ...plansItem, ...writesOperations },
  systemPermissions: [
    'erp_keep_bills', 'erp_keep_work_orders', 'erp_reserve_materials', 'erp_enter_issues', 'erp_report_production', 'erp_manage_production_reports', 'erp_trace_batches',
    'erp_see_free_stock', 'erp_see_short_materials', 'erp_see_plan', 'erp_work_with_plan', 'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits',
  ],
  // `closedStates` and the hooks keep an activated bill, an order that was released once, and what is posted.
  rowLevelSecurity: [
    ...deletesAll('erp_work_center', 'erp_bill_of_materials', 'erp_work_order', 'erp_material_issue', 'erp_production_report'),
    { name: 'erp_production_report_edit_all', object: 'erp_production_report', operation: 'update', using: 'id != null' },
  ],
});

export const ShopFloorPermissions = defineSet({
  name: 'erp_shop_floor',
  label: 'Shop Floor',
  description: 'Sees work orders and what there is to do, and reports what they made.',
  objects: { ...masterData, erp_stock_balance: read, ...production, erp_production_report: { ...enter, ...remove }, ...quality },
  fields: { ...READS_PLANS, ...READS_NO_BILLS },
  systemPermissions: ['erp_report_production', 'erp_see_free_stock', 'erp_see_short_materials'],
  // Everyone reads all reports, and a draft is changed and deleted by whoever made it: the object's `sharingModel`.
});

/** Added to another set: a carpenter fetches the glue without posting any other movement. */
export const FetchesMaterialsPermissions = defineSet({
  name: 'erp_fetches_materials',
  label: 'Fetches Materials',
  description: 'Adds issuing materials for work orders and bringing them back.',
  // Whoever may hold goods opens what they held, and whoever is refused goods the inspection or the hold that the refusal names.
  objects: { ...masterData, erp_stock_balance: read, erp_work_order: read, erp_work_order_material: read, erp_work_order_operation: read, ...issues, ...inspections },
  fields: { ...READS_NO_PLANS, ...READS_NO_BILLS },
  systemPermissions: ['erp_enter_issues', 'erp_post_issues', 'erp_see_free_stock', 'erp_see_short_materials', 'erp_hold_goods'],
  rowLevelSecurity: deletesAll('erp_material_issue'),
});

export const TechnicianPermissions = defineSet({
  name: 'erp_technician',
  label: 'Technician',
  description: 'Works on maintenance jobs: enters, starts and finishes them, and asks for parts.',
  objects: { ...masterData, erp_stock_balance: read, ...maintenance, ...jobs, ...partsAndFirms, erp_meter_reading: { ...maintenance.erp_meter_reading, ...remove } },
  fields: { ...READS_NO_PLANS, ...READS_HOLD },
  systemPermissions: ['erp_work_on_maintenance', 'erp_see_supplier_hold'],
});

export const MaintenanceManagerPermissions = defineSet({
  name: 'erp_maintenance_manager',
  label: 'Maintenance Manager',
  description: 'Everything a technician does, and keeps machines, plans and standstills, cancels planned jobs, reopens jobs, corrects readings, replaces meters and sees what outside work cost.',
  objects: {
    ...masterData,
    erp_stock_balance: read,
    ...partsAndFirms,
    ...exported({
      erp_equipment: { ...enter, ...remove },
      erp_equipment_group: { ...enter, ...remove },
      erp_maintenance_plan: { ...enter, ...remove },
      erp_maintenance_plan_step: { ...enter, ...remove },
      erp_maintenance_plan_part: { ...enter, ...remove },
      ...jobs,
      erp_equipment_standstill: { ...enter, ...remove },
      erp_meter_reading: { ...maintenance.erp_meter_reading, ...remove },
    }),
  },
  fields: { ...READS_NO_PLANS, ...READS_HOLD },
  systemPermissions: ['erp_work_on_maintenance', 'erp_manage_maintenance', 'erp_see_maintenance_costs', 'erp_see_supplier_hold'],
  rowLevelSecurity: deletesAll('erp_equipment', 'erp_equipment_group', 'erp_maintenance_plan', 'erp_equipment_standstill', 'erp_meter_reading'),
});

export const AccountsPermissions = defineSet({
  name: 'erp_accounts',
  label: 'Accounts',
  description: 'Bills customers, enters what suppliers bill, and what is received and paid, keeps what is open, adds freight and duty to what goods cost, and exports for the accounting software.',
  objects: { ...masterData, ...behindMoney, ...exported({ ...moneyMasterData, ...customersMoney(ENTERED), ...suppliersMoney(ENTERED), ...costs, ...costEntries, ...closingAndExport, erp_check: read, erp_difference: read }) },
  fields: { ...READS_NO_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_LIMITS },
  systemPermissions: ['erp_enter_money', 'erp_see_costs', 'erp_see_sales_prices', 'erp_see_credit', 'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits'],
  // `closedStates` keeps posted and reversed documents.
  rowLevelSecurity: [readsDifferences('all'), ...deletesAll('erp_sales_bill', 'erp_purchase_bill', 'erp_customer_payment', 'erp_supplier_payment'), ...costEntriesOf('added_cost', "kind == 'added_cost'")],
});

export const AccountsManagerPermissions = defineSet({
  name: 'erp_accounts_manager',
  label: 'Accounts Manager',
  description: 'Everything Accounts does, and reverses, writes off for every reason, sets costs, sees margins, closes the accounts, keeps terms, tax rates, exchange rates, money accounts and the accounts in the accounting software, decides on the credit of customers, holds payments to suppliers, and approves large payments and bills.',
  objects: {
    ...masterData,
    ...behindMoney,
    // Of these four, only what is the accounts manager's: `fields` below.
    erp_customer: { ...read, allowEdit: true },
    erp_supplier: { ...read, allowEdit: true },
    erp_stock_count: read, erp_stock_count_line: read, // to set the cost of what a count found
    erp_item_group: { ...read, allowEdit: true },
    erp_settings: { ...read, allowEdit: true },
    erp_approval_rule: ENTERED,
    ...exported({
      erp_accounts_open: read, erp_payment_terms: ENTERED, erp_tax_rate: ENTERED, erp_bill_category: ENTERED, erp_money_account: ENTERED, ...customersMoney(ENTERED), ...suppliersMoney(ENTERED),
      ...costs, ...costEntries, ...closingAndExport, erp_sales_margin: read, erp_check: read, erp_difference: read,
    }),
    sys_exchange_rate: ENTERED,
    erp_correction: read, // What *Correct* proposes. Nothing is stored there.
  },
  fields: { ...READS_NO_PLANS, ...sharedWithAccounts('accounts manager') },
  systemPermissions: ['erp_enter_money', 'erp_manage_money', 'erp_check_now', 'erp_rebuild_money', 'erp_accept_differences', 'erp_see_costs', 'erp_set_costs', 'erp_see_sales_prices', 'erp_see_credit', 'erp_see_margins', 'erp_see_customer_hold', 'erp_see_supplier_hold', 'erp_see_approval_limits'],
  rowLevelSecurity: [
    readsDifferences('all'),
    ...deletesAll('erp_sales_bill', 'erp_purchase_bill', 'erp_customer_payment', 'erp_supplier_payment', 'erp_payment_terms', 'erp_tax_rate', 'erp_bill_category', 'erp_money_account', 'erp_approval_rule'),
    // The platform's own object, and not open as ours are: without these, a rate is changed and deleted by the one who entered it only.
    { name: 'sys_exchange_rate_edit_all', object: 'sys_exchange_rate', operation: 'update', using: 'id != null' },
    ...deletesAll('sys_exchange_rate'),
    ...costEntriesOf('all', 'kind != null'),
  ],
});

export const InspectorPermissions = defineSet({
  name: 'erp_inspector',
  label: 'Inspector',
  description: 'Inspects goods, and puts goods aside that are not OK.',
  objects: inspecting,
  fields: { ...READS_PLANS, ...READS_CREDIT, ...READS_HOLD, ...READS_NO_BILLS },
  systemPermissions: ['erp_inspect_goods', 'erp_hold_goods', 'erp_move_goods', 'erp_see_customer_hold', 'erp_see_supplier_hold'],
});

export const QualityManagerPermissions = defineSet({
  name: 'erp_quality_manager',
  label: 'Quality Manager',
  description: 'Everything an inspector does, and keeps inspection plans, says which items are inspected, decides on held goods, blocks batches and traces them.',
  objects: {
    ...inspecting,
    erp_item: fillIn,
    erp_supplier_item: fillIn,
    ...bills,
    erp_bill_of_materials_operation: fillIn,
    erp_work_order_operation: fillIn,
    ...exported({
      erp_inspection_plan: { ...enter, ...remove },
      erp_inspection_plan_check: { ...enter, ...remove },
      erp_inspection: fillIn,
      erp_inspection_check: fillIn,
      erp_hold: fillIn,
      erp_hold_decision: read,
    }),
  },
  fields: { ...READS_PLANS, ...READS_CREDIT, ...READS_HOLD, ...writes('erp_item', 'plans'), ...writes('erp_supplier_item', 'plans'), ...plansOperations },
  // Whoever blocks a batch has to find out who got it. The two lists name customers and suppliers, and no price.
  systemPermissions: ['erp_inspect_goods', 'erp_hold_goods', 'erp_move_goods', 'erp_decide_on_held_goods', 'erp_trace_batches', 'erp_see_customer_hold', 'erp_see_supplier_hold'],
  rowLevelSecurity: deletesAll('erp_inspection_plan'),
});

/** Held beside another set, or alone by an owner who only approves (docs/stages/07/design.md, part 7C). Which documents somebody decides about is in the rows of *Approvals*. */
export const ApproverPermissions = defineSet({
  name: 'erp_approver',
  label: 'Approver',
  description: 'Approves the orders, purchase requests, issues and transfers that they are asked about. Sees these documents with their prices.',
  objects: {
    ...masterData, erp_approval_rule: read,
    erp_sales_order: read, erp_sales_order_line: read, erp_purchase_order: read, erp_purchase_order_line: read,
    erp_purchase_request: { ...read, readScope: 'org' as const }, erp_purchase_request_line: read, erp_stock_movement: read, erp_stock_movement_line: read,
    erp_customer: read, erp_customer_address: read, erp_supplier: read,
  },
  fields: { ...READS_NO_PLANS, ...READS_CREDIT, ...READS_HOLD },
  systemPermissions: ['erp_see_costs', 'erp_see_sales_prices', 'erp_see_customer_hold', 'erp_see_supplier_hold'],
});

export const SeesCostsPermissions = defineSet({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  description: 'Adds seeing and entering costs: what items and work orders cost, the unit cost on receipt lines, the prices of purchase orders, and the hourly rates of work centers.',
  systemPermissions: ['erp_see_costs'],
  objects: { ...reportCosts, ...costs },
});
