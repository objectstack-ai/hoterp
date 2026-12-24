import { P } from '@objectstack/spec';
import * as UI from '@objectstack/spec/ui';

// The one app of this package, and its menu. A stage adds its group here.
// Without a label an entry shows the object's name in the singular. An entry is hidden from someone
// who may not read its object.
// A dashboard is not hidden by itself: the overviews are for whoever reads orders, and those are the ones who see what is free.
const readsOrders = ['erp_see_free_stock'];
const mainApp: UI.App = {
  name: 'erp_app',
  label: 'HotERP',
  icon: 'boxes',
  // Whoever is not named here begins at Home, the first entry. Someone with both positions begins with Sales.
  landing: [
    { item: 'nav_sales_home', visible: P`'erp_sales' in current_user.positions` },
    { item: 'nav_purchasing_home', visible: P`'erp_purchasing' in current_user.positions` },
  ],
  navigation: [
    { id: 'nav_home', type: 'dashboard', dashboardName: 'erp_stock_home', label: 'Home', icon: 'house' },
    {
      id: 'nav_sales',
      type: 'group',
      label: 'Sales',
      icon: 'shopping-cart',
      children: [
        { id: 'nav_sales_home', type: 'dashboard', dashboardName: 'erp_sales_home', label: 'Overview', icon: 'layout-dashboard', requiredPermissions: readsOrders },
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
        { id: 'nav_purchasing_home', type: 'dashboard', dashboardName: 'erp_purchasing_home', label: 'Overview', icon: 'layout-dashboard', requiredPermissions: readsOrders },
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
