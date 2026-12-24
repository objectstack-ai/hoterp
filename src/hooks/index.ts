// The hooks in this directory. objectstack.config.ts hands every export of this file to the stack, and a hook file this
// index does not export is never loaded.
export { KeepBatchWithItsItem } from './batch.hook.js';
export { KeepBatchNumber, KeepCustomerCode, KeepItemCode, KeepSupplierCode, KeepWarehouseCode } from './codes.hook.js';
export { KeepItemUnit } from './item-unit.hook.js';
export { KeepCountingMoment } from './stock-count-line.hook.js';
export { FillInReorderLevel } from './reorder-level.hook.js';
export { KeepClosingUntilToday } from './stock-closing.hook.js';
export { KeepCountWithDraft } from './stock-count.hook.js';
export { DeleteUnusedItem, KeepItemBarcode, KeepItemThatMoved } from './item.hook.js';
export { KeepItemGroupTree } from './item-group.hook.js';
export { KeepMovementLineWithDraft } from './stock-movement-line.hook.js';
export { KeepMovementWithDraft } from './stock-movement.hook.js';
export { DeleteUnusedWarehouse, KeepWarehouseWithStock } from './warehouse.hook.js';
