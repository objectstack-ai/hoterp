// The spreadsheets HotERP knows. The import wizard offers the one of the object by its label. objectstack.config.ts hands every export of
// this file to the stack.
export { CustomerMapping, ItemMapping, ItemUnitMapping, MovementLineMapping, ShelfMapping, SupplierMapping, WarehouseMapping } from './master-data.mapping.js';
export { EquipmentGroupMapping, EquipmentMapping, MaintenancePlanMapping, MaintenancePlanPartMapping, MaintenancePlanStepMapping } from './maintenance.mapping.js';
export { PurchaseOrderLineMapping, PurchaseOrderMapping, SalesOrderLineMapping, SalesOrderMapping } from './orders.mapping.js';
export { CustomerAddressMapping, SalesPriceMapping, SupplierItemMapping } from './prices.mapping.js';
export { BillLineMapping, BillOfMaterialsMapping, BillOperationMapping, WorkCenterMapping } from './making.mapping.js';
export { OpeningPurchaseBillMapping, OpeningSalesBillMapping } from './money.mapping.js';
export { InspectionPlanCheckMapping, InspectionPlanMapping, ItemInspectionMapping } from './quality.mapping.js';
