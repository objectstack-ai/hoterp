import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf } from '../days.js';
import { holdAtSharingOut } from '../money/credit-limit.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, inChunks } from '../records.js';
import { byTurn, turnOf, type OrderOfTurn, type Turn } from './in-turn.js';
import { createMissingBalances, lockStock } from './posting.js';
import { placeOf, reservedIn, usableIn, type Place } from './reserved.js';
import { dayOfLine, dayOfWork, daysAhead, placesOf, plusDays, shareFree, waitsFor, waitsForDay, type Reservable } from './reserving.js';

/** A line of a sales order or a material of a work order that waits, with its turn. It names its order. */
type Waiting = Place & Reservable & { id: string; warehouse: string; turn: Turn; customer?: string | null; sales_order?: string; work_order?: string };
interface Kind {
  of: 'sales_order' | 'work_order';
  object: 'erp_sales_order_line' | 'erp_work_order_material';
  /** The field with what it waits for. */
  open: 'open_quantity' | 'still_needed_quantity';
  fields: string[];
  /** What is true of an order that takes what comes in, and what else its turn is told by. */
  reserves: Record<'status' | 'reserve_stock', string>;
  told: string[];
  waiting: Record<string, unknown>;
}

// ⛔ No condition on what the order of a line says: for a job the platform may ask for the orders first, and that ends at a thousand.
const KINDS: Kind[] = ([
  {
    of: 'sales_order', object: 'erp_sales_order_line', open: 'open_quantity', fields: ['promised_on', 'wanted_on', 'customer'],
    reserves: { status: 'confirmed', reserve_stock: 'when_confirmed' }, told: ['first_confirmed_at'],
  },
  {
    of: 'work_order', object: 'erp_work_order_material', open: 'still_needed_quantity', fields: [],
    reserves: { status: 'released', reserve_stock: 'when_released' }, told: ['first_released_at', 'start_on', 'due_on', 'product'],
  },
] satisfies Omit<Kind, 'waiting'>[]).map((kind) => ({
  ...kind,
  // The first by the index. A material of an order that was released before materials were reserved may still hold nothing at all.
  waiting: { [kind.open]: { $gt: 0 }, $or: [{ reserved_quantity: { $lt: { $field: kind.open } } }, { reserved_quantity: null }], warehouse: { $ne: null } },
}));
const kindOf = (line: Waiting) => KINDS.find(({ of }) => line[of])!;
const AT_ONCE = 5000;
const PAGE = 1000;

/** Rule 266 of docs/stages/05/design.md, as the settings have it in this round: only what is due in so many days has its turn. Null when everything has. */
type Ahead = number | null;
/** Which lines of a kind wait and have their turn. The day of a material is on its order: `withTurn` looks at that. */
const waitingOf = (ctx: Ctx, { of, waiting }: Kind, ahead: Ahead): Record<string, unknown> => {
  if (!ahead || of !== 'sales_order') return waiting;
  const inTime = { $lte: plusDays(dayOf(ctx, Date.now()), ahead) };
  return { ...waiting, $and: [{ $or: [{ promised_on: inTime }, { promised_on: null, wanted_on: null }, { promised_on: null, wanted_on: inTime }] }] };
};
/** Of these work orders, those whose day is near enough. */
const near = async (ctx: Ctx, orders: Row[], ahead: Ahead) => {
  if (!ahead) return orders;
  const products = await byId(ctx, 'erp_item', orders.map((order) => order.product), ['days_to_get_it']);
  return orders.filter((order) => !waitsForDay(dayOfWork(order, products.get(order.product)?.days_to_get_it), dayOf(ctx, Date.now()), ahead));
};

