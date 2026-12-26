import { defineSeed, type Seed } from '@objectstack/spec/data';
import { BillOfMaterialsLine } from '../../objects/bill-of-materials-line.object.js';
import { BillOfMaterialsOperation } from '../../objects/bill-of-materials-operation.object.js';
import { BillOfMaterials } from '../../objects/bill-of-materials.object.js';
import { Item } from '../../objects/item.object.js';
import { WorkCenter } from '../../objects/work-center.object.js';
import { masterData } from '../master-data.js';
import { RATE } from '../money/master-data.js';
import { TOPS } from '../quality/plans.js';

// How Maple Lane Furniture makes its desks, its chairs and an oil of its own: four work centers, and a bill of materials for each of six products. The desk of 120 cm
// has a version that is no longer used, and the top of the big desk has a bill of its own. test/making/bills/demo.test.ts activates a copy of each and compares.
const env: Seed['env'] = ['dev'];

const PIECE = 'H87';
const LITRE = 'LTR';
/** The other units that these bills use, and what they hold. */
const BOX_OF_SCREWS = { code: 'XBX', holds: 200 };
const DRUM_OF_OIL = { code: 'XDR', holds: 20 };

const centers = defineSeed(WorkCenter, {
  env,
  externalId: 'code',
  records: [
    { code: 'SAW', name: 'Panel Saw', hourly_rate: 48 },
    { code: 'FINISH', name: 'Finishing Room', hourly_rate: 40, note: 'Oil dries overnight.' },
    { code: 'BENCH', name: 'Assembly Bench', hourly_rate: 36 },
    { code: 'PACK', name: 'Packing Table', hourly_rate: 28 },
  ],
});

