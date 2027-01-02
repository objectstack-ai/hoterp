import type { AppRecord } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { inPages, many } from '../pages.js';
import { readInto, type Carrying } from './carrying.js';
import type { Making } from './circles.js';
import { asMakings, CONVERSION } from './lines-of-conversions.js';
import { bothOn, madeAround, notMet } from './order-making.js';
import { grouped, inParts, moment, newMap, rowsBy, sortedBy, writeAll } from './reading.js';

/** Which work orders the costing job works out, and in what order: rule 133 of docs/stages/04/design.md. */

/** How many orders one round takes. The job keeps them all in its memory. */
export const MOST_ORDERS = 20_000;
export type DueOrder = Pick<AppRecord<'erp_work_order'>, 'id' | 'product' | 'order_number' | 'organization_id' | 'first_released_at' | 'finished_on' | 'made_quantity'> & {
  due: boolean;
  /** Its Release as this run read it at the beginning. Null for one that something else led the run to: of that it knows no level by its materials. */
  revision: number | null;
  /** Whether it was released since its expected cost was worked out. */
  released: boolean;
  /** Whether the job has settled its Finish already, and nothing about the order itself is another one since. */
  settled: boolean;
  /** Empty also after its turn in a run that was stopped. */
  looked_at?: unknown;
};
const NAMED = ['product', 'order_number', 'organization_id', 'first_released_at', 'finished_on', 'made_quantity'] as const;

/** Whether an order changed after the job looked at it: every posting for it, Release, Finish and Reopen write it. */
export const isOrderDue = (order: { updated_at?: unknown }, cost: { looked_at?: unknown } | undefined, before: number) => !(cost?.looked_at && moment(cost.looked_at) - before >= moment(order.updated_at));

/**
 * Of these orders, those of which the job has settled the Finish already, that were not released since and of which no outside work has another cost since. By what is stored and not by the clock, which another server can have
 * a little differently. Nothing is in progress of an order once its Finish is settled. ⛔ Not by *Looked At*: where a run was stopped, some of them have none yet, and if they took their turns once more, a run could be over before it came to a new one.
 */
const settledOf = async (ctx: Ctx, orders: { id: string; finished_on?: unknown; revision?: unknown }[], costs: Map<string, Pick<AppRecord<'erp_work_order_cost'>, 'revision' | 'in_progress' | 'outside'>>) => {
  const settled = orders.filter(({ id, finished_on, revision }) => finished_on && costs.has(id) && costs.get(id)!.revision === revision && (costs.get(id)!.in_progress ?? null) === null).map(({ id }) => id);
  const outside = newMap<string, number>();
  if (settled.length) for (const row of await ctx.api.object('erp_outside_cost').aggregate({ where: { work_order: { $in: settled } }, groupBy: ['work_order'], aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }] })) outside.set(row.work_order, Number(row.total));
  return new Set(settled.filter((id) => Math.abs((outside.get(id) ?? 0) - Number(costs.get(id)!.outside ?? 0)) < 0.0001));
};

/** Every order that was released once and is due. One whose outside work has no price also when an exchange rate was entered since, at `rated`: that can be what is missing. Answers whether there are more. */
export const dueOrders = async (ctx: Ctx, before: number, rated: number, each: (order: DueOrder) => unknown) => {
  let found = 0;
  await inPages(ctx, 'erp_work_order', { revision: { $gt: 0 } }, [...NAMED, 'revision', 'updated_at'], async (orders) => {
    if (found >= MOST_ORDERS) return;
    const costs = new Map((await rowsBy(ctx, 'erp_work_order_cost', 'work_order', orders.map(({ id }) => id), ['work_order', 'looked_at', 'revision', 'outside_missing', 'in_progress', 'outside'])).map((cost) => [cost.work_order, cost]));
    const isDue = (order: (typeof orders)[number], cost = costs.get(order.id)) => isOrderDue(order, cost, before) || Boolean(cost?.outside_missing && isOrderDue({ updated_at: new Date(rated) }, cost, before));
    const due = orders.filter((order) => isDue(order));
    const settled = await settledOf(ctx, due, costs);
    for (const order of due) {
      found++;
      const { updated_at: _, revision, ...named } = order;
      const cost = costs.get(order.id);
      each({ ...named, revision: revision ?? null, due: true, released: cost?.revision !== revision, settled: settled.has(order.id), looked_at: cost?.looked_at });
    }
  });
  return found >= MOST_ORDERS;
};
export const ordersById = async (ctx: Ctx, ids: string[]): Promise<DueOrder[]> => (await rowsBy(ctx, 'erp_work_order', 'id', ids, [...NAMED])).map((order) => ({ ...order, revision: null, due: false, released: false, settled: false }));
export const lookedAt = async (ctx: Ctx, orders: string[], looked_at: string) => {
  for (const some of inParts(orders, 200)) await ctx.api.object('erp_work_order_cost').update({ looked_at }, many({ work_order: { $in: some } }));
};

