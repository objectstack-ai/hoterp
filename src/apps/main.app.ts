import { P } from '@objectstack/spec';
import * as UI from '@objectstack/spec/ui';
import { SOURCE_CODE } from './source-code';

// The one app of this package, and its menu, as docs/stages/01/design.md, *Screens*, says for every stage. A stage adds its module here: overview, whom it deals with, documents
// in the order of the work, then Reports, Ledgers and Settings, each a group. An object has one entry in a module, and its other lists are views above that list.
// Without a label an entry shows the object's name in the singular. An entry is hidden from someone
// who may not read its object.
//
// The HotERP mark, three boxes with the top one in orange, is `assets/icon.svg`. It is written out here
// as a `data:` URI because an installation serves only what the built app carries, and a path to the file
// would answer 404 there. These are the file's own bytes with `#` and the line break percent-encoded: a
// raw `#` would start a URL fragment. Change the file first, then this; `test/app-logo.test.ts` compares the two.
const HOTERP_ICON =
  'data:image/svg+xml,' +
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="%2316181d"/>' +
  '<g fill="%23fff"><rect x="7" y="17" width="8" height="8" rx="1.5"/><rect x="17" y="17" width="8" height="8" rx="1.5"/></g>' +
  '<rect x="12" y="7" width="8" height="8" rx="1.5" fill="%23ff6a45"/></svg>%0A';

// A dashboard is not hidden by itself: the overviews are for whoever reads orders.
const readsOrders = "current_user.can('erp_sales_order', 'read')";
/** The clerks, whoever plans, buys, sells or makes, and quality: everybody but an employee. */
const readsInspections = "current_user.can('erp_inspection', 'read')";

/** Accounts and its manager. */
const keepsMoney = ['erp_enter_money'];
/** A report is not hidden by itself from who may not read what it shows. */
const READS_COSTS = "current_user.can('erp_value_ledger', 'read')";
const seesMargins = ['erp_see_margins', 'erp_see_costs'];
/** Everybody reads payment terms and tax rates, because items name them. Only for these does *Money* have an entry. */
const READS_MONEY = "current_user.can('erp_money_account', 'read')";
/** Accounts, its manager and Purchasing: what a supplier billed and has not sent is for them. Others read the lines of orders and movements too. */
const READS_SUPPLIERS_BILLS = "current_user.can('erp_purchase_bill', 'read')";

/** An entry that would stand in two places stands for each person in one of them (docs/stages/01/design.md, *Screens*). This says in which. It places an entry and protects nothing. */
const ORDERS_OUTSIDE_WORK = "'erp_purchasing' in current_user.positions && !('erp_production' in current_user.positions)";

/** Whoever works with stock has the differences of money there too, and so has whoever installed HotERP. */
const DIFFERENCES_IN_STOCK = "current_user.hasCapability('erp_enter_stock') || !current_user.hasCapability('erp_enter_money')";

