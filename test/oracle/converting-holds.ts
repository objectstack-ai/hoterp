/**
 * What must hold for conversions once the costing job has run, from *For the test kit* of part 7D in docs/stages/07/design.md. It looks at
 * plain data, as `cost-holds.ts` does.
 */
import { costBooksOf, type CostBooks } from './cost-holds';
import { formatDecimal, parseDecimal } from './decimal';
import type { Model } from './model';
import { isTransfer } from './stock';

export interface ConvertingBooks extends CostBooks {
  /** The posted ones, those reversed since too, and no reversal. `rows` are those of the stock ledger. */
  conversions: { id: string; date: string; reversedOn: string | null;
    /** What the window *What it is worth* says now; left out where it is not looked at. */
    costNotKnown?: boolean; lines: { row: number; side: 'out' | 'in'; item: string; forNothing: boolean; expires: string | null }[] }[];
  /** By day, the rows of the stock ledger that take back what came in before (rule 77) and what that came in at, by the documents dated through that day. */
  goesBack: Record<string, { row: number; cameInAt: string }[]>;
}

const number = (value: string) => parseDecimal(value)!;
const size = (value: bigint) => (value < 0n ? -value : value);

/** What does not hold, in words. `cent`: the smallest amount of the company currency. `met` counts what was looked at. */
export function brokenConversions({ ledger, values, conversions, goesBack }: ConvertingBooks, cent = '0.01', met = { rings: 0, empty: 0, cents: 0, apart: 0 }): string[] {
  const found: string[] = [];
  const step = number(cent);
  const byRow = new Map<number, { date: string; amount: bigint }[]>();
  for (const { row, date, amount, kind } of values) if (kind !== 'added') byRow.set(row, [...(byRow.get(row) ?? []), { date, amount: number(amount) }]);
  const added = new Map<number, { date: string; amount: bigint }[]>();
  for (const { row, date, amount, kind } of values) if (kind === 'added') added.set(row, [...(added.get(row) ?? []), { date, amount: number(amount) }]);
  const worthOn = (of: typeof byRow, row: number, day: string) => (of.get(row) ?? []).reduce((all, one) => (one.date <= day ? all + one.amount : all), 0n);
  const days = [...new Set([...ledger.map(({ date }) => date), ...values.map(({ date }) => date)])].sort();

  for (const { id, date, lines } of conversions) {
    const made = lines.filter(({ side, expires }) => side === 'out' && expires !== null).map(({ expires }) => expires!).sort()[0];
    for (const { side, item, expires } of lines) {
      // An item without batches has no expiry to compare: that is told when it is posted.
      if (side === 'in' && made !== undefined && expires !== null && expires > made) found.push(`${item} of ${id} expires on ${expires}, and what went into it on ${made}`);
    }
    if (days.length > 0 && date > days.at(-1)!) found.push(`${id} has no rows`);
  }

  for (const day of days) {
    const inForce = conversions.filter(({ date, reversedOn }) => date <= day && (reversedOn === null || reversedOn > day));
    for (const date of new Set(inForce.map((one) => one.date))) {
      const today = inForce.filter((one) => one.date === date);
      /** What can be reached from an item. */
      const reach = (from: string) => {
        const seen = new Set<string>();
        for (let open = [from]; open.length > 0;) {
          open = today.filter(({ lines }) => lines.some(({ side, item }) => side === 'out' && open.includes(item)))
            .flatMap(({ lines }) => lines.filter(({ side, forNothing }) => side === 'in' && !forNothing).map(({ item }) => item)).filter((item) => !seen.has(item) && seen.add(item));
        }
        return seen;
      };
      const items = [...new Set(today.flatMap(({ lines }) => lines.map(({ item }) => item)))];
      const reached = new Map(items.map((item) => [item, reach(item)]));
      const ringOf = (item: string) => items.filter((other) => reached.get(item)!.has(other) && reached.get(other)!.has(item));
      const isEmpty = (item: string) => {
        const ring = ringOf(item);
        // Nothing of it is left, and all that left it for good went into the ring.
        const its = today.filter(({ lines }) => lines.some((one) => one.side === 'out' && ring.includes(one.item)) && lines.some((one) => one.side === 'in' && !one.forNothing && ring.includes(one.item)));
        return ring.length > 0 && its.every(({ lines }) => lines.every((one) => one.side === 'out' || one.forNothing || ring.includes(one.item))) && ring.every((one) => {
            const stock = ledger.filter((row) => row.item === one && row.date <= date && !isTransfer(row)).reduce((all, row) => all + number(row.quantity), 0n);
            const left = ledger.filter((row) => row.item === one && row.date === date && !isTransfer(row) && row.quantity.startsWith('-')
              && !its.some(({ lines }) => lines.some((line) => line.row === row.row)));
            return stock === 0n && left.every(({ row }) => worthOn(byRow, row, day) === 0n);
          });
      };
      for (const { id, lines, costNotKnown } of today) {
        const rings = [...new Set(lines.filter(({ side }) => side === 'out').flatMap(({ item }) => ringOf(item)))];
        const off = lines.reduce((all, { row }) => all + worthOn(byRow, row, day), 0n);
        if (rings.length > 0) met.rings++;
        // Where all that went round cost nothing, the figures do not tell an empty ring from another.
        if (day === days.at(-1) && costNotKnown !== undefined && (costNotKnown ? !rings.some(isEmpty) : off !== 0n && rings.some(isEmpty))) found.push(`${id} says of its cost that it is ${costNotKnown ? 'not ' : ''}known`);
        if (rings.some(isEmpty)) {
          met.empty++;
          continue;
        }
        if (off !== 0n) met.cents++;
        if (size(off) > step * BigInt(rings.length)) found.push(`${id} gains ${formatDecimal(off)} on ${day}`);
      }
      // Rule 77 once more: what left an item is its share of all that was there, to a cent for each amount that was rounded.
      for (const item of items) {
        if (isEmpty(item)) continue;
        const rows = ledger.filter((row) => row.item === item && !isTransfer(row) && row.date <= date);
        const [out, there] = [rows.filter((row) => row.date === date && row.quantity.startsWith('-')), rows.filter((row) => row.date < date || !row.quantity.startsWith('-'))];
        const sum = (some: typeof rows) => some.reduce((all, { row, quantity }) => ({ quantity: all.quantity + number(quantity), worth: all.worth + worthOn(byRow, row, day) + worthOn(added, row, day) }), { quantity: 0n, worth: 0n });
        const slack = step * BigInt(rows.filter((row) => row.date === date).length + ringOf(item).length + 1);
        const wrongIn = (leaving: typeof rows, whole: ReturnType<typeof sum>) => leaving.filter((row) => {
          const wrong = -worthOn(byRow, row.row, day) * whole.quantity + number(row.quantity) * whole.worth;
          return size(wrong) > slack * whole.quantity;
        });
        // What goes back leaves before, at what it came in at and for less than there is, and the average is that of the rest; or it leaves with everything else.
        const cameInAt = new Map((goesBack[day] ?? []).map((one) => [one.row, number(one.cameInAt)]));
        const back = out.filter(({ row }) => cameInAt.has(row));
        const [all, rest] = [sum(there), sum([...there, ...back])];
        const together = wrongIn(out, all);
        const own = back.reduce((sum, { row }) => sum + cameInAt.get(row)!, 0n);
        const isAtOwn = back.length > 0 && back.every(({ row }) => -worthOn(byRow, row, day) === cameInAt.get(row));
        // In a ring what the item is worth depends on which it is, so there the figures do not tell which was right.
        if (ringOf(item).length === 0 && back.length > 0) {
          const isFirst = -back.reduce((sum, { quantity }) => sum + number(quantity), 0n) === all.quantity ? all.worth === own : all.worth > own;
          if (isFirst && !isAtOwn) found.push(`${item} that goes back on ${date} does not leave at what it came in at on ${day}`);
          if (!isFirst) {
            for (const row of together) found.push(`Row ${row.row} takes ${row.quantity} ${item} on ${date} at another average on ${day}`);
            continue;
          }
        } else if (together.length === 0) continue;
        const isApart = isAtOwn && (rest.quantity === 0n ? rest.worth === 0n : rest.worth > 0n);
        if (isApart) met.apart++;
        for (const row of isApart ? wrongIn(out.filter((one) => !back.includes(one)), rest) : together) found.push(`Row ${row.row} takes ${row.quantity} ${item} on ${date} at another average on ${day}`);
      }
    }
  }
  return found;
}

