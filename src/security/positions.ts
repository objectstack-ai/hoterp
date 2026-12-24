import { definePosition } from '@objectstack/spec';

export const StockClerkPosition = definePosition({
  name: 'erp_stock_clerk',
  label: 'Stock Clerk',
  description: 'Receives, issues, transfers and counts goods.',
  permissionSets: ['erp_stock_clerk'],
});
export const StockManagerPosition = definePosition({
  name: 'erp_stock_manager',
  label: 'Stock Manager',
  description: 'Does what a clerk does, corrects stock, posts counts, reverses movements and closes periods.',
  permissionSets: ['erp_stock_manager'],
});
export const MasterDataPosition = definePosition({
  name: 'erp_master_data',
  label: 'Master Data Keeper',
  description: 'Keeps items, warehouses, batches, customers and suppliers.',
  permissionSets: ['erp_master_data'],
});
export const AdministratorPosition = definePosition({
  name: 'erp_administrator',
  label: 'HotERP Administrator',
  description: 'Does what a clerk, a manager and a master data keeper do.',
  permissionSets: ['erp_employee', 'erp_stock_clerk', 'erp_stock_manager', 'erp_master_data'],
});
export const SeesCostsPosition = definePosition({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  description: 'Sees and enters the unit cost on receipts.',
  permissionSets: ['erp_sees_costs'],
});