type Module = NonNullable<UI.App['areas']>[number];
type Entry = Module['navigation'][number];
const HOME: Entry[] = [
  { id: 'nav_home', type: 'dashboard', dashboardName: 'erp_stock_home', label: 'Home', icon: 'house' },
  // The platform's tasks and notes, which can be about any record. `requiresObject` says that this package does not declare them.
  { id: 'nav_tasks', type: 'object', objectName: 'sys_task', requiresObject: 'sys_task', icon: 'square-check' },
  { id: 'nav_notes', type: 'object', objectName: 'sys_note', requiresObject: 'sys_note', icon: 'notebook-pen' },
  // Nobody is shown it: the window of *Correct* asks for a row of it, and there is no list. The platform's check wants an entry for an object that belongs to no other one.
  { id: 'nav_correction', type: 'object', objectName: 'erp_correction', visible: P`false` },
  { id: 'nav_manual', type: 'doc', book: 'erp_user_manual', label: 'User Manual', icon: 'book-open' },
  { id: 'nav_about', type: 'doc', book: 'erp_user_manual', doc: 'erp_basics_about', label: 'About HotERP', icon: 'info' },
  { id: 'nav_source_code', type: 'url', url: SOURCE_CODE, target: '_blank', label: 'Source Code', icon: 'code' },
];
const SALES: Entry[] = [
  { id: 'nav_sales_home', type: 'dashboard', dashboardName: 'erp_sales_home', label: 'Overview', icon: 'layout-dashboard', visible: readsOrders },
  { id: 'nav_customers', type: 'object', objectName: 'erp_customer', label: 'Customers', icon: 'handshake' },
  { id: 'nav_sales_orders', type: 'object', objectName: 'erp_sales_order', label: 'Sales Orders', icon: 'shopping-cart' },
  { id: 'nav_blanket_sales_orders', type: 'object', objectName: 'erp_blanket_sales_order', label: 'Blanket Orders', icon: 'file-signature' },
  { id: 'nav_left_of_blanket_sales_orders', type: 'object', objectName: 'erp_blanket_sales_order_line', viewName: 'what_is_left', label: 'What Is Left', icon: 'list-todo' },
  { id: 'nav_to_deliver', type: 'object', objectName: 'erp_sales_order_line', viewName: 'to_deliver', label: 'To Deliver', icon: 'list-checks' },
  { id: 'nav_deliveries', type: 'object', objectName: 'erp_delivery', label: 'Deliveries', icon: 'truck' },
  { id: 'nav_sales_prices', type: 'object', objectName: 'erp_sales_price', label: 'Prices', icon: 'tag' },
  // Whoever may read the plan has it there. The owner of the installation may, without the right to see the plan.
  { id: 'nav_late_for_customers', type: 'object', objectName: 'erp_plan_late_line', label: 'Late for Customers', icon: 'calendar-x', visible: "!current_user.can('erp_plan', 'read')" },
];
const PURCHASING: Entry[] = [
  { id: 'nav_purchasing_home', type: 'dashboard', dashboardName: 'erp_purchasing_home', label: 'Overview', icon: 'layout-dashboard', visible: readsOrders },
  { id: 'nav_suppliers', type: 'object', objectName: 'erp_supplier', label: 'Suppliers', icon: 'factory' },
  { id: 'nav_purchase_requests', type: 'object', objectName: 'erp_purchase_request', label: 'Purchase Requests', icon: 'hand-helping' },
  {
    id: 'nav_to_order',
    type: 'object',
    objectName: 'erp_purchase_request_line',
    viewName: 'to_order',
    label: 'To Order',
    icon: 'list-checks',
    requiredPermissions: ['erp_keep_purchase_orders'], // everybody reads the lines of their own requests
  },
  { id: 'nav_purchase_orders', type: 'object', objectName: 'erp_purchase_order', label: 'Purchase Orders', icon: 'clipboard-list' },
  { id: 'nav_blanket_purchase_orders', type: 'object', objectName: 'erp_blanket_purchase_order', label: 'Blanket Orders', icon: 'file-signature' },
  { id: 'nav_left_of_blanket_purchase_orders', type: 'object', objectName: 'erp_blanket_purchase_order_line', viewName: 'what_is_left', label: 'What Is Left', icon: 'list-todo' },
  { id: 'nav_to_receive', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'to_receive', label: 'To Receive', icon: 'list-checks' },
  { id: 'nav_outside_work_purchasing', type: 'object', objectName: 'erp_work_order_operation', viewName: 'outside_to_order', label: 'Outside Work', icon: 'send', visible: ORDERS_OUTSIDE_WORK },
  { id: 'nav_receipts', type: 'object', objectName: 'erp_purchase_receipt', label: 'Receipts', icon: 'package-check' },
  { id: 'nav_supplier_items', type: 'object', objectName: 'erp_supplier_item', label: 'Supplier Items', icon: 'package-search' },
];
const STOCK: Entry[] = [
  { id: 'nav_on_hand', type: 'object', objectName: 'erp_stock_balance', icon: 'boxes' },
  // After On Hand: Warehouses, which docs/stages/07/design.md names, has moved to Master Data since.
  { id: 'nav_shelves', type: 'object', objectName: 'erp_shelf', viewName: 'tree', label: 'Shelves', icon: 'layers' },
  { id: 'nav_movements', type: 'object', objectName: 'erp_stock_movement', label: 'Movements', icon: 'arrow-left-right' },
  { id: 'nav_counts', type: 'object', objectName: 'erp_stock_count', label: 'Counts', icon: 'clipboard-check' },
  { id: 'nav_reorder_levels', type: 'object', objectName: 'erp_reorder_level', label: 'Reorder Levels', icon: 'bell-ring' },
  { id: 'nav_batches', type: 'object', objectName: 'erp_batch', label: 'Batches', icon: 'layers' },
  { id: 'nav_closing', type: 'object', objectName: 'erp_stock_closing', label: 'Closing', icon: 'lock' },
  {
    id: 'nav_stock_reports',
    type: 'group',
    label: 'Reports',
    icon: 'chart-column',
    expanded: false,
    children: [
      { id: 'nav_ledger', type: 'object', objectName: 'erp_stock_ledger', label: 'Ledger', icon: 'scroll-text' },
      {
        id: 'nav_past_date',
        type: 'report',
        reportName: 'erp_stock_on_a_past_date',
        label: 'Stock on a Past Date',
        icon: 'calendar-clock',
        requiredPermissions: ['erp_enter_stock'], // whoever reads the ledger: a report is not hidden by itself
      },
      { id: 'nav_differences', type: 'object', objectName: 'erp_difference', label: 'Differences', icon: 'scale', visible: DIFFERENCES_IN_STOCK },
      { id: 'nav_checks', type: 'object', objectName: 'erp_check', label: 'Checks', icon: 'list-checks', visible: DIFFERENCES_IN_STOCK },
      { id: 'nav_expiring', type: 'report', reportName: 'erp_expiring_batches', label: 'Batches Expiring Soon', icon: 'hourglass' },
    ],
  },
];
const PRODUCTION: Entry[] = [
  // A dashboard is not hidden by itself from who may not read what it shows.
  {
    id: 'nav_production_home',
    type: 'dashboard',
    dashboardName: 'erp_production_home',
    label: 'Overview',
    icon: 'layout-dashboard',
    requiredPermissions: ['erp_see_short_materials'],
  },
  { id: 'nav_to_do', type: 'object', objectName: 'erp_work_order_operation', viewName: 'to_do', label: 'To Do', icon: 'list-checks' },
  { id: 'nav_work_orders', type: 'object', objectName: 'erp_work_order', label: 'Work Orders', icon: 'factory' },
  {
    id: 'nav_short_materials',
    type: 'action',
    actionDef: { actionName: 'erp_short_materials' },
    label: 'Short Materials',
    icon: 'triangle-alert',
    requiredPermissions: ['erp_see_short_materials'],
  },
  { id: 'nav_reserved_materials', type: 'object', objectName: 'erp_work_order_material', viewName: 'reserved', label: 'Reserved Materials', icon: 'lock' },
  { id: 'nav_material_issues', type: 'object', objectName: 'erp_material_issue', label: 'Issues and Returns', icon: 'package-open' },
  { id: 'nav_production_reports', type: 'object', objectName: 'erp_production_report', label: 'Production Reports', icon: 'clipboard-check' },
  { id: 'nav_outside_work_production', type: 'object', objectName: 'erp_work_order_operation', viewName: 'outside_to_send', label: 'Outside Work', icon: 'send', visible: `!(${ORDERS_OUTSIDE_WORK})` },
  { id: 'nav_bills_of_materials', type: 'object', objectName: 'erp_bill_of_materials', label: 'Bills of Materials', icon: 'list-tree' },
  { id: 'nav_work_centers', type: 'object', objectName: 'erp_work_center', label: 'Work Centers', icon: 'hammer' },
  {
    id: 'nav_making_reports',
    type: 'group',
    label: 'Reports',
    icon: 'chart-column',
    expanded: false,
    children: [
      // A report is not hidden by itself from who may not read what it shows.
      {
        id: 'nav_materials_used',
        type: 'report',
        reportName: 'erp_materials_used_against_planned',
        label: 'Materials Used',
        icon: 'chart-column',
        requiredPermissions: ['erp_see_short_materials'],
      },
      {
        // It totals by work center, and whoever only fetches materials is not told that.
        id: 'nav_minutes_used',
        type: 'report',
        reportName: 'erp_minutes_used_against_planned',
        label: 'Minutes Used',
        icon: 'chart-column',
        requiredPermissions: ['erp_see_short_materials'],
        visible: "current_user.can('erp_work_center', 'read')",
      },
      { id: 'nav_work_in_progress', type: 'object', objectName: 'erp_work_order_cost', viewName: 'in_progress', label: 'Work in Progress', icon: 'coins', requiredPermissions: ['erp_see_costs'] },
      { id: 'nav_outside_costs', type: 'object', objectName: 'erp_outside_cost', label: 'Costs of Outside Work', icon: 'truck', requiredPermissions: ['erp_see_costs'] },
      { id: 'nav_production_losses', type: 'object', objectName: 'erp_production_loss', label: 'Losses in Production', icon: 'flame', requiredPermissions: ['erp_see_costs'] },
    ],
  },
];
const seesPlan = ['erp_see_plan'];
const PLANNING: Entry[] = [
  { id: 'nav_plan', type: 'object', objectName: 'erp_plan', label: 'The Plan', icon: 'calendar-range', requiredPermissions: seesPlan },
  { id: 'nav_suggestions', type: 'object', objectName: 'erp_suggestion', viewName: 'to_order', label: 'Suggestions', icon: 'shopping-cart', requiredPermissions: seesPlan },
  { id: 'nav_plan_late', type: 'object', objectName: 'erp_plan_late_line', label: 'Late for Customers', icon: 'calendar-x', visible: "current_user.can('erp_plan', 'read')" },
  { id: 'nav_plan_messages', type: 'object', objectName: 'erp_plan_message', viewName: 'to_see', label: 'Messages', icon: 'message-square-warning', requiredPermissions: seesPlan },
  { id: 'nav_not_planned', type: 'object', objectName: 'erp_plan_item', viewName: 'could_not_be_planned', label: 'Could Not Be Planned', icon: 'triangle-alert', requiredPermissions: seesPlan },
  { id: 'nav_planning_runs', type: 'object', objectName: 'erp_planning_run', label: 'Runs', icon: 'calculator', requiredPermissions: seesPlan },
];
const MAINTENANCE: Entry[] = [
  { id: 'nav_maintenance_home', type: 'dashboard', dashboardName: 'erp_maintenance_home', label: 'Overview', icon: 'layout-dashboard' },
  { id: 'nav_maintenance_jobs', type: 'object', objectName: 'erp_maintenance_job', viewName: 'mine', label: 'Maintenance Jobs', icon: 'wrench' },
  { id: 'nav_maintenance_plans', type: 'object', objectName: 'erp_maintenance_plan', viewName: 'coming_up', label: 'Plans', icon: 'calendar-sync' },
  { id: 'nav_equipment', type: 'object', objectName: 'erp_equipment', label: 'Equipment', icon: 'cog' },
  { id: 'nav_equipment_groups', type: 'object', objectName: 'erp_equipment_group', label: 'Equipment Groups', icon: 'folder' },
  { id: 'nav_standstills', type: 'object', objectName: 'erp_equipment_standstill', label: 'Standstills', icon: 'circle-pause' },
  {
    id: 'nav_maintenance_reports',
    type: 'group',
    label: 'Reports',
    icon: 'chart-column',
    expanded: false,
    children: [
      { id: 'nav_standstills_by_month', type: 'report', reportName: 'erp_standstills_by_month', label: 'Standstills by Month', icon: 'chart-column' },
      { id: 'nav_maintenance_by_machine', type: 'report', reportName: 'erp_maintenance_by_machine', label: 'Work Done by Machine', icon: 'chart-column' },
      // A report is not hidden by itself from who may not read what it shows.
      {
        id: 'nav_maintenance_cost',
        type: 'report',
        reportName: 'erp_maintenance_cost_by_machine',
        label: 'Cost of Outside Work',
        icon: 'chart-column',
        requiredPermissions: ['erp_see_maintenance_costs'],
      },
      ...[
        { id: 'nav_parts_taken', reportName: 'erp_parts_taken_by_machine', label: 'Parts Taken' },
        { id: 'nav_parts_brought_back', reportName: 'erp_parts_brought_back_by_machine', label: 'Parts Brought Back' },
        { id: 'nav_parts_taken_by_job', reportName: 'erp_parts_taken_by_job', label: 'Parts Taken by Job' },
        { id: 'nav_parts_brought_back_by_job', reportName: 'erp_parts_brought_back_by_job', label: 'Parts Brought Back by Job' },
      ].map((entry) => ({ ...entry, type: 'report' as const, icon: 'chart-column', visible: "current_user.can('erp_stock_movement', 'read')" })),
    ],
  },
];
// What a customer owes is seen by Sales too, and what a supplier is owed by Purchasing: an entry without a permission is hidden from whoever may not read its object.
const MONEY: Entry[] = [
  { id: 'nav_accounts_home', type: 'dashboard', dashboardName: 'erp_accounts_home', label: 'Overview', icon: 'layout-dashboard', requiredPermissions: keepsMoney },
  { id: 'nav_sales_to_bill', type: 'object', objectName: 'erp_sales_order_line', viewName: 'to_bill', label: 'To Bill', icon: 'list-checks', requiredPermissions: keepsMoney },
  { id: 'nav_sales_bills', type: 'object', objectName: 'erp_sales_bill', label: 'Bills to Customers', icon: 'receipt' },
  { id: 'nav_customer_payments', type: 'object', objectName: 'erp_customer_payment', label: 'Payments Received', icon: 'hand-coins' },
  { id: 'nav_receivables', type: 'object', objectName: 'erp_receivable', viewName: 'open', label: 'Receivables', icon: 'wallet' },
  {
    id: 'nav_purchases_to_bill', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'to_bill', label: 'Received, Not Billed', icon: 'list-checks', requiredPermissions: keepsMoney,
  },
  { id: 'nav_purchase_bills', type: 'object', objectName: 'erp_purchase_bill', label: 'Bills from Suppliers', icon: 'file-input' },
  { id: 'nav_supplier_payments', type: 'object', objectName: 'erp_supplier_payment', label: 'Payments Made', icon: 'banknote' },
  { id: 'nav_payables', type: 'object', objectName: 'erp_payable', viewName: 'open', label: 'Payables', icon: 'credit-card' },
  // Sold, bought, and billed and not here. Of these, somebody who buys and reads movements too, and whoever installed HotERP, have only the last. Everybody has one of the two entries at most.
  {
    id: 'nav_goods_without_order', type: 'object', objectName: 'erp_stock_movement_line', viewName: 'sold_to_bill', label: 'Goods Without an Order', icon: 'list-checks',
    requiredPermissions: keepsMoney,
  },
  {
    id: 'nav_goods_without_order_not_here', type: 'object', objectName: 'erp_stock_movement_line', viewName: 'bought_not_here', label: 'Goods Without an Order', icon: 'list-checks',
    visible: `${READS_SUPPLIERS_BILLS} && !current_user.hasCapability('erp_enter_money')`,
  },
  { id: 'nav_accounts_closings', type: 'object', objectName: 'erp_accounts_closing', label: 'Closings', icon: 'lock' },
  { id: 'nav_accounting_exports', type: 'object', objectName: 'erp_accounting_export', label: 'Exports', icon: 'file-output' },
  {
    id: 'nav_money_ledgers',
    type: 'group',
    label: 'Ledgers',
    icon: 'scroll-text',
    expanded: false,
    children: [
      { id: 'nav_receivable_entries', type: 'object', objectName: 'erp_receivable_entry', label: 'Receivable Entries', icon: 'scroll-text' },
      { id: 'nav_payable_entries', type: 'object', objectName: 'erp_payable_entry', label: 'Payable Entries', icon: 'scroll-text' },
      // For who has them in the reports of stock already: not twice.
      { id: 'nav_money_differences', type: 'object', objectName: 'erp_difference', label: 'Differences', icon: 'scale', visible: `!(${DIFFERENCES_IN_STOCK})` },
      { id: 'nav_money_checks', type: 'object', objectName: 'erp_check', label: 'Checks', icon: 'list-checks', visible: `!(${DIFFERENCES_IN_STOCK})` },
    ],
  },
  {
    id: 'nav_money_settings',
    type: 'group',
    label: 'Settings',
    icon: 'settings',
    expanded: false,
    children: [
      { id: 'nav_payment_terms', type: 'object', objectName: 'erp_payment_terms', label: 'Payment Terms', icon: 'calendar-clock', visible: READS_MONEY },
      { id: 'nav_tax_rates', type: 'object', objectName: 'erp_tax_rate', label: 'Tax Rates', icon: 'percent', visible: READS_MONEY },
      { id: 'nav_bill_categories', type: 'object', objectName: 'erp_bill_category', label: 'Bill Categories', icon: 'tags' },
      { id: 'nav_money_accounts', type: 'object', objectName: 'erp_money_account', label: 'Money Accounts', icon: 'landmark' },
      // The platform's own. `requiresObject` says that this package does not declare it.
      {
        id: 'nav_exchange_rates', type: 'object', objectName: 'sys_exchange_rate', requiresObject: 'sys_exchange_rate', label: 'Exchange Rates', icon: 'arrow-left-right',
        visible: "current_user.can('sys_exchange_rate', 'read')",
      },
    ],
  },
];
// Clerks and Purchasing read none of these objects, so the group is not there for them.
const COSTS: Entry[] = [
  { id: 'nav_item_costs', type: 'object', objectName: 'erp_item_cost', label: 'Item Costs', icon: 'coins' },
  { id: 'nav_cost_entries', type: 'object', objectName: 'erp_cost_entry', label: 'Cost Entries', icon: 'circle-plus' },
  { id: 'nav_added_to_gone', type: 'object', objectName: 'erp_cost_entry_line', viewName: 'goods_gone', label: 'Added to Goods That Are Gone', icon: 'package-x', requiredPermissions: keepsMoney },
  { id: 'nav_credited_short', type: 'object', objectName: 'erp_purchase_bill_line', viewName: 'credited_short', label: 'Credited Short', icon: 'receipt-text', requiredPermissions: keepsMoney },
  { id: 'nav_margins', type: 'object', objectName: 'erp_sales_margin', label: 'Margins', icon: 'trending-up', requiredPermissions: ['erp_see_costs'] },
  {
    id: 'nav_cost_reports',
    type: 'group',
    label: 'Reports',
    icon: 'chart-column',
    expanded: false,
    children: [
      { id: 'nav_stock_value_on_a_day', type: 'report', reportName: 'erp_stock_value_on_a_day', label: 'Stock Value on a Day', icon: 'chart-column', visible: READS_COSTS, requiredPermissions: ['erp_see_costs'] },
      { id: 'nav_received_not_billed_on', type: 'action', actionDef: { actionName: 'erp_received_not_billed_on' }, label: 'Received, Not Billed on a Day', icon: 'calendar-search', requiredPermissions: [...keepsMoney, 'erp_see_costs'] },
      { id: 'nav_billed_not_here_on', type: 'action', actionDef: { actionName: 'erp_billed_not_here_on' }, label: 'Billed, Not Here on a Day', icon: 'calendar-search', requiredPermissions: [...keepsMoney, 'erp_see_costs'] },
      { id: 'nav_delivered_not_billed_on', type: 'action', actionDef: { actionName: 'erp_delivered_not_billed_on' }, label: 'Delivered, Not Billed on a Day', icon: 'calendar-search', requiredPermissions: [...keepsMoney, 'erp_see_costs'] },
      { id: 'nav_margins_by_customer', type: 'report', reportName: 'erp_margins_by_customer', label: 'Margins by Customer', icon: 'chart-column', requiredPermissions: seesMargins },
      { id: 'nav_margins_by_item', type: 'report', reportName: 'erp_margins_by_item', label: 'Margins by Item', icon: 'chart-column', requiredPermissions: seesMargins },
      { id: 'nav_margins_by_month', type: 'report', reportName: 'erp_margins_by_month', label: 'Margins by Month', icon: 'chart-column', requiredPermissions: seesMargins },
    ],
  },
  {
    id: 'nav_cost_ledgers',
    type: 'group',
    label: 'Ledgers',
    icon: 'scroll-text',
    expanded: false,
    children: [
      { id: 'nav_value_ledger', type: 'object', objectName: 'erp_value_ledger', label: 'Value Ledger', icon: 'scroll-text' },
    ],
  },
];
const QUALITY: Entry[] = [
  // A dashboard and a report are not hidden by themselves from who may not read what they show.
  { id: 'nav_quality_home', type: 'dashboard', dashboardName: 'erp_quality_home', label: 'Overview', icon: 'layout-dashboard', visible: readsInspections },
  { id: 'nav_to_inspect', type: 'object', objectName: 'erp_inspection', viewName: 'to_inspect', label: 'Inspections', icon: 'search-check' },
  { id: 'nav_held_goods', type: 'object', objectName: 'erp_hold', viewName: 'open', label: 'Held Goods', icon: 'octagon-pause' },
  { id: 'nav_inspection_plans', type: 'object', objectName: 'erp_inspection_plan', label: 'Inspection Plans', icon: 'clipboard-list' },
  {
    id: 'nav_quality_reports',
    type: 'group',
    label: 'Reports',
    icon: 'chart-column',
    expanded: false,
    children: [
      // It totals by supplier, whom not everybody who reads inspections is told.
      { id: 'nav_supplier_quality', type: 'report', reportName: 'erp_supplier_quality', label: 'Supplier Quality', icon: 'chart-column', visible: `${readsInspections} && current_user.can('erp_supplier', 'read')` },
      { id: 'nav_workshop_quality', type: 'report', reportName: 'erp_workshop_quality', label: 'Workshop Quality', icon: 'chart-column', visible: readsInspections },
      { id: 'nav_hold_reasons', type: 'report', reportName: 'erp_hold_reasons', label: 'Reasons', icon: 'chart-column', visible: readsInspections },
    ],
  },
];
const MASTER_DATA: Entry[] = [
  { id: 'nav_items', type: 'object', objectName: 'erp_item', label: 'Items', icon: 'package' },
  { id: 'nav_item_groups', type: 'object', objectName: 'erp_item_group', label: 'Item Groups', icon: 'folder-tree' },
  { id: 'nav_warehouses', type: 'object', objectName: 'erp_warehouse', label: 'Warehouses', icon: 'warehouse' },
  { id: 'nav_settings', type: 'object', objectName: 'erp_settings', label: 'HotERP Settings', icon: 'settings' },
  { id: 'nav_approval_rules', type: 'object', objectName: 'erp_approval_rule', label: 'Approvals', icon: 'stamp' },
];

