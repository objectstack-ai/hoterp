import { definePermissionSet } from '@objectstack/spec/security';

// The role table of docs/stages/01/design.md. An object is open to its whole organization (`sharingModel`), so what a set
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

export const EmployeePermissions = definePermissionSet({
  name: 'erp_employee',
  label: 'Employee',
  description: 'Sees items, warehouses and what is on hand. Every member has it.',
  isDefault: true,
  objects: { ...masterData, erp_stock_balance: read },
});

export const StockClerkPermissions = definePermissionSet({
  name: 'erp_stock_clerk',
  label: 'Stock Clerk',
  description: 'Receives, issues, moves and counts goods.',
  objects: {
    ...masterData,
    erp_batch: { allowRead: true, allowCreate: true },
    erp_customer: read,
    erp_supplier: read,
    erp_stock_balance: read,
    erp_stock_ledger: read,
    erp_stock_movement: { ...enter, ...remove },
    erp_stock_movement_line: { ...enter, ...remove },
    erp_stock_count: { ...enter, ...remove },
    erp_stock_count_line: { ...enter, ...remove },
    erp_stock_closing: read,
  },
  systemPermissions: ['erp_enter_stock', 'erp_post_movement'],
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
    erp_customer: { ...read, ...exportable },
    erp_supplier: { ...read, ...exportable },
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
  ],
  // `closedStates` keeps posted and reversed documents from being deleted by anyone.
  rowLevelSecurity: deletesAll('erp_stock_movement', 'erp_stock_count', 'erp_reorder_level'),
});

export const MasterDataPermissions = definePermissionSet({
  name: 'erp_master_data',
  label: 'Master Data',
  description: 'Keeps items, warehouses, batches, customers and suppliers.',
  objects: {
    erp_item: { ...enter, ...remove, ...exportable },
    erp_item_group: { ...enter, ...remove },
    erp_item_unit: { ...enter, ...remove },
    erp_warehouse: { ...enter, ...remove },
    erp_batch: { ...enter, ...remove },
    erp_customer: { ...enter, ...remove, ...exportable },
    erp_supplier: { ...enter, ...remove, ...exportable },
    erp_reorder_level: read,
    erp_stock_balance: read,
  },
  rowLevelSecurity: deletesAll('erp_item', 'erp_item_group', 'erp_warehouse', 'erp_batch', 'erp_customer', 'erp_supplier'),
});

export const SeesCostsPermissions = definePermissionSet({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  description: 'Adds seeing and entering the unit cost on receipt lines, for a company whose clerks enter it.',
  systemPermissions: ['erp_see_costs'],
  objects: {},
});
