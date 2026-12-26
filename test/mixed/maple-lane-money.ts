import type { When } from './maple-lane';

/**
 * *Bill* is pressed on orders, by the name they have in the story. With `freight`, a line for it is added to the draft and the due date `due` is entered; the lines `without` are taken off.
 * Then it is posted. What was taken off is on the next bill of the order.
 */
export interface Billed extends When { bills: { name: string; orders: string[]; freight?: number; due?: number; without?: number[] } }
/** What a customer owed on the day of the change-over, with the number it has in the old system. */
export interface Opening extends When { opening: { name: string; customer: string; amount: number; due: number; reference: string } }
/** A payment of a customer, saved and posted. Its lines name what the story billed, or an order that is paid for in advance. */
export interface Paid extends When {
  payment: {
    name: string; customer: string; amount: number; account?: string; method: 'transfer' | 'cheque' | 'card' | 'cash'; reference?: string; note?: string;
    lines: { bill?: string; order?: string; amount: number; writtenOff?: number; reason?: 'bank charge' }[];
  };
}
/** *Credit* is pressed on orders, and the draft is posted. */
export interface Credited extends When { credits: { name: string; orders: string[] } }
export type MoneyEvent = Billed | Opening | Credited | Paid;

/**
 * What Accounts at Maple Lane Furniture did in the two months of the story: the day after a delivery its order is billed. The last two orders are still to bill.
 * Money came in as customers pay: in full, a part, too much, less the charge of a bank, and before the bill.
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
  // The assembly was done two days later, and is on a bill of its own. Both use what was paid in advance.
  { ago: 25, at: '16:10', bills: { name: 'dentist', orders: ['HD-310'], without: [4] } },
  { ago: 23, at: '16:00', bills: { name: "dentist's assembly", orders: ['HD-310'] } },
  { ago: 23, at: '16:10', bills: { name: 'atelier', orders: ['AC-1190'] } },
  { ago: 17, at: '16:10', bills: { name: 'school', orders: ['RSD-2217'] } },
  { ago: 9, at: '16:10', bills: { name: 'interiors', orders: ['BB-0087'] } },

  { ago: 46, at: '10:20', payment: { name: 'old bill', customer: 'C-2007', amount: 640, method: 'transfer', reference: 'INV-0931', lines: [{ bill: 'opening', amount: 640 }] } },
  // The whole order in advance.
  { ago: 28, at: '11:30', payment: { name: 'in advance', customer: 'C-2005', amount: 1814.72, method: 'transfer', reference: 'HD-310', lines: [{ order: 'HD-310', amount: 1814.72 }] } },
  // Half of it. The rest is overdue.
  { ago: 22, at: '10:20', payment: { name: 'a part', customer: 'C-2002', amount: 1500, method: 'transfer', reference: 'PO-7741, first half', lines: [{ bill: 'coworking-1', amount: 1500 }] } },
  // Eight dollars too much, which stay open for the library.
  { ago: 15, at: '10:20', payment: { name: 'too much', customer: 'C-2003', amount: 1560, method: 'cheque', reference: '4471', lines: [{ bill: 'library-1', amount: 1552 }] } },
  { ago: 13, at: '10:20', payment: {
    name: 'less a charge', customer: 'C-2006', amount: 3659.44, method: 'transfer', reference: 'LH-0442', note: 'Their bank kept 15 dollars.',
    lines: [{ bill: 'hotel-1', amount: 3659.44, writtenOff: 15, reason: 'bank charge' }],
  } },
  // For an order that is still to bill.
  { ago: 6, at: '10:20', payment: { name: 'deposit', customer: 'C-2007', amount: 500, method: 'card', reference: 'QW-56102', lines: [{ order: 'QW-56102', amount: 500 }] } },
];
