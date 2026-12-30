import type { When } from './maple-lane';

/**
 * What the workshop of Maple Lane Furniture made on work orders in the same two months: twenty chairs, a barrel of its own oil, the tops and the first four of
 * the big desk, desks that wait for the customer, chairs that are done but not finished, and a trial of which nothing came. Whatever else was made is in maple-lane.ts, and what is still to be
 * made in src/data/making/.
 *
 * The materials of these orders are not in the weekly issues of maple-lane.ts, and their products not in what was finished there.
 */
/** An order that Production saves and releases. The bill of materials is the active one of the product. */
export interface Planned extends When { plans: { name: string; product: string; quantity: number; start: number; due: number; note?: string } }
/** Materials that the clerk hands out for an order, or gets back. Without lines *Issue Materials* and *Fill in Batches* are pressed. */
export interface Handed extends When {
  hands: { name: string; order: string; back?: true; note?: string; lines?: [item: string, quantity: number, batch?: string, unit?: string][] };
}
/** *Report* on an operation. A batch is the one the app gives it: the number of the order. */
export interface Reported extends When {
  reports: { name: string; order: string; operation: number; good: number; scrapped?: [pieces: number, reason: 'material' | 'machine' | 'work']; minutes: number; batch?: string; doneBy?: string; anyway?: true };
}
/** An issue or a report is reversed by whoever may. */
export interface TakenBack extends When { takesBack: string }
export interface Finished extends When { finishes: string }
export type MakingEvent = Planned | Handed | Reported | TakenBack | Finished;

type Order = Omit<Planned['plans'], 'name'>;
type On<Of extends When> = Omit<Of, 'by'>;
const planned = (ago: number, at: string, name: string, order: Order): On<Planned> => ({ ago, at, plans: { name, ...order } });
const handed = (ago: number, at: string, order: string, others: Omit<Handed['hands'], 'name' | 'order'> = {}): On<Handed> => ({ ago, at, hands: { name: `materials ${order} ${ago} ${at}`, order, ...others } });
const reported = (ago: number, at: string, order: string, operation: number, good: number, minutes: number, others: Partial<Reported['reports']> = {}): On<Reported> => (
  { ago, at, reports: { name: `report ${order} ${ago} ${at}`, order, operation, good, minutes, ...others } });

const DRUM = 'XDR';
const TOM = 'Tom Alder';

