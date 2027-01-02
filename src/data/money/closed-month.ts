import { defineSeed, type Seed } from '@objectstack/spec/data';
import { AccountingExport } from '../../objects/accounting-export.object.js';
import { AccountsClosing } from '../../objects/accounts-closing.object.js';
import { CostEntryLine } from '../../objects/cost-entry-line.object.js';
import { CostEntry } from '../../objects/cost-entry.object.js';
import { ExportFile } from '../../objects/export-file.object.js';
import { ExportInvoiceRow } from '../../objects/export-invoice-row.object.js';
import { ExportMatch } from '../../objects/export-match.object.js';
import { ExportRow } from '../../objects/export-row.object.js';
import { GoodsWithoutCost } from '../../objects/goods-without-cost.object.js';
import { ItemCost } from '../../objects/item-cost.object.js';
import { ItemMadeFrom } from '../../objects/item-made-from.object.js';
import { OutsideCost } from '../../objects/outside-cost.object.js';
import { PayableEntry } from '../../objects/payable-entry.object.js';
import { Payable } from '../../objects/payable.object.js';
import { ProductionLoss } from '../../objects/production-loss.object.js';
import { PurchaseBillLine } from '../../objects/purchase-bill-line.object.js';
import { PurchaseBill } from '../../objects/purchase-bill.object.js';
import { PurchaseOrderCost } from '../../objects/purchase-order-cost.object.js';
import { PurchaseOrderLine } from '../../objects/purchase-order-line.object.js';
import { PurchaseOrder } from '../../objects/purchase-order.object.js';
import { PurchaseReceiptLine } from '../../objects/purchase-receipt-line.object.js';
import { PurchaseReceipt } from '../../objects/purchase-receipt.object.js';
import { SalesMargin } from '../../objects/sales-margin.object.js';
import { StockClosing } from '../../objects/stock-closing.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { ValueLedger } from '../../objects/value-ledger.object.js';
import { WorkOrderCost } from '../../objects/work-order-cost.object.js';
import { counted } from '../posted-stock.js';
import saved from './closed-month.json' with { type: 'json' };

// The last step of the story of Maple Lane Furniture: knobs that all went back to their supplier, credited short, what everything costs, its first month closed, and that month exported. The costing job and the buttons wrote it when test/money/demo-saved.test.ts
// played it on the company without. ⛔ closed-month.json is never edited by hand.
//
// The costs are saved with it, though the job would work them out: it dates nothing in a closed month (rule 73 of docs/stages/03/design.md), so costs that came after the closing would contradict its figures.
const env: Seed['env'] = ['dev'];

export const closedMonth: Seed[] = [
  defineSeed(PurchaseOrder, { env, externalId: 'id', records: counted(saved.erp_purchase_order) }),
  defineSeed(PurchaseOrderLine, { env, externalId: 'id', records: counted(saved.erp_purchase_order_line) }),
  defineSeed(PurchaseReceipt, { env, externalId: 'id', records: counted(saved.erp_purchase_receipt) }),
  defineSeed(PurchaseReceiptLine, { env, externalId: 'id', records: counted(saved.erp_purchase_receipt_line) }),
  defineSeed(StockLedger, { env, externalId: 'id', records: counted(saved.erp_stock_ledger) }),
  defineSeed(PurchaseBill, { env, externalId: 'id', records: counted(saved.erp_purchase_bill) }),
  defineSeed(PurchaseBillLine, { env, externalId: 'id', records: counted(saved.erp_purchase_bill_line) }),
  defineSeed(Payable, { env, externalId: 'id', records: counted(saved.erp_payable) }),
  defineSeed(PayableEntry, { env, externalId: 'id', records: counted(saved.erp_payable_entry) }),
  defineSeed(CostEntry, { env, externalId: 'id', records: counted(saved.erp_cost_entry) }),
  defineSeed(CostEntryLine, { env, externalId: 'id', records: counted(saved.erp_cost_entry_line) }),
  defineSeed(PurchaseOrderCost, { env, externalId: 'id', records: counted(saved.erp_purchase_order_cost) }),
  // Its source is no lookup, so the loader does not see by itself that the documents come first.
  defineSeed(ValueLedger, { env, externalId: 'id', dependsOn: ['erp_purchase_order', 'erp_purchase_receipt', 'erp_stock_movement', 'erp_cost_entry', 'erp_material_issue', 'erp_production_report'], records: counted(saved.erp_value_ledger) }),
  defineSeed(ItemCost, { env, externalId: 'id', records: counted(saved.erp_item_cost) }),
  defineSeed(WorkOrderCost, { env, externalId: 'id', records: counted(saved.erp_work_order_cost) }),
  defineSeed(OutsideCost, { env, externalId: 'id', records: counted(saved.erp_outside_cost) }),
  defineSeed(ItemMadeFrom, { env, externalId: 'id', records: counted(saved.erp_item_made_from) }),
  defineSeed(ProductionLoss, { env, externalId: 'id', records: counted(saved.erp_production_loss) }),
  defineSeed(GoodsWithoutCost, { env, externalId: 'id', records: counted(saved.erp_goods_without_cost) }),
  defineSeed(SalesMargin, { env, externalId: 'id', records: counted(saved.erp_sales_margin) }),
  defineSeed(StockClosing, { env, externalId: 'id', records: counted(saved.erp_stock_closing) }),
  defineSeed(AccountsClosing, { env, externalId: 'id', records: counted(saved.erp_accounts_closing) }),
  defineSeed(AccountingExport, { env, externalId: 'id', records: counted(saved.erp_accounting_export) }),
  defineSeed(ExportFile, { env, externalId: 'id', records: counted(saved.erp_export_file) }),
  defineSeed(ExportRow, { env, externalId: 'id', records: counted(saved.erp_export_row) }),
  defineSeed(ExportInvoiceRow, { env, externalId: 'id', records: counted(saved.erp_export_invoice_row) }),
  defineSeed(ExportMatch, { env, externalId: 'id', records: counted(saved.erp_export_match) }),
];

const exported = new Set<unknown>(saved.exported);
/** The bills and payments that are in the export say so themselves. A record is loaded once, so this is no list of its own that comes after them. */
export const withExport = (seeds: Seed[]): Seed[] =>
  seeds.map((seed) => (seed.records.some(({ id }) => exported.has(id)) ? { ...seed, records: seed.records.map((row) => (exported.has(row.id) ? { ...row, accounting_export: saved.erp_accounting_export[0]!.id } : row)) } : seed));
