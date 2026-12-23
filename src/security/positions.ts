import { definePosition } from '@objectstack/spec';

export const StockClerkPosition = definePosition({
  name: 'erp_stock_clerk',
  label: 'Stock Clerk',
  permissionSets: ['erp_stock_clerk'],
});
export const StockManagerPosition = definePosition({
  name: 'erp_stock_manager',
  label: 'Stock Manager',
  permissionSets: ['erp_stock_manager'],
});
export const MasterDataPosition = definePosition({
  name: 'erp_master_data',
  label: 'Master Data Keeper',
  permissionSets: ['erp_master_data'],
});
export const AdministratorPosition = definePosition({
  name: 'erp_administrator',
  label: 'HotERP Administrator',
  permissionSets: ['erp_employee', 'erp_stock_clerk', 'erp_stock_manager', 'erp_master_data'],
});
export const SeesCostsPosition = definePosition({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  permissionSets: ['erp_sees_costs'],
});
