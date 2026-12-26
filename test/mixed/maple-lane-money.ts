import type { When } from './maple-lane';

/** *Bill* is pressed on orders, by the name they have in the story. With `freight`, a line for it is added to the draft and the due date `due` is entered, and then it is posted. */
export interface Billed extends When { bills: { name: string; orders: string[]; freight?: number; due?: number } }
/** What a customer owed on the day of the change-over, with the number it has in the old system. */
export interface Opening extends When { opening: { name: string; customer: string; amount: number; due: number; reference: string } }
/** *Credit* is pressed on orders, and the draft is posted. */
export interface Credited extends When { credits: { name: string; orders: string[] } }
export type MoneyEvent = Billed | Opening | Credited;

/**
 * What Accounts at Maple Lane Furniture did in the two months of the story: the day after a delivery its order is billed. The last two orders are still to bill.
 */
export const MONEY: MoneyEvent[] = [
  { ago: 59, at: '09:20', opening: { name: 'opening', customer: 'C-2007', amount: 640, due: 47, reference: 'INV-0931' } },
  { ago: 51, at: '16:10', bills: { name: 'coworking', orders: ['PO-7741'] } },
  { ago: 44, at: '16:10', bills: { name: 'library', orders: ['ML-2251'] } },
  { ago: 38, at: '16:10', bills: { name: 'home stores', orders: ['QW-55810'] } },
  // One chair came back with a split leg and is not replaced.
  { ago: 34, at: '10:05', credits: { name: 'chair', orders: ['QW-55810'] } },
  // One bill for two deliveries, with what the second one cost. The hotel pays 10 days from the end of the month. That is another number of days from today each day, so the due date is entered.
  { ago: 28, at: '16:10', bills: { name: 'hotel', orders: ['LH-0442'], freight: 45, due: 14 } },
  { ago: 25, at: '16:10', bills: { name: 'dentist', orders: ['HD-310'] } },
  { ago: 23, at: '16:10', bills: { name: 'atelier', orders: ['AC-1190'] } },
  { ago: 17, at: '16:10', bills: { name: 'school', orders: ['RSD-2217'] } },
  { ago: 9, at: '16:10', bills: { name: 'interiors', orders: ['BB-0087'] } },
];
