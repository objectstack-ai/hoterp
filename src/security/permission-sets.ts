import { definePermissionSet } from '@objectstack/spec/security';

// The role tables of docs/stages/01/design.md and docs/stages/02/design.md. An object is open to its whole organization (`sharingModel`), so what a set
// leaves out is what its holder cannot do. `allowDelete` alone removes only what one created: `deletesAll` adds the rest.
const read = { allowRead: true };
const enter = { allowRead: true, allowCreate: true, allowEdit: true };
const remove = { allowDelete: true };
const exportable = { allowExport: true };
const deletesAll = (...objects: string[]) =>
  objects.map((object) => ({ name: `${object}_delete_all`, object, operation: 'delete' as const, using: 'id != null' }));

const masterData = {
  erp_item: read,
  erp_item_group: read,
  erp_item_unit: read,
  erp_warehouse: read,
  erp_batch: read,
  erp_reorder_level: read,
};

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
};
const deliveries = { erp_delivery: { ...enter, ...remove }, erp_delivery_line: { ...enter, ...remove } };
const receipts = { erp_purchase_receipt: { ...enter, ...remove }, erp_purchase_receipt_line: { ...enter, ...remove } };
/** Everybody writes requests, and sees their own: the object is private. No set may delete: src/actions/delete-request.action.ts says why. */
const requests = { erp_purchase_request: { ...enter, readScope: 'own' as const }, erp_purchase_request_line: enter };
/** Every one of these can be exported too. */
const exported = <O extends object>(objects: O) =>
  Object.fromEntries(Object.entries(objects).map(([object, rights]) => [object, { ...rights, ...exportable }]));

export const EmployeePermissions = definePermissionSet({
  name: 'erp_employee',
  label: 'Employee',
  description: 'Sees items, warehouses and what is on hand, and writes purchase requests. Every member has it.',
  isDefault: true,
  objects: { ...masterData, ...requests, erp_stock_balance: read },
});

export const StockClerkPermissions = definePermissionSet({
  name: 'erp_stock_clerk',
  label: 'Stock Clerk',
  description: 'Receives, issues, moves, delivers and counts goods.',
  objects: {
    ...masterData,
    erp_batch: { allowRead: true, allowCreate: true },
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
  },
  systemPermissions: ['erp_enter_stock', 'erp_post_movement', 'erp_enter_deliveries', 'erp_enter_receipts', 'erp_see_free_stock'],
});

export const StockManagerPermissions = definePermissionSet({
  name: 'erp_stock_manager',
  label: 'Stock Manager',
  description: 'Everything a clerk does, and posts corrections and counts, reverses, closes periods and sees costs.',
  objects: {
    erp_item: { ...read, ...exportable },
    erp_item_group: { ...read, ...exportable },
    erp_item_unit: { ...read, ...exportable },
    erp_warehouse: { ...read, ...exportable },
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
  },
  systemPermissions: [
    'erp_enter_stock',
    'erp_post_movement',
    'erp_post_correction',
    'erp_reverse_movement',
    'erp_post_count',
    'erp_see_costs',
    'erp_enter_deliveries',
    'erp_enter_receipts',
    'erp_reserve_stock',
    'erp_see_free_stock',
  ],
  // `closedStates` keeps posted and reversed documents from being deleted by anyone.
  rowLevelSecurity: deletesAll('erp_stock_movement', 'erp_stock_count', 'erp_reorder_level', 'erp_delivery', 'erp_purchase_receipt'),
});

export const MasterDataPermissions = definePermissionSet({
  name: 'erp_master_data',
  label: 'Master Data',
  description: 'Keeps items, warehouses, batches, customers, suppliers and sales prices.',
  objects: {
    erp_item: { ...enter, ...remove, ...exportable },
    erp_item_group: { ...enter, ...remove },
    erp_item_unit: { ...enter, ...remove },
    erp_warehouse: { ...enter, ...remove },
    erp_batch: { ...enter, ...remove },
    erp_customer: { ...enter, ...remove, ...exportable },
    erp_supplier: { ...enter, ...remove, ...exportable },
    erp_customer_address: { ...enter, ...remove },
    erp_sales_price: { ...enter, ...remove },
    erp_supplier_item: read,
    erp_reorder_level: read,
    erp_stock_balance: read,
  },
  systemPermissions: ['erp_see_sales_prices'],
  rowLevelSecurity: deletesAll(
    'erp_item',
    'erp_item_group',
    'erp_warehouse',
    'erp_batch',
    'erp_customer',
    'erp_supplier',
    'erp_customer_address',
    'erp_sales_price',
  ),
});

export const SalesPermissions = definePermissionSet({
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
  },
  systemPermissions: ['erp_keep_sales_orders', 'erp_see_sales_prices', 'erp_reserve_stock', 'erp_enter_deliveries', 'erp_see_free_stock'],
  // `closedStates` and the hook of the order keep every order that was confirmed once.
  rowLevelSecurity: deletesAll('erp_sales_order'),
});

export const PurchasingPermissions = definePermissionSet({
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
  },
  systemPermissions: ['erp_keep_purchase_orders', 'erp_decide_on_requests', 'erp_see_costs', 'erp_enter_receipts', 'erp_see_free_stock'],
  rowLevelSecurity: deletesAll('erp_purchase_order', 'erp_supplier_item'),
});

export const SeesCostsPermissions = definePermissionSet({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  description: 'Adds seeing and entering costs: the unit cost on receipt lines, and the prices of purchase orders.',
  systemPermissions: ['erp_see_costs'],
  objects: {},
});
