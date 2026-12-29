/**
 * What must hold after every step where goods lie on shelves, from rules 381 to 391 and *For the test kit* of docs/stages/07/design.md. Like `holds.ts` it looks at plain
 * data, which a test of the app fills in from its database and `shelfBooksOf` from the model.
 */
import { formatDecimal, parseDecimal } from './decimal';
import type { Model } from './model';

interface Kept { id: string; isGoods: boolean; item: string; warehouse: string | null; batch: string | null; shelf?: string | null; quantity: string }
export interface ShelfBooks {
  /** `path` as *A / A1*, `fullCode` as *MAIN A1*. In walking order within each warehouse. */
  shelves: { id: string; warehouse: string; code: string; standsIn: string | null; walk: number | null; active: boolean; used: boolean; path: string; fullCode: string }[];
  ledger: { document: string; line: number; item: string; warehouse: string; batch: string | null; shelf?: string | null; quantity: string; reason: string; reverses: number | null }[];
  /** *On hand*, without rows at zero. */
  stock: { item: string; warehouse: string; batch: string | null; shelf?: string | null; onHand: string; waiting: string; held: string; usable: string }[];
  /** Those that are open or in progress. */
  inspections: Kept[];
  /** `quantity` is what is left. */
  holds: Kept[];
}

const number = (value: string) => parseDecimal(value)!;
const keyOf = ({ item, warehouse, batch, shelf }: { item: string; warehouse: string | null; batch: string | null; shelf?: string | null }) => JSON.stringify([item, warehouse, batch, shelf ?? null]);

/** What does not hold, in words. Empty when all is well. */
export function brokenShelves({ shelves, ledger, stock, inspections, holds }: ShelfBooks): string[] {
  const found: string[] = [];
  const say = (holdsTrue: boolean, what: string) => {
    if (!holdsTrue) found.push(what);
  };
  const byId = new Map(shelves.map((one) => [one.id, one]));
  const under = (id: string) => shelves.filter(({ standsIn }) => standsIn === id);

  // Rules 381 and 382.
  const seen = new Set<string>();
  for (const { id, warehouse, code, standsIn, active, used, path, fullCode } of shelves) {
    const above: string[] = [];
    for (let at = standsIn; at !== null && above.length <= shelves.length; at = byId.get(at)?.standsIn ?? null) above.unshift(at);
    say(above.length < 5, `${id} stands ${above.length + 1} levels deep`);
    say(path === [...above.map((one) => byId.get(one)?.code), code].join(' / '), `the path of ${id} is ${path}`);
    say(fullCode === `${warehouse} ${code}`, `the full code of ${id} is ${fullCode}`);
    say(!seen.has(fullCode), `there are two of ${fullCode}`);
    seen.add(fullCode);
    if (standsIn !== null) {
      say(byId.get(standsIn)?.warehouse === warehouse, `${id} stands in another warehouse than ${standsIn}`);
      say(!active || byId.get(standsIn)?.active === true, `${id} is active in ${standsIn}, which is not`);
    }
    say(!used || under(id).length === 0, `${id} is used and has shelves under it`);
    say(used || !ledger.some(({ shelf }) => shelf === id), `goods were on ${id}, and it is not used`);
  }
  for (const [index, one] of shelves.entries()) {
    const next = shelves.slice(index + 1).find(({ standsIn, warehouse }) => standsIn === one.standsIn && warehouse === one.warehouse);
    if (!next) continue;
    const isBefore = one.walk === next.walk ? one.code < next.code : next.walk === null || (one.walk !== null && one.walk < next.walk);
    say(isBefore, `${next.id} comes after ${one.id} in the walking order`);
  }

  // Each balance is the sum of its rows, and lies on a lowest shelf of its own warehouse.
  const sums = new Map<string, bigint>();
  for (const row of ledger) sums.set(keyOf(row), (sums.get(keyOf(row)) ?? 0n) + number(row.quantity));
  for (const row of stock) {
    const where = `${row.item} ${row.batch ?? ''} on ${row.shelf ?? 'no shelf'} in ${row.warehouse}`;
    say(number(row.onHand) === (sums.get(keyOf(row)) ?? 0n), `${row.onHand} ${where}, and the ledger says ${formatDecimal(sums.get(keyOf(row)) ?? 0n)}`);
    say(number(row.onHand) > 0n, `${row.onHand} ${where}`);
    sums.delete(keyOf(row));
    if (row.shelf) {
      const shelf = byId.get(row.shelf);
      // An inactive one can have some: by a count or a reversal.
      say(shelf?.warehouse === row.warehouse && under(row.shelf).length === 0, `${where} is no place for stock`);
    }
    const kept = (all: Kept[]) => all.filter((one) => one.isGoods && keyOf(one) === keyOf(row)).reduce((sum, { quantity }) => sum + number(quantity), 0n);
    const [waiting, held] = [kept(inspections), kept(holds)];
    say(number(row.waiting) === waiting, `${row.waiting} ${where} wait, and by the inspections ${formatDecimal(waiting)}`);
    say(number(row.held) === held, `${row.held} ${where} are held, and by the holds ${formatDecimal(held)}`);
    say(number(row.usable) === number(row.onHand) - waiting - held && number(row.usable) >= 0n, `${row.usable} ${where} are usable`);
  }
  for (const [key, quantity] of sums) say(quantity === 0n, `the ledger has ${formatDecimal(quantity)} of ${key}, and nothing is on hand`);
  // Rule 389.
  for (const one of inspections) say(!one.isGoods || stock.some((row) => keyOf(row) === keyOf(one)), `what waits on ${one.id} is not there`);
  for (const one of holds) {
    const left = number(one.quantity);
    say(!one.isGoods || left === 0n || stock.some((row) => keyOf(row) === keyOf(one)), `what is held by ${one.id} is not there`);
    say(left > 0n || !one.shelf, `nothing is left on ${one.id}, and it names ${one.shelf}`);
  }

  // Rules 383 and 384: what moves within a warehouse leaves what the warehouse has.
  const within = new Map<string, bigint>();
  for (const { reason, document, item, warehouse, batch, quantity } of ledger) {
    if (reason !== 'moved within') continue;
    const key = JSON.stringify([document, item, warehouse, batch]);
    within.set(key, (within.get(key) ?? 0n) + number(quantity));
  }
  for (const [key, quantity] of within) say(quantity === 0n, `${key} moved ${formatDecimal(quantity)} into its warehouse`);
  return found;
}

