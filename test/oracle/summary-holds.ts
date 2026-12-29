/**
 * What the pages of the stock summary promise of each other, whatever happened: rules 301 to 308 of docs/stages/07/design.md. Give it the
 * pages of the app for one period, all of them not narrowed, to find which promise is broken. It does not see a wrong kind,
 * warehouse, batch or value of one item: for these compare with `model.summary`. ⛔ A card that writes reporting code does not edit it.
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { LedgerRow, Model, MonthInFigures, Period } from './model';
import type { BatchLine, Four, SummaryAtCost, SummaryLine, WarehouseLine } from './summary';

export interface SummaryPages { byItem: SummaryLine[]; byWarehouse: WarehouseLine[]; byBatch: BatchLine[]; atCost: SummaryAtCost }
export const summaryPagesOf = ({ summary }: Model, period: Period): SummaryPages => (
  { byItem: summary.byItem(period)!, byWarehouse: summary.byWarehouse(period)!, byBatch: summary.byBatch(period)!, atCost: summary.atCost(period)! }
);

const COLUMNS = ['atStart', 'bought', 'made', 'otherIn', 'sold', 'usedInMaking', 'otherOut', 'atEnd'] as const;
const sum = (values: string[]) => values.reduce((all, one) => all + parseDecimal(one)!, 0n);
const of = <L>(lines: L[], name: keyof L) => sum(lines.map((line) => line[name] as string));
/** `batched` says which items have batches. Give `atCost` only once the costing job has run over everything (rule 307). */
export function brokenSummary(
  { byItem, byWarehouse, byBatch, atCost }: Omit<SummaryPages, 'atCost'> & { atCost?: SummaryAtCost },
  { from, through }: { from?: string; through: string }, ledger: LedgerRow[], batched: (item: string) => boolean, month?: Pick<MonthInFigures, 'start' | 'end' | 'changes'>,
): string[] {
  const broken: string[] = [];
  const check = (what: string, one: bigint, other: bigint) => {
    if (one !== other) broken.push(`${what}: ${formatDecimal(one)} and ${formatDecimal(other)}`);
  };
  const inOrder = (page: string, keys: string[][]) => {
    keys.slice(1).forEach((key, at) => {
      const before = keys[at];
      const first = key.findIndex((part, place) => part !== before[place]);
      if (first < 0 || key[first] < before[first]) broken.push(`${page}: ${key.join(' ')} stands after ${before.join(' ')}`);
    });
  };
  inOrder('by item', byItem.map(({ item }) => [item]));
  inOrder('by warehouse', byWarehouse.map(({ item, warehouse }) => [item, warehouse]));
  inOrder('by batch', byBatch.map(({ item, batch }) => [item, batch]));

  // Rules 301, 304 and 306.
  for (const [page, lines] of Object.entries({ byItem, byWarehouse, byBatch })) {
    for (const line of lines) {
      const { movedIn = '0', movedOut = '0' } = line as Partial<WarehouseLine>;
      const title = `${page} ${Object.values(line).slice(0, 2).join(' ')}`;
      check(`${title} adds up`, sum([line.atStart, line.bought, line.made, line.otherIn, movedIn]) - sum([line.sold, line.usedInMaking, line.otherOut, movedOut]), sum([line.atEnd]));
      if ([...COLUMNS.map((name) => line[name]), movedIn, movedOut].every((value) => parseDecimal(value) === 0n)) broken.push(`${title} has nothing but 0`);
    }
  }
  // The ledger itself, and one page beside the other.
  const items = [...new Set(ledger.map(({ item }) => item))];
  const onLedger = (item: string, isThere: (date: string) => boolean) => sum(ledger.filter((row) => row.item === item && isThere(row.date)).map(({ quantity }) => quantity));
  for (const item of items) {
    const [whole, places, batches] = [byItem, byWarehouse, byBatch].map((lines) => (lines as SummaryLine[]).filter((line) => line.item === item));
    check(`${item} at start`, of(whole, 'atStart'), onLedger(item, (date) => from !== undefined && date < from));
    check(`${item} at end`, of(whole, 'atEnd'), onLedger(item, (date) => date <= through));
    for (const name of COLUMNS) {
      check(`${item}, ${name} of its warehouses`, of(places, name), of(whole, name));
      if (batched(item)) check(`${item}, ${name} of its batches`, of(batches, name), of(whole, name));
    }
    check(`${item} moved between warehouses`, of(places as WarehouseLine[], 'movedIn'), of(places as WarehouseLine[], 'movedOut'));
    if (!batched(item) && batches.length > 0) broken.push(`${item} has no batches`);
  }
  if (!atCost) return broken;

  // Rules 303, 305, 307 and 308.
  inOrder('at cost', atCost.lines.map(({ item }) => [item]));
  for (const { item, quantity, value } of atCost.lines) {
    const line = byItem.filter((one) => one.item === item);
    check(`${item} at cost, quantity at start`, sum([quantity.atStart]), of(line, 'atStart'));
    check(`${item} at cost, quantity in`, sum([quantity.in]), of(line, 'bought') + of(line, 'made') + of(line, 'otherIn'));
    check(`${item} at cost, quantity out`, sum([quantity.out]), of(line, 'sold') + of(line, 'usedInMaking') + of(line, 'otherOut'));
    check(`${item} at cost, quantity at end`, sum([quantity.atEnd]), of(line, 'atEnd'));
    check(`${item} at cost adds up`, sum([value.atStart, value.in]) - sum([value.out]), sum([value.atEnd]));
    if ([...Object.values(quantity), ...Object.values(value)].every((one) => parseDecimal(one) === 0n)) broken.push(`${item} at cost has nothing but 0`);
  }
  // Its kinds may cancel each other out within *in* or *out*, which is all that this page has of them.
  for (const line of byItem) {
    const isThere = [[line.atStart], [line.bought, line.made, line.otherIn], [line.sold, line.usedInMaking, line.otherOut], [line.atEnd]].some((values) => sum(values) !== 0n);
    if (isThere && !atCost.lines.some(({ item }) => item === line.item)) broken.push(`${line.item} is not at cost`);
  }
  for (const name of ['atStart', 'in', 'out', 'atEnd'] satisfies (keyof Four)[]) check(`the total ${name}`, sum([atCost.total[name]]), sum(atCost.lines.map(({ value }) => value[name])));
  if (month) {
    check('the start of the month in figures', sum([month.start]), sum([atCost.total.atStart]));
    check('the end of the month in figures', sum([month.end]), sum([atCost.total.atEnd]));
    check('the changes of the month in figures', sum(Object.values(month.changes)), sum([atCost.total.in]) - sum([atCost.total.out]));
  }
  return broken;
}