/** How many steps of making each of these items is from what is bought, as far as the job has seen its orders. What something was converted into is as far as that. Nothing for one that no order makes. */
export const levelsOf = async (ctx: Ctx, items: string[], levels: Map<string, number>) => {
  const asked = new Set(items.filter((item) => !levels.has(item)));
  const pairs: { item: string; product: string }[] = [];
  for (let fresh = [...asked]; fresh.length;) {
    const rows = await rowsBy(ctx, 'erp_item_made_from', 'product', fresh, ['item', 'product'], { converted: true });
    pairs.push(...rows);
    fresh = [...new Set(rows.map(({ item }) => item))].filter((item) => !levels.has(item) && !asked.has(item));
    for (const item of fresh) asked.add(item);
  }
  for (const some of inParts([...asked], 200))
    for (const row of await ctx.api.object('erp_work_order_cost').aggregate({ where: { item: { $in: some } }, groupBy: ['item'], aggregations: [{ function: 'max', field: 'making_level', alias: 'level' }] }))
      levels.set(row.item, Number(row.level) || 1);
  for (let more = pairs.length > 0; more;) {
    more = false;
    // ⛔ Only of what was asked now: the levels of the others stay as the run began with them.
    for (const { item, product } of pairs) if (asked.has(product) && (levels.get(item) ?? 0) > (levels.get(product) ?? 0)) more = Boolean(levels.set(product, levels.get(item)!));
  }
};

/**
 * The levels of what these orders make: one above the highest of their materials, and the same for all items that these orders make from each other, as in rework. What was ever
 * made from them gets a higher level with them, and that is written down before any of them is worked out.
 *
 * ⛔ Also for orders that have nothing new: a later run puts an order that it wakes on the level that its product has here, and a new order above it must come after it, or it would be expected to cost what its material was
 * worth before, and that would stay.
 *
 * Answers the circles in which an order needs its expected cost or has a report without one: there the orders take turns. And the items of those circles, which are valued once before, so that there is a cost to expect; and
 * `not_met`, what their reports made that has no cost yet, or one that is still to be taken back.
 */
