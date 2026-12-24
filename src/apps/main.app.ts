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

const mainApp: UI.App = {
  name: 'erp_app',
  label: 'HotERP',
  icon: 'boxes',
  // Beside the app's name in the menu, and on the browser tab.
  branding: { logo: HOTERP_ICON, favicon: HOTERP_ICON },
  navigation: [
    { id: 'nav_home', type: 'dashboard', dashboardName: 'erp_stock_home', label: 'Home', icon: 'house' },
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
