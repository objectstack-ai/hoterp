// The reports in this directory. objectstack.config.ts hands every export of this file to the stack, and a report file this
// index does not export is never loaded.
export { ExpiringBatches } from './expiring-batches.report.js';
export { StockOnAPastDate } from './stock-on-a-past-date.report.js';
export { MaterialsUsedAgainstPlanned, MinutesUsedAgainstPlanned } from './used-against-planned.report.js';
export { MaintenanceByMachine, MaintenanceCostByMachine } from './maintenance-by-machine.report.js';
export { PartsBroughtBackByMachine, PartsTakenByMachine } from './parts-by-machine.report.js';
export { PartsBroughtBackByJob, PartsTakenByJob } from './parts-by-job.report.js';
export { StandstillsByMonth } from './standstills-by-month.report.js';
export { HoldReasons, SupplierQuality, WorkshopQuality } from './quality.report.js';
export { MarginsByCustomer, MarginsByItem, MarginsByMonth } from './margins.report.js';
export { StockValueOnADay } from './stock-value-on-a-day.report.js';
export { StockSummary, StockSummaryAtCost, StockSummaryByBatch, StockSummaryByWarehouse } from './stock-summary.report.js';
