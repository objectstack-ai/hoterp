import { defineSeed, type Seed } from '@objectstack/spec/data';
import { InspectionCheck } from '../../objects/inspection-check.object.js';
import { Inspection } from '../../objects/inspection.object.js';
import { Item } from '../../objects/item.object.js';
import { SupplierItem } from '../../objects/supplier-item.object.js';
import { RATE } from '../money/master-data.js';
import { counted } from '../posted-stock.js';
import { DESKS, FITTINGS } from './plans.js';
import saved from './saved.json' with { type: 'json' };

// What Maple Lane Furniture has inspected since it makes a desk of walnut: docs/stages/06-quality/design.md, *Demo data*. The walnut panels of one supplier are inspected and those of the other
// are trusted, as with oak (./plans.ts). Handles and glue get one look, every desk is looked at after assembly, and so is what customers bring back.
//
// The items are written here. The rest is what the real actions wrote when test/quality/demo-saved.test.ts played the story of test/mixed/maple-lane-quality.ts.
// ⛔ saved.json is never edited by hand. The head of that test says how to save it anew.
const env: Seed['env'] = ['dev'];
const PIECE = 'H87';

/** They have no reorder level and no plan, so what runs low and what is planned stays as the earlier stages tell it. */
const items = defineSeed(Item, {
  env,
  externalId: 'code',
  records: [
    { code: 'BRD-WAL-18', name: 'Walnut Panel 18 mm', item_group: 'Boards', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1001', inspect_when_received: 'Panels, Surface and Thickness', description: '2440 × 1220 mm, both sides sanded.' },
    { code: 'HDL-160', name: 'Black Handle 160 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1004', inspect_when_received: FITTINGS },
    { code: 'LEG-720', name: 'Walnut Leg 720 mm', item_group: 'Hardware', base_unit: PIECE, decimals: 0, preferred_supplier: 'S-1004' },
    { code: 'DSK-140', name: 'Walnut Desk 140 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, inspect_when_made: DESKS, inspect_when_returned: 'Returned Furniture', description: 'One panel makes one desk.' },
  ],
});
const supplierItems = defineSeed(SupplierItem, {
  env,
  externalId: ['item', 'supplier'],
  records: [
    { supplier: 'S-1001', item: 'BRD-WAL-18', supplier_code: 'NW-WAL-18-A', unit: PIECE, price: 128, currency: 'USD' },
    { supplier: 'S-1002', item: 'BRD-WAL-18', supplier_code: '18-WAL-2440', unit: PIECE, price: 134, currency: 'USD', received_without_inspection: true },
    { supplier: 'S-1004', item: 'HDL-160', supplier_code: 'AF-K160', unit: PIECE, price: 4.6, currency: 'USD' },
    { supplier: 'S-1004', item: 'LEG-720', supplier_code: 'AF-W720', unit: PIECE, price: 9.8, currency: 'USD' },
  ],
});
/** What the story starts with. */
export const inspectedMasterData: Seed[] = [items, supplierItems];

const inspections = counted(saved.erp_inspection);
/** Inspections in every state. One that a hold sent back comes after the hold: ./holds.ts. */
export const inspectionsOfTheCompany: Seed[] = [
  ...inspectedMasterData,
  defineSeed(Inspection, { env, externalId: 'id', records: inspections.filter((row) => !('hold' in row)) }),
];
export const inspectedAgain: Seed[] = [
  defineSeed(Inspection, { env, externalId: 'id', records: inspections.filter((row) => 'hold' in row) }),
  defineSeed(InspectionCheck, { env, externalId: 'id', records: counted(saved.erp_inspection_check) }),
];
