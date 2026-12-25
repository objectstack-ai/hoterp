import type { When } from './maple-lane';

/** *Bill* is pressed on orders, by the name they have in the story. With `freight`, a line for it is added to the draft and the due date `due` is entered, and then it is posted. */
export interface Billed extends When { bills: { name: string; orders: string[]; freight?: number; due?: number } }
/**
 * A paper from a supplier. *Enter Supplier's Bill* or *Bill* is pressed on their order, or, with `ahead`, everything that was ordered is entered, because nothing has come. `prices` are those of the paper by the number
 * of the line, where they are not the order's. What is dearer is accepted by Purchasing. The paper says what the bill comes to.
 */
export interface Paper extends When { paper: { order: string; supplier: string; number: string; ahead?: boolean; prices?: Record<number, number>; freight?: number } }
/** What a customer owed on the day of the change-over, with the number it has in the old system. */
export interface Opening extends When { opening: { name: string; customer: string; amount: number; due: number; reference: string } }
/** What was owed to a supplier on that day, with the number on their paper. */
export interface Owed extends When { owed: { name: string; supplier: string; amount: number; due: number; number: string } }
/** *Credit* is pressed on orders, and the draft is posted. */
export interface Credited extends When { credits: { name: string; orders: string[] } }
export type MoneyEvent = Billed | Opening | Credited | Paper | Owed;

/**
 * What Accounts at Maple Lane Furniture did in the two months of the story: the day after a delivery its order is billed. The last two orders are still to bill.
 * The papers of the suppliers come a day or two after their goods. That for the last receipt has not come yet.
 */
export const MONEY: MoneyEvent[] = [
  { ago: 59, at: '09:20', opening: { name: 'opening', customer: 'C-2007', amount: 640, due: 47, reference: 'INV-0931' } },
  { ago: 59, at: '09:40', owed: { name: 'owed', supplier: 'S-1006', amount: 318.4, due: 41, number: 'OA-87204' } },
  { ago: 47, at: '17:20', paper: { order: 'S-1003 51', supplier: 'S-1003', number: 'FF-47102' } },
  { ago: 51, at: '16:10', bills: { name: 'coworking', orders: ['PO-7741'] } },
  { ago: 44, at: '16:10', bills: { name: 'library', orders: ['ML-2251'] } },
  { ago: 42, at: '17:20', paper: { order: 'S-1001 50', supplier: 'S-1001', number: 'NW-20615', freight: 60 } },
  { ago: 38, at: '16:10', bills: { name: 'home stores', orders: ['QW-55810'] } },
  // The film costs a little more than they had said. Purchasing agreed.
  { ago: 37, at: '17:20', paper: { order: 'S-1007 43', supplier: 'S-1007', number: 'GF-1206', prices: { 2: 56.5 } } },
  { ago: 36, at: '17:20', paper: { order: 'S-1006 41', supplier: 'S-1006', number: 'OA-88190' } },
  { ago: 33, at: '17:20', paper: { order: 'S-1002 40', supplier: 'S-1002', number: 'LP-6620' } },
  // One chair came back with a split leg and is not replaced.
  { ago: 34, at: '10:05', credits: { name: 'chair', orders: ['QW-55810'] } },
  // One bill for two deliveries, with what the second one cost. The hotel pays 10 days from the end of the month. That is another number of days from today each day, so the due date is entered.
  { ago: 28, at: '16:10', bills: { name: 'hotel', orders: ['LH-0442'], freight: 45, due: 14 } },
  // In euros.
  { ago: 27, at: '17:20', paper: { order: 'S-1005 39', supplier: 'S-1005', number: 'HH-70213' } },
  { ago: 25, at: '16:10', bills: { name: 'dentist', orders: ['HD-310'] } },
  { ago: 23, at: '16:10', bills: { name: 'atelier', orders: ['AC-1190'] } },
  { ago: 20, at: '17:20', paper: { order: 'S-1001 32', supplier: 'S-1001', number: 'NW-20758' } },
  { ago: 17, at: '16:10', bills: { name: 'school', orders: ['RSD-2217'] } },
  { ago: 9, at: '16:10', bills: { name: 'interiors', orders: ['BB-0087'] } },
  // This supplier bills when an order comes in. The runners are still on their way.
  { ago: 7, at: '17:20', paper: { order: 'S-1004 8', supplier: 'S-1004', number: 'AF-9311', ahead: true } },
];
