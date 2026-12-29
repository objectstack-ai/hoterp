/**
 * The stock summary by period: rules 301 to 308 of docs/stages/07/design.md, written from the design alone. ⛔ A card that writes posting or
 * reporting code does not edit it. Nothing is kept: the pages are read from the stock ledger and from what `valuation.ts` says each row was
 * worth at the end of a day. So *at Cost* is that of the app once its costing job has run.
 */
import { formatDecimal } from './decimal';
import { addDays } from './money-data';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { compare, isTransfer, keyOf, refuse, type Day, type Stock } from './stock';
import { worthOf, type Valuation } from './valuation';

/** Rule 302, in the order of the columns. */
export const KINDS_IN = ['bought', 'made', 'otherIn'] as const;
export const KINDS_OUT = ['sold', 'usedInMaking', 'otherOut'] as const;
type Kind = (typeof KINDS_IN)[number] | (typeof KINDS_OUT)[number] | 'movedIn' | 'movedOut';
/** Without a first day it begins with the first row, without a last one it ends today. `group` has those below it. */
export interface Period { from?: Day; through?: Day; item?: string; group?: string }
export type SummaryLine = { item: string } & Record<'atStart' | (typeof KINDS_IN)[number] | (typeof KINDS_OUT)[number] | 'atEnd', string>;
export type WarehouseLine = SummaryLine & { warehouse: string; movedIn: string; movedOut: string };
export type BatchLine = SummaryLine & { batch: string };
export type Four = Record<'atStart' | 'in' | 'out' | 'atEnd', string>;
/** The values have a total, the quantities none (rule 305). */
export interface SummaryAtCost { lines: { item: string; quantity: Four; value: Four }[]; total: Four }

const KIND_OF: Record<string, Kind> = {
  purchase: 'bought', 'returned to supplier': 'bought', made: 'made', 'opening stock': 'otherIn', found: 'otherIn', 'brought back': 'otherIn',
  sale: 'sold', 'returned by customer': 'sold', 'used in making': 'usedInMaking', 'own use': 'otherOut', sample: 'otherOut', scrap: 'otherOut',
};
const isOut = (kind: Kind) => kind === 'movedOut' || (KINDS_OUT as readonly Kind[]).includes(kind);

