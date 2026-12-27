/**
 * Working out a plan: rules 251 to 261 of docs/stages/05/design.md, written from the design alone. ⛔ A card that writes the app's
 * calculation does not edit it.
 *
 * It is a function of plain data, `PlanBooks`, and knows nothing of runs and of accepting, which are in `planner.ts`. A test of the app
 * can fill in the same data from its database and compare the two answers.
 */
import { EXACT_PLACES, formatDecimal, parseDecimal, PLACES, roundHalfAway } from './decimal';
import { addDays } from './money-data';
import { compare, keyOf, refuse, type Day, type Decimal } from './stock';

// ---- What a run reads ----

/** A line of a sales order, or a material of a work order. */
export interface PlanRef { document: string; line: number }
export interface PlanItem {
  code: string;
  decimals: number;
  /** *Planned by*. */
  planned: 'by level' | 'by need';
  /** *We get it by*. */
  by?: 'buying' | 'making';
  /** *Days to get it*, 0 when left out. */
  days?: number;
  smallest?: Decimal;
  multiples?: Decimal;
  /** *Needs of n days together*. */
  together?: number;
  active?: boolean;
}
/** Together with the main one, by itself, not at all, or with another one. */
export type HowPlanned = 'with the main one' | 'by itself' | 'not at all' | { with: string };
export interface PlanWarehouse { code: string; active: boolean; planned: HowPlanned }
/** An active bill, in base quantities. */
export interface PlanBill { item: string; makes: Decimal; lines: { item: string; quantity: Decimal; waste?: Decimal }[]; /** Its base unit is no longer the item's. */ otherUnit?: boolean }
interface Row { item: string; warehouse: string; quantity: Decimal }
export interface PlanSale extends Row { order: string; number: number; line: number; customer: string; reserved?: Decimal; promised?: Day | null; wanted?: Day | null }
export interface PlanMaterial extends Row { line: number; reserved?: Decimal }
export interface PlanWorkOrder {
  order: string; number: number; product: string;
  /** The warehouse of the product. */
  to: string;
  /** *Open* on a live one, the quantity of one that was never released. */
  quantity: Decimal;
  live: boolean; start?: Day | null; due?: Day | null; entered: Day; for?: PlanRef;
  /** *Still needed* on a live one, *planned* on one that was never released. */
  materials: PlanMaterial[];
}
/** `quantity`: *open* on a live order, the base quantity of a line of one that was never confirmed. */
export interface PlanPurchase extends Row {
  order: string; number: number; line: number; confirmed: boolean; expected?: Day | null; date: Day; entered: Day; for?: PlanRef;
  /** The request line it names. */
  request?: PlanRef;
}
/** `quantity`: *open* on a submitted request, the base quantity on a draft. */
export interface PlanRequest extends Row { request: string; number: number; line: number; submitted: boolean; neededBy?: Day | null; entered: Day; for?: PlanRef }
export interface PlanBooks {
  today: Day;
  /** The main warehouse for planning. */
  main: string | null;
  /** In days, `null` for never. */
  tooEarly: number | null;
  /** In percent. */
  lessNeeded: Decimal;
  warehouses: PlanWarehouse[];
  items: PlanItem[];
  bills: PlanBill[];
  levels: { item: string; warehouse: string; minimum: Decimal }[];
  /** Usable. */
  stock: Row[];
  sales: PlanSale[];
  workOrders: PlanWorkOrder[];
  purchases: PlanPurchase[];
  requests: PlanRequest[];
}

// ---- What it finds ----

