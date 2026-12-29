import { MAKING, type MakingEvent } from './maple-lane-making';
import { MONEY } from './maple-lane-money';
import { TRADE, type OrderEvent } from './maple-lane-orders';

/**
 * Two months at Maple Lane Furniture, day by day. demo.test.ts lets the demo staff do all of it in the app, and what that writes is the
 * posted stock of the demo company (src/data/posted-stock.json).
 *
 * `ago` is how many days before today it happened, `at` the time of day. Nothing happens yesterday or today: that is where the drafts of
 * src/data/movements.ts go on. Items, warehouses, partners, batches and units are those of src/data.
 *
 * What is bought and sold on an order is in maple-lane-orders.ts, and what is made on a work order in maple-lane-making.ts. Here are the movements: what else
 * is made and used, what the shop sells, and what came without an order.
 */
type Staff = 'clerk' | 'manager' | 'sales' | 'purchasing';
/** Item, quantity, and what else the line has. */
type Line = [item: string, quantity: number, others?: { unit?: string; batch?: string; cost?: number }];
export interface When {
  ago: number;
  at: string;
  /** The clerk unless someone else is named. An order is written by Sales or Purchasing. */
  by?: Staff;
}
export interface Moved extends When {
  type: 'receipt' | 'issue' | 'transfer';
  reason?: string;
  from?: string;
  to?: string;
  supplier?: string;
  customer?: string;
  theirNumber?: string;
  note?: string;
  /** The day it is dated, when it was entered later than it happened. */
  datedAgo?: number;
  /** Fill in Batches is pressed before Post. */
  fillIn?: boolean;
  /** For what comes later in the story and names it. */
  name?: string;
  lines: Line[];
}
/** One item is converted into another: `name` is the number that it gets. */
export interface Converted {
  name: string;
  warehouse: string;
  compareIn?: string;
  note: string;
  out: Line;
  into: Line;
}
export type Event =
  | Moved
  /** The movement is reversed, copied, and the copy posted with another quantity on one line. */
  | (When & { corrects: string; item: string; quantity: number })
  /** Load Stock, then each quantity a minute after the other, and `meanwhile` before the count is posted. */
  | (When & { counts: string; group: string; note: string; found: Record<string, number>; differs: Record<string, number>; meanwhile: Omit<Moved, keyof When> })
  | (When & { stopsMaking: string })
  | (When & { converts: Converted })
  | OrderEvent
  | MakingEvent;

const [BOX, CARTON, BOTTLE, CASE, KILOGRAM] = ['XBX', 'XCT', 'XBO', 'XCS', 'KGM'];

/** Material for the week's work leaves the main warehouse in the morning. */
const used = (ago: number, lines: Line[], others: Partial<Moved> = {}): Moved => (
  { ago, at: '08:10', type: 'issue', reason: 'used_in_making', from: 'WORKSHOP', note: "Material for this week's work.", lines, ...others });
const finished = (ago: number, lines: Line[]): Moved => (
  { ago, at: '16:20', type: 'receipt', reason: 'made', to: 'WORKSHOP', note: 'Finished in the workshop this week.', lines });
const soldInShop = (ago: number, lines: Line[]): Moved => (
  { ago, at: '17:05', type: 'issue', reason: 'sale', from: 'STORE', note: 'Sold in the shop this week.', lines });
const sold = (ago: number, customer: string, theirNumber: string, lines: Line[]): Moved => (
  { ago, at: '11:30', type: 'issue', reason: 'sale', from: 'WORKSHOP', customer, theirNumber, lines });
const toShop = (ago: number, lines: Line[]): Moved => ({ ago, at: '09:45', type: 'transfer', from: 'WORKSHOP', to: 'STORE', lines });
const bought = (ago: number, supplier: string, theirNumber: string, lines: Line[], others: Partial<Moved> = {}): Moved => (
  { ago, at: '10:15', by: 'manager', type: 'receipt', reason: 'purchase', to: 'WORKSHOP', supplier, theirNumber, lines, ...others });