/** Where a line or a material waits and something is free. The database adds up, so a place where nothing is free costs no line. */
const placesToServe = async (ctx: Ctx, failedAt: Set<string>, ahead: Ahead) => {
  const waiting = new Map<string, Place>();
  for (const kind of KINDS)
    for (const { item, warehouse } of await rowsOf(ctx, kind.object).aggregate({ where: waitingOf(ctx, kind, ahead), groupBy: ['item', 'warehouse'], aggregations: [{ function: 'count', alias: 'lines' }] }))
      waiting.set(placeOf({ item, warehouse }), { item, warehouse });
  const places = [...waiting.values()];
  const [usable, reserved] = [await usableIn(ctx, places, dayOf(ctx, Date.now())), await reservedIn(ctx, places)];
  return places.filter((place) => !failedAt.has(placeOf(place)) && (usable.get(placeOf(place)) || 0) > (reserved.get(placeOf(place)) || 0));
};
/** Those of the lines of one kind whose order reserves by itself, each with its turn. */
const withTurn = async (ctx: Ctx, lines: Row[], { of, open, reserves, told }: Kind, ahead: Ahead): Promise<Waiting[]> => {
  const orders = new Map<string, Row>();
  for (const ids of inChunks([...new Set(lines.map((line) => line[of]))], 500)) {
    const found = (await rowsOf(ctx, 'erp_' + of).find({ where: { id: { $in: ids }, ...reserves }, fields: ['id', 'order_number', ...told], limit: 500 })) as Row[];
    for (const order of of === 'work_order' ? await near(ctx, found, ahead) : found) orders.set(order.id, order);
  }
  return lines.filter((line) => orders.has(line[of])).map((line) => {
    const { id, item, warehouse, base_unit, reserved_quantity, customer } = line;
    return { id, [of]: line[of], customer, item, warehouse, base_unit, [open]: line[open], reserved_quantity, turn: turnOf(line as Row & { line_number: number }, orders.get(line[of]) as Row & OrderOfTurn) } as Waiting;
  });
};
/** The first lines and materials whose turn it is at these places. However many wait, a page of them and twice `AT_ONCE` are in memory. */
const firstInTurn = async (ctx: Ctx, places: Place[], ahead: Ahead) => {
  const isFree = new Set(places.map(placeOf));
  const oneOf = (field: keyof Place) => ({ $in: [...new Set(places.map((place) => place[field]))] });
  const there = places.length > 200 ? [] : [{ item: oneOf('item'), warehouse: oneOf('warehouse') }];
  let queue: Waiting[] = [];
  for (const kind of KINDS) {
    const { $and = [], ...waiting } = waitingOf(ctx, kind, ahead) as { $and?: object[] };
    for (let some: Row[] | undefined; !some || some.length === PAGE; ) {
      some = await rowsOf(ctx, kind.object).find({
        where: { id: { $gt: some ? some[some.length - 1].id : '' }, ...waiting, $and: [...$and, ...there] },
        fields: ['id', kind.of, 'line_number', 'item', 'warehouse', 'base_unit', kind.open, 'reserved_quantity', ...kind.fields],
        orderBy: [{ field: 'id', order: 'asc' }], limit: PAGE,
      }) as Row[];
      queue.push(...(await holdAtSharingOut(ctx, await withTurn(ctx, some.filter((line) => isFree.has(placeOf(line as Row & Place))), kind, ahead))));
      if (queue.length > 2 * AT_ONCE) queue = queue.sort(byTurn).slice(0, AT_ONCE);
    }
  }
  return queue.sort(byTurn).slice(0, AT_ONCE);
};
/** Answers how much is still free at the line's place, or undefined when its order does not wait any more. */
const serve = (ctx: Ctx, one: Waiting, ahead: Ahead) => ctx.api.transaction(async () => {
  const today = dayOf(ctx, Date.now()); // a run may go on past midnight
  const { of, object, reserves } = kindOf(one);
  if ((await rowsOf(ctx, 'erp_' + of).update({ status: reserves.status }, { multi: true, where: { id: one[of], ...reserves } })) !== 1) return undefined;
  const line = await rowsOf(ctx, object).findOne({ where: { id: one.id } }) as (Row & Reservable) | null;
  if (!line || !waitsFor(line)) return undefined;
  // Its day may have been changed since it was put in the queue.
  if (of === 'sales_order' && waitsForDay(dayOfLine(line), today, ahead)) return undefined;
  if (of === 'work_order' && ahead && !(await near(ctx, [(await ctx.api.object('erp_work_order').findOne({ where: { id: line.work_order } })) as Row], ahead)).length) return undefined;
  await lockStock(ctx, placesOf([line]), today);
  const wanted = waitsFor(line);
  const [more] = await shareFree(ctx, [line], today);
  if (!more) return { taken: 0 };
  await rowsOf(ctx, object).update({ id: line.id, reserved_quantity: fromWhole(more.reserved) });
  return { taken: more.reserved - whole(line.reserved_quantity || 0), wanted };
}, { require: true });