export interface Suggestion {
  item: string; place: string; kind: 'order' | 'make'; quantity: string;
  neededOn: Day;
  /** *Order on* or *start on*. */
  on: Day;
  /** Its first need is the minimum, or is passed down from a suggestion for one: its day moves on with today. A work order has its own day. */
  openedByMinimum: boolean;
  /** `null` when it waits for an item that could not be planned. */
  readyOn: Day | null;
  /** Days, 0 when it is not late, `null` when it waits. */
  lateBy: number | null;
  minimumOnly: boolean;
  waitsFor: string[];
  /** What it is for: the document and line, the product of another suggestion, or the minimum. */
  for: string[];
}
export interface PlanMessage {
  kind: 'needed earlier' | 'too early' | 'less needed' | 'not needed' | 'still a draft';
  document: string;
  /** `null` for a work order. */
  line: number | null;
  item: string; place: string;
  /** What it brings by rule 255, and when, as its own date says it. */
  quantity: string; day: Day;
  /** The day or the quantity that would do: the day is the need's own, also when it has passed. Of *still a draft* the day on which it should have been ordered or started. */
  would: string | null;
  /** The two as the documents have them. `null` for a day that is only counted from today, and so is another one every night. */
  restsOn: { day: Day | null; would: string | null };
}
export interface LateLine { order: string; line: number; customer: string; item: string; quantity: string; day: Day; /** The day on which it can be. */ possible: Day | null; waitsFor: string[] }
export type NoPlan = 'inactive' | 'made from itself' | 'no active bill' | 'another base unit';
export interface Plan {
  suggestions: Suggestion[];
  messages: PlanMessage[];
  late: LateLine[];
  /** Of every planned item in every place where there is something of it: as the plan shows it, and `exact`, which rule 264 compares with. */
  cover: { item: string; place: string; cover: string; exact: string }[];
  couldNot: { item: string; why: NoPlan }[];
  /**
   * Work orders that take their own product from themselves, as in rework, and of a ring that waits for itself those that make its first item
   * by code. `null` when only a suggestion makes that.
   */
  stuck: { order: string | null; item: string }[];
  /** Planned items that miss the need of one that could not be planned. */
  misses: { item: string; of: string }[];
  /** The warehouses of each place. */
  places: Record<string, string[]>;
  leftOut: string[];
}
/** A suggestion that is still open, as accepting sees it. */
export type OpenSuggestion = Pick<Suggestion, 'item' | 'place' | 'kind' | 'quantity' | 'neededOn' | 'on' | 'minimumOnly'>;

/** Counted with the decimals of a product: a draft may ask for 1.00001 packs of 2.5 pieces (rule 255). */
const ONE = 10n ** BigInt(EXACT_PLACES);
const HUNDRED = 100n * ONE;
export const [MOST_ITEMS, MOST_ROWS, MOST_SUGGESTIONS] = [30_000, 200_000, 50_000];
/** How many items a suggestion or a sales order line names that it waits for. */
const MOST_NAMED = 5;
const amount = (value: Decimal) => parseDecimal(value, EXACT_PLACES) ?? refuse(1, `More than ${EXACT_PLACES} decimals: ${value}`);
const smaller = (a: bigint, b: bigint) => (a < b ? a : b);
const notBelowZero = (value: bigint) => (value > 0n ? value : 0n);
const later = (a: Day, b: Day) => (a > b ? a : b);
/** Rule 255: what the plan shows has five decimals at most. It counts with all of them. */
const shown = (quantity: bigint) => formatDecimal(roundHalfAway(quantity, 10n ** BigInt(EXACT_PLACES - PLACES)), EXACT_PLACES);
const sum = (values: bigint[]) => values.reduce((total, value) => total + value, 0n);
const upTo = (value: bigint, step: bigint) => ((value + step - 1n) / step) * step;
const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The order of rule 257 on one day: sales orders, work orders, suggestions, the minimum. */
const [SALES, WORK, SUGGESTED, MINIMUM] = [0, 1, 2, 3];
interface Need {
  /** As it counts, and as the document says it: `null` if it is only counted from today. */
  day: Day; says: Day | null; /** What asks for it. `rank` is that too, but MINIMUM for whatever is only for one. */ kind: number; rank: number; by: [string | number, number]; name: string; quantity: bigint; reserved: bigint;
  /** What no reservation covers any more. */
  open: bigint;
  /** What neither stock nor what is on order covers. */
  missing: bigint;
  covers: Supply[];
  ref?: PlanRef; sale?: PlanSale;
}
interface Supply {
  /** As it counts, and as the document says it. */
  day: Day; says: Day; /** It has no day of its own. */ moves: boolean; quantity: bigint; left: bigint; draft: boolean; rank: number; by: [number, number]; covers: { need: Need; quantity: bigint }[];
  document?: PlanRef | { document: string; line: null }; request?: boolean; for?: PlanRef; workOrder?: PlanWorkOrder; suggestion?: Suggestion; order: number;
}
/** What is planned for an item in a place. */
interface Planned { item: PlanItem; place: string; usable: bigint; minimum: bigint; needs: Need[]; supplies: Supply[]; suggested: Supply[] }