export function createSummary(stock: Stock['inside'], through: (day: Day) => Valuation, workOrderOf: (document: string) => string | undefined) {
  const { ledger, itemOf, parentGroups, dayOf, now } = stock;
  type Row = (typeof ledger)[number];

  /** Rule 302: what takes something back has the kind of what it takes back. A reason that is not named goes by its sign, as *other* does. */
  const kindOf = (row: Row): Kind => {
    const original = row.reverses === null ? row : ledger[row.reverses - 1];
    if (original.reason === 'transfer') return original.quantity > 0n ? 'movedIn' : 'movedOut';
    if (original.reason === 'brought back' && workOrderOf(original.document) !== undefined) return 'usedInMaking';
    return KIND_OF[original.reason] ?? (original.quantity > 0n ? 'otherIn' : 'otherOut');
  };
  const isBelow = (group: string | undefined, wanted: string): boolean => group !== undefined && (group === wanted || isBelow(parentGroups.get(group), wanted));
  const isWanted = ({ item, group }: Period, { item: code }: Row) => (item === undefined || code === item) && (group === undefined || isBelow(itemOf(code).group, group));

  /**
   * Adds up `worth`, which says what a row comes to at the end of a day: the change over the period goes to the kind of the row. For
   * quantities that is the row itself from its date on, for values it can move later (rule 303).
   */
  const summed = (rows: { row: Row; index: number }[], period: Period, worth: (index: number, day: Day) => bigint) => {
    const last = period.through ?? dayOf(now());
    const sums = { atStart: 0n, atEnd: 0n, bought: 0n, made: 0n, otherIn: 0n, sold: 0n, usedInMaking: 0n, otherOut: 0n, movedIn: 0n, movedOut: 0n };
    for (const { row, index } of rows) {
      const before = period.from === undefined ? 0n : worth(index, addDays(period.from, -1));
      const after = worth(index, last);
      const kind = kindOf(row);
      sums.atStart += before;
      sums.atEnd += after;
      sums[kind] += isOut(kind) ? before - after : after - before;
    }
    return sums;
  };
  type Sums = ReturnType<typeof summed>;
  const quantityOn = (index: number, day: Day) => (ledger[index].date <= day ? ledger[index].quantity : 0n);
  /** What a row is worth at the end of a day. A day is worked out once for a page. */
  const valuesOn = () => {
    const days = new Map<Day, Valuation['rows']>();
    return (index: number, day: Day) => {
      const rows = days.get(day) ?? through(day).rows;
      days.set(day, rows);
      return worthOf(rows.get(index));
    };
  };

  /** The rows that belong to one line, in the order of the lines. */
  const grouped = (period: Period, partsOf: (row: Row) => string[] | null) => {
    const groups = new Map<string, { parts: string[]; rows: { row: Row; index: number }[] }>();
    ledger.forEach((row, index) => {
      const parts = isWanted(period, row) ? partsOf(row) : null;
      if (parts === null) return;
      const one = groups.get(keyOf(...parts)) ?? { parts, rows: [] };
      one.rows.push({ row, index });
      groups.set(keyOf(...parts), one);
    });
    return [...groups.values()].sort((a, b) => a.parts.map((part, at) => compare(part, b.parts[at])).find((order) => order !== 0) ?? 0);
  };
  const isEmpty = (sums: Sums) => Object.values(sums).every((one) => one === 0n);
  const shown = ({ atStart, bought, made, otherIn, sold, usedInMaking, otherOut, atEnd }: Sums) =>
    Object.fromEntries(Object.entries({ atStart, bought, made, otherIn, sold, usedInMaking, otherOut, atEnd }).map(([name, value]) => [name, formatDecimal(value)])) as Omit<SummaryLine, 'item'>;

  const pages = <L>(period: Period, partsOf: (row: Row) => string[] | null, line: (parts: string[], sums: Sums) => L) => grouped(period, partsOf).flatMap(({ parts, rows }) => {
    const sums = summed(rows, period, quantityOn);
    return isEmpty(sums) ? [] : [line(parts, sums)];
  });
  /** Rule 304: transfers are in no line that stands for the whole company. For a batch too: its line is not of a warehouse. */
  const ofCompany = (row: Row) => !isTransfer(row);
  /** And what is moved within a warehouse is in no column of any page (part 7E). */
  const ofWarehouse = (row: Row) => row.reason !== 'moved within';
  const mayReadStock = (by: PermissionSet[], { from, through: last = dayOf(now()) }: Period) => {
    if (!may(by, 'read the ledger')) return false;
    if (from !== undefined && from > last) refuse(301, `The first day ${from} is after the last day ${last}`);
    return true;
  };

  return {
    /** Each page is `null` for whoever cannot read all it is made of, and throws the refusal of rule 301. */
    byItem: (period: Period = {}, by = ADMINISTRATOR): SummaryLine[] | null =>
      (mayReadStock(by, period) ? pages(period, (row) => (ofCompany(row) ? [row.item] : null), ([item], sums) => ({ item, ...shown(sums) })) : null),
    byWarehouse: ({ warehouse: wanted, ...period }: Period & { warehouse?: string } = {}, by = ADMINISTRATOR): WarehouseLine[] | null =>
      (mayReadStock(by, period) ? pages(period, (row) => (ofWarehouse(row) && (wanted === undefined || row.warehouse === wanted) ? [row.item, row.warehouse] : null), ([item, warehouse], sums) => (
        { item, warehouse, ...shown(sums), movedIn: formatDecimal(sums.movedIn), movedOut: formatDecimal(sums.movedOut) })) : null),
    byBatch: (period: Period = {}, by = ADMINISTRATOR): BatchLine[] | null =>
      (mayReadStock(by, period) ? pages(period, (row) => (ofCompany(row) && row.batch !== null ? [row.item, row.batch] : null), ([item, batch], sums) => ({ item, batch, ...shown(sums) })) : null),
    atCost: (period: Period = {}, by = ADMINISTRATOR): SummaryAtCost | null => {
      if (!mayReadStock(by, period) || !may(by, 'read what goods cost')) return null;
      const four = (sums: Sums) => ({
        atStart: sums.atStart, in: KINDS_IN.reduce((sum, kind) => sum + sums[kind], 0n), out: KINDS_OUT.reduce((sum, kind) => sum + sums[kind], 0n), atEnd: sums.atEnd,
      });
      const text = (sums: ReturnType<typeof four>) => Object.fromEntries(Object.entries(sums).map(([name, value]) => [name, formatDecimal(value)])) as Four;
      const valueOn = valuesOn();
      const total = { atStart: 0n, in: 0n, out: 0n, atEnd: 0n };
      const lines = grouped(period, (row) => (ofCompany(row) ? [row.item] : null)).flatMap(({ parts: [item], rows }) => {
        const [quantity, value] = [quantityOn, valueOn].map((worth) => summed(rows, period, worth));
        // Rule 306, for the eight numbers of this page.
        const [quantities, values] = [four(quantity), four(value)];
        if ([...Object.values(quantities), ...Object.values(values)].every((one) => one === 0n)) return [];
        for (const name of ['atStart', 'in', 'out', 'atEnd'] as const) total[name] += values[name];
        return [{ item, quantity: text(quantities), value: text(values) }];
      });
      return { lines, total: text(total) };
    },
    /** Who exports which page. */
    mayExport: (page: 'quantities' | 'at cost', by: PermissionSet[]) => may(by, page === 'quantities' ? 'export the stock summary' : 'export the stock summary at cost'),
  };
}
