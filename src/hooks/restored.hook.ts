import { P } from '@objectstack/spec';
import { defineHook, type AppObjectName } from '@objectstack/spec/data';
import { blanketPurchaseOrderLineRestored, blanketSalesOrderLineRestored } from '../logic/blanket/blanket-as-saved.js';
import { purchaseOrderLineBackFromBlanket, purchaseOrderLineNamesBlanketAgain, salesOrderLineBackFromBlanket, salesOrderLineNamesBlanketAgain } from '../logic/blanket/on-order-line.js';
import { batchRestored } from '../logic/items/batch-item.js';
import { itemRestored, itemUnitRestored } from '../logic/items/item-as-saved.js';
import { itemCodeRefused, itemCodeRestored } from '../logic/items/stored-codes.js';
import { readingRefused, readingRestored } from '../logic/maintenance/meters.js';
import { jobPartRestored, planPartRestored } from '../logic/maintenance/parts.js';
import { planRefused, planRestored, roomForPart, roomForStep } from '../logic/maintenance/plans.js';
import { jobStepRestored } from '../logic/maintenance/steps.js';
import { machineShowsStandstill, standstillRestored } from '../logic/maintenance/standstills.js';
import { taxRateGiven } from '../logic/money/tax-rates.js';
import { customerPaymentLineApproval, purchaseBillLineApproval, supplierPaymentLineApproval } from '../logic/money/approval-of-drafts.js';
import { purchaseOrderLineAsksAgain, purchaseOrderLineRestored, salesOrderLineRestored } from '../logic/orders/orders-as-saved.js';
import { billLineRestored, billOperationRefused, billRefused, billRestored } from '../logic/production/bills.js';
import { issueRestored } from '../logic/production/issues-as-saved.js';
import { materialRestored, operationRefused, operationRestored } from '../logic/production/orders-as-saved.js';
import { roomForChecks } from '../logic/quality/plans.js';
import { requestLineRestored } from '../logic/requests/requests-as-saved.js';
import {
  conversionLineIsBack, costEntryLineIsBack, customerPaymentLineIsBack, deliveryLineIsBack, issueLineIsBack, lineComesBack, movementLineIsBack, purchaseBillLineIsBack, purchaseCreditLineIsBack, receiptLineIsBack, salesBillLineIsBack,
  salesCreditLineIsBack, supplierPaymentLineIsBack,
} from '../logic/restored-lines.js';
import { shelfRefused, shelfRestored } from '../logic/shelves/shelf-as-saved.js';
import { usualShelfRefused } from '../logic/shelves/usual-shelf.js';
import { countLineRefused, countLineRestored } from '../logic/stock/count-as-saved.js';
import { reorderLevelRefused, reorderLevelRestored } from '../logic/stock/reorder-levels.js';
import { OUTSIDE_OPERATION_REFUSALS } from '../outside/operations.js';
import { NAMED_OPERATION_REFUSALS, ORDERED_LINE_REFUSALS } from '../outside/ordering.js';
import { refusals } from '../posting/refusals.js';
import { KeepConversionLineWithDraft } from './conversion.hook.js';
import { KeepBlanketPurchaseOrderLineWithDraft, KeepBlanketSalesOrderLineWithDraft, TakePurchaseOrderLineFromBlanket, TakeSalesOrderLineFromBlanket } from './blanket-order.hook.js';
import { KeepCostEntryLineWithDraft } from './costs.hook.js';
import { KeepCustomerPaymentLineWithDraft } from './customer-payment.hook.js';
import { KeepDeliveryLineWithDraft } from './delivery-line.hook.js';
import { KeepIssueLineWithDraft, KeepIssueWithDraft } from './material-issue.hook.js';
import { KeepPurchaseReceiptLineWithDraft } from './purchase-receipt-line.hook.js';
import { KeepShelf, KeepUsualShelf } from './shelf.hook.js';
import { KeepMovementLineWithDraft } from './stock-movement-line.hook.js';
import { KeepSupplierPaymentLineWithDraft } from './supplier-payment.hook.js';