export function createPlan(books: PlanBooks) {
  const { today, main } = books;
  const items = new Map(books.items.map((item) => [item.code, item]));
  const bills = new Map(books.bills.map((bill) => [bill.item, bill]));
  const isPlanned = (code: string) => items.get(code)?.planned === 'by need';
  const daysOf = (code: string) => items.get(code)?.days ?? 0;
  const stepOf = ({ decimals }: PlanItem) => 10n ** BigInt(EXACT_PLACES - decimals);
  const refOf = ({ document, line }: PlanRef) => keyOf(document, String(line));

  // ---- Rule 252: places ----

  const warehouses = new Map(books.warehouses.map((one) => [one.code, one]));
  const placeOf = (code: string, isNamed = false): string | null => {
    const warehouse = warehouses.get(code);
    if (!warehouse) return null;
    if (code === main || warehouse.planned === 'by itself') return warehouse.active ? code : null;
    if (warehouse.planned === 'not at all' || isNamed) return null;
    return placeOf(warehouse.planned === 'with the main one' ? main! : warehouse.planned.with, true);
  };
  const placed = new Map(books.warehouses.map(({ code }) => [code, main === null ? null : placeOf(code)]));
  const placeFor = (code: string) => placed.get(code) ?? null;

  // ---- Rule 260: what can be planned ----

  /** What an item is made from by the active bills of planned items that are made. */
  const madeFrom = (code: string) => (isPlanned(code) && items.get(code)!.by === 'making' ? (bills.get(code)?.lines ?? []).map(({ item }) => item).filter(isPlanned) : []);
  /** The items that lead back to themselves: worked out once, because a bill can have many levels. */
  const inCircles = (() => {
    const found = new Set<string>();
    const [index, low] = [new Map<string, number>(), new Map<string, number>()];
    const stack: string[] = [];
    const visit = (code: string) => {
      index.set(code, index.size);
      low.set(code, index.get(code)!);
      stack.push(code);
      for (const part of madeFrom(code)) {
        if (part === code) found.add(code);
        if (!index.has(part)) visit(part);
        if (stack.includes(part)) low.set(code, Math.min(low.get(code)!, low.get(part)!));
      }
      if (low.get(code) !== index.get(code)) return;
      const circle = stack.splice(stack.indexOf(code));
      if (circle.length > 1) for (const one of circle) found.add(one);
    };
    for (const code of items.keys()) if (isPlanned(code) && !index.has(code)) visit(code);
    return found;
  })();
  const whyNot = (code: string): NoPlan | null => {
    const { active, by } = items.get(code)!;
    if (active === false) return 'inactive';
    if (inCircles.has(code)) return 'made from itself';
    if (by !== 'making') return null;
    const bill = bills.get(code);
    return !bill ? 'no active bill' : bill.otherUnit ? 'another base unit' : null;
  };
  const partsOf = (code: string) => (whyNot(code) ? [] : madeFrom(code));
  const throughAllLevels = new Map<string, number>();
  const daysThrough = (code: string): number => {
    if (!throughAllLevels.has(code)) throughAllLevels.set(code, daysOf(code) + Math.max(0, ...partsOf(code).map(daysThrough)));
    return throughAllLevels.get(code)!;
  };

  // ---- Rule 254: needs ----

  const counted = (day: Day) => later(day, today);
  const saleDay = ({ promised, wanted }: PlanSale) => promised ?? wanted ?? null;
  const materialDay = ({ start, due, product }: PlanWorkOrder) => start ?? (due ? addDays(due, -daysOf(product)) : null);
  const needOf = (says: Day | null, kind: number, by: Need['by'], name: string, quantity: bigint, reserved: bigint, rest: Pick<Need, 'ref' | 'sale'> = {}): Need =>
    ({ day: counted(says ?? today), says, kind, rank: kind, by, name, quantity, reserved, open: quantity - reserved, missing: 0n, covers: [], ...rest });
  /** What the materials of a suggestion to make ask for, by rule 105 and the active bill. */
  const materialsOf = ({ item, kind, quantity, on, minimumOnly }: OpenSuggestion, moves = false): { item: string; need: Need }[] => {
    const bill = bills.get(item);
    if (kind !== 'make' || !bill) return [];
    return bill.lines.flatMap(({ item: part, quantity: each, waste = 0 }, line) => {
      if (!isPlanned(part)) return [];
      const divisor = amount(bill.makes) * HUNDRED;
      const step = stepOf(items.get(part)!);
      const whole = upTo(amount(each) * amount(quantity) * (HUNDRED + amount(waste)), divisor * step) / divisor;
      return [{ item: part, need: { ...needOf(moves ? null : on, SUGGESTED, [item, line], item, whole, 0n), day: on, rank: minimumOnly ? MINIMUM : SUGGESTED } }];
    });
  };

  // ---- Rule 255: supplies ----

  const supplyOf = (says: Day, quantity: bigint, draft: boolean, rank: number, by: Supply['by'], rest: Partial<Supply>): Supply =>
    ({ says, moves: false, day: counted(says), quantity, left: quantity, draft, rank, by, covers: [], order: 0, ...rest });

  const planned = new Map<string, Planned>();
  const at = (code: string, place: string): Planned => {
    const key = keyOf(code, place);
    const found = planned.get(key) ?? { item: items.get(code)!, place, usable: 0n, minimum: 0n, needs: [], supplies: [], suggested: [] };
    planned.set(key, found);
    return found;
  };
  /** Where a row counts, if it does. */
  const where = ({ item, warehouse }: { item: string; warehouse: string }) => {
    const place = isPlanned(item) ? placeFor(warehouse) : null;
    return place === null ? null : at(item, place);
  };
  const activeLevels = books.levels.filter(({ warehouse }) => warehouses.get(warehouse)?.active);
  const readBooks = () => {
    for (const row of books.stock) {
      const found = where(row);
      if (found) found.usable += amount(row.quantity);
    }
    for (const sale of books.sales) {
      const { order, number, line, quantity, reserved = 0 } = sale;
      if (amount(quantity) > 0n) where(sale)?.needs.push(needOf(saleDay(sale), SALES, [number, line], `${order}/${line}`, amount(quantity), amount(reserved), { ref: { document: order, line }, sale }));
    }
    for (const work of books.workOrders) {
      const { order, number, live, product, to, quantity, start, due, entered, materials } = work;
      for (const material of materials) {
        const { line, quantity: needed, reserved = 0 } = material;
        if (amount(needed) > 0n) where(material)?.needs.push(needOf(materialDay(work), WORK, [number, line], `${order}/${line}`, amount(needed), amount(reserved), { ref: { document: order, line } }));
      }
      const says = due ?? addDays(start ?? (live ? today : entered), daysOf(product));
      if (amount(quantity) > 0n) where({ item: product, warehouse: to })?.supplies.push(supplyOf(says, amount(quantity), !live, 2, [number, 0], { document: { document: order, line: null }, for: work.for, workOrder: work, moves: live && !due && !start }));
    }
    /** What request lines count for, which drafts of purchase orders that name them eat up first. One that the plan leaves out counts for nothing. */
    const requested = new Map<string, bigint>();
    const asked = new Map(books.requests.map((line) => [refOf({ document: line.request, line: line.line }), line]));
    /** Of a draft that names a request line for its own item: whether it brings that there where it was asked for. */
    const bringsIt = ({ item, warehouse, request }: PlanPurchase) => {
      const line = request && asked.get(refOf(request));
      return line === undefined || line.item !== item ? null : placeFor(line.warehouse) === placeFor(warehouse);
    };
    const elsewhere = new Map<string, bigint>();
    for (const one of books.purchases) if (!one.confirmed && one.request && bringsIt(one) === false) elsewhere.set(refOf(one.request), (elsewhere.get(refOf(one.request)) ?? 0n) + amount(one.quantity));
    for (const line of books.requests) {
      const { request, number, line: which, quantity, submitted, neededBy, entered } = line;
      const ref = { document: request, line: which };
      const found = amount(quantity) > 0n ? where(line) : null;
      if (!found) continue;
      const counts = notBelowZero(amount(quantity) - (elsewhere.get(refOf(ref)) ?? 0n));
      requested.set(refOf(ref), counts);
      found.supplies.push(supplyOf(neededBy ?? addDays(entered, daysOf(line.item)), counts, !submitted, 1, [number, which], { document: ref, for: line.for, request: true }));
    }
    for (const line of [...books.purchases].sort((a, b) => a.number - b.number || a.line - b.line)) {
      const { order, number, line: which, quantity, confirmed, expected, date, entered, request } = line;
      let counts = amount(quantity);
      if (!confirmed && request && bringsIt(line)) {
        const covered = smaller(counts, requested.get(refOf(request)) ?? 0n);
        requested.set(refOf(request), (requested.get(refOf(request)) ?? 0n) - covered);
        counts -= covered;
      }
      const says = expected ?? addDays(confirmed ? later(today, date) : entered, daysOf(line.item));
      if (amount(quantity) > 0n) where(line)?.supplies.push(supplyOf(says, counts, !confirmed, 0, [number, which], { document: { document: order, line: which }, for: line.for, moves: confirmed && !expected && date <= today }));
    }
    for (const level of activeLevels) {
      const found = where(level);
      if (found) found.minimum += amount(level.minimum);
    }
    for (const one of planned.values()) {
      if (one.minimum > 0n) one.needs.push(needOf(addDays(today, daysThrough(one.item.code)), MINIMUM, ['￿', 0], 'minimum', one.minimum, 0n));
    }
  };

  // ---- Rules 256 to 258: matching ----

  const inTurn = (a: Need, b: Need) => compare(a.day, b.day) || a.rank - b.rank || a.kind - b.kind
    || (typeof a.by[0] === 'number' ? a.by[0] - (b.by[0] as number) : compare(a.by[0], b.by[0] as string)) || a.by[1] - b.by[1];
  const byDay = (a: Supply, b: Supply) => compare(a.day, b.day) || Number(a.draft) - Number(b.draft) || a.rank - b.rank || a.by[0] - b.by[0] || a.by[1] - b.by[1];
  const give = (need: Need, supply: Supply, wanted: bigint) => {
    const part = smaller(wanted, supply.left);
    if (part <= 0n) return 0n;
    supply.left -= part;
    supply.covers.push({ need, quantity: part });
    need.covers.push(supply);
    return part;
  };
  /** Rule 258: raised to the smallest order, the next multiple and the item's decimals. */
  const raised = (item: PlanItem, quantity: bigint) => {
    const least = item.smallest === undefined ? quantity : quantity > amount(item.smallest) ? quantity : amount(item.smallest);
    return upTo(item.multiples === undefined ? least : upTo(least, amount(item.multiples)), stepOf(item));
  };

  /**
   * Rule 257: the work orders that make this item, as the named one does, and could come to wait for it. They still take the item from the place
   * it makes it into, or from one into which another of them makes it, over any number of them.
   */
  const couldWaitFor = (order: string, item: string): Set<string> => {
    const makers = books.workOrders.filter(({ product, quantity }) => product === item && amount(quantity) > 0n);
    const waiting = new Set<string>();
    const reached = makers.filter((one) => one.order === order).map(({ to }) => placeFor(to));
    for (const place of reached) {
      if (place === null) continue;
      for (const one of makers) {
        if (waiting.has(one.order) || !one.materials.some((material) => material.item === item && amount(material.quantity) > 0n && placeFor(material.warehouse) === place)) continue;
        waiting.add(one.order);
        reached.push(placeFor(one.to));
      }
    }
    return waiting;
  };

  /** Matches what is there and on order with the needs, and suggests the rest if the item can be planned. */
  const match = (one: Planned) => {
    const { item, needs, supplies, place } = one;
    needs.sort(inTurn);
    supplies.sort(byDay);
    const stock = supplyOf(today, one.usable, false, 0, [0, 0], {});
    let beyond = sum(needs.map(({ reserved }) => reserved)) - one.usable;
    for (const need of [...needs].reverse()) {
      const uncovered = beyond > 0n ? smaller(beyond, need.reserved) : 0n;
      beyond -= uncovered;
      need.open += uncovered;
      give(need, stock, need.reserved - uncovered);
    }
    for (const supply of supplies) {
      const need = supply.for && needs.find(({ ref }) => ref && refOf(ref) === refOf(supply.for!));
      if (need) need.open -= give(need, supply, need.open);
    }
    for (const need of needs) {
      const own = supplies.filter(({ workOrder }) => workOrder !== undefined && workOrder.order === need.ref?.document);
      const waiting = need.kind === WORK ? couldWaitFor(need.ref!.document, item.code) : new Set<string>();
      const others = supplies.filter((supply) => !own.includes(supply));
      const isLast = ({ workOrder }: Supply) => workOrder !== undefined && waiting.has(workOrder.order);
      const sources = [stock, ...others.filter((supply) => !isLast(supply)), ...others.filter(isLast)];
      // Rework: what its own order makes is no source while there is enough else, and the first one when there is not.
      if (sum(sources.map(({ left }) => left)) < need.open) sources.unshift(...own);
      for (const supply of sources) need.open -= give(need, supply, need.open);
    }

    for (const need of needs) need.missing = need.open;
    if (whyNot(item.code)) return;
    const days = item.days ?? 0;
    needs.forEach((first, index) => {
      for (const supply of one.suggested) first.missing -= give(first, supply, first.missing);
      if (first.missing <= 0n) return;
      const until = addDays(later(first.day, addDays(today, days)), item.together ?? 0);
      const quantity = raised(item, sum(needs.slice(index).filter(({ day }) => day <= until).map(({ missing }) => missing)));
      const on = counted(addDays(first.day, -days));
      const suggestion: Suggestion = {
        item: item.code, place, kind: item.by === 'making' ? 'make' : 'order', quantity: formatDecimal(quantity, EXACT_PLACES), neededOn: first.day, on,
        openedByMinimum: first.rank === MINIMUM && first.ref === undefined, readyOn: null, lateBy: 0, minimumOnly: false, waitsFor: [], for: [],
      };
      // For a minimum, or begun today because it is late already, it is another day every night, and so is what it asks for.
      const moves = first.says === null || first.kind === MINIMUM || addDays(first.says, -days) < today;
      const supply = supplyOf(addDays(on, days), quantity, false, 3, [0, 0], { suggestion, moves });
      one.suggested.push(supply);
      first.missing -= give(first, supply, first.missing);
    });
    for (const { suggestion, covers } of one.suggested) {
      suggestion!.minimumOnly = covers.every(({ need }) => need.rank === MINIMUM);
      suggestion!.for = covers.map(({ need }) => need.name);
    }
  };

  /**
   * Rule 260: every item after all that is made from it, by the bills. Rule 254 asks of a work order what it covers before its materials
   * are planned, so an item also waits for the products of work orders that use it, as long as something else can go first.
   */
  const inOrder = () => {
    const codes = [...items.keys()].filter(isPlanned).sort(compare);
    const [byBill, byOrder] = [new Map(codes.map((code) => [code, new Set(partsOf(code))])), new Map(codes.map((code) => [code, new Set<string>()]))];
    for (const { product, materials } of books.workOrders) for (const { item } of materials) if (item !== product && isPlanned(item)) byOrder.get(product)?.add(item);
    const countOf = (parts: Map<string, Set<string>>) => {
      const counts = new Map(codes.map((code) => [code, 0]));
      for (const those of parts.values()) for (const part of those) counts.set(part, counts.get(part)! + 1);
      return counts;
    };
    const [above, before] = [countOf(byBill), countOf(byOrder)];
    const free = new Set(codes.filter((code) => above.get(code) === 0));
    const clear = [...free].filter((code) => before.get(code) === 0);
    const order: string[] = [];
    while (free.size > 0) {
      const [next = [...free][0]] = clear.splice(0, 1);
      free.delete(next);
      order.push(next);
      for (const [parts, counts] of [[byBill, above], [byOrder, before]] as const) {
        for (const part of parts.get(next)!) {
          counts.set(part, counts.get(part)! - 1);
          if (above.get(part) === 0 && !order.includes(part)) free.add(part);
          if (free.has(part) && before.get(part) === 0 && !clear.includes(part)) clear.push(part);
        }
      }
    }
    return order;
  };

  const isFor = ({ ref }: Need, { order }: PlanWorkOrder, { line }: PlanMaterial) => ref !== undefined && ref.document === order && ref.line === line;
  const needsOf = (work: PlanWorkOrder) => work.materials.filter(({ item }) => item !== work.product).flatMap((material) => where(material)?.needs.filter((need) => isFor(need, work, material)) ?? []);

  // ---- Rule 259: when it is ready ----

  /** `null`: never, because of `waitsFor`. */
  interface When { day: Day | null; waitsFor: string[] }
  const latest = (whens: When[], first: Day): When => {
    const waitsFor = [...new Set(whens.flatMap((one) => one.waitsFor))].sort(compare);
    return { waitsFor, day: whens.some(({ day }) => day === null) ? null : whens.reduce((so, { day }) => later(so, day!), first) };
  };
  const readyOn = new Map<Supply, When>();
  const stuck: Plan['stuck'] = [];
  /** Needs of the materials of a work order or of a suggestion, with where they are planned. */
  const materialNeeds = new Map<object, { one: Planned; need: Need }[]>();
  const asksFor = (supply: Supply) => materialNeeds.get(supply.workOrder ?? supply.suggestion ?? supply) ?? [];
  const servedOn = (one: Planned, need: Need): When =>
    latest([...need.covers.map(ready), ...(need.missing > 0n ? [{ day: null, waitsFor: [one.item.code] }] : [])], today);

  const [index, low] = [new Map<Supply, number>(), new Map<Supply, number>()];
  const open: Supply[] = [];
  /** Looks at everything that a supply waits for first, and then at those together that wait for each other. */
  const visit = (supply: Supply) => {
    index.set(supply, index.size);
    low.set(supply, index.get(supply)!);
    open.push(supply);
    for (const next of asksFor(supply).flatMap(({ need }) => need.covers)) {
      if (!index.has(next)) visit(next);
      if (!readyOn.has(next)) low.set(supply, Math.min(low.get(supply)!, low.get(next)!));
    }
    if (low.get(supply) !== index.get(supply)) return;
    const ring = open.splice(open.indexOf(supply));
    const own = ring.filter((one) => asksFor(one).some(({ need }) => need.covers.includes(one)));
    if (ring.length > 1 || own.length > 0) waitForThemselves(ring, own);
    else readyOn.set(supply, whenMade(supply));
  };
  const whenMade = (supply: Supply): When => {
    const materials = asksFor(supply).map(({ one, need }) => ({ served: servedOn(one, need), on: need.day }));
    const { waitsFor, day } = latest(materials.map(({ served }) => served), today);
    const late = Math.max(0, ...materials.map(({ served, on }) => (served.day === null ? 0 : daysBetween(on, served.day))));
    return day === null ? { day, waitsFor } : { day: addDays(supply.day, late), waitsFor };
  };
  /** They are never ready. `own`: those of them that take from themselves. */
  const waitForThemselves = (ring: Supply[], own: Supply[]) => {
    const codeOf = ({ workOrder, suggestion }: Supply) => workOrder?.product ?? suggestion!.item;
    const first = ring.map(codeOf).sort(compare)[0];
    const named = ring.filter((one) => own.includes(one) || (ring.length > 1 && codeOf(one) === first));
    const orders = named.flatMap(({ workOrder }) => (workOrder ? [{ order: workOrder.order, item: workOrder.product }] : []));
    stuck.push(...orders, ...(orders.some(({ item }) => item === first) ? [] : [{ order: null, item: first }]));
    for (const one of ring) readyOn.set(one, { day: null, waitsFor: named.map(codeOf) });
    // What else they wait for.
    const others = ring.flatMap(asksFor).map(({ one, need }) => servedOn(one, need));
    const { waitsFor } = latest(others, today);
    for (const one of ring) readyOn.set(one, { day: null, waitsFor });
  };
  const ready = (supply: Supply): When => {
    if (!readyOn.has(supply)) visit(supply);
    return readyOn.get(supply)!;
  };
  const noteMaterials = (of: object, one: Planned, need: Need) => materialNeeds.set(of, [...(materialNeeds.get(of) ?? []), { one, need }]);

  // ---- Rule 261: messages ----

  const messagesFor = (one: Planned, supply: Supply): PlanMessage[] => {
    const { item, place } = one;
    const { covers, quantity, day, says, moves, draft, request } = supply;
    const days = item.days ?? 0;
    const first = covers.map(({ need }) => need).filter(({ rank }) => rank !== MINIMUM).sort(inTurn)[0] as Need | undefined;
    const asked = first?.day;
    const own = first && (first.says ?? first.day);
    const message = (kind: PlanMessage['kind'], would: string | null, isCounted = false): PlanMessage =>
      ({ restsOn: { day: moves ? null : says, would: isCounted ? null : would }, kind, ...supply.document!, item: item.code, place, quantity: shown(quantity), day: says, would });
    const found: PlanMessage[] = [];
    if (asked !== undefined && asked < day) found.push(message('needed earlier', own!, first!.says === null));
    else if (asked !== undefined && books.tooEarly !== null && asked > addDays(day, books.tooEarly) && covers.every(({ need }) => need.rank !== MINIMUM)) found.push(message('too early', own!, first!.says === null));
    if (quantity > 0n) {
      const enough = covers.length === 0 ? 0n : raised(item, sum(covers.map((cover) => cover.quantity)));
      if (enough === 0n) found.push(message('not needed', null));
      else if ((quantity - enough) * HUNDRED > quantity * amount(books.lessNeeded)) found.push(message('less needed', formatDecimal(enough, EXACT_PLACES)));
    }
    const isLater = own !== undefined && own > says;
    const orderBy = addDays(isLater ? own : says, -days);
    if ((draft || request) && orderBy < today) found.push(message('still a draft', orderBy, isLater && first!.says === null));
    return found;
  };

  const coverOf = ({ usable, needs, supplies, suggested }: Planned) =>
    usable + sum([...supplies, ...suggested].map(({ quantity }) => quantity)) - sum(needs.map(({ quantity }) => quantity));

  const all = (): Plan => {
    if (books.items.filter(({ planned: how }) => how === 'by need').length > MOST_ITEMS) refuse(262, `More than ${MOST_ITEMS} planned items`);
    readBooks();
    const rows = sum([...planned.values()].map(({ needs, supplies }) => BigInt(needs.length + supplies.length))) + sum([...bills.values()].map(({ lines }) => BigInt(lines.length)));
    if (rows > BigInt(MOST_ROWS)) refuse(262, `More than ${MOST_ROWS} needs, supplies and bill lines`);

    let suggested = 0;
    for (const code of inOrder()) {
      const here = [...planned.values()].filter(({ item }) => item.code === code);
      for (const one of here) {
        match(one);
        suggested += one.suggested.length;
        if (suggested > MOST_SUGGESTIONS) refuse(262, `More than ${MOST_SUGGESTIONS} suggestions`);
        // Rule 254: a work order that is only for a minimum passes that mark down, if its materials are still to be planned.
        for (const { workOrder, covers } of one.supplies) {
          if (!workOrder || covers.length === 0 || covers.some(({ need }) => need.rank !== MINIMUM)) continue;
          for (const need of needsOf(workOrder)) if (need.covers.length === 0) need.rank = MINIMUM;
        }
      }
      for (const one of here) {
        for (const { suggestion, moves } of one.suggested) {
          for (const { item, need } of materialsOf(suggestion!, moves)) {
            const material = at(item, one.place);
            material.needs.push(need);
            noteMaterials(suggestion!, material, need);
          }
        }
      }
    }
    for (const work of books.workOrders) {
      for (const material of work.materials) {
        const one = where(material);
        const need = one?.needs.find((of) => isFor(of, work, material));
        if (need) noteMaterials(work, one!, need);
      }
    }
    const everything = [...planned.values()].sort((a, b) => compare(a.item.code, b.item.code) || compare(a.place, b.place));
    for (const one of everything) {
      for (const supply of one.suggested) {
        const suggestion = supply.suggestion!;
        const { day, waitsFor } = ready(supply);
        Object.assign(suggestion, { readyOn: day, waitsFor: waitsFor.slice(0, MOST_NAMED), lateBy: day === null ? null : suggestion.minimumOnly ? 0 : Math.max(0, daysBetween(suggestion.neededOn, day)) });
      }
    }
    for (const one of everything) for (const supply of one.supplies) ready(supply);
    const late = everything.flatMap((one) => one.needs.flatMap((need): LateLine[] => {
      if (!need.sale) return [];
      const { order, line, customer, item } = need.sale;
      const { day: possible, waitsFor } = servedOn(one, need);
      const day = saleDay(need.sale) ?? today;
      return possible !== null && possible <= day ? [] : [{ order, line, customer, item, quantity: formatDecimal(need.quantity, EXACT_PLACES), day, possible, waitsFor: waitsFor.slice(0, MOST_NAMED) }];
    }));
    const couldNot = [...items.keys()].filter(isPlanned).sort(compare).flatMap((item) => {
      const why = whyNot(item);
      return why ? [{ item, why }] : [];
    });
    const isPlace = (place: string | null): place is string => place !== null;
    return {
      suggestions: everything.flatMap(({ suggested }) => suggested.map(({ suggestion }) => suggestion!)),
      messages: everything.flatMap((one) => one.supplies.flatMap((supply) => messagesFor(one, supply))),
      late,
      cover: everything.map((one) => ({ item: one.item.code, place: one.place, cover: shown(coverOf(one)), exact: formatDecimal(coverOf(one), EXACT_PLACES) })),
      couldNot,
      stuck: stuck.sort((a, b) => compare(a.item, b.item) || compare(a.order ?? '', b.order ?? '')),
      misses: couldNot.flatMap(({ item: of }) => [...new Set((bills.get(of)?.lines ?? []).map(({ item }) => item).filter(isPlanned))].sort(compare).map((item) => ({ item, of }))),
      places: Object.fromEntries([...new Set([...placed.values()].filter(isPlace))].sort(compare).map((place) => [place, [...placed].filter(([, of]) => of === place).map(([code]) => code).sort(compare)])),
      leftOut: [...placed].filter(([, place]) => place === null).map(([code]) => code).sort(compare),
    };
  };

  /** Rule 264: one item in one place as things are now, with what the active bills say of suggestions to make that are still open. */
  const alone = (item: string, place: string, open: OpenSuggestion[]) => {
    readBooks();
    const one = at(item, place);
    for (const suggestion of open) if (suggestion.place === place) one.needs.push(...materialsOf(suggestion).filter((of) => of.item === item).map(({ need }) => need));
    const own = sum(open.filter((of) => of.item === item && of.place === place).map(({ quantity }) => amount(quantity)));
    const cover = coverOf(one) + own;
    return { cover, plan: () => (match(one), one.suggested.map(({ suggestion }) => suggestion!)) };
  };

  /** What a suggestion to make this quantity asks for, of planned items only. */
  const materialsFor = (item: string, quantity: string) => materialsOf({ item, quantity, kind: 'make', place: '', neededOn: today, on: today, minimumOnly: false })
    .map(({ item: part, need }) => ({ item: part, quantity: formatDecimal(need.quantity, EXACT_PLACES) }));

  return { all, alone, materialsFor };
}
/** Rules 251 to 261 on what a run has read. */
export const workOut = (books: PlanBooks): Plan => createPlan(books).all();
