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
export const ProductionPosition = definePosition({
  name: 'erp_production',
  label: 'Production',
  description: 'Plans what is made: bills of materials, work orders and work centers.',
  permissionSets: ['erp_production'],
});
export const ShopFloorPosition = definePosition({
  name: 'erp_shop_floor',
  label: 'Shop Floor',
  description: 'Makes what is on the work orders and reports it.',
  permissionSets: ['erp_shop_floor'],
});
export const FetchesMaterialsPosition = definePosition({
  name: 'erp_fetches_materials',
  label: 'Fetches Materials',
  description: 'Issues materials for work orders and brings them back. Usually held beside another position.',
  permissionSets: ['erp_fetches_materials'],
});
export const TechnicianPosition = definePosition({
  name: 'erp_technician',
  label: 'Technician',
  description: 'Maintains and repairs machines.',
  permissionSets: ['erp_technician'],
});
export const MaintenanceManagerPosition = definePosition({
  name: 'erp_maintenance_manager',
  label: 'Maintenance Manager',
  description: 'Keeps the machines and their plans, and sees that they are maintained.',
  permissionSets: ['erp_maintenance_manager'],
});
export const AccountsPosition = definePosition({
  name: 'erp_accounts',
  label: 'Accounts',
  description: 'Bills customers, enters what suppliers bill and what is paid.',
  permissionSets: ['erp_accounts'],
});
export const AccountsManagerPosition = definePosition({
  name: 'erp_accounts_manager',
  label: 'Accounts Manager',
  description: 'Does what Accounts does, reverses and writes off, and decides on the credit of customers.',
  permissionSets: ['erp_accounts_manager'],
});
export const InspectorPosition = definePosition({
  name: 'erp_inspector',
  label: 'Inspector',
  description: 'Inspects goods before anybody uses them.',
  permissionSets: ['erp_inspector'],
});
export const QualityManagerPosition = definePosition({
  name: 'erp_quality_manager',
  label: 'Quality Manager',
  description: 'Says what is inspected and how, and decides what happens to goods that are not OK.',
  permissionSets: ['erp_quality_manager'],
});
export const AdministratorPosition = definePosition({
  name: 'erp_administrator',
  label: 'HotERP Administrator',
  description: 'Does what a clerk, a manager, a master data keeper, sales, purchasing, production, the shop floor, a technician, a maintenance manager, an inspector, a quality manager, accounts and the accounts manager do, and sees what an approver sees. Whoever is to approve holds the position Approver too.',
  permissionSets: [
    'erp_employee', 'erp_stock_clerk', 'erp_stock_manager', 'erp_master_data', 'erp_sales', 'erp_purchasing', 'erp_production', 'erp_shop_floor', 'erp_fetches_materials',
    'erp_technician', 'erp_maintenance_manager', 'erp_inspector', 'erp_quality_manager', 'erp_accounts', 'erp_accounts_manager', 'erp_approver',
  ],
});
export const ApproverPosition = definePosition({
  name: 'erp_approver',
  label: 'Approver',
  description: 'Approves orders, purchase requests, issues and transfers. Under Approvals in Master Data it is chosen who is asked about which.',
  permissionSets: ['erp_approver'],
});
export const SeesCostsPosition = definePosition({
  name: 'erp_sees_costs',
  label: 'Sees Costs',
  description: 'Sees and enters the unit cost on receipts, and sees the prices of purchase orders and the hourly rates of work centers.',
  permissionSets: ['erp_sees_costs'],
});