// The build asks a hook to name whatever its code can refuse, also what only an edit or a deletion brings.
const OF_COUNT_LINE = ['JUST_POSTED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'LINE_WITHOUT_DOCUMENT', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'ITEM_ALREADY_COUNTED', 'SERVICE_NOT_IN_STOCK', 'SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE'] as const;
const OF_READING = ['MACHINE_INACTIVE', 'MACHINE_WITHOUT_METER', 'DATE_IN_FUTURE', 'READING_STAYS', 'READING_OF_JOB', 'METER_READ_SINCE', 'DOCUMENT_BUSY'] as const;
const OF_PLAN = ['PLAN_KEEPS_JOBS', 'MACHINE_WITHOUT_METER', 'FIRST_RUN_MISSING', 'DOCUMENT_BUSY'] as const;
const OF_ORDER_LINE = ['WAITS_FOR_APPROVAL', 'ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'LINE_KEEPS_ITEM', 'LINE_IS_NAMED', 'LINE_KEEPS_TAX_RATE', 'TAX_RATE_INACTIVE'] as const;
const OF_BILL_LINE = [
  'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO', 'TAX_RATE_INACTIVE', 'ONLY_ON_A_CREDIT',
] as const;
const OF_MATERIALS = ['BILL_JUST_ACTIVATED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY'] as const;
const OF_WORK_ORDER = ['WORK_ORDER_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY'] as const;

/**
 * Rule 25a of docs/stages/01/design.md: what the owner of the installation restores from the recycle bin is checked as if it were entered now. No hook of a new record runs for it.
 *
 * Before the restore the hook of a new record is asked, on a copy (`asEntered`): nothing on the record is changed to make it fit. After it, what the app keeps because of the record is worked out anew, and what can
 * only be seen among the others is refused; that takes the restore back. A record that comes back with its document does not find it before the restore.
 *
 * A warehouse is in planning-places.hook.ts.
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
export const CountLineIsBack = defineHook({ ...after('erp_stock_count_line'), refusals: refusals('SHELF_ON_LINE', 'SHELF_NOT_POSSIBLE'), handler: countLineRestored });

/** Rules 381 and 386 of docs/stages/07/design.md. */
export const ShelfComesBack = defineHook({ ...before('erp_shelf'), refusals: KeepShelf.refusals, handler: shelfRefused });
export const ShelfIsBack = defineHook({ ...after('erp_shelf'), refusals: KeepShelf.refusals, handler: shelfRestored });
export const UsualShelfComesBack = defineHook({ ...before('erp_usual_shelf'), refusals: KeepUsualShelf.refusals, handler: usualShelfRefused });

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
  ...before('erp_maintenance_plan_part'), refusals: refusals('ITEM_MISSING', 'LINE_STAYS', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK'), handler: planPartRestored,
});
export const MaintenancePlanPartIsBack = defineHook({ ...after('erp_maintenance_plan_part'), refusals: refusals('PLAN_TOO_LONG'), handler: roomForPart });
export const MaintenancePlanStepIsBack = defineHook({ ...after('erp_maintenance_plan_step'), refusals: refusals('PLAN_TOO_LONG'), handler: roomForStep });
export const InspectionPlanCheckIsBack = defineHook({ ...after('erp_inspection_plan_check'), refusals: refusals('INSPECTION_PLAN_FULL'), handler: roomForChecks });

/** The lines of drafts. One in the base unit is asked too, because its item can have another by now. */
const goods = { condition: P`record.unit != null`, refusals: refusals('ITEM_MISSING', 'UNIT_NOT_OF_ITEM', 'TAX_RATE_INACTIVE', 'SERVICE_NOT_IN_STOCK'), handler: lineComesBack };
const taxed = { condition: P`record.tax_rate != null || record.unit != null`, refusals: refusals('ITEM_MISSING', 'UNIT_NOT_OF_ITEM', 'TAX_RATE_INACTIVE', 'SERVICE_NOT_IN_STOCK'), handler: lineComesBack };
// Each after that takes the document, which somebody may have posted in the meantime.
export const MovementLineIsBack = defineHook({ ...after('erp_stock_movement_line'), refusals: KeepMovementLineWithDraft.refusals, handler: movementLineIsBack });
export const ConversionLineIsBack = defineHook({ ...after('erp_conversion_line'), refusals: KeepConversionLineWithDraft.refusals, handler: conversionLineIsBack });
export const DeliveryLineIsBack = defineHook({ ...after('erp_delivery_line'), refusals: KeepDeliveryLineWithDraft.refusals, handler: deliveryLineIsBack });
export const ReceiptLineIsBack = defineHook({ ...after('erp_purchase_receipt_line'), refusals: KeepPurchaseReceiptLineWithDraft.refusals, handler: receiptLineIsBack });
export const IssueLineIsBack = defineHook({ ...after('erp_material_issue_line'), refusals: KeepIssueLineWithDraft.refusals, handler: issueLineIsBack });
export const CostEntryLineIsBack = defineHook({ ...after('erp_cost_entry_line'), refusals: KeepCostEntryLineWithDraft.refusals, handler: costEntryLineIsBack });
export const MovementLineComesBack = defineHook({ ...before('erp_stock_movement_line'), ...goods, condition: P`record.unit != null` });
export const ConversionLineComesBack = defineHook({ ...before('erp_conversion_line'), ...goods });
export const DeliveryLineComesBack = defineHook({ ...before('erp_delivery_line'), ...goods });
export const ReceiptLineComesBack = defineHook({ ...before('erp_purchase_receipt_line'), ...goods });
export const IssueComesBack = defineHook({ ...before('erp_material_issue'), refusals: KeepIssueWithDraft.refusals, handler: issueRestored });
export const IssueLineComesBack = defineHook({ ...before('erp_material_issue_line'), ...goods });
export const RequestLineComesBack = defineHook({ ...before('erp_purchase_request_line'), ...goods });
export const RequestLineIsBack = defineHook({
  ...after('erp_purchase_request_line'), refusals: refusals('WAITS_FOR_APPROVAL', 'REQUEST_JUST_CHANGED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM'), handler: requestLineRestored,
});
export const SalesOrderLineComesBack = defineHook({ ...before('erp_sales_order_line'), ...taxed });
export const SalesOrderLineIsBack = defineHook({ ...after('erp_sales_order_line'), refusals: refusals(...OF_ORDER_LINE), handler: salesOrderLineRestored });
export const PurchaseOrderLineComesBack = defineHook({ ...before('erp_purchase_order_line'), ...taxed });
export const PurchaseOrderLineIsBack = defineHook({
  ...after('erp_purchase_order_line'), refusals: refusals(...OF_ORDER_LINE, 'REQUEST_NOT_OPEN', ...ORDERED_LINE_REFUSALS), handler: purchaseOrderLineRestored,
});
export const PurchaseOrderLineAsksAgain = defineHook({
  ...after('erp_purchase_order_line'), name: 'erp_purchase_order_line_asks_again', priority: 200, refusals: refusals('REQUEST_NOT_OPEN', 'DOCUMENT_BUSY'), handler: purchaseOrderLineAsksAgain,
});

// Blanket orders (stage 7, part 7B). Hooks of their own: with the others the scripts would be too large.
const named = { condition: P`record.blanket_order_line != null`, refusals: TakeSalesOrderLineFromBlanket.refusals };
const unpriced = { priority: 50, condition: P`record.blanket_order_line != null && record.price == null`, refusals: TakePurchaseOrderLineFromBlanket.refusals };
export const SalesOrderLineNamesBlanketAgain = defineHook({ ...before('erp_sales_order_line'), name: 'erp_sales_order_line_names_blanket_again', ...named, handler: salesOrderLineNamesBlanketAgain });
export const PurchaseOrderLineNamesBlanketAgain = defineHook({ ...before('erp_purchase_order_line'), name: 'erp_purchase_order_line_names_blanket_again', ...named, handler: purchaseOrderLineNamesBlanketAgain });
export const SalesOrderLineBackFromBlanket = defineHook({ ...after('erp_sales_order_line'), name: 'erp_sales_order_line_back_from_blanket', ...unpriced, handler: salesOrderLineBackFromBlanket });
export const PurchaseOrderLineBackFromBlanket = defineHook({ ...after('erp_purchase_order_line'), name: 'erp_purchase_order_line_back_from_blanket', ...unpriced, handler: purchaseOrderLineBackFromBlanket });
export const BlanketSalesOrderLineComesBack = defineHook({ ...before('erp_blanket_sales_order_line'), ...goods });
export const BlanketSalesOrderLineIsBack = defineHook({ ...after('erp_blanket_sales_order_line'), refusals: KeepBlanketSalesOrderLineWithDraft.refusals, handler: blanketSalesOrderLineRestored });
export const BlanketPurchaseOrderLineComesBack = defineHook({ ...before('erp_blanket_purchase_order_line'), ...goods });
export const BlanketPurchaseOrderLineIsBack = defineHook({ ...after('erp_blanket_purchase_order_line'), refusals: KeepBlanketPurchaseOrderLineWithDraft.refusals, handler: blanketPurchaseOrderLineRestored });

export const SalesBillLineComesBack = defineHook({ ...before('erp_sales_bill_line'), ...taxed });
export const SalesBillLineIsBack = defineHook({ ...after('erp_sales_bill_line'), refusals: refusals(...OF_BILL_LINE), handler: salesBillLineIsBack });
/** After the hook that fills in the line: the amounts and the tax of a credit. */
export const SalesCreditLineIsBack = defineHook({ ...after('erp_sales_bill_line'), name: 'erp_sales_credit_line_is_back', priority: 200, handler: salesCreditLineIsBack });
export const PurchaseBillLineComesBack = defineHook({ ...before('erp_purchase_bill_line'), ...taxed });
export const PurchaseBillLineIsBack = defineHook({
  ...after('erp_purchase_bill_line'), refusals: refusals(...OF_BILL_LINE, 'AMOUNT_DECIMALS'), handler: purchaseBillLineIsBack,
});
export const PurchaseCreditLineIsBack = defineHook({
  ...after('erp_purchase_bill_line'), name: 'erp_purchase_credit_line_is_back', priority: 200, refusals: refusals('AMOUNT_DECIMALS', 'CREDITED_BELOW_ZERO'), handler: purchaseCreditLineIsBack,
});
export const CustomerPaymentLineIsBack = defineHook({ ...after('erp_customer_payment_line'), refusals: KeepCustomerPaymentLineWithDraft.refusals, handler: customerPaymentLineIsBack });
export const SupplierPaymentLineIsBack = defineHook({ ...after('erp_supplier_payment_line'), refusals: KeepSupplierPaymentLineWithDraft.refusals, handler: supplierPaymentLineIsBack });

/** Rule 95 of stage 3, after those: the draft says whether it needs an approval, and one that was for less is taken off. */
const says = <O extends AppObjectName>(object: O) => ({ ...after(object), name: `${object}_is_back_approval`, priority: 300, refusals: refusals('COMPANY_CURRENCY_MISSING') });
export const CustomerPaymentLineBackSaysApproval = defineHook({ ...says('erp_customer_payment_line'), handler: customerPaymentLineApproval });
export const SupplierPaymentLineBackSaysApproval = defineHook({ ...says('erp_supplier_payment_line'), handler: supplierPaymentLineApproval });
export const PurchaseBillLineBackSaysApproval = defineHook({ ...says('erp_purchase_bill_line'), handler: purchaseBillLineApproval });

const OF_BILL = ['BILL_JUST_ACTIVATED', 'DOCUMENT_BUSY', 'SERVICE_NOT_IN_STOCK', 'MADE_QUANTITY_NOT_POSSIBLE', 'MATERIAL_IS_PRODUCT'] as const;
export const BillComesBack = defineHook({ ...before('erp_bill_of_materials'), refusals: refusals(...OF_BILL), handler: billRefused });
export const BillIsBack = defineHook({ ...after('erp_bill_of_materials'), refusals: refusals(...OF_BILL), handler: billRestored });
export const BillLineComesBack = defineHook({ ...before('erp_bill_of_materials_line'), ...goods });
export const BillLineIsBack = defineHook({
  ...after('erp_bill_of_materials_line'),
  refusals: refusals(...OF_MATERIALS, 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK', 'MATERIAL_IS_PRODUCT', 'QUANTITY_NOT_ABOVE_ZERO', 'TOO_MANY_DECIMALS', 'MATERIAL_NOT_WHOLE', 'ROUNDS_TO_ZERO'),
  handler: billLineRestored,
});
export const BillOperationComesBack = defineHook({ ...before('erp_bill_of_materials_operation'), refusals: refusals(...OF_MATERIALS, 'INSPECTION_PLAN_INACTIVE'), handler: billOperationRefused });

export const WorkOrderMaterialIsBack = defineHook({
  ...after('erp_work_order_material'), refusals: refusals(...OF_WORK_ORDER, 'ITEM_MISSING', 'SERVICE_NOT_IN_STOCK', 'TOO_MANY_DECIMALS', 'BATCHES_ARE_ISSUED', 'MATERIAL_STAYS', 'WAREHOUSE_INACTIVE'), handler: materialRestored,
});
const OF_OPERATION = refusals(...OF_WORK_ORDER, 'OPERATION_STAYS', 'WORK_CENTER_INACTIVE', 'INSPECTION_PLAN_INACTIVE', ...OUTSIDE_OPERATION_REFUSALS, ...NAMED_OPERATION_REFUSALS);
export const WorkOrderOperationComesBack = defineHook({ ...before('erp_work_order_operation'), refusals: OF_OPERATION, handler: operationRefused });
export const WorkOrderOperationIsBack = defineHook({ ...after('erp_work_order_operation'), refusals: OF_OPERATION, handler: operationRestored });

export const JobStepComesBack = defineHook({ ...before('erp_maintenance_job_step'), refusals: refusals('JOB_JUST_CLOSED', 'LINE_STAYS', 'STEP_STAYS', 'DOCUMENT_BUSY'), handler: jobStepRestored });
export const JobPartComesBack = defineHook({
  ...before('erp_maintenance_job_part'),
  refusals: refusals('ITEM_MISSING', 'JOB_JUST_CLOSED', 'LINE_STAYS', 'DOCUMENT_BUSY', 'PART_ASKED_FOR', 'QUANTITY_NOT_ABOVE_ZERO', 'TOO_MANY_DECIMALS', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK'), handler: jobPartRestored,
});
