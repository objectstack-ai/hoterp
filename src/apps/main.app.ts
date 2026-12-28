import { P } from '@objectstack/spec';
import * as UI from '@objectstack/spec/ui';

// The one app of this package, and its menu. A stage adds its group here.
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
const seesMargins = ['erp_see_margins'];
/** Everybody reads payment terms and tax rates, because items name them. Only for these does *Money* have an entry. */
const READS_MONEY = "current_user.can('erp_money_account', 'read')";
/** Accounts, its manager and Purchasing: what a supplier billed and has not sent is for them. Others read the lines of orders and movements too. */
const READS_SUPPLIERS_BILLS = "current_user.can('erp_purchase_bill', 'read')";

type Entry = NonNullable<UI.App['navigation']>[number];
/**
 * Closing the accounts and the export are not finished: their pages, objects and rights are there, and the menu shows none of them to anybody. Whoever finishes one takes it off this list. They stay entries
 * of the menu, because the build refuses the Chinese of one that is not there.
 */
const NOT_IN_THIS_VERSION = ['nav_accounts_closings', 'nav_accounting_exports'];
const inThisVersion = (entries: Entry[]): Entry[] =>
  entries.map((entry) => {
    if (NOT_IN_THIS_VERSION.includes(entry.id!)) return { ...entry, visible: P`false` };
    return 'children' in entry && entry.children ? { ...entry, children: inThisVersion(entry.children) } : entry;
  });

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
  navigation: inThisVersion([
    { id: 'nav_home', type: 'dashboard', dashboardName: 'erp_stock_home', label: 'Home', icon: 'house' },
    {
      id: 'nav_sales',
      type: 'group',
      label: 'Sales',
      icon: 'shopping-cart',
      children: [
        { id: 'nav_sales_home', type: 'dashboard', dashboardName: 'erp_sales_home', label: 'Overview', icon: 'layout-dashboard', visible: readsOrders },
        { id: 'nav_sales_orders', type: 'object', objectName: 'erp_sales_order', label: 'Sales Orders', icon: 'shopping-cart' },
        { id: 'nav_to_deliver', type: 'object', objectName: 'erp_sales_order_line', viewName: 'to_deliver', label: 'To Deliver', icon: 'list-checks' },
        { id: 'nav_reserved', type: 'object', objectName: 'erp_sales_order_line', viewName: 'reserved', label: 'Reserved', icon: 'lock' },
        { id: 'nav_late_for_customers', type: 'object', objectName: 'erp_plan_late_line', label: 'Late for Customers', icon: 'calendar-x' },
        { id: 'nav_deliveries', type: 'object', objectName: 'erp_delivery', label: 'Deliveries', icon: 'truck' },
        { id: 'nav_sales_prices', type: 'object', objectName: 'erp_sales_price', label: 'Prices', icon: 'tag' },
      ],
    },
    {
      id: 'nav_purchasing',
      type: 'group',
      label: 'Purchasing',
      icon: 'clipboard-list',
      children: [
        { id: 'nav_purchasing_home', type: 'dashboard', dashboardName: 'erp_purchasing_home', label: 'Overview', icon: 'layout-dashboard', visible: readsOrders },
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
        { id: 'nav_to_receive', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'to_receive', label: 'To Receive', icon: 'list-checks' },
        // Stage 5B. The same under Production.
        { id: 'nav_outside_work_purchasing', type: 'object', objectName: 'erp_work_order_operation', viewName: 'outside_to_order', label: 'Outside Work', icon: 'send' },
        { id: 'nav_receipts', type: 'object', objectName: 'erp_purchase_receipt', label: 'Receipts', icon: 'package-check' },
        { id: 'nav_supplier_items', type: 'object', objectName: 'erp_supplier_item', label: 'Supplier Items', icon: 'package-search' },
      ],
    },
    {
      id: 'nav_stock',
      type: 'group',
      label: 'Stock',
      icon: 'boxes',
      expanded: true,
      children: [
        { id: 'nav_on_hand', type: 'object', objectName: 'erp_stock_balance', icon: 'boxes' },
        { id: 'nav_movements', type: 'object', objectName: 'erp_stock_movement', label: 'Movements', icon: 'arrow-left-right' },
        { id: 'nav_counts', type: 'object', objectName: 'erp_stock_count', label: 'Counts', icon: 'clipboard-check' },
        { id: 'nav_ledger', type: 'object', objectName: 'erp_stock_ledger', label: 'Ledger', icon: 'scroll-text' },
        {
          id: 'nav_past_date',
          type: 'report',
          reportName: 'erp_stock_on_a_past_date',
          label: 'Stock on a Past Date',
          icon: 'calendar-clock',
          requiredPermissions: ['erp_enter_stock'], // whoever reads the ledger: a report is not hidden by itself
        },
        {
          id: 'nav_running_low',
          type: 'object',
          objectName: 'erp_reorder_level',
          viewName: 'running_low',
          label: 'Running Low',
          icon: 'bell-ring',
        },
        { id: 'nav_expiring', type: 'report', reportName: 'erp_expiring_batches', label: 'Batches Expiring Soon', icon: 'hourglass' },
        { id: 'nav_closing', type: 'object', objectName: 'erp_stock_closing', label: 'Closing', icon: 'lock' },
      ],
    },
    {
      id: 'nav_production',
      type: 'group',
      label: 'Production',
      icon: 'factory',
      children: [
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
        // Stage 5B. The same under Purchasing.
        { id: 'nav_outside_work_production', type: 'object', objectName: 'erp_work_order_operation', viewName: 'outside_to_send', label: 'Outside Work', icon: 'send' },
        { id: 'nav_being_worked_on', type: 'object', objectName: 'erp_production_report', viewName: 'being_worked_on', label: 'Being Worked On', icon: 'timer' },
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
        { id: 'nav_bills_of_materials', type: 'object', objectName: 'erp_bill_of_materials', label: 'Bills of Materials', icon: 'list-tree' },
        { id: 'nav_work_centers', type: 'object', objectName: 'erp_work_center', label: 'Work Centers', icon: 'hammer' },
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
          id: 'nav_minutes_used',
          type: 'report',
          reportName: 'erp_minutes_used_against_planned',
          label: 'Minutes Used',
          icon: 'chart-column',
          requiredPermissions: ['erp_see_short_materials'],
        },
      ],
    },
    // Whoever reads the plan. Sales reads which orders of customers will be late, and finds it under Sales.
    {
      id: 'nav_planning',
      type: 'group',
      label: 'Planning',
      icon: 'calendar-range',
      requiredPermissions: ['erp_see_plan'],
      children: [
        { id: 'nav_plan', type: 'object', objectName: 'erp_plan', label: 'The Plan', icon: 'calendar-range' },
        { id: 'nav_to_order_by_plan', type: 'object', objectName: 'erp_suggestion', viewName: 'to_order', label: 'Suggestions to Order', icon: 'shopping-cart' },
        { id: 'nav_to_make_by_plan', type: 'object', objectName: 'erp_suggestion', viewName: 'to_make', label: 'Suggestions to Make', icon: 'factory' },
        { id: 'nav_plan_late', type: 'object', objectName: 'erp_plan_late_line', label: 'Late for Customers', icon: 'calendar-x' },
        { id: 'nav_plan_messages', type: 'object', objectName: 'erp_plan_message', viewName: 'to_see', label: 'Messages', icon: 'message-square-warning' },
        { id: 'nav_not_planned', type: 'object', objectName: 'erp_plan_item', viewName: 'could_not_be_planned', label: 'Could Not Be Planned', icon: 'triangle-alert' },
        { id: 'nav_planning_runs', type: 'object', objectName: 'erp_planning_run', label: 'Runs', icon: 'calculator' },
      ],
    },
    {
      id: 'nav_maintenance',
      type: 'group',
      label: 'Maintenance',
      icon: 'wrench',
      children: [
        { id: 'nav_maintenance_home', type: 'dashboard', dashboardName: 'erp_maintenance_home', label: 'Overview', icon: 'layout-dashboard' },
        { id: 'nav_my_maintenance_jobs', type: 'object', objectName: 'erp_maintenance_job', viewName: 'mine', label: 'My Maintenance Jobs', icon: 'user-check' },
        { id: 'nav_maintenance_jobs', type: 'object', objectName: 'erp_maintenance_job', label: 'All Maintenance Jobs', icon: 'wrench' },
        { id: 'nav_maintenance_calendar', type: 'object', objectName: 'erp_maintenance_job', viewName: 'calendar', label: 'Calendar', icon: 'calendar' },
        { id: 'nav_maintenance_coming_up', type: 'object', objectName: 'erp_maintenance_plan', viewName: 'coming_up', label: 'Coming Up', icon: 'calendar-clock' },
        { id: 'nav_equipment', type: 'object', objectName: 'erp_equipment', label: 'Equipment', icon: 'cog' },
        { id: 'nav_maintenance_plans', type: 'object', objectName: 'erp_maintenance_plan', label: 'Plans', icon: 'calendar-sync' },
        { id: 'nav_standstills', type: 'object', objectName: 'erp_equipment_standstill', label: 'Standstills', icon: 'circle-pause' },
        { id: 'nav_equipment_groups', type: 'object', objectName: 'erp_equipment_group', label: 'Equipment Groups', icon: 'folder' },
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
    {
      // What a customer owes is seen by Sales too, and what a supplier is owed by Purchasing: an entry without a permission is hidden from whoever may not read its object.
      id: 'nav_money',
      type: 'group',
      label: 'Money',
      icon: 'wallet',
      children: [
        { id: 'nav_accounts_home', type: 'dashboard', dashboardName: 'erp_accounts_home', label: 'Overview', icon: 'layout-dashboard', requiredPermissions: keepsMoney },
        { id: 'nav_sales_to_bill', type: 'object', objectName: 'erp_sales_order_line', viewName: 'to_bill', label: 'To Bill', icon: 'list-checks', requiredPermissions: keepsMoney },
        { id: 'nav_sales_to_credit', type: 'object', objectName: 'erp_sales_order_line', viewName: 'to_credit', label: 'To Credit', icon: 'list-restart', requiredPermissions: keepsMoney },
        // Goods that moved without an order, here and below.
        {
          id: 'nav_sold_to_bill', type: 'object', objectName: 'erp_stock_movement_line', viewName: 'sold_to_bill', label: 'Sold Without an Order', icon: 'list-checks',
          requiredPermissions: keepsMoney,
        },
        { id: 'nav_sales_bills', type: 'object', objectName: 'erp_sales_bill', label: 'Bills to Customers', icon: 'receipt' },
        { id: 'nav_customer_payments', type: 'object', objectName: 'erp_customer_payment', label: 'Payments Received', icon: 'hand-coins' },
        { id: 'nav_receivables', type: 'object', objectName: 'erp_receivable', viewName: 'open', label: 'Receivables', icon: 'wallet' },
        { id: 'nav_receivable_entries', type: 'object', objectName: 'erp_receivable_entry', label: 'Receivable Entries', icon: 'scroll-text' },
        {
          id: 'nav_purchases_to_bill', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'to_bill', label: 'Received, Not Billed', icon: 'list-checks', requiredPermissions: keepsMoney,
        },
        {
          id: 'nav_bought_to_bill', type: 'object', objectName: 'erp_stock_movement_line', viewName: 'bought_to_bill', label: 'Bought Without an Order', icon: 'list-checks',
          requiredPermissions: keepsMoney,
        },
        {
          id: 'nav_purchases_to_credit', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'to_credit', label: 'To Be Credited by Suppliers', icon: 'list-restart', requiredPermissions: keepsMoney,
        },
        {
          id: 'nav_purchases_not_here', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'not_here', label: 'Billed, Not Here', icon: 'package-search', visible: READS_SUPPLIERS_BILLS,
        },
        {
          id: 'nav_bought_not_here', type: 'object', objectName: 'erp_stock_movement_line', viewName: 'bought_not_here', label: 'Bought Without an Order, Not Here', icon: 'package-search',
          visible: READS_SUPPLIERS_BILLS,
        },
        { id: 'nav_purchase_bills', type: 'object', objectName: 'erp_purchase_bill', label: 'Bills from Suppliers', icon: 'file-input' },
        { id: 'nav_supplier_payments', type: 'object', objectName: 'erp_supplier_payment', label: 'Payments Made', icon: 'banknote' },
        { id: 'nav_payables', type: 'object', objectName: 'erp_payable', viewName: 'open', label: 'Payables', icon: 'credit-card' },
        { id: 'nav_payable_entries', type: 'object', objectName: 'erp_payable_entry', label: 'Payable Entries', icon: 'scroll-text' },
        { id: 'nav_accounts_closings', type: 'object', objectName: 'erp_accounts_closing', label: 'Closings', icon: 'lock' },
        { id: 'nav_accounting_exports', type: 'object', objectName: 'erp_accounting_export', label: 'Exports', icon: 'file-output' },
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
    {
      // Clerks and Purchasing read none of these objects, so the group is not there for them.
      id: 'nav_costs',
      type: 'group',
      label: 'Costs',
      icon: 'coins',
      children: [
        { id: 'nav_item_costs', type: 'object', objectName: 'erp_item_cost', label: 'Item Costs', icon: 'coins' },
        { id: 'nav_costs_missing', type: 'object', objectName: 'erp_item_cost', viewName: 'missing', label: 'Costs Missing', icon: 'circle-help' },
        { id: 'nav_cost_entries', type: 'object', objectName: 'erp_cost_entry', label: 'Cost Entries', icon: 'circle-plus' },
        { id: 'nav_added_to_gone', type: 'object', objectName: 'erp_cost_entry_line', viewName: 'goods_gone', label: 'Added to Goods That Are Gone', icon: 'package-x', requiredPermissions: keepsMoney },
        { id: 'nav_credited_short', type: 'object', objectName: 'erp_purchase_bill_line', viewName: 'credited_short', label: 'Credited Short', icon: 'receipt-text', requiredPermissions: keepsMoney },
        { id: 'nav_stock_value_on_a_day', type: 'report', reportName: 'erp_stock_value_on_a_day', label: 'Stock Value on a Day', icon: 'chart-column', visible: READS_COSTS },
        {
          id: 'nav_received_not_billed_on', type: 'action', actionDef: { actionName: 'erp_received_not_billed_on' }, label: 'Received, Not Billed on a Day', icon: 'calendar-search', requiredPermissions: keepsMoney,
        },
        { id: 'nav_billed_not_here_on', type: 'action', actionDef: { actionName: 'erp_billed_not_here_on' }, label: 'Billed, Not Here on a Day', icon: 'calendar-search', requiredPermissions: keepsMoney },
        { id: 'nav_margins', type: 'object', objectName: 'erp_sales_margin', label: 'Margins', icon: 'trending-up' },
        { id: 'nav_margins_by_customer', type: 'report', reportName: 'erp_margins_by_customer', label: 'Margins by Customer', icon: 'chart-column', requiredPermissions: seesMargins },
        { id: 'nav_margins_by_item', type: 'report', reportName: 'erp_margins_by_item', label: 'Margins by Item', icon: 'chart-column', requiredPermissions: seesMargins },
        { id: 'nav_margins_by_month', type: 'report', reportName: 'erp_margins_by_month', label: 'Margins by Month', icon: 'chart-column', requiredPermissions: seesMargins },
        { id: 'nav_value_ledger', type: 'object', objectName: 'erp_value_ledger', label: 'Value Ledger', icon: 'scroll-text' },
      ],
    },
    {
      id: 'nav_quality',
      type: 'group',
      label: 'Quality',
      icon: 'badge-check',
      children: [
        // A dashboard and a report are not hidden by themselves from who may not read what they show.
        { id: 'nav_quality_home', type: 'dashboard', dashboardName: 'erp_quality_home', label: 'Overview', icon: 'layout-dashboard', visible: readsInspections },
        { id: 'nav_to_inspect', type: 'object', objectName: 'erp_inspection', viewName: 'to_inspect', label: 'To Inspect', icon: 'list-checks' },
        { id: 'nav_inspections', type: 'object', objectName: 'erp_inspection', label: 'Inspections', icon: 'search-check' },
        { id: 'nav_held_goods', type: 'object', objectName: 'erp_hold', viewName: 'open', label: 'Held Goods', icon: 'octagon-pause' },
        { id: 'nav_blocked_batches', type: 'object', objectName: 'erp_batch', viewName: 'blocked', label: 'Blocked Batches', icon: 'ban', visible: readsInspections },
        { id: 'nav_inspection_plans', type: 'object', objectName: 'erp_inspection_plan', label: 'Inspection Plans', icon: 'clipboard-list' },
        { id: 'nav_supplier_quality', type: 'report', reportName: 'erp_supplier_quality', label: 'Supplier Quality', icon: 'chart-column', visible: readsInspections },
        { id: 'nav_workshop_quality', type: 'report', reportName: 'erp_workshop_quality', label: 'Workshop Quality', icon: 'chart-column', visible: readsInspections },
        { id: 'nav_hold_reasons', type: 'report', reportName: 'erp_hold_reasons', label: 'Reasons', icon: 'chart-column', visible: readsInspections },
      ],
    },
    {
      id: 'nav_master_data',
      type: 'group',
      label: 'Master Data',
      icon: 'database',
      children: [
        { id: 'nav_items', type: 'object', objectName: 'erp_item', label: 'Items', icon: 'package' },
        { id: 'nav_item_groups', type: 'object', objectName: 'erp_item_group', label: 'Item Groups', icon: 'folder-tree' },
        { id: 'nav_warehouses', type: 'object', objectName: 'erp_warehouse', label: 'Warehouses', icon: 'warehouse' },
        { id: 'nav_batches', type: 'object', objectName: 'erp_batch', label: 'Batches', icon: 'layers' },
        { id: 'nav_reorder_levels', type: 'object', objectName: 'erp_reorder_level', label: 'Reorder Levels', icon: 'bell-ring' },
        { id: 'nav_customers', type: 'object', objectName: 'erp_customer', label: 'Customers', icon: 'handshake' },
        { id: 'nav_suppliers', type: 'object', objectName: 'erp_supplier', label: 'Suppliers', icon: 'factory' },
        { id: 'nav_settings', type: 'object', objectName: 'erp_settings', label: 'HotERP Settings', icon: 'settings' },
      ],
    },
    // The platform's tasks and notes, which can be about any record. `requiresObject` says that this package does not declare them.
    { id: 'nav_tasks', type: 'object', objectName: 'sys_task', requiresObject: 'sys_task', icon: 'square-check' },
    { id: 'nav_notes', type: 'object', objectName: 'sys_note', requiresObject: 'sys_note', icon: 'notebook-pen' },
    { id: 'nav_manual', type: 'doc', book: 'erp_user_manual', label: 'User Manual', icon: 'book-open' },
  ]),
};

export default mainApp;
