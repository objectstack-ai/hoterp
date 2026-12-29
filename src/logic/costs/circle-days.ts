import { shared, sum } from '../amounts.js';
import { add, cameBack, least, most, part, type OfCircles, type Row, type Used } from './average-days.js';

/** One day of an item that work orders take round in a circle: rule 133 of docs/stages/04/design.md. average-days.ts works out everything else of the day. */

/**
 * Rule 133 of docs/stages/04/design.md: what these orders used of the item on the day, in the order of posting. It is valued at the average at the end of the day before, for no more than there was then. A reversal undoes its own
 * line, and what came back takes from the lines of its order and batch the one posted last first.
 */
export const used: OfCircles['used'] = (day, orders, holds) => {
  const lines = day.rows.filter((row) => row.quantity < 0n && row.made_for && orders.has(row.made_for.split(' ')[0])).map((row): Used => ({ row, used: -row.quantity, amount: 0n, free: 0n, undone_by: [] }));
  for (const line of lines)
    if (line.row.reversed === day.day) {
      line.undone_by.push({ row: day.rows.find(({ reverses }) => reverses === line.row.id)!, quantity: line.used });
      line.used = 0n;
    }
  for (const back of day.rows.filter((row) => cameBack(row) && holds(row))) {
    let left = back.quantity;
    for (const line of lines.filter(({ row }) => row.made_for === back.made_for).reverse()) {
      const quantity = least(left, line.used);
      if (quantity === 0n) continue;
      line.undone_by.push({ row: back, quantity });
      line.used -= quantity;
      left -= quantity;
    }
  }
  const there = most(least(sum(lines.map(({ used }) => used)), day.opening.quantity), 0n);
  if (!lines.some(({ used }) => used)) return null;
  let left = there;
  const within = lines.map(({ used }) => {
    const quantity = least(used, left);
    left -= quantity;
    return quantity;
  });
  const amounts = shared(there === 0n ? 0n : part(there, day.opening), within);
  lines.forEach((line, i) => Object.assign(line, { amount: amounts[i], free: line.used - within[i] }));
  return lines;
};

export const close: OfCircles['close'] = (circle, whole, worth, back) => {
  // The orders took the last of it: what is left of its value is taken off, and what was undone on its own day is worth nothing.
  const last = whole.quantity === 0n ? circle.filter(({ used }) => used > 0n).at(-1) : undefined;
  if (last) {
    last.row.off = -whole.amount;
    whole.amount = 0n;
  }
  back();
  // What of their lines was undone goes out at what it came back at, so that the order pays nothing for it.
  const undone_at = new Map<Row, bigint>();
  const undid = new Map<Row, { line: Row; quantity: bigint }[]>();
  for (const { row: line, undone_by } of circle) for (const { row, quantity } of undone_by) undid.set(row, [...(undid.get(row) ?? []), { line, quantity }]);
  for (const [{ gone }, some] of undid)
    shared(gone.amount, [...some.map(({ quantity }) => quantity), gone.quantity - sum(some.map(({ quantity }) => quantity))])
      .forEach((share, i) => { if (some[i]) undone_at.set(some[i].line, (undone_at.get(some[i].line) ?? 0n) + share); });
  for (const { row, used, amount, free } of circle) {
    const undone = undone_at.get(row) ?? 0n;
    worth.set(row, { quantity: row.quantity, amount: -(amount + undone) });
    add(whole, { quantity: -row.quantity - used, amount: undone }, -1n);
    row.free = free;
  }
};