/** `ConvertingBooks` of a model. */
export const convertingBooksOf = (model: Model): ConvertingBooks => {
  const ledger = model.ledger();
  const rowOf = new Map(ledger.map((row) => [`${row.document} ${row.line}`, row.row]));
  const all = model.converting.all().map((id) => model.converting.conversion(id)!);
  const isNotKnown = (id: string) => {
    const window = model.costs.conversions.worth(id);
    return 'costNotKnown' in window && window.costNotKnown;
  };
  return {
    ...costBooksOf(model),
    goesBack: Object.fromEntries(model.costs.valueRows().map(({ date }) => date).concat(ledger.map(({ date }) => date)).filter((day, at, days) => days.indexOf(day) === at)
      .map((day) => [day, model.costs.wentBack(day).map(({ row, cameInAt }) => ({ row, cameInAt }))])),
    conversions: all.filter(({ status }) => status === 'posted' || status === 'reversed').map(({ id, date, shareBy, lines }) => ({
      id, date, costNotKnown: isNotKnown(id), reversedOn: all.find(({ reverses }) => reverses === id)?.date ?? null,
      lines: lines.map(({ line, side, item, batch, share }) => ({
        row: rowOf.get(`${id} ${line}`)!, side, item, forNothing: side === 'in' && shareBy === 'typed shares' && Number(share) === 0,
        expires: batch === undefined ? null : model.batch(item, batch).expires ?? null,
      })),
    })),
  };
};