/**
 * The orders show from which day on they reserve (`reservesFrom` in src/objects/order-lines.ts), and learn here that the settings have changed. What was delivered in full waits for nothing. One by
 * one, so that no two wait for each other. Answers the first error: the others learn of it all the same.
 */
const tellOrders = async (ctx: Ctx, ahead: Ahead, late: () => boolean) => {
  let failed: unknown;
  const other = ahead ? { $or: [{ reserve_days_ahead: null }, { reserve_days_ahead: { $ne: ahead } }] } : { reserve_days_ahead: { $ne: null } };
  for (const { of, reserves } of KINDS) {
    const undone = of === 'sales_order' ? { delivered: { $ne: 'all' } } : {};
    for (let some: Row[] | undefined; !some || some.length === 500; ) {
      some = (await rowsOf(ctx, 'erp_' + of).find({
        where: { id: { $gt: some ? some[some.length - 1].id : '' }, ...reserves, ...undone, ...other }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 500,
      })) as Row[];
      for (const { id } of some) {
        if (late()) return failed;
        try {
          await rowsOf(ctx, 'erp_' + of).update({ id, reserve_days_ahead: ahead });
        } catch (error) {
          failed ??= error;
        }
      }
    }
  }
  return failed;
};

/**
 * The job of rule 43 of docs/stages/02/design.md. Each line in a transaction of its own, so that nobody waits long for the run. In it everything is taken and read in the order that Confirm and
 * the deliveries have: the order, the lock row, what is free, the line. Materials of work orders wait in the same queue as lines of sales orders (rule 125 of
 * docs/stages/04/design.md). What waits for its day has no turn yet (rule 266 of docs/stages/05/design.md).
 */
export const shareOutFreeStock = async (ctx: JobContext) => {
  const started = Date.now();
  let failed: unknown;
  /** Where a line could not be written in this run. Other places go on without it, and the next run tries it again. */
  const failedAt = new Set<string>();
  const late = () => Date.now() - started > 480_000;
  let ahead: Ahead = null;
  for (let goesOn = true; goesOn && !late();) {
    goesOn = false;
    ahead = await daysAhead(ctx);
    const places = await placesToServe(ctx, failedAt, ahead);
    const isFree = new Set(places.map(placeOf));
    const queue = places.length ? await firstInTurn(ctx, places, ahead) : [];
    await createMissingBalances(ctx, [], placesOf(queue));
    for (const line of queue) {
      if (!isFree.has(placeOf(line))) continue;
      // What is served stays served. The next run goes on with whose turn it is then, so that nobody who comes later is served first.
      if (late()) break;
      try {
        const { taken, wanted }: { taken?: number; wanted?: number } = (await serve(ctx, line, ahead)) || {};
        if (taken) goesOn = true;
        // It got less than it waits for, so nothing is left. What comes in from here on is this line's first: in the next round.
        if (taken! < wanted! || taken === 0) isFree.delete(placeOf(line));
      } catch (error) {
        failed ??= error;
        failedAt.add(placeOf(line));
        isFree.delete(placeOf(line));
        goesOn = true; // without this place
      }
    }
  }
  const untold = await tellOrders(ctx, ahead, late);
  failed ??= untold;
  if (failed) throw failed; // after everybody else was served: the job's history shows it
};
