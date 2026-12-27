import type { When } from './maple-lane';

/**
 * What Maple Lane Furniture bought and sold on orders in the same two months: nine purchase orders and eleven sales orders, with the receipts and deliveries
 * for them. All of it is finished but the last order on either side, of which something is still to come. The orders that wait are in src/data/orders/.
 *
 * Prices are left to the price lists of src/data/orders/prices.ts, unless those have none for that unit or currency.
 */
type Kind = 'sales' | 'purchase';
type Values = Record<string, unknown>;
/** Item, quantity, and what else the line has. `due` is a day before today, below zero one that is to come. */
type OrderLine = [item: string, quantity: number, others?: { unit?: string; price?: number; discount?: number; due?: number; warehouse?: null }];
/** The number of the order line, the quantity, and what else the line has. */
type GoodsLine = [line: number, quantity: number, others?: { unit?: string; batch?: string }];

/** Saved and confirmed. `values` are the other fields of its form. */
export interface Ordered extends When { order: { name: string; kind: Kind; partner: string; values?: Values; lines: OrderLine[] } }
/** A receipt or a delivery for one order, saved and posted. */
export interface Goods extends When { goods: { name: string; kind: Kind; order: string; partner: string; values?: Values; lines: GoodsLine[] } }
/** Return is pressed on the document `of`, a delivery or a receipt, without a replacement: the line of it, and how much came back. */
export interface CameBack extends When { back: { name: string; of: string; warehouse: string; note: string; lines: [line: number, quantity: number][] } }
export interface Closed extends When { closes: string }
export type OrderEvent = Ordered | Goods | CameBack | Closed;

const [BOX, CARTON, ROLL, BAG, DRUM, GALLON, PALLET, BUNDLE, CASE, BOTTLE] = ['XBX', 'XCT', 'XRO', 'XBG', 'XDR', 'GLL', 'XPX', 'XBE', 'XCS', 'XBO'];

/** An order and what came or went for it: how many days before today, what else the document has, and which lines. A sales order has the name of theirs. */
const trade = (
  kind: Kind, ago: number, partner: string, { due, ...order }: Omit<Ordered['order'], 'name' | 'kind' | 'partner'> & { due: number },
  documents: [ago: number, values: Values, ...lines: GoodsLine[]][],
): OrderEvent[] => {
  const name = String(order.values?.customer_order_number ?? `${partner} ${ago}`);
  return [
    { ago, at: kind === 'sales' ? '13:30' : '14:40', order: { ...order, name, kind, partner, lines: order.lines.map(([item, quantity, others]) => [item, quantity, { due, ...others }]) } },
    ...documents.map(([on, values, ...lines], i): Goods => (
      { ago: on, at: kind === 'sales' ? '11:30' : '10:15', goods: { name: `goods ${i + 1} of ${name}`, kind, order: name, partner, values, lines } })),
  ];
};
const bought = (ago: number, supplier: string, order: Parameters<typeof trade>[3], ...receipts: Parameters<typeof trade>[4]) => trade('purchase', ago, supplier, order, receipts);
const sold = (ago: number, customer: string, order: Parameters<typeof trade>[3], ...deliveries: Parameters<typeof trade>[4]) => trade('sales', ago, customer, order, deliveries);
const theirs = (supplier_document_number: string) => ({ supplier_document_number });
/** A service is ordered for no warehouse. */
const SERVICE = { warehouse: null };