const STOCK: Event[] = [
  {
    ago: 60, at: '09:00', by: 'manager', type: 'receipt', reason: 'opening_stock', to: 'WORKSHOP', note: 'Counted by hand on the day we left the spreadsheet.',
    lines: [
      ['BRD-OAK-18', 52, { cost: 86 }], ['BRD-BIR-12', 44, { cost: 37.9 }], ['BRD-MDF-18', 18, { cost: 41.5 }], ['EDG-OAK-22', 212.5, { cost: 0.82 }],
      ['SCR-4X40', 5200, { cost: 0.024 }], ['SCR-6X60', 1400, { cost: 0.061 }], ['DOW-8X40', 2600, { cost: 0.022 }], ['HNG-35', 140, { cost: 1.35 }],
      ['RUN-450', 22, { cost: 7.8 }], ['HDL-128', 60, { cost: 4.1 }], ['LEG-710', 96, { cost: 11.75 }], ['OIL-NAT', 31.5, { batch: 'HN-4471', cost: 27.4 }],
      ['OIL-WHT', 17.25, { batch: 'HW-3310', cost: 29.1 }], ['GLU-WOOD', 21.4, { batch: 'WG-208', cost: 6.3 }], ['GLU-CONT', 5.2, { batch: 'CA-77', cost: 18.9 }],
      ['PCK-DESK', 40, { cost: 5.4 }], ['PCK-FILM', 5, { cost: 9.25 }], ['DSK-120', 4], ['DSK-160', 2], ['TBL-180', 1], ['CHR-OAK', 10], ['CHR-UPH', 6],
      ['CHR-FLD', 8], ['SHF-5', 3], ['CAB-2D', 2],
    ],
  },
  {
    ago: 60, at: '15:30', by: 'manager', type: 'receipt', reason: 'opening_stock', to: 'STORE', note: 'Counted by hand on the day we left the spreadsheet.',
    lines: [['DSK-120', 2], ['DSK-160', 1], ['CHR-OAK', 8], ['CHR-UPH', 4], ['CHR-FLD', 9], ['SHF-5', 2], ['CAB-2D', 1]],
  },
  used(57, [
    ['BRD-OAK-18', 12], ['BRD-BIR-12', 6], ['BRD-MDF-18', 4], ['EDG-OAK-22', 48.5], ['SCR-4X40', 4, { unit: BOX }], ['SCR-6X60', 2, { unit: BOX }], ['DOW-8X40', 320],
    ['HNG-35', 8], ['RUN-450', 2], ['HDL-128', 6], ['LEG-710', 24], ['OIL-NAT', 4.2, { batch: 'HN-4471' }], ['OIL-WHT', 1.25, { batch: 'HW-3310' }],
    ['GLU-WOOD', 2.75, { batch: 'WG-208' }], ['PCK-DESK', 6], ['PCK-FILM', 2],
  ]),
  bought(55, 'S-1008', 'OQ-3317', [['LEG-710', 14, { unit: CARTON, cost: 47 }]], { note: 'The last delivery: Old Quarry closes its metal shop.' }),
  finished(54, [['DSK-120', 4], ['TBL-180', 2], ['CHR-OAK', 12], ['CAB-2D', 2]]),
  toShop(53, [['CHR-OAK', 6], ['DSK-120', 1], ['CHR-UPH', 2], ['CHR-FLD', 8]]),
  soldInShop(51, [['CHR-OAK', 4], ['CHR-FLD', 4], ['CHR-UPH', 1]]),
  used(50, [
    ['BRD-OAK-18', 9], ['BRD-BIR-12', 8], ['BRD-MDF-18', 3], ['EDG-OAK-22', 36], ['SCR-4X40', 650], ['SCR-6X60', 160], ['DOW-8X40', 280], ['RUN-450', 3],
    ['HDL-128', 6], ['LEG-710', 12], ['OIL-NAT', 3.6, { batch: 'HN-4471' }], ['OIL-WHT', 1.5, { batch: 'HW-3310' }], ['GLU-WOOD', 2.4, { batch: 'WG-208' }],
    ['GLU-CONT', 1, { unit: BOTTLE, batch: 'CA-77' }], ['PCK-DESK', 4],
  ]),
  finished(47, [['DSK-160', 3], ['CHR-UPH', 8], ['SHF-5', 4]]),
  { ...sold(47, 'C-2010', 'PE-0918', [['TBL-180', 1]]), at: '16:40' },
  toShop(46, [['DSK-160', 1], ['SHF-5', 2], ['CHR-UPH', 2]]),
  soldInShop(44, [['DSK-120', 1], ['CHR-OAK', 4], ['CHR-FLD', 2], ['SHF-5', 1]]),
  used(42, [
    ['BRD-OAK-18', 11], ['BRD-BIR-12', 5], ['BRD-MDF-18', 5], ['EDG-OAK-22', 42.25], ['SCR-4X40', 900], ['SCR-6X60', 240], ['DOW-8X40', 360], ['RUN-450', 2],
    ['HDL-128', 5], ['LEG-710', 20], ['OIL-NAT', 4.5, { batch: 'HN-4471' }], ['OIL-WHT', 1.1, { batch: 'HW-3310' }], ['GLU-WOOD', 3.1, { batch: 'WG-208' }],
    ['PCK-DESK', 6], ['PCK-FILM', 2],
  ], { datedAgo: 43, note: "Material for this week's work, taken yesterday." }),
  bought(42, 'S-1004', 'AF-9034', [
    ['HNG-35', 1, { unit: BOX, cost: 64 }], ['RUN-450', 1, { unit: CARTON, cost: 76.5 }], ['HDL-128', 40, { unit: BOX, cost: 101.25 }],
  ], { name: 'handles' }),
  { ago: 42, at: '13:40', by: 'manager', corrects: 'handles', item: 'HDL-128', quantity: 4 },
  {
    ago: 41, at: '09:20', type: 'issue', reason: 'returned_to_supplier', from: 'WORKSHOP', supplier: 'S-1004', theirNumber: 'AF-9034',
    note: 'Five handles were scratched.', lines: [['HDL-128', 5]],
  },
  finished(40, [['DSK-120', 4], ['TBL-180', 1], ['CHR-OAK', 8]]),
  soldInShop(37, [['CHR-FLD', 3], ['CAB-2D', 1], ['CHR-OAK', 3]]),
  used(36, [
    ['BRD-OAK-18', 1], ['BRD-BIR-12', 12], ['BRD-MDF-18', 4], ['EDG-OAK-22', 40], ['SCR-4X40', 923], ['SCR-6X60', 180], ['DOW-8X40', 247], ['HNG-35', 12],
    ['RUN-450', 3], ['HDL-128', 9], ['OIL-NAT', 3.85, { batch: 'HN-4471' }], ['OIL-WHT', 2.4, { batch: 'HW-3310' }], ['GLU-WOOD', 2.9, { batch: 'WG-208' }],
    ['PCK-DESK', 8],
  ]),
  { ago: 34, at: '09:30', by: 'manager', type: 'issue', reason: 'scrap', from: 'RETURNS', note: 'The chair with the split leg.', lines: [['CHR-OAK', 1]] },
  finished(33, [['SHF-5', 6], ['CAB-2D', 3]]),
  {
    ago: 33, at: '17:10', converts: {
      name: 'CV-000001', warehouse: 'WORKSHOP', compareIn: KILOGRAM, note: 'Two bottles for the shop, to see whether they sell.',
      out: ['GLU-CONT', 1.1, { batch: 'CA-81' }], into: ['GLU-CONT-05', 2],
    },
  },
  toShop(32, [['CHR-OAK', 12], ['SHF-5', 1], ['CAB-2D', 2], ['DSK-120', 2]]),
  soldInShop(30, [['CHR-OAK', 4], ['SHF-5', 1], ['DSK-160', 1], ['CHR-FLD', 2]]),
  used(29, [
    ['BRD-OAK-18', 8], ['BRD-BIR-12', 6], ['BRD-MDF-18', 3], ['EDG-OAK-22', 24.82], ['SCR-4X40', 750], ['SCR-6X60', 220], ['DOW-8X40', 300], ['RUN-450', 1],
    ['HDL-128', 5], ['LEG-710', 20], ['OIL-NAT', 3.1, { batch: 'HN-4471' }], ['OIL-WHT', 0.2, { batch: 'HW-3310' }], ['GLU-WOOD', 2.1, { batch: 'WG-208' }],
    ['GLU-CONT', 0.98, { batch: 'CA-77' }], ['PCK-DESK', 5], ['PCK-FILM', 2],
  ]),
  { ago: 28, at: '14:00', stopsMaking: 'CHR-FLD' },
  finished(27, [['DSK-120', 3], ['DSK-160', 2], ['CHR-UPH', 8]]),
  sold(23, 'C-2004', 'PO-1121', [['OIL-MPL', 5, { batch: 'WO-000002' }]]),
  soldInShop(23, [['DSK-120', 2], ['CHR-UPH', 2], ['CHR-OAK', 2]]),
  used(22, [
    ['BRD-OAK-18', 6], ['BRD-BIR-12', 7], ['BRD-MDF-18', 4], ['EDG-OAK-22', 20.9], ['SCR-4X40', 820], ['SCR-6X60', 82], ['DOW-8X40', 340], ['HNG-35', 12],
    ['HDL-128', 5], ['LEG-710', 8], ['OIL-NAT', 2.7, { batch: 'HN-4471' }], ['OIL-WHT', 1.3, { batch: 'HW-3310' }], ['GLU-WOOD', 2.9, { batch: 'WG-208' }],
    ['PCK-FILM', 1],
  ]),
  {
    ago: 20, at: '09:00', counts: 'WORKSHOP', group: 'Hardware', note: 'The hardware shelves, before the month ends.',
    // 37 screws and one handle fewer than the system holds, and a handful of dowels more.
    found: { 'DOW-8X40': 1604, 'HDL-128': 114, 'HNG-35': 158, 'LEG-710': 44, 'RUN-450': 17, 'SCR-4X40': 4943, 'SCR-6X60': 1200 },
    differs: { 'DOW-8X40': 24, 'HDL-128': -1, 'SCR-4X40': -37 },
    meanwhile: { type: 'issue', reason: 'used_in_making', from: 'WORKSHOP', note: 'Taken while the shelves were counted.', lines: [['SCR-4X40', 60]] },
  },
  finished(19, [['TBL-180', 2], ['CHR-OAK', 10], ['CAB-2D', 3], ['SHF-5', 4]]),
  toShop(17, [['DSK-120', 1], ['DSK-160', 1], ['CHR-UPH', 2], ['CHR-OAK', 4]]),
  soldInShop(16, [['CHR-OAK', 2], ['CHR-FLD', 2], ['SHF-5', 1], ['DSK-120', 1]]),
  used(15, [
    ['BRD-OAK-18', 9], ['BRD-BIR-12', 8], ['BRD-MDF-18', 4], ['EDG-OAK-22', 35], ['SCR-4X40', 700], ['SCR-6X60', 190], ['DOW-8X40', 310], ['RUN-450', 2],
    ['HDL-128', 4], ['LEG-710', 16], ['OIL-NAT', 3.75, { batch: 'HN-4471' }], ['OIL-WHT', 1.75, { batch: 'HW-3310' }], ['GLU-WOOD', 2.25, { batch: 'WG-208' }],
    ['GLU-CONT', 0.52, { batch: 'CA-77' }], ['PCK-DESK', 5], ['PCK-FILM', 2],
  ]),
  { ago: 14, at: '15:10', by: 'manager', type: 'receipt', reason: 'found', to: 'WORKSHOP', note: 'Two rolls stood behind the panels.', lines: [['PCK-FILM', 2]] },
  finished(12, [['DSK-120', 4], ['CHR-UPH', 6]]),
  { ago: 11, at: '10:20', converts: { name: 'CV-000002', warehouse: 'STORE', note: 'A dent in one corner. It is sold at a lower price.', out: ['DSK-120', 1], into: ['DSK-120-2', 1] } },
  {
    ago: 10, at: '14:30', type: 'issue', reason: 'sample', from: 'WORKSHOP', customer: 'C-2001', note: 'To try the oil on their own table.',
    lines: [['OIL-NAT', 0.25, { batch: 'HN-4471' }]],
  },
  soldInShop(9, [['CHR-OAK', 1], ['CHR-UPH', 2], ['DSK-160', 1], ['CAB-2D', 1]]),
  used(8, [
    ['BRD-OAK-18', 2], ['BRD-BIR-12', 5], ['BRD-MDF-18', 3], ['EDG-OAK-22', 32.5], ['SCR-4X40', 490], ['SCR-6X60', 150], ['DOW-8X40', 152], ['RUN-450', 2],
    ['HDL-128', 3], ['LEG-710', 12], ['OIL-NAT', 2.2], ['OIL-WHT', 1.15, { batch: 'HW-3310' }], ['GLU-WOOD', 0.9, { batch: 'WG-208' }], ['PCK-DESK', 4],
    ['PCK-FILM', 1],
  ], { fillIn: true }),
  finished(6, [['DSK-160', 1], ['TBL-180', 2]]),
  bought(4, 'S-1007', 'GF-1288', [['PCK-FILM', 1, { unit: CASE, cost: 54 }]], { note: 'One case that another customer sent back. The rest comes in spring.' }),
  toShop(3, [['DSK-120', 2], ['CHR-OAK', 6], ['SHF-5', 2], ['CAB-2D', 1], ['CHR-UPH', 2]]),
  soldInShop(2, [['CHR-OAK', 1], ['SHF-5', 1], ['DSK-120', 1], ['CHR-FLD', 1], ['CHR-UPH', 1]]),
];

const minutes = ({ ago, at }: When) => Number(at.slice(0, 2)) * 60 + Number(at.slice(3)) - ago * 24 * 60;
export const STORY = [...STOCK, ...TRADE, ...MAKING, ...MONEY].sort((a, b) => minutes(a) - minutes(b));