export const readLevels = async (ctx: Ctx, orders: DueOrder[], levels: Map<string, number>, carrying: Carrying) => {
  const from = new Map<string, Set<string>>(orders.map(({ product }) => [product, new Set()]));
  const of = new Map(orders.map((order) => [order.id, order]));
  // A circle can go through what orders made that have nothing new.
  await readInto(ctx, carrying.into, new Set(from.keys()));
  for (const [item, products] of carrying.into) for (const one of products) from.set(one, (from.get(one) ?? new Set()).add(item));
  const uses = newMap<string, Set<string>>();
  for (const some of inParts([...of.keys()], 1000))
    for (const material of await rowsBy(ctx, 'erp_work_order_material', 'work_order', some, ['work_order', 'item', 'required_quantity', 'used_quantity'])) {
      const { item } = material;
      const { id, product } = of.get(material.work_order)!;
      from.get(product)!.add(item);
      // ⛔ What is used counts from the beginning (carrying.ts). Learned order by order, the circle would be another one after every turn, and all its documents be read anew for each.
      if (Number(material.used_quantity)) carrying.into.get(item)?.add(product);
      // Only of what is made: what is bought is in no circle.
      if (needs(of.get(id)!, material) && from.has(item)) uses.set(id, (uses.get(id) ?? new Set()).add(item));
    }
  await levelsOf(ctx, [...new Set([...from].flatMap(([product, items]) => [product, ...items]))], levels);
  const circles = inCircles(from);
  const circle = placesIn(circles);
  const higher = newMap<number, string[]>();
  for (const items of circles) {
    let level = 1;
    for (const item of items) level = Math.max(level, levels.get(item) ?? 0, ...[...from.get(item)!].filter((one) => circle.get(one) !== circle.get(item)).map((one) => 1 + (levels.get(one) ?? 0)));
    for (const item of items) {
      if (levels.has(item) && levels.get(item)! < level) higher.set(level, [...(higher.get(level) ?? []), item]);
      levels.set(item, level);
    }
  }
  // In parts: an item can have more orders than the platform takes in one write. Where a run is stopped between two parts, the rest of an item stays lower: only the highest level of its rows counts.
  const Costs = ctx.api.object('erp_work_order_cost');
  for (const [making_level, items] of higher)
    for (const some of inParts(items, 200))
      for (let [lower, last] = [1000, '']; lower === 1000;) {
        const rows = await Costs.find({ where: { item: { $in: some }, making_level: { $lt: making_level }, id: { $gt: last } }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
        lower = rows.length;
        last = rows.at(-1)?.id ?? '';
        if (lower) await writeAll(ctx, 'erp_work_order_cost', rows, { making_level }, { making_level: { $lt: making_level } });
      }
  const all = [...uses].map(([id, items]) => ({ order: of.get(id)!, items: [...items].filter((item) => circle.get(item) === circle.get(of.get(id)!.product)) })).filter(({ items }) => items.length);
  const not_met = await notMet(ctx, all.map(({ order }) => order.id));
  const reported = new Set(not_met.filter(({ reversed }) => !reversed).map(({ order }) => order));
  const round = all.filter(({ order }) => order.released || reported.has(order.id));
  const taking_turns = [...new Set(round.map(({ order }) => circles[circle.get(order.product)!]))];
  return { not_met, first: new Set(taking_turns.flat()), circles: taking_turns };
};

/** Whether an order cannot be worked out before those that made this material: it needs some, or it is finished and used some. A Finish of an order that made nothing settles no report. */
const needs = ({ finished_on, made_quantity }: DueOrder, { required_quantity, used_quantity }: { required_quantity?: unknown; used_quantity?: unknown }) =>
  Number(required_quantity) || (finished_on && Number(made_quantity) && Number(used_quantity));

/**
 * The turns that orders take in these circles (rule 130): in what order the job works them out when what one of them made is a material of another, directly or over others. `unmet`: the orders with a report that has no
 * cost yet, or one that is still to be taken back.
 */
export const newTurns = (circles: string[][], unmet: Set<string>) => {
  const circle = placesIn(circles);
  const taken: (InCircle & { released: number; number: string })[] = [];
  /** Whether they take a turn, or only have their place between the others. */
  const known = newMap<string, boolean>();
  /** Those that need something of their circle and have only their cost so far to be worked out. ⛔ They take no turn: with them orders would go round in a circle that is none, and the one released first would come before what it is made from. */
  const waiting = new Set<string>();
  const hasTurn = ({ id, released, finished_on, made_quantity }: DueOrder) => released || unmet.has(id) || Boolean(finished_on && Number(made_quantity));
  /** What of the turns is worked out by now. ⛔ No more of it than is asked for: a run that began with all of a large circle would have less time for the turns. */
  let order: InCircle[] = [];
  let left: Iterator<InCircle> | null = null;
  let next = 0;
  /** By an item of a circle, what was converted into it by conversions in force. */
  let converted: Map<string, Set<string>> | null = null;
  return {
    has: (id: string) => known.get(id) ?? false,
    waits: (id: string) => waiting.has(id),
    /**
     * Lets those of these orders in that need something of their circle, or are finished and used it, and of which the run works out the expected cost, values a report or settles the Finish. A Finish of an order that made
     * nothing takes no turn.
     *
     * `begins`: when a run begins, one that is settled takes none either. ⛔ But it has its place: it had its turn in a run that was stopped, and without it those that are left would come in another order than in one run.
     */
    async take(ctx: Ctx, orders: DueOrder[], begins = false) {
      const of = new Map(orders.filter(({ id, product }) => circle.has(product) && !known.get(id)).map((one) => [one.id, one]));
      const items = grouped((await rowsBy(ctx, 'erp_work_order_material', 'work_order', of.keys(), ['work_order', 'item', 'required_quantity', 'used_quantity']))
        .filter(({ work_order, item, required_quantity, used_quantity }) => circle.get(item) === circle.get(of.get(work_order)!.product) && needs(of.get(work_order)!, { required_quantity, used_quantity })), ({ work_order }) => work_order);
      if (items.size) converted ??= await convertedInto(ctx, circles.flat());
      for (const [id, some] of items) {
        const one = of.get(id)!;
        if (!hasTurn(one)) {
          waiting.add(id);
          continue;
        }
        const placed = known.has(id);
        known.set(id, !begins || !one.settled || unmet.has(id));
        if (placed) continue;
        const { product, order_number, first_released_at } = one;
        // An order comes after those whose product was converted into what it needs, directly or over others.
        const needed = new Set(some.map(({ item }) => item));
        for (const item of needed) for (const other of converted!.get(item) ?? []) needed.add(other);
        taken.push({ id, product, items: [...needed], released: first_released_at ? moment(first_released_at) : 0, number: order_number ?? '' });
        left = null;
      }
    },
    /** The first of these orders, and what it needs of its circle. Every one of them has been let in: another one would be looked for without end. */
    first(these: Set<string>): InCircle {
      if (!left) [left, order, next] = [turnsOf(sortedBy(taken, ({ released }) => released, ({ number }) => number)), [], 0];
      for (const _ of taken) {
        if (next === order.length) for (const one of [left.next()]) if (!one.done) order.push(one.value);
        next %= order.length;
        if (these.has(order[next].id)) return order[next];
        next++;
      }
      throw new Error(`None of these orders takes a turn: ${[...these].slice(0, 5).join(', ')}`);
    },
  };
};

const convertedInto = async (ctx: Ctx, items: string[]) => {
  const into = newMap<string, Set<string>>();
  const pairs = await rowsBy(ctx, 'erp_item_made_from', 'product', items, ['product'], { converted: true });
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'item', pairs.map(({ product }) => product), ['source_record'], { source_object: CONVERSION, quantity: { $gt: 0 }, reverses: null });
  for (const { product, made, used } of await asMakings(ctx, new Set(rows.map(({ source_record }) => source_record)))) if (!made[0].reversed) into.set(product, new Set([...(into.get(product) ?? []), ...used.map(({ item }) => item)]));
  return into;
};

interface InCircle {
  id: string;
  product: string;
  items: string[];
}
/** Rule 130: an order comes after those that make its materials. Where they go round in a circle the first of them comes first, and the others follow as if it were not there. `orders`: the one released first is the first. */
export function* turnsOf(orders: InCircle[]): Generator<InCircle> {
  /** What is left, the next at the end. ⛔ No function that calls itself: a circle can have thousands of orders, and they come out one at a time. */
  const open: { some: InCircle[]; circle?: Set<string> }[] = [{ some: orders }];
  for (let one; (one = open.pop());) {
    const { some, circle } = one;
    if (!circle) {
      const from = new Map<string, Set<string>>(some.map(({ product }) => [product, new Set()]));
      for (const { product, items } of some) for (const item of items) from.get(product)!.add(item);
      const circles = inCircles(from).reverse();
      const at = placesIn(circles);
      const own = grouped(some, ({ product }) => String(at.get(product)));
      circles.forEach((items, i) => open.push({ some: own.get(String(i))!, circle: new Set(items) }));
      continue;
    }
    const inside = ({ items }: InCircle) => items.some((item) => circle.has(item));
    yield* some.filter((order) => !inside(order));
    const round = some.filter(inside);
    // As long as another one makes the same of the same, nothing changes for those that are left.
    const kinds = round.map(({ product, items }) => [product, ...[...items].sort()].join(' '));
    let taken = 0;
    while (taken < round.length) {
      yield round[taken];
      if (!kinds.includes(kinds[taken++], taken)) break;
    }
    if (taken < round.length) open.push({ some: round.slice(taken) });
  }
}

/** In which of these circles each item is. */
const placesIn = (circles: string[][]) => new Map(circles.flatMap((items, i) => items.map((item) => [item, i] as const)));
/** The items that can become each other, each circle after those that it is made from: the way of Tarjan. An item that is in no circle is one by itself. */
export const inCircles = (from: Map<string, Set<string>>) => {
  const [seen, lowest] = [newMap<string, number>(), newMap<string, number>()];
  const [path, on] = [[] as string[], new Set<string>()];
  const circles: string[][] = [];
  // ⛔ No function that calls itself: a chain of some thousand items, each made from the next, is deeper than a job may go.
  const open: { item: string; left: Iterator<string> }[] = [];
  const begin = (item: string) => {
    seen.set(item, seen.size);
    lowest.set(item, seen.get(item)!);
    path.push(item);
    on.add(item);
    open.push({ item, left: from.get(item)!.values() });
  };
  const lower = (item: string, other: string) => void lowest.set(item, Math.min(lowest.get(item)!, lowest.get(other)!));
  for (const first of from.keys()) {
    if (!seen.has(first)) begin(first);
    while (open.length) {
      const { item, left } = open.at(-1)!;
      const { value: one, done } = left.next();
      if (!done) {
        if (on.has(one)) lower(item, one);
        else if (from.has(one) && !seen.has(one)) begin(one);
        continue;
      }
      open.pop();
      if (lowest.get(item) === seen.get(item)) {
        const circle = path.splice(path.lastIndexOf(item));
        for (const other of circle) on.delete(other);
        circles.push(circle);
      } else lower(open.at(-1)!.item, item);
    }
  }
  return circles;
};

/** When this order took items round on a day (rule 133): all items that were made on such a day and can be of that circle, and the first day. */
export const circleOf = async (ctx: Ctx, making: Making): Promise<{ items: string[]; day: string }> => {
  const days = bothOn(making);
  const none = { items: [], day: '' };
  if (!days.size) return none;
  const around = await madeAround(ctx, making.product, days);
  if (!around.some(({ used }) => used.some(({ item, day }) => item === making.product && days.has(day)))) return none;
  return { items: [...new Set(around.map(({ product }) => product))], day: [...days].sort()[0] };
};
