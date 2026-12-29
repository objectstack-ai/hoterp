/**
 * What must hold for costs once the costing job has run, from rules 73, 77, 78, 81, 89 and 91 of docs/stages/03/design.md. It looks at
 * plain data, so a test of the app can fill in `CostBooks` from its database and call the same checks; `costBooksOf` fills them in
 * from the model.
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { Journal, Model, MonthInFigures, ValueRow } from './model';
import { compare, isTransfer } from './stock';

export interface CostBooks {
  /** The whole stock ledger. `row` names a row as `values` does. */
  ledger: { row: number; date: string; item: string; reason: string; quantity: string }[];
  /** The value ledger. The app's rows may be given one by one, the model's are added up. */
  values: ValueRow[];
  /** The accounts are closed through this day; empty when they never were. */
  closedThrough: string;
}

const number = (value: string) => parseDecimal(value)!;
const isZero = ({ amount }: ValueRow) => number(amount) === 0n;

/**
 * Value rows added up by the row they value, day, kind and *expected*, without those that come to nothing. This is how the model gives
 * them, so `summed(rows of the app)` is to be equal to `model.costs.valueRows()`: that is rule 73.
 */
export function summed(values: ValueRow[]): ValueRow[] {
  const sums = new Map<string, ValueRow>();
  for (const { date, row, kind, expected, amount } of values) {
    const key = JSON.stringify([date, row, kind, expected]);
    const before = sums.get(key);
    sums.set(key, { date, row, kind, expected, amount: before ? formatDecimal(number(before.amount) + number(amount)) : amount });
  }
  return inOrder([...sums.values()].filter((one) => !isZero(one)));
}
const KINDS: ValueRow['kind'][] = ['price', 'added', 'average', 'converted', 'material', 'work', 'outside', 'taken off'];
const inOrder = (values: ValueRow[]) => values.sort((a, b) =>
  compare(a.date, b.date) || a.row - b.row || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || Number(b.expected) - Number(a.expected));

/** What does not hold, in words. Empty when all is well. `cent`: the smallest amount of the company currency. */
export function brokenCosts({ ledger, values }: CostBooks, cent = '0.01'): string[] {
  const found: string[] = [];
  const valuesOf = new Map<number, ValueRow[]>();
  for (const value of values) {
    const row = ledger.find((one) => one.row === value.row);
    const where = `The ${value.kind} row of ${value.date} for row ${value.row}`;
    if (!row) {
      found.push(`${where}: there is no such row`);
      continue;
    }
    valuesOf.set(value.row, [...(valuesOf.get(value.row) ?? []), value]);
    if (isTransfer(row)) found.push(`${where} values a transfer`);
    if (value.date < row.date) found.push(`${where} is before the goods moved on ${row.date}`);
    if (value.expected && !['price', 'material', 'work', 'outside'].includes(value.kind)) found.push(`${where} is expected`);
    if (value.kind === 'converted' && row.reason !== 'converted') found.push(`${where} values goods that were not converted`);
    if (['material', 'work', 'outside'].includes(value.kind) && row.reason !== 'made') found.push(`${where} values goods that were not made`);
    if (value.kind === 'taken off' && row.reason !== 'used in making') found.push(`${where} values goods that no work order used`);
    if (!['average', 'taken off'].includes(value.kind) && number(row.quantity) < 0n) found.push(`${where} values goods that left`);
    if (number(value.amount) % number(cent) !== 0n) found.push(`${where} is ${value.amount}`);
  }
  for (const item of new Set(ledger.map((row) => row.item))) {
    const rows = ledger.filter((row) => row.item === item).map((row) => ({ ...row, quantity: number(row.quantity), values: valuesOf.get(row.row) ?? [] }));
    for (const day of [...new Set(rows.flatMap((row) => [row.date, ...row.values.map(({ date }) => date)]))].sort()) {
      let [quantity, value] = [0n, 0n];
      for (const row of rows) {
        if (row.date > day) continue;
        const worth = row.values.reduce((sum, one) => (one.date <= day ? sum + number(one.amount) : sum), 0n);
        quantity += row.quantity;
        value += worth;
        if (row.quantity > 0n ? worth < 0n : worth > 0n) found.push(`Row ${row.row} moved ${formatDecimal(row.quantity)} ${item} and is worth ${formatDecimal(worth)} on ${day}`);
      }
      if (value < 0n || (quantity === 0n && value !== 0n)) found.push(`${formatDecimal(quantity)} ${item} are worth ${formatDecimal(value)} on ${day}`);
    }
  }
  return found;
}

/** What changed in a period that was closed for accounts at the first look and is still closed at the second. */
export function changedWhenClosed(before: CostBooks, after: CostBooks): string[] {
  const through = before.closedThrough < after.closedThrough ? before.closedThrough : after.closedThrough;
  const [was, is] = [before, after].map(({ values }) => new Map(summed(values.filter(({ date }) => date <= through)).map(({ amount, ...of }) => [JSON.stringify(of), amount])));
  return [...new Set([...was.keys(), ...is.keys()])].filter((key) => was.get(key) !== is.get(key)).map((key) => `${key}: ${was.get(key) ?? 0}, then ${is.get(key) ?? 0}`);
}

/** Rule 89: start + changes = end. `before` is the closing before this one, when nothing dated in its time was posted since. */
export function brokenMonth({ start, changes, end }: Pick<MonthInFigures, 'start' | 'changes' | 'end'>, before?: Pick<MonthInFigures, 'end'>): string[] {
  const sum = Object.values(changes).reduce((all, one) => all + number(one), number(start));
  return [
    ...(sum === number(end) ? [] : [`${start} and the changes make ${formatDecimal(sum)}, not ${end}`]),
    ...(before === undefined || before.end === start ? [] : [`It starts with ${start} and the one before ended with ${before.end}`]),
  ];
}

/** Rule 91: a journal balances. */
export const outOfBalance = ({ lines }: Journal): string => formatDecimal(Object.values(lines).reduce((sum, one) => sum + number(one), 0n));

export const costBooksOf = (model: Model): CostBooks => ({
  ledger: model.ledger().map(({ row, date, item, reason, quantity }) => ({ row, date, item, reason, quantity })),
  values: model.costs.valueRows(),
  closedThrough: model.accountsClosedThrough(),
});