/** The platform calls a module an area. It has no right of its own: somebody who is shown none of its entries is not offered it. */
const module = (id: string, label: string, icon: string, entries: Entry[]): Module => ({ id, label, icon, navigation: entries });

const mainApp: UI.App = {
  name: 'erp_app',
  label: 'HotERP',
  icon: 'boxes',
  // Beside the app's name in the menu, and on the browser tab.
  branding: { logo: HOTERP_ICON, favicon: HOTERP_ICON },
  // Whoever is not named here begins at Home, the first entry. Someone with several of these positions begins with the first that fits:
  // the order is that of docs/stages/02/design.md, *Screens*.
  landing: [
    { item: 'nav_production_home', visible: P`'erp_production' in current_user.positions` },
    { item: 'nav_to_do', visible: P`'erp_shop_floor' in current_user.positions` },
    { item: 'nav_accounts_home', visible: P`'erp_accounts' in current_user.positions || 'erp_accounts_manager' in current_user.positions` },
    { item: 'nav_sales_home', visible: P`'erp_sales' in current_user.positions` },
    { item: 'nav_purchasing_home', visible: P`'erp_purchasing' in current_user.positions` },
    { item: 'nav_maintenance_home', visible: P`'erp_technician' in current_user.positions || 'erp_maintenance_manager' in current_user.positions` },
    { item: 'nav_quality_home', visible: P`'erp_quality_manager' in current_user.positions` },
    { item: 'nav_to_inspect', visible: P`'erp_inspector' in current_user.positions` },
  ],
  areas: [
    module('home', 'Home', 'house', HOME),
    module('sales', 'Sales', 'shopping-cart', SALES),
    module('purchasing', 'Purchasing', 'clipboard-list', PURCHASING),
    module('stock', 'Stock', 'boxes', STOCK),
    module('production', 'Production', 'factory', PRODUCTION),
    module('planning', 'Planning', 'calendar-range', PLANNING),
    module('maintenance', 'Maintenance', 'wrench', MAINTENANCE),
    module('money', 'Money', 'wallet', MONEY),
    module('costs', 'Costs', 'coins', COSTS),
    module('quality', 'Quality', 'badge-check', QUALITY),
    module('master_data', 'Master Data', 'database', MASTER_DATA),
  ],
};

export default mainApp;
