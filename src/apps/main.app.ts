import { P } from '@objectstack/spec';
import * as UI from '@objectstack/spec/ui';

// The one app of this package, and its menu. A stage adds its group here.
// Without a label an entry shows the object's name in the singular. An entry is hidden from someone
// who may not read its object.
const mainApp: UI.App = {
  name: 'erp_app',
  label: 'HotERP',
  icon: 'boxes',
  // Whoever is not named here begins at Home, the first entry.
  landing: [{ item: 'nav_maintenance_home', visible: P`'erp_technician' in current_user.positions || 'erp_maintenance_manager' in current_user.positions` }],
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
