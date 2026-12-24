import { definePosition } from '@objectstack/spec';

export const StockClerkPosition = definePosition({
  name: 'erp_stock_clerk',
  label: 'Stock Clerk',
  description: 'Receives, issues, transfers, delivers and counts goods.',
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
  description: 'Keeps items, warehouses, batches, customers, suppliers and sales prices.',
  permissionSets: ['erp_master_data'],
});
export const SalesPosition = definePosition({
  name: 'erp_sales',
  label: 'Sales',
  description: 'Takes and confirms sales orders and sees that they are delivered.',
  permissionSets: ['erp_sales'],
});
export const PurchasingPosition = definePosition({
  name: 'erp_purchasing',
  label: 'Purchasing',
  description: 'Orders from suppliers and sees that the goods come.',
  permissionSets: ['erp_purchasing'],
});
export const AdministratorPosition = definePosition({
  name: 'erp_administrator',
  label: 'HotERP Administrator',
  description: 'Does what a clerk, a manager, a master data keeper, sales and purchasing do.',
  permissionSets: ['erp_employee', 'erp_stock_clerk', 'erp_stock_manager', 'erp_master_data', 'erp_sales', 'erp_purchasing'],
});
export const SeesCostsPosition = definePosition({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  description: 'Sees and enters the unit cost on receipts, and sees the prices of purchase orders.',
  permissionSets: ['erp_sees_costs'],
});
