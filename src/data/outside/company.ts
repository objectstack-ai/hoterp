import { defineSeed, type Seed } from '@objectstack/spec/data';
import { BillOfMaterialsLine } from '../../objects/bill-of-materials-line.object.js';
import { BillOfMaterialsOperation } from '../../objects/bill-of-materials-operation.object.js';
import { BillOfMaterials } from '../../objects/bill-of-materials.object.js';
import { Item } from '../../objects/item.object.js';
import { ProductionReportCost } from '../../objects/production-report-cost.object.js';
import { ProductionReport } from '../../objects/production-report.object.js';
import { StockBalance } from '../../objects/stock-balance.object.js';
import { StockLedger } from '../../objects/stock-ledger.object.js';
import { StockMovementLine } from '../../objects/stock-movement-line.object.js';
import { StockMovement } from '../../objects/stock-movement.object.js';
import { SupplierItem } from '../../objects/supplier-item.object.js';
import { Supplier } from '../../objects/supplier.object.js';
import { WorkCenter } from '../../objects/work-center.object.js';
import { WorkOrderMaterial } from '../../objects/work-order-material.object.js';
import { WorkOrderOperation } from '../../objects/work-order-operation.object.js';
import { WorkOrder } from '../../objects/work-order.object.js';
import { TERMS } from '../money/master-data.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

// What suppliers do for the workshop of Maple Lane Furniture: docs/stages/05/design.md, *Demo data*. Steel frames are welded in the workshop, go to a powder coater and are assembled here
// when they are back. Of three lots one is away, one came back with a scratched piece, and one is ordered and not sent. A drawer is made outside altogether.
//
// The items, suppliers and work centers are written here. The rest is what the real actions wrote when test/outside/demo-saved.test.ts played the story of test/mixed/maple-lane-outside.ts.
// ⛔ saved.json is never edited by hand. The head of that test says how to save it anew.
const env: Seed['env'] = ['dev'];

const PIECE = 'H87';
const METRE = 'MTR';

const suppliers = defineSeed(Supplier, {
  env,
  externalId: 'code',
  records: [
    { code: 'S-1009', name: 'Stonebridge Powder Coating', contact_person: 'Lena Forsyth', phone: '+1 802 555 0109', email: 'jobs@stonebridge-coating.example', currency: 'USD', payment_terms: TERMS.month, tax_number: '00-4100109', billing_address: { street: '11 Kiln Road', city: 'Stonebridge', state: 'VT', postalCode: '05997', countryCode: 'US' } },
    { code: 'S-1010', name: 'Fairlight Joinery', contact_person: 'Amos Tully', phone: '+1 802 555 0110', email: 'office@fairlight-joinery.example', currency: 'USD', payment_terms: TERMS.month, tax_number: '00-4100110', billing_address: { street: '9 Dovetail Lane', city: 'Fernhill', state: 'MA', postalCode: '01999', countryCode: 'US' } },
  ],
});

const items = defineSeed(Item, {
  env,
  externalId: 'code',
  records: [
    { code: 'TUB-30', name: 'Steel Tube 30 × 30 mm', item_group: 'Hardware', base_unit: METRE, decimals: 2 },
    { code: 'FOT-M8', name: 'Adjustable Foot M8', item_group: 'Hardware', base_unit: PIECE, decimals: 0 },
    { code: 'KNB-32', name: 'Oak Knob 32 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0 },
    { code: 'FRM-120', name: 'Steel Frame 120 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, description: 'Welded here and coated by a supplier. For desks that somebody else brings the top for.' },
    { code: 'DRW-450', name: 'Oak Drawer 450 mm', item_group: 'Storage', base_unit: PIECE, decimals: 0, description: 'Made by a joinery, with its own wood.' },
    { code: 'SRV-PWD', name: 'Powder Coating', kind: 'service', base_unit: PIECE, decimals: 0, description: 'One frame, in black.' },
    { code: 'SRV-DRW', name: 'Making a Drawer', kind: 'service', base_unit: PIECE, decimals: 0, description: 'One drawer, wood included.' },
  ],
});

const supplierItems = defineSeed(SupplierItem, {
  env,
  externalId: ['item', 'supplier'],
  records: [
    { supplier: 'S-1009', item: 'SRV-PWD', supplier_code: 'PC-BLACK', unit: PIECE, price: 14.5, currency: 'USD' },
    { supplier: 'S-1010', item: 'SRV-DRW', unit: PIECE, price: 38, currency: 'USD' },
  ],
});

const centers = defineSeed(WorkCenter, {
  env,
  externalId: 'code',
  records: [
    { code: 'WELD', name: 'Welding Bay', hourly_rate: 44 },
    { code: 'COATER', name: 'Powder Coater', supplier: 'S-1009' },
    { code: 'JOINER', name: 'Joinery', supplier: 'S-1010' },
  ],
});

/** What the story starts with. */
export const outsideMasterData: Seed[] = [suppliers, items, supplierItems, centers];

/** Bills, work orders, the materials that came for them, and what the workshop reported itself. What was ordered, sent and received is in the files beside this one. */
export const outsideWorkOfTheCompany: Seed[] = [
  ...outsideMasterData,
  defineSeed(BillOfMaterials, { env, externalId: 'id', records: counted(saved.erp_bill_of_materials) }),
  defineSeed(BillOfMaterialsOperation, { env, externalId: 'id', records: counted(saved.erp_bill_of_materials_operation) }),
  defineSeed(BillOfMaterialsLine, { env, externalId: 'id', records: counted(saved.erp_bill_of_materials_line) }),
  defineSeed(StockMovement, { env, externalId: 'id', records: counted(saved.erp_stock_movement) }),
  defineSeed(StockMovementLine, { env, externalId: 'id', records: counted(saved.erp_stock_movement_line) }),
  defineSeed(WorkOrder, { env, externalId: 'id', records: counted(saved.erp_work_order) }),
  defineSeed(WorkOrderOperation, { env, externalId: 'id', records: counted(saved.erp_work_order_operation) }),
  defineSeed(WorkOrderMaterial, { env, externalId: 'id', records: counted(saved.erp_work_order_material) }),
  defineSeed(ProductionReport, { env, externalId: 'id', records: counted(saved.erp_production_report) }),
  defineSeed(ProductionReportCost, { env, externalId: 'id', records: counted(saved.erp_production_report_cost) }),
  defineSeed(StockLedger, { env, externalId: 'id', dependsOn: ['erp_stock_movement'], records: counted(saved.erp_stock_ledger) }),
  defineSeed(StockBalance, { env, externalId: 'id', records: counted(saved.erp_stock_balance) }),
];