/** What is made and was never bought or sold before. The oil and the big desk are followed by their batches. */
const items = defineSeed(Item, {
  env,
  externalId: 'code',
  records: [
    { code: 'TOP-180', name: 'Oak Desk Top 180 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, description: 'Made in the workshop, for the desk of 180 cm.', planned_by: 'need', get_it_by: 'making', days_to_get_it: 2 },
    { code: 'DSK-180', name: 'Oak Desk 180 cm', item_group: 'Desks and Tables', base_unit: PIECE, decimals: 0, tax_rate: RATE.sales, batch_tracked: true, barcode: '2000000000138', description: 'Every series has a batch number.', planned_by: 'need', get_it_by: 'making', days_to_get_it: 5 },
    { code: 'OIL-MPL', name: 'Maple Lane Furniture Oil', item_group: 'Oil and Glue', base_unit: LITRE, decimals: 3, batch_tracked: true, shelf_life_days: 365, description: 'Mixed in the workshop, for care at home.' },
  ],
});

interface Recipe {
  item: string;
  version?: number;
  status?: 'active' | 'retired';
  makes: number;
  may_exceed_percent?: number;
  note?: string;
  operations: [operation_number: number, name: string, work_center: string, setup_minutes: number, minutes: number, more?: { reported?: boolean; instructions?: string; plan?: string }][];
  /** By hand for what has batches. The operation by its number. */
  materials: [item: string, quantity: number, more?: { unit?: { code: string; holds: number }; waste_percent?: number; by_hand?: true; operation?: number }][];
}

const RECIPES: Recipe[] = [
  {
    item: 'DSK-120', version: 1, status: 'retired', makes: 1, note: 'One desk from one panel, with a lot of waste.',
    operations: [[10, 'Cut and edge', 'SAW', 20, 18], [20, 'Oil', 'FINISH', 10, 12], [30, 'Assemble and pack', 'BENCH', 5, 25, { reported: true }]],
    materials: [
      ['BRD-OAK-18', 1], ['EDG-OAK-22', 3.4, { waste_percent: 5 }], ['LEG-710', 4], ['SCR-6X60', 16, { waste_percent: 5 }], ['OIL-NAT', 0.15, { by_hand: true }], ['PCK-DESK', 1],
    ],
  },
  {
    item: 'DSK-120', version: 2, makes: 4, may_exceed_percent: 5, note: 'Four desks from three panels.',
    operations: [
      [10, 'Cut and edge', 'SAW', 20, 60, { reported: true, instructions: 'Grain along the length. Edge the front first.' }],
      [20, 'Oil', 'FINISH', 10, 40, { instructions: 'Two thin coats. Let it dry overnight.' }],
      [30, 'Assemble and pack', 'BENCH', 5, 90, { reported: true }],
    ],
    materials: [
      ['BRD-OAK-18', 3, { operation: 10 }], ['EDG-OAK-22', 13.6, { waste_percent: 5, operation: 10 }], ['LEG-710', 16, { operation: 30 }],
      ['SCR-6X60', 64, { waste_percent: 5, operation: 30 }], ['OIL-NAT', 0.6, { by_hand: true }], ['PCK-DESK', 4, { operation: 30 }],
    ],
  },
  {
    item: 'TOP-180', makes: 2,
    operations: [[10, 'Cut and edge', 'SAW', 15, 30, { reported: true, plan: TOPS }], [20, 'Glue', 'BENCH', 5, 20], [30, 'Sand and oil', 'FINISH', 10, 45, { reported: true }]],
    materials: [['BRD-OAK-18', 2], ['EDG-OAK-22', 10.8, { waste_percent: 5 }], ['GLU-WOOD', 0.2, { by_hand: true }], ['OIL-NAT', 0.5, { by_hand: true }]],
  },
  {
    item: 'DSK-180', makes: 1, note: 'The top has a bill of materials of its own.',
    operations: [
      [10, 'Assemble', 'BENCH', 5, 35, { reported: true, instructions: 'Glue and screw the frame, then set the top.' }],
      [20, 'Check and pack', 'PACK', 0, 10, { reported: true, instructions: 'Write the batch number on the carton.' }],
    ],
    materials: [
      ['TOP-180', 1], ['LEG-710', 4], ['RUN-450', 1], ['HDL-128', 1], ['SCR-6X60', 20, { waste_percent: 5 }], ['GLU-WOOD', 0.05, { by_hand: true }], ['PCK-DESK', 1, { operation: 20 }],
    ],
  },
  {
    item: 'CHR-OAK', makes: 10,
    operations: [[10, 'Cut', 'SAW', 25, 80], [20, 'Glue and screw', 'BENCH', 10, 150, { reported: true }], [30, 'Oil and wrap', 'FINISH', 10, 70, { reported: true }]],
    materials: [
      ['BRD-OAK-18', 4], ['DOW-8X40', 80, { waste_percent: 2.5 }], ['SCR-4X40', 0.4, { unit: BOX_OF_SCREWS, waste_percent: 5 }], ['GLU-WOOD', 0.6, { by_hand: true }],
      ['OIL-NAT', 0.8, { by_hand: true, operation: 30 }], ['PCK-FILM', 1, { operation: 30 }],
    ],
  },
  {
    item: 'CHR-UPH', makes: 10,
    operations: [[10, 'Cut', 'SAW', 25, 70], [20, 'Glue and screw', 'BENCH', 10, 140, { reported: true }], [30, 'Oil, upholster and wrap', 'FINISH', 10, 180, { reported: true }]],
    materials: [
      ['BRD-OAK-18', 3], ['BRD-BIR-12', 1], ['DOW-8X40', 60, { waste_percent: 2.5 }], ['GLU-CONT', 0.65, { by_hand: true, operation: 30 }], ['OIL-WHT', 0.8, { by_hand: true, operation: 30 }],
      ['PCK-FILM', 1, { operation: 30 }],
    ],
  },
  {
    item: 'OIL-MPL', makes: 21, note: 'One drum and a little white.',
    operations: [[10, 'Mix and fill', 'FINISH', 15, 45, { reported: true, instructions: 'Stir for ten minutes. Fill the same day.' }]],
    materials: [['OIL-NAT', 1, { unit: DRUM_OF_OIL, by_hand: true }], ['OIL-WHT', 1, { by_hand: true }]],
  },
];

// The ids are written here, because a line names its bill and its operation, and neither has a code.
const billId = ({ item, version = 1 }: Recipe) => `demo-bill-${item}-${version}`.toLowerCase();
const operationId = (recipe: Recipe, number: number) => `${billId(recipe)}-op-${number}`;
const baseUnits = new Map([...masterData, items].filter(({ object }) => object === 'erp_item').flatMap(({ records }) => records.map(({ code, base_unit }) => [code, base_unit] as const)));
const unitOf = (item: string) => baseUnits.get(item);
/** What Activate counted, in the five decimals of a quantity. */
const times = (quantity: number, holds: number) => Math.round(quantity * holds * 1e5) / 1e5;

const bills = defineSeed(BillOfMaterials, {
  env,
  externalId: 'id',
  records: RECIPES.map((recipe) => {
    const { item, version = 1, status = 'active', makes, may_exceed_percent = 0, note, materials } = recipe;
    return { id: billId(recipe), item, item_code: item, version, status, makes, may_exceed_percent, note, base_unit: unitOf(item), last_line_number: materials.length };
  }),
});
const operations = defineSeed(BillOfMaterialsOperation, {
  env,
  externalId: 'id',
  records: RECIPES.flatMap((recipe) => recipe.operations.map(([operation_number, name, work_center, setup_minutes, minutes, { reported = false, instructions, plan } = {}]) => ({
    id: operationId(recipe, operation_number), bill: billId(recipe), operation_number, name, work_center, setup_minutes, minutes, reported, instructions, plan,
  }))),
});
const lines = defineSeed(BillOfMaterialsLine, {
  env,
  externalId: 'id',
  records: RECIPES.flatMap((recipe) => recipe.materials.map(([item, quantity, { unit, waste_percent = 0, by_hand, operation } = {}], index) => ({
    id: `${billId(recipe)}-line-${index + 1}`, bill: billId(recipe), line_number: index + 1, item, quantity, unit: unit?.code ?? unitOf(item), base_unit: unitOf(item),
    base_units_per_unit: unit?.holds ?? 1, base_quantity: times(quantity, unit?.holds ?? 1), waste_percent, how_taken: by_hand ? 'by_hand' : 'when_reported',
    ...(operation ? { operation: operationId(recipe, operation) } : {}),
  }))),
});

/** Work centers, and bills of materials that are activated already. */
export const billsOfMaterials: Seed[] = [centers, items, bills, operations, lines];
