import type { JobContext } from '@objectstack/spec/system';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf } from '../days.js';
import { holdAtSharingOut } from '../money/credit-limit.js';
import { fromWhole, whole } from '../quantities.js';
import { inChunks } from '../records.js';
import { byTurn, turnOf, type OrderOfTurn, type Turn } from './in-turn.js';
import { createMissingBalances, lockStock } from './posting.js';
import { placeOf, reservedIn, usableIn, type Place } from './reserved.js';
import { placesOf, shareFree, waitsFor, type Reservable } from './reserving.js';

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
    of: 'sales_order', object: 'erp_sales_order_line', open: 'open_quantity', fields: ['promised_on', 'customer'],
    reserves: { status: 'confirmed', reserve_stock: 'when_confirmed' }, told: ['first_confirmed_at'],
  },
  {
    of: 'work_order', object: 'erp_work_order_material', open: 'still_needed_quantity', fields: [],
    reserves: { status: 'released', reserve_stock: 'when_released' }, told: ['first_released_at', 'start_on'],
  },
] satisfies Omit<Kind, 'waiting'>[]).map((kind) => ({
  ...kind,
  // The first by the index. A material of an order that was released before materials were reserved may still hold nothing at all.
  waiting: { [kind.open]: { $gt: 0 }, $or: [{ reserved_quantity: { $lt: { $field: kind.open } } }, { reserved_quantity: null }], warehouse: { $ne: null } },
}));
const kindOf = (line: Waiting) => KINDS.find(({ of }) => line[of])!;
const AT_ONCE = 5000;
const PAGE = 1000;

/** Where a line or a material waits and something is free. The database adds up, so a place where nothing is free costs no line. */
const placesToServe = async (ctx: Ctx, failedAt: Set<string>) => {
  const waiting = new Map<string, Place>();
  for (const { object, waiting: where } of KINDS)
    for (const { item, warehouse } of await rowsOf(ctx, object).aggregate({ where, groupBy: ['item', 'warehouse'], aggregations: [{ function: 'count', alias: 'lines' }] }))
      waiting.set(placeOf({ item, warehouse }), { item, warehouse });
  const places = [...waiting.values()];
  const [usable, reserved] = [await usableIn(ctx, places, dayOf(ctx, Date.now())), await reservedIn(ctx, places)];
  return places.filter((place) => !failedAt.has(placeOf(place)) && (usable.get(placeOf(place)) || 0) > (reserved.get(placeOf(place)) || 0));
};
/** Those of the lines of one kind whose order reserves by itself, each with its turn. */
const withTurn = async (ctx: Ctx, lines: Row[], { of, open, reserves, told }: Kind): Promise<Waiting[]> => {
  const orders = new Map<string, Row>();
  for (const ids of inChunks([...new Set(lines.map((line) => line[of]))], 500))
    for (const order of await rowsOf(ctx, 'erp_' + of).find({ where: { id: { $in: ids }, ...reserves }, fields: ['id', 'order_number', ...told], limit: 500 })) orders.set(order.id, order);
  return lines.filter((line) => orders.has(line[of])).map((line) => {
    const { id, item, warehouse, base_unit, reserved_quantity, customer } = line;
    return { id, [of]: line[of], customer, item, warehouse, base_unit, [open]: line[open], reserved_quantity, turn: turnOf(line as Row & { line_number: number }, orders.get(line[of]) as Row & OrderOfTurn) } as Waiting;
  });
};
/** The first lines and materials whose turn it is at these places. However many wait, a page of them and twice `AT_ONCE` are in memory. */
const firstInTurn = async (ctx: Ctx, places: Place[]) => {
  const isFree = new Set(places.map(placeOf));
  const oneOf = (field: keyof Place) => ({ $in: [...new Set(places.map((place) => place[field]))] });
  const there = places.length > 200 ? {} : { item: oneOf('item'), $and: [{ warehouse: oneOf('warehouse') }] };
  let queue: Waiting[] = [];
  for (const kind of KINDS)
    for (let some: Row[] | undefined; !some || some.length === PAGE; ) {
      some = await rowsOf(ctx, kind.object).find({
        where: { id: { $gt: some ? some[some.length - 1].id : '' }, ...kind.waiting, ...there },
        fields: ['id', kind.of, 'line_number', 'item', 'warehouse', 'base_unit', kind.open, 'reserved_quantity', ...kind.fields],
        orderBy: [{ field: 'id', order: 'asc' }], limit: PAGE,
      }) as Row[];
      queue.push(...(await holdAtSharingOut(ctx, await withTurn(ctx, some.filter((line) => isFree.has(placeOf(line as Row & Place))), kind))));
      if (queue.length > 2 * AT_ONCE) queue = queue.sort(byTurn).slice(0, AT_ONCE);
    }
  return queue.sort(byTurn).slice(0, AT_ONCE);
};
/** Answers how much is still free at the line's place, or undefined when its order does not wait any more. */
const serve = (ctx: Ctx, one: Waiting) => ctx.api.transaction(async () => {
  const today = dayOf(ctx, Date.now()); // a run may go on past midnight
  const { of, object, reserves } = kindOf(one);
  if ((await rowsOf(ctx, 'erp_' + of).update({ status: reserves.status }, { multi: true, where: { id: one[of], ...reserves } })) !== 1) return undefined;
  const line = await rowsOf(ctx, object).findOne({ where: { id: one.id } }) as (Row & Reservable) | null;
  if (!line || !waitsFor(line)) return undefined;
  await lockStock(ctx, placesOf([line]), today);
  const wanted = waitsFor(line);
  const [more] = await shareFree(ctx, [line], today);
  if (!more) return { taken: 0 };
  await rowsOf(ctx, object).update({ id: line.id, reserved_quantity: fromWhole(more.reserved) });
  return { taken: more.reserved - whole(line.reserved_quantity || 0), wanted };
}, { require: true });

/**
 * The job of rule 43 of docs/stages/02/design.md. Each line in a transaction of its own, so that nobody waits long for the run. In it everything is taken and read in the order that Confirm and
 * the deliveries have: the order, the lock row, what is free, the line. Materials of work orders wait in the same queue as lines of sales orders (rule 125 of
 * docs/stages/04/design.md).
 */
export const shareOutFreeStock = async (ctx: JobContext) => {
  const started = Date.now();
  let failed: unknown;
  /** Where a line could not be written in this run. Other places go on without it, and the next run tries it again. */
  const failedAt = new Set<string>();
  const late = () => Date.now() - started > 480_000;
  for (let goesOn = true; goesOn && !late();) {
    goesOn = false;
    const places = await placesToServe(ctx, failedAt);
    const isFree = new Set(places.map(placeOf));
    const queue = places.length ? await firstInTurn(ctx, places) : [];
    await createMissingBalances(ctx, [], placesOf(queue));
    for (const line of queue) {
      if (!isFree.has(placeOf(line))) continue;
      // What is served stays served. The next run goes on with whose turn it is then, so that nobody who comes later is served first.
      if (late()) break;
      try {
        const { taken, wanted }: { taken?: number; wanted?: number } = (await serve(ctx, line)) || {};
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
  if (failed) throw failed; // after everybody else was served: the job's history shows it
};