export function shelfBooksOf(model: Model, warehouses: string[]): ShelfBooks {
  const { quality } = model;
  const subject = ({ id, isGoods, item, warehouse, batch, shelf }: Omit<Kept, 'quantity'>) => ({ id, isGoods, item, warehouse, batch, shelf });
  return {
    shelves: warehouses.flatMap((warehouse) => model.shelves.all(warehouse)!),
    ledger: model.ledger(),
    stock: model.inStock(),
    inspections: quality.inspections().map(quality.inspection).filter(({ status }) => status === 'open' || status === 'in progress').map((one) => ({ ...subject(one), quantity: one.quantity })),
    holds: quality.holds().map(quality.hold).map((one) => ({ ...subject(one), quantity: one.left })),
  };
}

type FilledLine = { item: string; batch?: string; shelf?: string | null; quantity: string | number; unit?: string; hold?: string; toShelf?: string | null };
/** Rule 385: what *Fill In* may not have done. `usable` is *usable here* before it, in a warehouse that has shelves, `isTracked` whether an item has batches; all lines are in base units. */
export function brokenFillIn(before: FilledLine[], after: FilledLine[], usable: { item: string; batch: string | null; shelf?: string | null; usable: string }[], isTracked: (item: string) => boolean): string[] {
  const found: string[] = [];
  const total = (lines: FilledLine[], item: string) => lines.filter((line) => line.item === item).reduce((sum, { quantity }) => sum + number(String(quantity)), 0n);
  const free = new Map(usable.map(({ item, batch, shelf, usable: there }) => [JSON.stringify([item, batch, shelf ?? null]), number(there)]));
  const placeOf = ({ item, batch, shelf }: FilledLine) => JSON.stringify([item, batch ?? null, shelf ?? null]);
  for (const item of new Set(before.map((line) => line.item))) {
    if (total(before, item) !== total(after, item)) found.push(`${item}: ${formatDecimal(total(before, item))} became ${formatDecimal(total(after, item))}`);
  }
  const isNew = (line: FilledLine) => !before.some((one) => placeOf(one) === placeOf(line) && String(one.quantity) === String(line.quantity));
  for (const line of after) {
    if (line.hold === undefined && !(isTracked(line.item) && line.batch === undefined)) free.set(placeOf(line), (free.get(placeOf(line)) ?? 0n) - number(String(line.quantity)));
  }
  for (const line of after) if (line.shelf && isNew(line) && free.get(placeOf(line))! < 0n) found.push(`more than there is of ${placeOf(line)}`);
  /** What is not on a shelf goes to the lines without one in their order; what is over is not covered. */
  const loose = new Map(usable.filter(({ shelf }) => !shelf).map(({ item, usable: there }) => [item, number(there)]));
  for (const line of after) {
    if (line.shelf || line.hold !== undefined || isTracked(line.item)) continue;
    const rest = (loose.get(line.item) ?? 0n) - number(String(line.quantity));
    if (rest >= 0n) loose.set(line.item, rest);
    else {
      const over = [...free].find(([key, there]) => there > 0n && JSON.parse(key)[0] === line.item && (!line.toShelf || JSON.parse(key)[2] !== line.toShelf));
      if (over) found.push(`${line.item} is not covered, and ${over[0]} has ${formatDecimal(over[1])}`);
    }
  }
  return found;
}