export const TRADE: OrderEvent[] = [
  ...bought(51, 'S-1003', { due: 48, lines: [['SCR-4X40', 1, { unit: CARTON, price: 50.4 }], ['SCR-6X60', 10, { unit: BOX }]] },
    [48, theirs('DN-47102'), [1, 1, { unit: CARTON }], [2, 10, { unit: BOX }]]),
  ...bought(50, 'S-1001', { due: 45, lines: [['BRD-OAK-18', 1, { unit: PALLET }], ['BRD-MDF-18', 20], ['EDG-OAK-22', 4, { unit: ROLL }]] },
    [44, theirs('NW-20615'), [1, 1, { unit: PALLET }], [2, 20], [3, 4, { unit: ROLL }]]),
  ...bought(43, 'S-1007', { due: 38, lines: [['PCK-DESK', 4, { unit: BUNDLE }], ['PCK-FILM', 1, { unit: CASE, price: 54 }]] },
    [38, theirs('GF-1206'), [1, 4, { unit: BUNDLE }], [2, 1, { unit: CASE }]]),
  // Billed on the day before, and not credited yet.
  { ago: 36, at: '10:50', back: { name: 'wet cartons', of: 'goods 1 of S-1007 43', warehouse: 'WORKSHOP', note: 'One bundle was wet inside.', lines: [[1, 10]] } },
  ...bought(41, 'S-1006', { due: 37, lines: [['GLU-WOOD', 1, { unit: DRUM }], ['GLU-CONT', 4, { unit: BOTTLE }]] },
    [37, theirs('OA-88190'), [1, 1, { unit: DRUM, batch: 'WG-215' }], [2, 4, { unit: BOTTLE, batch: 'CA-81' }]]),
  ...bought(40, 'S-1002', { due: 33, lines: [['BRD-BIR-12', 1, { unit: PALLET }]] }, [34, theirs('LP-6620'), [1, 1, { unit: PALLET }]]),
  ...bought(39, 'S-1005', { due: 28, lines: [['OIL-NAT', 3, { unit: DRUM }], ['OIL-WHT', 2, { unit: GALLON }]] },
    [28, theirs('HH-70213'), [1, 3, { unit: DRUM, batch: 'HN-4502' }], [2, 2, { unit: GALLON, batch: 'HW-3388' }]]),
  // The panels came first, and the edging three days after them.
  ...bought(32, 'S-1001', { due: 25, lines: [['BRD-OAK-18', 1, { unit: PALLET }], ['EDG-OAK-22', 2, { unit: ROLL }]] },
    [25, theirs('NW-20742'), [1, 1, { unit: PALLET }]], [22, theirs('NW-20758'), [2, 2, { unit: ROLL }]]),
  ...bought(24, 'S-1003', { due: 21, lines: [['SCR-4X40', 1, { unit: CARTON, price: 50.4 }], ['DOW-8X40', 2, { unit: BAG }]] },
    [21, theirs('DN-47855'), [1, 1, { unit: CARTON }], [2, 2, { unit: BAG }]]),
  // Billed ahead, and not here yet.
  ...bought(8, 'S-1004', { due: -5, lines: [['RUN-450', 20]] }),

  ...sold(54, 'C-2002', { due: 52, values: { customer_order_number: 'PO-7741' }, lines: [['DSK-120', 4], ['CHR-OAK', 8], ['SRV-DLV', 1, SERVICE]] },
    [52, {}, [1, 4], [2, 8], [3, 1]]),
  ...sold(48, 'C-2003', { due: 45, values: { customer_order_number: 'ML-2251' }, lines: [['SHF-5', 4], ['CHR-UPH', 4]] }, [45, {}, [1, 4], [2, 4]]),
  // Its price is still to be credited.
  { ago: 12, at: '10:50', back: { name: 'torn chair', of: 'goods 1 of ML-2251', warehouse: 'RETURNS', note: 'The cover of one chair is torn.', lines: [[2, 1]] } },
  ...sold(43, 'C-2007', { due: 39, values: { customer_order_number: 'QW-55810' }, lines: [['CHR-OAK', 10], ['TBL-180', 2, { discount: 10 }]] }, [39, {}, [1, 10], [2, 2]]),
  { ago: 35, at: '10:50', back: { name: 'chair', of: 'goods 1 of QW-55810', warehouse: 'RETURNS', note: 'One chair came back with a split leg.', lines: [[1, 1]] } },
  // Six of the chairs and two of the desks could go at once, and two desks two days later.
  ...sold(35, 'C-2006', { due: 30, values: { customer_order_number: 'LH-0442' }, lines: [['DSK-120', 4], ['CHR-UPH', 6], ['CHR-OAK', 6]] },
    [31, { note: 'Two desks follow.' }, [1, 2], [2, 6], [3, 6]], [29, {}, [1, 2]]),
  ...sold(29, 'C-2005', { due: 26, values: { customer_order_number: 'HD-310' }, lines: [['CAB-2D', 3], ['DSK-160', 1], ['SRV-DLV', 1, SERVICE], ['SRV-ASM', 2.5, SERVICE]] },
    [26, {}, [1, 3], [2, 1], [3, 1], [4, 2.5]]),
  ...sold(28, 'C-2008', { due: 24, values: { customer_order_number: 'AC-1190' }, lines: [['DSK-160', 3, { price: 475 }], ['SHF-5', 1, { price: 199 }]] }, [24, {}, [1, 3], [2, 1]]),
  ...sold(21, 'C-2009', { due: 18, values: { customer_order_number: 'RSD-2217', customer_address: 'Riverside Elementary School' }, lines: [['DSK-120', 4], ['SHF-5', 6], ['CHR-OAK', 8]] },
    [18, { note: 'The janitor opens the gate at 11.' }, [1, 4], [2, 6], [3, 8]]),
  // The first big desks: their batch is the number of the work order that made them.
  ...sold(20, 'C-2005', { due: 17, values: { customer_order_number: 'HD-318' }, lines: [['DSK-180', 3, { price: 689 }], ['SRV-DLV', 1, SERVICE]] },
    [17, {}, [1, 3, { batch: 'WO-000004' }], [2, 1]]),
  ...sold(14, 'C-2001', { due: 11, values: { customer_order_number: 'BB-0087', note: 'The third table is no longer needed.' }, lines: [['TBL-180', 3], ['CHR-UPH', 4]] },
    [11, {}, [1, 2], [2, 4]]),
  { ago: 10, at: '09:10', by: 'sales', closes: 'BB-0087' },
  ...sold(8, 'C-2002', { due: 5, values: { customer_order_number: 'PO-7803' }, lines: [['DSK-120', 2], ['DSK-160', 1], ['CHR-OAK', 6], ['CAB-2D', 3]] },
    [5, {}, [1, 2], [2, 1], [3, 6], [4, 3]]),
  ...sold(7, 'C-2007', { due: 4, values: { customer_order_number: 'QW-56102' }, lines: [['TBL-180', 1, { discount: 10 }], ['CHR-UPH', 2], ['DSK-160', 3, { due: -6 }]] },
    [4, { note: 'The desks follow.' }, [1, 1], [2, 2]]),
];
