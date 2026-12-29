import { P } from '@objectstack/spec';
import { defineHook, type AppObjectName } from '@objectstack/spec/data';
import { batchRestored } from '../logic/items/batch-item.js';
import { itemRestored, itemUnitRestored } from '../logic/items/item-as-saved.js';
import { itemCodeRefused, itemCodeRestored } from '../logic/items/stored-codes.js';
import { readingRefused, readingRestored } from '../logic/maintenance/meters.js';
import { planPartRestored } from '../logic/maintenance/parts.js';
import { planRefused, planRestored, roomForPart, roomForStep } from '../logic/maintenance/plans.js';
import { machineShowsStandstill, standstillRestored } from '../logic/maintenance/standstills.js';
import { taxRateGiven } from '../logic/money/tax-rates.js';
import { roomForChecks } from '../logic/quality/plans.js';
import { countLineRefused, countLineRestored } from '../logic/stock/count-as-saved.js';
import { reorderLevelRefused, reorderLevelRestored } from '../logic/stock/reorder-levels.js';
import { refusals } from '../posting/refusals.js';

// The build asks a hook to name whatever its code can refuse, also what only an edit or a deletion brings.
const OF_COUNT_LINE = ['JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'LINE_WITHOUT_DOCUMENT', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'ITEM_ALREADY_COUNTED', 'SERVICE_NOT_IN_STOCK'] as const;
const OF_READING = ['MACHINE_INACTIVE', 'MACHINE_WITHOUT_METER', 'DATE_IN_FUTURE', 'READING_STAYS', 'READING_OF_JOB', 'METER_READ_SINCE', 'DOCUMENT_BUSY'] as const;
const OF_PLAN = ['PLAN_KEEPS_JOBS', 'MACHINE_WITHOUT_METER', 'FIRST_RUN_MISSING', 'DOCUMENT_BUSY'] as const;

/**
 * Rule 25a of docs/stages/01/design.md: what the owner of the installation restores from the recycle bin is checked as if it were entered now. No hook of a new record runs for it.
 *
 * Before the restore the hook of a new record is asked, on a copy (`asEntered`): nothing on the record is changed to make it fit. After it, what the app keeps because of the record is worked out anew, and what can
 * only be seen among the others is refused; that takes the restore back. A record that comes back with its document does not find it before the restore.
 *
 * The lines of orders are in the files of their hooks. A warehouse is in planning-places.hook.ts.
 */
const before = <O extends AppObjectName>(object: O) => ({
  name: `${object}_comes_back`, label: 'What comes back is checked as if it were entered now', object, events: ['beforeRestore'] as 'beforeRestore'[],
  runAs: 'system' as const, capabilities: ['api.read', 'api.write'] as ('api.read' | 'api.write')[], timeoutMs: 30_000,
});
const after = <O extends AppObjectName>(object: O) => ({
  ...before(object), name: `${object}_is_back`, label: 'What hangs on it is worked out anew when it is back', events: ['afterRestore'] as 'afterRestore'[], onError: 'abort' as const,
});

export const ItemComesBack = defineHook({
  ...before('erp_item'), refusals: refusals('BARCODE_TAKEN', 'INSPECTION_PLAN_INACTIVE', 'TAX_RATE_INACTIVE', 'DOCUMENT_BUSY'), handler: itemRestored,
});
export const ItemUnitComesBack = defineHook({ ...before('erp_item_unit'), refusals: refusals('BARCODE_TAKEN', 'UNIT_IS_BASE_UNIT'), handler: itemUnitRestored });
export const BatchComesBack = defineHook({ ...before('erp_batch'), refusals: refusals('ITEM_WITHOUT_BATCHES'), handler: batchRestored });

const activeRate = { condition: P`record.tax_rate != null`, refusals: refusals('TAX_RATE_INACTIVE'), handler: taxRateGiven };
export const CustomerComesBack = defineHook({ ...before('erp_customer'), ...activeRate });
export const SupplierComesBack = defineHook({ ...before('erp_supplier'), ...activeRate });

export const PriceComesBack = defineHook({ ...before('erp_sales_price'), refusals: refusals('UNIT_NOT_OF_ITEM'), handler: itemCodeRefused });
export const PriceIsBack = defineHook({ ...after('erp_sales_price'), handler: itemCodeRestored });
export const SupplierItemComesBack = defineHook({ ...before('erp_supplier_item'), refusals: refusals('UNIT_NOT_OF_ITEM'), handler: itemCodeRefused });
export const SupplierItemIsBack = defineHook({ ...after('erp_supplier_item'), handler: itemCodeRestored });
export const ReorderLevelComesBack = defineHook({ ...before('erp_reorder_level'), refusals: refusals('SERVICE_NOT_IN_STOCK'), handler: reorderLevelRefused });
export const ReorderLevelIsBack = defineHook({ ...after('erp_reorder_level'), handler: reorderLevelRestored });

export const CountLineComesBack = defineHook({
  ...before('erp_stock_count_line'),
  refusals: refusals('COUNTED_ELSEWHERE', ...OF_COUNT_LINE),
  handler: countLineRefused,
});
export const CountLineIsBack = defineHook({ ...after('erp_stock_count_line'), condition: P`record.system_quantity != null || record.counted_in != null`, handler: countLineRestored });

/** Rule 154 of docs/stages/06-equipment/design.md. */
export const MeterReadingComesBack = defineHook({
  ...before('erp_meter_reading'), refusals: refusals('READING_NOT_BACK', ...OF_READING), handler: readingRefused,
});
export const MeterReadingIsBack = defineHook({
  ...after('erp_meter_reading'), refusals: refusals('READING_TOO_LOW', 'READING_TOO_HIGH', 'READING_TOO_FAST', 'DOCUMENT_BUSY'), handler: readingRestored,
});
export const StandstillComesBack = defineHook({
  ...before('erp_equipment_standstill'), refusals: refusals('MACHINE_INACTIVE', 'STANDSTILL_IN_FUTURE', 'STANDSTILL_WITHOUT_LENGTH', 'DOCUMENT_BUSY'), handler: standstillRestored,
});
export const StandstillIsBack = defineHook({ ...after('erp_equipment_standstill'), refusals: refusals('STANDSTILL_OVERLAPS', 'DOCUMENT_BUSY'), handler: machineShowsStandstill });

export const MaintenancePlanComesBack = defineHook({
  ...before('erp_maintenance_plan'), refusals: refusals(...OF_PLAN), handler: planRefused,
});
export const MaintenancePlanIsBack = defineHook({
  ...after('erp_maintenance_plan'), refusals: refusals(...OF_PLAN), handler: planRestored,
});
export const MaintenancePlanPartComesBack = defineHook({
  ...before('erp_maintenance_plan_part'), refusals: refusals('LINE_STAYS', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK'), handler: planPartRestored,
});
export const MaintenancePlanPartIsBack = defineHook({ ...after('erp_maintenance_plan_part'), refusals: refusals('PLAN_TOO_LONG'), handler: roomForPart });
export const MaintenancePlanStepIsBack = defineHook({ ...after('erp_maintenance_plan_step'), refusals: refusals('PLAN_TOO_LONG'), handler: roomForStep });
export const InspectionPlanCheckIsBack = defineHook({ ...after('erp_inspection_plan_check'), refusals: refusals('INSPECTION_PLAN_FULL'), handler: roomForChecks });