export const MAKING: MakingEvent[] = [
  // Twenty chairs. Glue of two batches is in them. One was glued crooked and made again, and the first report of the finished ones was wrong.
  planned(39, '09:30', 'chairs', { product: 'CHR-OAK', quantity: 20, start: 38, due: 33, note: 'Twelve of them are for the shop.' }),
  handed(38, '08:20', 'chairs', { lines: [['GLU-WOOD', 1, 'WG-208'], ['OIL-NAT', 2, 'HN-4471']] }),
  { ago: 38, at: '08:45', takesBack: 'materials chairs 38 08:20' },
  handed(38, '08:50', 'chairs', { lines: [['GLU-WOOD', 0.7, 'WG-208'], ['OIL-NAT', 1.6, 'HN-4471']] }),
  reported(37, '16:00', 'chairs', 20, 11, 170),
  handed(36, '08:20', 'chairs', { note: 'From the new drum.', lines: [['GLU-WOOD', 0.5, 'WG-215']] }),
  reported(36, '15:40', 'chairs', 20, 8, 140, { scrapped: [1, 'work'] }),
  reported(35, '10:10', 'chairs', 20, 1, 20),
  reported(35, '16:30', 'chairs', 30, 16, 105, { doneBy: TOM }),
  { ago: 35, at: '16:40', takesBack: 'report chairs 35 16:30' },
  reported(35, '16:45', 'chairs', 30, 14, 105, { doneBy: TOM }),
  reported(34, '14:20', 'chairs', 30, 6, 55, { doneBy: TOM }),
  handed(34, '15:00', 'chairs', { back: true, note: 'What was left in the can.', lines: [['OIL-NAT', 0.2, 'HN-4471']] }),
  { ago: 29, at: '09:10', finishes: 'chairs' },

  // An oil of its own, from a whole drum. It keeps for a year.
  planned(28, '15:00', 'oil', { product: 'OIL-MPL', quantity: 21, start: 27, due: 27 }),
  handed(27, '08:30', 'oil', { lines: [['OIL-NAT', 1, 'HN-4502', DRUM], ['OIL-WHT', 1, 'HW-3310']] }),
  reported(27, '15:30', 'oil', 10, 21, 65, { batch: 'WO-000002' }),
  { ago: 27, at: '15:50', finishes: 'oil' },

  // The tops of the big desk, and then the desk: three of the four are sold in maple-lane-orders.ts.
  planned(27, '09:00', 'tops', { product: 'TOP-180', quantity: 4, start: 26, due: 24, note: 'For the first big desks.' }),
  handed(26, '08:20', 'tops'),
  reported(24, '15:00', 'tops', 30, 4, 185),
  { ago: 24, at: '15:20', finishes: 'tops' },
  planned(24, '15:40', 'big desks', { product: 'DSK-180', quantity: 4, start: 23, due: 21, note: 'The first series.' }),
  handed(23, '08:20', 'big desks', { lines: [['GLU-WOOD', 0.2, 'WG-215']] }),
  reported(23, '16:30', 'big desks', 10, 2, 80),
  reported(22, '14:10', 'big desks', 10, 2, 75),
  reported(22, '16:40', 'big desks', 20, 2, 25, { batch: 'WO-000004', doneBy: TOM }),
  reported(21, '10:00', 'big desks', 20, 2, 20, { batch: 'WO-000004', doneBy: TOM }),
  { ago: 21, at: '11:00', finishes: 'big desks' },

  // Two of eight are done, and nothing has happened since.
  planned(23, '13:00', 'waiting', { product: 'DSK-120', quantity: 8, start: 23, due: -9, note: 'The customer is thinking about another height. Two are done.' }),
  handed(23, '13:30', 'waiting'),
  reported(22, '11:00', 'waiting', 10, 4, 95, { scrapped: [1, 'machine'] }),
  reported(21, '15:00', 'waiting', 30, 2, 50),

  // Twelve chairs are done. One roll of film is still owed: it was reported as missing and stood on the packing table.
  planned(9, '09:00', 'done', { product: 'CHR-OAK', quantity: 12, start: 8, due: 5, note: 'For the shop and for stock.' }),
  handed(8, '08:40', 'done', { lines: [['GLU-WOOD', 0.5, 'WG-208'], ['GLU-WOOD', 0.3, 'WG-215'], ['OIL-NAT', 1, 'HN-4502']] }),
  reported(8, '16:30', 'done', 20, 5, 90),
  reported(7, '15:50', 'done', 20, 6, 120, { scrapped: [1, 'material'] }),
  reported(7, '16:20', 'done', 20, 1, 20),
  // What was glued the day before. The oil dries overnight.
  reported(7, '17:00', 'done', 30, 5, 45, { doneBy: TOM }),
  reported(6, '14:30', 'done', 30, 7, 50, { anyway: true, doneBy: TOM }),

  // A trial that came to nothing: what it cost is a loss in production.
  planned(5, '09:00', 'trial', { product: 'OIL-MPL', quantity: 2, start: 5, due: 5, note: 'A whiter oil, for the shop. It stayed sticky.' }),
  handed(5, '09:20', 'trial', { lines: [['OIL-NAT', 1, 'HN-4502'], ['OIL-WHT', 1, 'HW-3310']] }),
  reported(5, '13:30', 'trial', 10, 0, 40, { scrapped: [2, 'material'] }),
  { ago: 5, at: '13:50', finishes: 'trial' },
];
