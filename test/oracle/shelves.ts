/**
 * Shelves in a warehouse: rules 381 to 386 and 392 of docs/stages/07/design.md, part 7E, written from the design alone. What stock lies where, *Fill In* and
 * counting are in `stock.ts`, *Move* in `quality.ts`. ⛔ A card that writes posting code does not edit it.
 *
 * A shelf has an `id` here, because its code can change. Lines name the id.
 */
import { formatDecimal } from './decimal';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { compare, keyOf, onShelf, refuse, type Movement, type Stock } from './stock';

export interface Shelf {
  id: string;
  warehouse: string;
  /** The id in capitals when left out. */
  code?: string;
  name?: string;
  /** The id of another shelf. */
  standsIn?: string | null;
  walk?: number | null;
  active?: boolean;
}
interface StoredShelf extends Required<Omit<Shelf, 'name'>> { name?: string; used: boolean }
/** A row of the list *Not on a Shelf*. */
export interface LooseRow { item: string; warehouse: string; batch?: string | null }

const MOST_LEVELS = 5;
const MOST_LINES = 500;
const LAST_WALK = 999_998;

export function createShelves(stock: Stock['inside']) {
  const { allow, answer, known, undo } = stock;
  const shelves = new Map<string, StoredShelf>();
  const usual = new Map<string, { item: string; warehouse: string; shelf: string }>();
  const shelfOf = (id: string) => known(shelves.get(id), `shelf ${id}`);

  // ---- Rule 382 ----

  const childrenOf = (id: string | null, warehouse: string) => [...shelves.values()].filter((one) => one.warehouse === warehouse && one.standsIn === id)
    .sort((a, b) => (a.walk ?? LAST_WALK + 1) - (b.walk ?? LAST_WALK + 1) || compare(a.code, b.code));
  const below = (id: string | null, warehouse: string): string[] => childrenOf(id, warehouse).flatMap((one) => [one.id, ...below(one.id, warehouse)]);
  const place = (id: string | null | undefined) => (id ? below(null, shelfOf(id).warehouse).indexOf(id) + 1 : 0);
  const pathOf = (id: string): string[] => {
    const { standsIn, code } = shelfOf(id);
    return [...(standsIn === null ? [] : pathOf(standsIn)), code];
  };
  const heightOf = (id: string): number => 1 + Math.max(0, ...childrenOf(id, shelfOf(id).warehouse).map((one) => heightOf(one.id)));

  // ---- Rule 381 ----

  const isLowest = (id: string) => childrenOf(id, shelfOf(id).warehouse).length === 0;
  const check: typeof stock.shelves.check = (id, warehouse, comesIn) => {
    const shelf = shelfOf(id);
    if (shelf.warehouse !== warehouse) refuse(381, `${id} stands in ${shelf.warehouse}, not in ${warehouse}`);
    if (!isLowest(id)) refuse(381, `${id} has shelves under it: name one of those`);
    if (comesIn && !shelf.active) refuse(381, `${id} is inactive`);
  };
  const lies = (id: string) => stock.sums().filter(({ shelf }) => shelf === id);

  const save = ({ id, warehouse, code: typed = id, name, standsIn = null, walk = null, active = true }: Shelf) => {
    stock.warehouseOf(warehouse);
    const before = shelves.get(id);
    if (before && before.warehouse !== warehouse) refuse(381, `${id} belongs to ${before.warehouse} for good`);
    const code = typed.trim().toUpperCase();
    if (code === '' || code.length > 20 || /\s/.test(code)) refuse(381, `Not a code of a shelf: ${typed}`);
    if ([...shelves.values()].some((one) => one.id !== id && one.warehouse === warehouse && one.code === code)) refuse(381, `${warehouse} has a shelf ${code}`);
    if (walk !== null && (!Number.isInteger(walk) || walk < 0 || walk > LAST_WALK)) refuse(381, `Not a walk number: ${walk}`);
    if (standsIn !== null) {
      const other = shelfOf(standsIn);
      if (other.warehouse !== warehouse) refuse(381, `${standsIn} stands in ${other.warehouse}`);
      if (standsIn === id || (before && below(id, warehouse).includes(standsIn))) refuse(381, `${id} would stand in itself`);
      if (other.used) refuse(381, `Goods came onto ${standsIn}: it gets no shelf under it`);
      if (active && !other.active) refuse(381, `${standsIn} is inactive`);
      if (pathOf(standsIn).length + (before ? heightOf(id) : 1) > MOST_LEVELS) refuse(381, `Shelves stand in each other up to ${MOST_LEVELS} levels deep`);
    }
    if (before && !active) {
      const goods = lies(id);
      if (goods.length > 0) refuse(381, `${id} holds ${goods.map(({ item, batch, quantity }) => `${formatDecimal(quantity)} ${item}${batch === null ? '' : ` ${batch}`}`).join(', ')}`);
      if (childrenOf(id, warehouse).some((one) => one.active)) refuse(381, `${id} has active shelves in it`);
    }
    shelves.set(id, { id, warehouse, code, ...(name === undefined ? {} : { name }), standsIn, walk, active, used: before?.used ?? false });
  };
  const remove = (id: string) => {
    const { warehouse } = shelfOf(id);
    if (stock.ledger.some(({ shelf }) => shelf === id)) refuse(381, `Goods were on ${id}: make it inactive`);
    if (childrenOf(id, warehouse).length > 0) refuse(381, `Shelves stand in ${id}`);
    if (stock.shelves.names.some((isNamed) => isNamed(id))) refuse(381, `A document names ${id}`);
    shelves.delete(id);
    for (const [key, one] of usual) if (one.shelf === id) usual.delete(key);
  };

  const usualFor = (item: string, warehouse: string) => {
    const shelf = usual.get(keyOf(item, warehouse))?.shelf;
    return shelf !== undefined && isLowest(shelf) && shelfOf(shelf).active ? shelf : undefined;
  };
  Object.assign(stock.shelves, {
    has: (warehouse) => [...shelves.values()].some((one) => one.warehouse === warehouse && one.active),
    check,
    inOrder: (warehouse) => below(null, warehouse),
    place,
    under: (id) => [id, ...below(id, shelfOf(id).warehouse)],
    usual: usualFor,
    use: (ids) => {
      for (const id of ids) undo.set(shelfOf(id), { used: true });
    },
  } satisfies Omit<typeof stock.shelves, 'names'>);

  /** Rule 386: *Put Away* on ticked rows. The drafts are named `as-1`, `as-2` and so on. */
  const putAway = (rows: LooseRow[], as: string, by: PermissionSet[], write: (movement: Movement) => void) => {
    allow(by, 'write a movement');
    const lines = new Map<string, Movement['lines']>();
    for (const { item, warehouse, batch = null } of rows) {
      const there = stock.usableHere({ item, warehouse, batch });
      if (there <= 0n) continue;
      const line = { item, ...(batch === null ? {} : { batch }), quantity: formatDecimal(there), toShelf: usualFor(item, warehouse) };
      lines.set(warehouse, [...(lines.get(warehouse) ?? []), line]);
    }
    const drafts = [...lines].flatMap(([warehouse, all]) => Array.from({ length: Math.ceil(all.length / MOST_LINES) }, (_, at) => ({ warehouse, lines: all.slice(at * MOST_LINES, (at + 1) * MOST_LINES) })));
    return {
      made: drafts.map(({ warehouse, lines: its }, index) => {
        write({ id: `${as}-${index + 1}`, type: 'transfer', from: warehouse, to: warehouse, lines: its });
        return `${as}-${index + 1}`;
      }),
    };
  };

  const show = (id: string) => ({ ...shelfOf(id), path: pathOf(id).join(' / '), fullCode: `${shelfOf(id).warehouse} ${shelfOf(id).code}` });
  return {
    /** Creates the shelf or replaces it. */
    save: (shelf: Shelf, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a shelf');
      save(shelf);
    }),
    delete: (id: string, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'delete a shelf');
      remove(id);
    }),
    /** The usual shelf of an item in the warehouse of the shelf; `null` takes away the one in `warehouse`. */
    setUsual: (item: string, warehouse: string, shelf: string | null, by = ADMINISTRATOR) => answer(() => {
      allow(by, 'write a usual shelf');
      stock.itemOf(item);
      if (shelf === null) return void usual.delete(keyOf(item, warehouse));
      if (shelfOf(shelf).warehouse !== warehouse) refuse(381, `${shelf} stands in ${shelfOf(shelf).warehouse}`);
      usual.set(keyOf(item, warehouse), { item, warehouse, shelf });
    }),
    usual: () => [...usual.values()].map((one) => ({ ...one })),
    shelf: show,
    /** Those of a warehouse in walking order, or `null` for who may not read them. */
    all: (warehouse: string, by = ADMINISTRATOR) => (may(by, 'read on hand') ? below(null, warehouse).map(show) : null),
    /** What lies on a shelf and on everything under it. */
    whatLiesHere: (id: string) => {
      const all = [id, ...below(id, shelfOf(id).warehouse)];
      return stock.sums().filter(({ shelf }) => shelf && all.includes(shelf)).sort((a, b) => place(a.shelf) - place(b.shelf))
        .map(({ item, batch, shelf, quantity }) => ({ item, batch, shelf: shelf!, onHand: formatDecimal(quantity) }));
    },
    /** What is not on a shelf in warehouses that have some. */
    notOnAShelf: () => stock.sums().filter(({ warehouse, shelf }) => !shelf && stock.shelves.has(warehouse))
      .map(({ item, warehouse, batch, quantity }) => ({ item, warehouse, batch, onHand: formatDecimal(quantity) })),
    putAway: (rows: LooseRow[], as: string, save: (movement: Movement) => void, by = ADMINISTRATOR) => answer(() => putAway(rows, as, by, save)),
    /** Lines as a picking slip has them: by walking order, what is not on a shelf first. */
    toPick: <T extends { shelf?: string | null }>(lines: T[]): T[] => [...lines].sort((a, b) => place(a.shelf) - place(b.shelf)).map((line) => ({ ...line, ...onShelf(line.shelf) })),
  };
}
