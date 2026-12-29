import { dayText } from '../days.js';
import { compare } from '../records.js';

/** A line of a posted bill, with its bill. */
type Billed = Record<'bill' | 'line', Record<string, any>>;

/** Rule 58 of docs/stages/03/design.md, to sort by: the newest bill line first, by the date of the bill, then its number, then the number of the line. */
export const newestFirst = (a: Billed, b: Billed) =>
  compare(dayText(b.bill.bill_date), dayText(a.bill.bill_date)) || compare(b.bill.bill_number, a.bill.bill_number) || b.line.line_number - a.line.line_number;
