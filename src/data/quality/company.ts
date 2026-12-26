import { defineSeed, type Seed } from '@objectstack/spec/data';
import { Batch } from '../../objects/batch.object.js';
import { BillOfMaterials } from '../../objects/bill-of-materials.object.js';
import { BillOfMaterialsLine } from '../../objects/bill-of-materials-line.object.js';
import { BillOfMaterialsOperation } from '../../objects/bill-of-materials-operation.object.js';
import { MaterialIssue } from '../../objects/material-issue.object.js';
import { MaterialIssueLine } from '../../objects/material-issue-line.object.js';
import { ProductionReport } from '../../objects/production-report.object.js';
import { ProductionReportCost } from '../../objects/production-report-cost.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseReceipt } from '../../objects/purchase-receipt.object.js';
import { PurchaseReceiptLine } from '../../objects/purchase-receipt-line.object.js';
import { StockBalance } from '../../objects/stock-balance.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { StockMovement } from '../../objects/stock-movement.object.js';
import { StockMovementLine } from '../../objects/stock-movement-line.object.js';
import { WorkOrder } from '../../objects/work-order.object.js';
import { WorkOrderMaterial } from '../../objects/work-order-material.object.js';
import { WorkOrderOperation } from '../../objects/work-order-operation.object.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

const env: Seed['env'] = ['dev'];

/** The goods and pieces that were inspected: how they came, were made and went, and what of them waits, is held or is blocked. As the real actions wrote them: ./inspections.ts. */
export const qualityOfTheCompany: Seed[] = [
  defineSeed(Batch, { env, externalId: 'batch_number', records: counted(saved.erp_batch) }),
  defineSeed(BillOfMaterials, { env, externalId: 'id', records: counted(saved.erp_bill_of_materials) }),
  defineSeed(BillOfMaterialsOperation, { env, externalId: 'id', records: counted(saved.erp_bill_of_materials_operation) }),
  defineSeed(BillOfMaterialsLine, { env, externalId: 'id', records: counted(saved.erp_bill_of_materials_line) }),
  defineSeed(WorkOrder, { env, externalId: 'id', records: counted(saved.erp_work_order) }),
  defineSeed(WorkOrderOperation, { env, externalId: 'id', records: counted(saved.erp_work_order_operation) }),
  defineSeed(WorkOrderMaterial, { env, externalId: 'id', records: counted(saved.erp_work_order_material) }),
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: counted(saved.erp_purchase_order) }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: counted(saved.erp_purchase_order_line) }),
  defineSeed(PurchaseReceipt, { env, externalId: 'id', records: counted(saved.erp_purchase_receipt) }),
  defineSeed(PurchaseReceiptLine, { env, externalId: 'id', records: counted(saved.erp_purchase_receipt_line) }),
  defineSeed(StockMovement, { env, externalId: 'id', records: counted(saved.erp_stock_movement) }),
  defineSeed(StockMovementLine, { env, externalId: 'id', records: counted(saved.erp_stock_movement_line) }),
  defineSeed(MaterialIssue, { env, externalId: 'id', records: counted(saved.erp_material_issue) }),
  defineSeed(MaterialIssueLine, { env, externalId: 'id', records: counted(saved.erp_material_issue_line) }),
  defineSeed(ProductionReport, { env, externalId: 'id', records: counted(saved.erp_production_report) }),
  defineSeed(ProductionReportCost, { env, externalId: 'id', records: counted(saved.erp_production_report_cost) }),
  defineSeed(StockLedger, { env, externalId: 'id', dependsOn: ['erp_stock_movement', 'erp_purchase_receipt', 'erp_material_issue'], records: counted(saved.erp_stock_ledger) }),
  defineSeed(StockBalance, { env, externalId: 'id', records: counted(saved.erp_stock_balance) }),
];
