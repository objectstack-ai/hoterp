import { P } from '@objectstack/spec';
import * as UI from '@objectstack/spec/ui';

// The one app of this package, and its menu. A stage adds its group here.
// Without a label an entry shows the object's name in the singular. An entry is hidden from someone
// who may not read its object.
const mainApp: UI.App = {
  name: 'erp_app',
  label: 'HotERP',
  icon: 'boxes',
  // Where HotERP opens for whoever holds one of these positions, the first that fits. Everybody else, and an administrator, starts on Home.
  landing: [
    { item: 'nav_production_home', visible: P`'erp_production' in current_user.positions` },
    { item: 'nav_to_do', visible: P`'erp_shop_floor' in current_user.positions` },
  ],
  navigation: [
    { id: 'nav_home', type: 'dashboard', dashboardName: 'erp_stock_home', label: 'Home', icon: 'house' },
    {
      id: 'nav_sales',
      type: 'group',
      label: 'Sales',
      icon: 'shopping-cart',
      children: [
        { id: 'nav_sales_orders', type: 'object', objectName: 'erp_sales_order', label: 'Sales Orders', icon: 'shopping-cart' },
        { id: 'nav_to_deliver', type: 'object', objectName: 'erp_sales_order_line', viewName: 'to_deliver', label: 'To Deliver', icon: 'list-checks' },
        { id: 'nav_reserved', type: 'object', objectName: 'erp_sales_order_line', viewName: 'reserved', label: 'Reserved', icon: 'lock' },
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
        { id: 'nav_purchase_orders', type: 'object', objectName: 'erp_purchase_order', label: 'Purchase Orders', icon: 'clipboard-list' },
        { id: 'nav_to_receive', type: 'object', objectName: 'erp_purchase_order_line', viewName: 'to_receive', label: 'To Receive', icon: 'list-checks' },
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
      ],
    },
    // The platform's tasks and notes, which can be about any record. `requiresObject` says that this package does not declare them.
    { id: 'nav_tasks', type: 'object', objectName: 'sys_task', requiresObject: 'sys_task', icon: 'square-check' },
    { id: 'nav_notes', type: 'object', objectName: 'sys_note', requiresObject: 'sys_note', icon: 'notebook-pen' },
    { id: 'nav_manual', type: 'doc', book: 'erp_user_manual', label: 'User Manual', icon: 'book-open' },
  ],
};

export default mainApp;
