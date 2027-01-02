import { defineCapability } from '@objectstack/spec';

// What a permission set may let someone do beyond reading and saving records. Actions and fields name these.
export const EnterStock = defineCapability({
  name: 'erp_enter_stock',
  label: 'Prepare stock documents',
  description: 'Copy a movement, fill in batches and load stock into a count.',
  scope: 'org',
});
export const PostMovement = defineCapability({
  name: 'erp_post_movement',
  label: 'Post stock movements',
  description: 'Post receipts and deliveries for orders, and movements, except with the reasons opening stock, found, scrap and other, and except goods dated back of a batch that has expired since.',
  scope: 'org',
});
export const PostCorrection = defineCapability({
  name: 'erp_post_correction',
  label: 'Post stock corrections',
  description: 'Post a movement with the reason opening stock, found, scrap or other, and an issue dated back of a batch that has expired since.',
  scope: 'org',
});
export const ReverseMovement = defineCapability({
  name: 'erp_reverse_movement',
  label: 'Reverse stock movements',
  description: 'Reverse a posted movement, receipt or delivery, and an issue or return of materials.',
  scope: 'org',
});
export const PostCount = defineCapability({
  name: 'erp_post_count',
  label: 'Post stock counts',
  description: 'Post a count, work out its differences before that, and see what the system held and by how much the count differs.',
  scope: 'org',
});
export const SeeCosts = defineCapability({
  name: 'erp_see_costs',
  label: 'See and enter costs',
  description: 'See and enter the unit cost on receipt lines, what suppliers ask (prices, discounts, amounts and totals in purchasing) and the hourly rates of work centers. See the amounts of item costs, expected costs, cost entries, margins, the value ledger, work order costs, costs of outside work and losses in production, the hourly rate of a production report, and the month in figures. Posting and reversing cost entries, closing the accounts and making an export need it too.',
  scope: 'org',
});
export const SeeSalesPrices = defineCapability({
  name: 'erp_see_sales_prices',
  label: 'See and enter sales prices',
  description: 'See and enter what customers pay: prices, discounts, amounts and totals in sales.',
  scope: 'org',
});
export const KeepSalesOrders = defineCapability({
  name: 'erp_keep_sales_orders',
  label: 'Confirm and change sales orders',
  description: 'Confirm, reopen, close, cancel and copy sales orders, and change their dates.',
  scope: 'org',
});
export const KeepPurchaseOrders = defineCapability({
  name: 'erp_keep_purchase_orders',
  label: 'Confirm and change purchase orders',
  description: 'Order what runs low, and confirm, reopen, close, cancel and copy purchase orders, and change their dates. Order what was requested, and say where goods go whose request line has no warehouse.',
  scope: 'org',
});
export const DecideOnRequests = defineCapability({
  name: 'erp_decide_on_requests',
  label: 'Decide on purchase requests',
  description: 'Set the item and the warehouse on a submitted request, and reject or close it.',
  scope: 'org',
});
export const ReserveStock = defineCapability({
  name: 'erp_reserve_stock',
  label: 'Reserve and release stock',
  description: 'Reserve stock for a confirmed sales order, and give reservations back.',
  scope: 'org',
});
export const EnterDeliveries = defineCapability({
  name: 'erp_enter_deliveries',
  label: 'Prepare deliveries',
  description: 'Make deliveries from sales orders and returns from deliveries, and fill in batches. Post a delivery that has only services.',
  scope: 'org',
});
export const EnterReceipts = defineCapability({
  name: 'erp_enter_receipts',
  label: 'Prepare receipts',
  description: 'Make receipts from purchase orders, and returns from receipts.',
  scope: 'org',
});
export const SeeFreeStock = defineCapability({
  name: 'erp_see_free_stock',
  label: 'See free and reserved stock',
  description: 'See for each warehouse how much of an item is reserved, free and on order.',
  scope: 'org',
});
// Making (docs/stages/04/design.md).
export const KeepBills = defineCapability({
  name: 'erp_keep_bills',
  label: 'Activate bills of materials',
  description: 'Activate bills of materials and make new versions of them.',
  scope: 'org',
});
export const KeepWorkOrders = defineCapability({
  name: 'erp_keep_work_orders',
  label: 'Release and change work orders',
  description: 'Load a bill of materials into a work order, release, reopen, finish, cancel and copy work orders, and change their dates.',
  scope: 'org',
});
export const ReserveMaterials = defineCapability({
  name: 'erp_reserve_materials',
  label: 'Reserve and free materials',
  description: 'Reserve the materials of a released work order, and give reservations back.',
  scope: 'org',
});
export const EnterIssues = defineCapability({
  name: 'erp_enter_issues',
  label: 'Prepare issues and returns of materials',
  description: 'Make draft issues and returns for a work order, and fill in batches.',
  scope: 'org',
});
export const PostIssues = defineCapability({
  name: 'erp_post_issues',
  label: 'Post issues and returns of materials',
  description: 'Post materials that are issued for a work order or brought back, except goods dated back of a batch that has expired since.',
  scope: 'org',
});
export const ReportProduction = defineCapability({
  name: 'erp_report_production',
  label: 'Report production',
  description: "Start and stop work at an operation, and post one's own production reports.",
  scope: 'org',
});
export const ManageProductionReports = defineCapability({
  name: 'erp_manage_production_reports',
  label: 'Manage production reports',
  description: "Post, stop and reverse everybody's production reports.",
  scope: 'org',
});
export const TraceBatches = defineCapability({
  name: 'erp_trace_batches',
  label: 'Trace batches',
  description: 'See where a batch went and what is in it.',
  scope: 'org',
});
export const SeeShortMaterials = defineCapability({
  name: 'erp_see_short_materials',
  label: 'See short materials',
  description: 'See which materials work orders still need, what is there for them and what is short.',
  scope: 'org',
});
// Maintenance (docs/stages/06-equipment/design.md). The design names the capability for the costs. The two others say which set an action asks for.
export const SeeMaintenanceCosts = defineCapability({
  name: 'erp_see_maintenance_costs',
  label: 'See and enter maintenance costs',
  description: 'See and enter what an outside firm charged for a maintenance job.',
  scope: 'org',
});
export const WorkOnMaintenance = defineCapability({
  name: 'erp_work_on_maintenance',
  label: 'Work on maintenance jobs',
  description: 'Start and finish maintenance jobs, make the next job of a plan now, ask for parts, cancel a job without a plan, and say that a machine stands still or runs again.',
  scope: 'org',
});
export const ManageMaintenance = defineCapability({
  name: 'erp_manage_maintenance',
  label: 'Manage maintenance jobs',
  description: 'Cancel a maintenance job of a plan, reopen a job, correct its reading, replace the meter of a machine, and copy a plan to other machines.',
  scope: 'org',
});
// Bills and payments (docs/stages/03/design.md). The design names the one for margins. Of the others, two say which of the two sets of Accounts an action asks for, one is that
// of Purchasing too, and one keeps the credit of a customer from those who only read their address.
export const EnterMoney = defineCapability({
  name: 'erp_enter_money',
  label: 'Post bills and payments',
  description: 'Make and post bills, credits and payments, match what is open, undo that, and write off discounts, bank charges and withheld tax. While large payments need an approval, not for money that was paid out.',
  scope: 'org',
});
export const ManageMoney = defineCapability({
  name: 'erp_manage_money',
  label: 'Manage bills and payments',
  description: 'Reverse bills, credits and payments, post opening items and what was settled outside, write off for every reason, and approve credit and large payments and bills. While large payments need an approval, also undo the match of money that was paid out, and write it off.',
  scope: 'org',
});
export const AcceptDifferences = defineCapability({
  name: 'erp_accept_differences',
  label: "Accept differences on suppliers' bills",
  description: 'Let a bill be posted that asks for more than was ordered or received, or for a higher price.',
  scope: 'org',
});
export const SeeCredit = defineCapability({
  name: 'erp_see_credit',
  label: 'See the credit of customers',
  description: 'See the credit limit of a customer, who approved the credit of an order, and what is missing of its deposit.',
  scope: 'org',
});
export const SeeHoldOfCustomer = defineCapability({
  name: 'erp_see_customer_hold',
  label: 'See which customers are on hold',
  description: 'See On Hold on a customer. Whoever may also change every field of a customer can then set it.',
  scope: 'org',
});
export const SeeHoldOfSupplier = defineCapability({
  name: 'erp_see_supplier_hold',
  label: 'See to which suppliers payments are on hold',
  description: 'See Hold Payments on a supplier, with the reason. Whoever may also change every field of a supplier can then set it.',
  scope: 'org',
});
export const SeeApprovalLimits = defineCapability({
  name: 'erp_see_approval_limits',
  label: 'See from what amount an approval is needed',
  description: "See above what amount the accounts manager approves payments and suppliers' bills, whether goods wait for the deposit, and whether approvers may approve their own documents. Whoever may also change every setting of HotERP can then set it.",
  scope: 'org',
});
export const SeeMargins = defineCapability({
  name: 'erp_see_margins',
  label: 'See margins',
  description: 'See what was earned on what was sold. The amounts need See and enter costs too.',
  scope: 'org',
});
export const SetCosts = defineCapability({
  name: 'erp_set_costs',
  label: 'Set costs',
  description: 'Post what goods cost that came in without a cost, or with a wrong one.',
  scope: 'org',
});
// Planning (docs/stages/05/design.md, part 5A).
export const SeePlan = defineCapability({
  name: 'erp_see_plan',
  label: 'See the plan',
  description: 'See what the plan suggests to order and to make, its messages, and the plan of an item by date.',
  scope: 'org',
});
export const WorkWithPlan = defineCapability({
  name: 'erp_work_with_plan',
  label: 'Work with the plan',
  description: 'Have the plan calculated again, request what it suggests to order, and mark its messages as seen.',
  scope: 'org',
});
// Quality (docs/stages/06-quality/design.md).
export const InspectGoods = defineCapability({
  name: 'erp_inspect_goods',
  label: 'Inspect goods',
  description: 'Ask for an inspection of goods in stock, and start, split, accept and finish inspections.',
  scope: 'org',
});
export const HoldGoods = defineCapability({
  name: 'erp_hold_goods',
  label: 'Hold goods',
  description: 'Put goods aside that are not OK, so that nobody uses them.',
  scope: 'org',
});
/** Rule 389 of docs/stages/07/design.md. */
export const MoveGoods = defineCapability({
  name: 'erp_move_goods',
  label: 'Move goods that wait or are held',
  description: 'Put goods that wait for inspection or are held on another shelf of their warehouse.',
  scope: 'org',
});
export const DecideOnHeldGoods = defineCapability({
  name: 'erp_decide_on_held_goods',
  label: 'Decide on held goods',
  description: 'Use, scrap or send back held goods or have them inspected again, choose another plan for an inspection, and block batches.',
  scope: 'org',
});
// Checking what is kept (docs/stages/07/design.md, part 7F).
export const CheckNow = defineCapability({
  name: 'erp_check_now',
  label: 'Check what is kept',
  description: 'Have every number that is kept compared with the ledgers and documents now, instead of at night.',
  scope: 'org',
});
export const RebuildStock = defineCapability({
  name: 'erp_rebuild_stock',
  label: 'Rebuild stock from the ledger',
  description: 'Put a quantity in stock or on a line of an order right that is not what the ledger or the documents give.',
  scope: 'org',
});
export const RebuildMoney = defineCapability({
  name: 'erp_rebuild_money',
  label: 'Rebuild money from the ledger',
  description: 'Put an open amount, a billed quantity or the cost of an item right that is not what the entries or the documents give.',
  scope: 'org',
});
