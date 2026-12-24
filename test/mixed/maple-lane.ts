/**
 * Two months at Maple Lane Furniture, day by day. demo.test.ts lets the demo staff do all of it in the app, and what that writes is the
 * posted stock of the demo company (src/data/posted-stock.json).
 *
 * `ago` is how many days before today it happened, `at` the time of day. Nothing happens yesterday or today: that is where the drafts of
 * src/data/movements.ts go on. Items, warehouses, partners, batches and units are those of src/data.
 */
type Staff = 'clerk' | 'manager';
/** Item, quantity, and what else the line has. */
type Line = [item: string, quantity: number, others?: { unit?: string; batch?: string; cost?: number }];
interface When {
  ago: number;
  at: string;
  /** The clerk unless someone else is named. */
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
export type Event =
  | Moved
  /** The movement is reversed, copied, and the copy posted with another quantity on one line. */
  | (When & { corrects: string; item: string; quantity: number })
  /** Load Stock, then each quantity a minute after the other, and `meanwhile` before the count is posted. */
  | (When & { counts: string; group: string; note: string; found: Record<string, number>; meanwhile: Omit<Moved, keyof When> })
  | (When & { stopsMaking: string });

const [BOX, CARTON, ROLL, BAG, DRUM, GALLON, PALLET, BUNDLE, CASE, BOTTLE] = ['XBX', 'XCT', 'XRO', 'XBG', 'XDR', 'GLL', 'XPX', 'XBE', 'XCS', 'XBO'];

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

export const STORY: Event[] = [
  {
    ago: 60, at: '09:00', by: 'manager', type: 'receipt', reason: 'opening_stock', to: 'WORKSHOP', note: 'Counted by hand on the day we left the spreadsheet.',
    lines: [
      ['BRD-OAK-18', 52, { cost: 86 }], ['BRD-BIR-12', 44, { cost: 37.9 }], ['BRD-MDF-18', 18, { cost: 41.5 }], ['EDG-OAK-22', 212.5, { cost: 0.82 }],
      ['SCR-4X40', 5200, { cost: 0.024 }], ['SCR-6X60', 1400, { cost: 0.061 }], ['DOW-8X40', 2600, { cost: 0.022 }], ['HNG-35', 140, { cost: 1.35 }],
      ['RUN-450', 22, { cost: 7.8 }], ['HDL-128', 60, { cost: 4.1 }], ['LEG-710', 96, { cost: 11.75 }], ['OIL-NAT', 31.5, { batch: 'HN-4471', cost: 27.4 }],
      ['OIL-WHT', 17.25, { batch: 'HW-3310', cost: 29.1 }], ['GLU-WOOD', 21.4, { batch: 'WG-208', cost: 6.3 }], ['GLU-CONT', 5.2, { batch: 'CA-77', cost: 18.9 }],
      ['PCK-DESK', 40, { cost: 5.4 }], ['PCK-FILM', 8, { cost: 9.25 }], ['DSK-120', 4], ['DSK-160', 2], ['TBL-180', 1], ['CHR-OAK', 10], ['CHR-UPH', 6],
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
    ['GLU-WOOD', 2.75, { batch: 'WG-208' }], ['PCK-DESK', 6], ['PCK-FILM', 1],
  ]),
  bought(55, 'S-1008', 'OQ-3317', [['LEG-710', 10, { unit: CARTON, cost: 47 }]], { note: 'The last delivery: Old Quarry closes its metal shop.' }),
  finished(54, [['DSK-120', 4], ['TBL-180', 2], ['CHR-OAK', 12], ['CAB-2D', 2]]),
  toShop(53, [['CHR-OAK', 6], ['DSK-120', 1], ['CHR-UPH', 2], ['CHR-FLD', 8]]),
  sold(52, 'C-2002', 'PO-7741', [['DSK-120', 4], ['CHR-OAK', 8]]),
  soldInShop(51, [['CHR-OAK', 4], ['CHR-FLD', 4], ['CHR-UPH', 1]]),
  used(50, [
    ['BRD-OAK-18', 9], ['BRD-BIR-12', 8], ['BRD-MDF-18', 3], ['EDG-OAK-22', 36], ['SCR-4X40', 650], ['SCR-6X60', 160], ['DOW-8X40', 280], ['RUN-450', 3],
    ['HDL-128', 6], ['LEG-710', 12], ['OIL-NAT', 3.6, { batch: 'HN-4471' }], ['OIL-WHT', 1.5, { batch: 'HW-3310' }], ['GLU-WOOD', 2.4, { batch: 'WG-208' }],
    ['GLU-CONT', 1, { unit: BOTTLE, batch: 'CA-77' }], ['PCK-DESK', 4],
  ]),
  bought(48, 'S-1003', 'DN-47102', [['SCR-4X40', 1, { unit: CARTON, cost: 57.6 }], ['SCR-6X60', 10, { unit: BOX, cost: 6.2 }]]),
  finished(47, [['DSK-160', 3], ['CHR-UPH', 8], ['SHF-5', 4]]),
  { ...sold(47, 'C-2010', 'PE-0918', [['TBL-180', 1]]), at: '16:40' },
  toShop(46, [['DSK-160', 1], ['SHF-5', 2], ['CHR-UPH', 2]]),
  sold(45, 'C-2003', 'ML-2251', [['SHF-5', 4], ['CHR-UPH', 4]]),
  bought(44, 'S-1001', 'NW-20615', [
    ['BRD-OAK-18', 1, { unit: PALLET, cost: 3440 }], ['BRD-MDF-18', 20, { cost: 42 }], ['EDG-OAK-22', 4, { unit: ROLL, cost: 41.5 }],
  ]),
  soldInShop(44, [['DSK-120', 1], ['CHR-OAK', 4], ['CHR-FLD', 2], ['SHF-5', 1]]),
  used(42, [
    ['BRD-OAK-18', 11], ['BRD-BIR-12', 5], ['BRD-MDF-18', 5], ['EDG-OAK-22', 42.25], ['SCR-4X40', 900], ['SCR-6X60', 240], ['DOW-8X40', 360], ['RUN-450', 2],
    ['HDL-128', 5], ['LEG-710', 20], ['OIL-NAT', 4.5, { batch: 'HN-4471' }], ['OIL-WHT', 1.1, { batch: 'HW-3310' }], ['GLU-WOOD', 3.1, { batch: 'WG-208' }],
    ['PCK-DESK', 6], ['PCK-FILM', 1],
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
  sold(39, 'C-2007', 'QW-55810', [['CHR-OAK', 10], ['TBL-180', 2]]),
  bought(38, 'S-1007', 'GF-1206', [['PCK-DESK', 3, { unit: BUNDLE, cost: 52 }], ['PCK-FILM', 1, { unit: CASE, cost: 54 }]]),
  { // Received by the clerk, who does not see costs.
    ...bought(37, 'S-1006', 'OA-88190', [['GLU-WOOD', 1, { unit: DRUM, batch: 'WG-215' }], ['GLU-CONT', 4, { unit: BOTTLE, batch: 'CA-81' }]]), by: 'clerk',
  },
  soldInShop(37, [['CHR-FLD', 3], ['CAB-2D', 1], ['CHR-OAK', 3]]),
  used(36, [
    ['BRD-OAK-18', 10], ['BRD-BIR-12', 12], ['BRD-MDF-18', 4], ['EDG-OAK-22', 40], ['SCR-4X40', 1100], ['SCR-6X60', 180], ['DOW-8X40', 420], ['HNG-35', 12],
    ['RUN-450', 3], ['HDL-128', 9], ['OIL-NAT', 5.25, { batch: 'HN-4471' }], ['OIL-WHT', 2.4, { batch: 'HW-3310' }], ['GLU-WOOD', 3.6, { batch: 'WG-208' }],
    ['PCK-DESK', 8],
  ]),
  {
    ago: 35, at: '10:50', type: 'receipt', reason: 'returned_by_customer', to: 'WORKSHOP', customer: 'C-2007', theirNumber: 'QW-55810',
    note: 'One chair came back with a split leg.', lines: [['CHR-OAK', 1]],
  },
  { ago: 34, at: '09:30', by: 'manager', type: 'issue', reason: 'scrap', from: 'WORKSHOP', note: 'The chair with the split leg.', lines: [['CHR-OAK', 1]] },
  bought(34, 'S-1002', 'LP-6620', [['BRD-BIR-12', 1, { unit: PALLET, cost: 2280 }]]),
  finished(33, [['CHR-OAK', 20], ['SHF-5', 6], ['CAB-2D', 3]]),
  toShop(32, [['CHR-OAK', 12], ['SHF-5', 1], ['CAB-2D', 2], ['DSK-120', 2]]),
  sold(31, 'C-2006', 'LH-0442', [['DSK-120', 4], ['CHR-UPH', 6], ['CHR-OAK', 6]]),
  soldInShop(30, [['CHR-OAK', 4], ['SHF-5', 1], ['DSK-160', 1], ['CHR-FLD', 2]]),
  used(29, [
    ['BRD-OAK-18', 12], ['BRD-BIR-12', 6], ['BRD-MDF-18', 3], ['EDG-OAK-22', 47.5], ['SCR-4X40', 750], ['SCR-6X60', 220], ['DOW-8X40', 300], ['RUN-450', 2],
    ['HDL-128', 5], ['LEG-710', 20], ['OIL-NAT', 4.1, { batch: 'HN-4471' }], ['OIL-WHT', 1.2, { batch: 'HW-3310' }], ['GLU-WOOD', 2.5, { batch: 'WG-208' }],
    ['GLU-CONT', 0.98, { batch: 'CA-77' }], ['PCK-DESK', 5], ['PCK-FILM', 1],
  ]),
  bought(28, 'S-1005', 'HH-70213', [['OIL-NAT', 2, { unit: DRUM, batch: 'HN-4502', cost: 552 }], ['OIL-WHT', 2, { unit: GALLON, batch: 'HW-3388', cost: 112.4 }]]),
  { ago: 28, at: '14:00', stopsMaking: 'CHR-FLD' },
  finished(27, [['DSK-120', 3], ['DSK-160', 2], ['CHR-UPH', 8]]),
  sold(26, 'C-2005', 'HD-310', [['CAB-2D', 3], ['DSK-160', 1]]),
  bought(25, 'S-1001', 'NW-20742', [['BRD-OAK-18', 1, { unit: PALLET, cost: 3480 }], ['EDG-OAK-22', 2, { unit: ROLL, cost: 42.5 }]]),
  sold(24, 'C-2008', 'AC-1190', [['DSK-160', 3], ['SHF-5', 1]]),
  soldInShop(23, [['DSK-120', 2], ['CHR-UPH', 2], ['CHR-OAK', 2]]),
  used(22, [
    ['BRD-OAK-18', 10], ['BRD-BIR-12', 7], ['BRD-MDF-18', 4], ['EDG-OAK-22', 38.75], ['SCR-4X40', 820], ['SCR-6X60', 2, { unit: BOX }], ['DOW-8X40', 340], ['HNG-35', 12],
    ['RUN-450', 3], ['HDL-128', 9], ['LEG-710', 16], ['OIL-NAT', 3.9, { batch: 'HN-4471' }], ['OIL-WHT', 1.3, { batch: 'HW-3310' }],
    ['GLU-WOOD', 2.9, { batch: 'WG-208' }], ['PCK-DESK', 6],
  ]),
  bought(21, 'S-1003', 'DN-47855', [['SCR-4X40', 1, { unit: CARTON, cost: 57.6 }], ['DOW-8X40', 2, { unit: BAG, cost: 11.5 }]]),
  {
    ago: 20, at: '09:00', counts: 'WORKSHOP', group: 'Hardware', note: 'The hardware shelves, before the month ends.',
    // 37 screws and one handle fewer than the system holds, and a handful of dowels more.
    found: { 'DOW-8X40': 1604, 'HDL-128': 114, 'HNG-35': 158, 'LEG-710': 44, 'RUN-450': 17, 'SCR-4X40': 4943, 'SCR-6X60': 1200 },
    meanwhile: { type: 'issue', reason: 'used_in_making', from: 'WORKSHOP', note: 'Taken while the shelves were counted.', lines: [['SCR-4X40', 60]] },
  },
  finished(19, [['TBL-180', 2], ['DSK-120', 2], ['CHR-OAK', 10], ['CAB-2D', 3], ['SHF-5', 4]]),
  sold(18, 'C-2009', 'RSD-2217', [['DSK-120', 4], ['SHF-5', 6], ['CHR-OAK', 8]]),
  toShop(17, [['DSK-120', 1], ['DSK-160', 1], ['CHR-UPH', 2], ['CHR-OAK', 4]]),
  soldInShop(16, [['CHR-OAK', 2], ['CHR-FLD', 2], ['SHF-5', 1], ['DSK-120', 1]]),
  used(15, [
    ['BRD-OAK-18', 9], ['BRD-BIR-12', 8], ['BRD-MDF-18', 4], ['EDG-OAK-22', 35], ['SCR-4X40', 700], ['SCR-6X60', 190], ['DOW-8X40', 310], ['RUN-450', 2],
    ['HDL-128', 4], ['LEG-710', 16], ['OIL-NAT', 3.75, { batch: 'HN-4471' }], ['OIL-WHT', 1.75, { batch: 'HW-3310' }], ['GLU-WOOD', 2.25, { batch: 'WG-208' }],
    ['GLU-CONT', 0.52, { batch: 'CA-77' }], ['PCK-DESK', 5], ['PCK-FILM', 1],
  ]),
  { ago: 14, at: '15:10', by: 'manager', type: 'receipt', reason: 'found', to: 'WORKSHOP', note: 'Two rolls stood behind the panels.', lines: [['PCK-FILM', 2]] },
  finished(12, [['DSK-120', 4], ['CHR-UPH', 6]]),
  sold(11, 'C-2001', 'BB-0087', [['TBL-180', 2], ['CHR-UPH', 4]]),
  {
    ago: 10, at: '14:30', type: 'issue', reason: 'sample', from: 'WORKSHOP', customer: 'C-2001', note: 'To try the oil on their own table.',
    lines: [['OIL-NAT', 0.25, { batch: 'HN-4471' }]],
  },
  soldInShop(9, [['CHR-OAK', 1], ['CHR-UPH', 2], ['DSK-160', 1], ['CAB-2D', 1]]),
  used(8, [
    ['BRD-OAK-18', 8], ['BRD-BIR-12', 5], ['BRD-MDF-18', 3], ['EDG-OAK-22', 32.5], ['SCR-4X40', 3, { unit: BOX }], ['SCR-6X60', 150], ['DOW-8X40', 260], ['RUN-450', 2],
    ['HDL-128', 3], ['LEG-710', 12], ['OIL-NAT', 3.2], ['OIL-WHT', 1.15, { batch: 'HW-3310' }], ['GLU-WOOD', 1.4, { batch: 'WG-208' }],
    ['GLU-WOOD', 1, { batch: 'WG-215' }], ['PCK-DESK', 4],
  ], { fillIn: true }),
  finished(6, [['DSK-160', 1], ['TBL-180', 2], ['CHR-OAK', 12]]),
  sold(5, 'C-2002', 'PO-7803', [['DSK-120', 2], ['DSK-160', 1], ['CHR-OAK', 6], ['CAB-2D', 3]]),
  sold(4, 'C-2007', 'QW-56102', [['TBL-180', 1], ['CHR-UPH', 2]]),
  toShop(3, [['DSK-120', 2], ['CHR-OAK', 6], ['SHF-5', 2], ['CAB-2D', 1], ['CHR-UPH', 2]]),
  soldInShop(2, [['CHR-OAK', 1], ['SHF-5', 1], ['DSK-120', 1], ['CHR-FLD', 1], ['CHR-UPH', 1]]),
];
