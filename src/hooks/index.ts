// The hooks in this directory. objectstack.config.ts hands every export of this file to the stack, and a hook file this
// index does not export is never loaded.
export { CheckApprovalRule, NoApprovalByAnAgent } from './document-approval.hook.js';
export { KeepBatchWithItsItem } from './batch.hook.js';
export {
  KeepBatchNumber, KeepCustomerCode, KeepEquipmentCode, KeepItemCode, KeepSupplierBillNumber, KeepSupplierCode, KeepWarehouseCode, KeepWorkCenterCode,
} from './codes.hook.js';
export { KeepItemUnit } from './item-unit.hook.js';
export { KeepCountingMoment } from './stock-count-line.hook.js';
export { FillInReorderLevel } from './reorder-level.hook.js';
export { ChangeStoredItemCodes, KeepItemCodeOfPrice, KeepItemCodeOfSupplierItem } from './stored-item-code.hook.js';
export { KeepCountWithDraft } from './stock-count.hook.js';
export { DeleteUnusedItem, KeepItemBarcode, KeepItemThatMoved } from './item.hook.js';
export { KeepItemGroupTree } from './item-group.hook.js';
export { KeepMovementLineWithDraft } from './stock-movement-line.hook.js';
export { KeepMovementWithDraft } from './stock-movement.hook.js';
export { DeleteUnusedWarehouse, KeepWarehouseWithStock } from './warehouse.hook.js';
export { KeepApprovalWithCustomer } from './credit-approval.hook.js';
export { ShowDepositMissing } from './order-deposit.hook.js';
export { ShowLateCustomer } from './late-customer.hook.js';
export { KeepMomentOfHold } from './supplier-hold.hook.js';
export { KeepSalesOrderWithDraft } from './sales-order.hook.js';
export { CountWithoutSalesOrderLine, KeepSalesOrderLineWithDraft } from './sales-order-line.hook.js';
export { KeepPurchaseOrderWithDraft } from './purchase-order.hook.js';
export { CountWithoutPurchaseOrderLine, KeepPurchaseOrderLineWithDraft } from './purchase-order-line.hook.js';
export { SearchTextOfBlanketPurchaseOrderLine, SearchTextOfBlanketSalesOrderLine, SearchTextOfPurchaseOrderLine, SearchTextOfPurchaseRequestLine, SearchTextOfSalesOrderLine } from './order-line-search-text.hook.js';
export { KeepRequestWithDraft, NameRejection } from './purchase-request.hook.js';
export { KeepRequestLineWithDraft } from './purchase-request-line.hook.js';
export { KeepDeliveryWithDraft } from './delivery.hook.js';
export { KeepDeliveryLineWithDraft } from './delivery-line.hook.js';
export { KeepPurchaseReceiptWithDraft } from './purchase-receipt.hook.js';
export { KeepPurchaseReceiptLineWithDraft } from './purchase-receipt-line.hook.js';
export { DeletedEquipment, EmptyMeterUnit, KeepMeterUnit, RestingEquipment } from './equipment.hook.js';
export { KeepEquipmentStandstill, ShowEquipmentStandstill } from './equipment-standstill.hook.js';
export { KeepMaintenanceJobPart, KeepMaintenanceJobStep } from './maintenance-job-line.hook.js';
export { KeepUnfinishedMaintenanceJob, LinesOfNewMaintenanceJob, NewMaintenanceJob, TellWhoGetsMaintenanceJob } from './maintenance-job.hook.js';
export {
  DeletedPlanNeedsNoMeter, KeepMaintenancePlan, KeepMaintenancePlanPart, KeepMaintenancePlanStep, MachineNeedsMeter, RoomForMaintenancePlanPart, RoomForMaintenancePlanStep,
} from './maintenance-plan.hook.js';
export { KeepMeterReading, ShowMeterReading } from './meter-reading.hook.js';
export { WriteLowStockNotice } from './low-stock-notice.hook.js';
export { WriteReservedBeyondNotice } from './reserved-beyond-notice.hook.js';
export { KeepBillLineWithDraft, KeepBillOperationWithDraft, KeepBillWithDraft } from './bill-of-materials.hook.js';
export { FillInWorkOrder, KeepWorkOrderMaterialWithDraft, KeepWorkOrderOperationWithDraft, KeepWorkOrderWithDraft } from './work-order.hook.js';
export { KeepIssueLineWithDraft, KeepIssueWithDraft } from './material-issue.hook.js';
export { KeepReportWithDraft } from './production-report.hook.js';
export { KeepSalesBillLineWithDraft, KeepSalesBillWithDraft, SumUpSalesCredit } from './sales-bill.hook.js';
export { KeepPurchaseBillLineWithDraft, KeepPurchaseBillTaxWithDraft, KeepPurchaseBillWithDraft, PurchaseBillLineNeedsCosts, PurchaseBillNeedsCosts, PurchaseBillTaxNeedsCosts, SumUpPurchaseCredit } from './purchase-bill.hook.js';
export { KeepCustomerPaymentLineWithDraft, KeepCustomerPaymentWithDraft } from './customer-payment.hook.js';
export { KeepSupplierPaymentLineWithDraft, KeepSupplierPaymentWithDraft } from './supplier-payment.hook.js';
export {
  CustomerWithActiveTaxRate, ItemWithActiveTaxRate, KeepTaxRateInUse, KeepTaxRateThatIsNamed, SupplierWithActiveTaxRate,
} from './tax-rate.hook.js';
export { KeepServiceOfOutsideWork, KeepSupplierOfOutsideWork, KeepWorkCenterOfOutsideWork, OnOrderWithoutDeletedLine, RestoredLineIsForOutsideWork } from './outside-work.hook.js';
// Planning (stage 5, part 5A)
export { KeepMainWarehouse, KeepPlanningPlace } from './planning-places.hook.js';
export { KeepPlannedQuantities, TellPlannedPlaces } from './planned-item.hook.js';
export { WriteSentencesOfRun } from './planning-run.hook.js';
export { KeepInspectionPlan, KeepInspectionPlanCheck, RoomForInspectionPlanCheck } from './inspection-plan.hook.js';
export { KeepPlansOfItem } from './item-plans.hook.js';
export { FillInInspectionCheck } from './inspection-check.hook.js';
export { DeleteCostOfOrderLine, KeepBillOfAddedCost, KeepCostEntryLineWithDraft, KeepCostEntryWithDraft, KeepCostOfConfirmedOrder, KeepCreditFromAddedCost, MarkCreditedShort, MarkCreditedShortAfterReversal, ValueBilledGoods, ValuePlainBilledGoods, ValuePostedMovement, ValuePostedReceipt, ValueReversedBill, ValueReversedPlainBill } from './costs.hook.js';
export {
  ExpectWithoutCancelledOrder, ExpectWithoutDeletedLine, ValueBilledOutsideWork, ValueConfirmedOutsideWork, ValueOutsideWorkOfReversedBill, ValueReceivedOutsideWork, ValueScrappedOutsideWork,
} from './outside-costs.hook.js';
export { KeepStockClosed } from './stock-closing.hook.js';
export {
  SayApprovalOfCustomerPayment, SayApprovalOfPurchaseBill, SayApprovalOfSupplierPayment, SayApprovalWithCustomerPaymentLine, SayApprovalWithPurchaseBillLine, SayApprovalWithPurchaseBillTax,
  SayApprovalWithoutCustomerPaymentLine, SayApprovalWithoutPurchaseBillLine, SayApprovalWithoutSupplierPaymentLine,
  SayApprovalWithSupplierPaymentLine,
} from './money-approval.hook.js';
export { ShowLeftOverOfCustomerPayment, ShowLeftOverOfSupplierPayment, ShowSupplierPaymentLineAboveOrder } from './approval-in-advance.hook.js';
// Blanket orders (stage 7, part 7B)
export { KeepBlanketPurchaseOrderLineWithDraft, KeepBlanketPurchaseOrderWithDraft, KeepBlanketSalesOrderLineWithDraft, KeepBlanketSalesOrderWithDraft, TakePurchaseOrderLineFromBlanket, TakeSalesOrderLineFromBlanket } from './blanket-order.hook.js';
export { DeleteUnusedShelf, KeepFullCodes, KeepShelf, KeepUsualShelf } from './shelf.hook.js';
export {
  ItemComesBack, ItemUnitComesBack, BatchComesBack, CustomerComesBack, SupplierComesBack,
  PriceComesBack, PriceIsBack, SupplierItemComesBack, SupplierItemIsBack, ReorderLevelComesBack,
  ReorderLevelIsBack, ShelfComesBack, ShelfIsBack, UsualShelfComesBack, CountLineComesBack, CountLineIsBack, MeterReadingComesBack, MeterReadingIsBack,
  StandstillComesBack, StandstillIsBack, MaintenancePlanComesBack, MaintenancePlanIsBack, MaintenancePlanPartComesBack,
  MaintenancePlanPartIsBack, MaintenancePlanStepIsBack, InspectionPlanCheckIsBack, MovementLineIsBack, DeliveryLineIsBack, ReceiptLineIsBack, IssueLineIsBack, CostEntryLineIsBack, MovementLineComesBack, DeliveryLineComesBack,
  ReceiptLineComesBack, IssueLineComesBack, RequestLineComesBack, RequestLineIsBack, SalesOrderLineComesBack,
  SalesOrderLineIsBack, PurchaseOrderLineComesBack, PurchaseOrderLineIsBack, PurchaseOrderLineAsksAgain, SalesBillLineComesBack, SalesBillLineIsBack, SalesCreditLineIsBack,
  PurchaseBillLineComesBack, PurchaseBillLineIsBack, PurchaseCreditLineIsBack, CustomerPaymentLineIsBack, SupplierPaymentLineIsBack, BillComesBack,
  BillIsBack, BillLineComesBack, BillLineIsBack, BillOperationComesBack, WorkOrderMaterialIsBack,
  WorkOrderOperationComesBack, WorkOrderOperationIsBack, JobPartComesBack, JobStepComesBack, IssueComesBack,
  SalesOrderLineNamesBlanketAgain, PurchaseOrderLineNamesBlanketAgain, SalesOrderLineBackFromBlanket, PurchaseOrderLineBackFromBlanket,
  BlanketSalesOrderLineComesBack, BlanketSalesOrderLineIsBack, BlanketPurchaseOrderLineComesBack, BlanketPurchaseOrderLineIsBack,
  CustomerPaymentLineBackSaysApproval, SupplierPaymentLineBackSaysApproval, PurchaseBillLineBackSaysApproval,
} from './restored.hook.js';
export { WriteCheckNotice } from './check-notice.hook.js';
export { AccountsClosedAnew, OtherDaysToRemind, StockClosedAnew } from './open-since.hook.js';
export { ShowCorrection } from './correction.hook.js';
