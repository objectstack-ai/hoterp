import { defineJob } from '@objectstack/spec';
import { HOLD_AT_SHARING_OUT } from '../money/credit-limit.js';
import { postingBody } from '../posting/posting.js';
import { RESERVING } from '../posting/reserving.js';

/**
 * Each line in a transaction of its own, so that nobody waits long for the run. In it everything is taken and read in the order that Confirm and
 * the deliveries have: the order, the lock row, what is free, the line. Materials of work orders wait in the same queue as lines of sales orders (rule 125 of
 * docs/stages/04/design.md). What waits for its day has no turn yet (rule 266 of docs/stages/05/design.md).
 */
const SHARE_OUT = `
const started = Date.now();
// ⛔ No condition on what the order of a line says: for a job the platform may ask for the orders first, and that ends at a thousand.
const KINDS = [
  {
    of: 'sales_order', object: 'erp_sales_order_line', open: 'open_quantity', fields: ['promised_on', 'wanted_on', 'customer'],
    reserves: { status: 'confirmed', reserve_stock: 'when_confirmed' }, told: ['first_confirmed_at'],
  },
  {
    of: 'work_order', object: 'erp_work_order_material', open: 'still_needed_quantity', fields: [],
    reserves: { status: 'released', reserve_stock: 'when_released' }, told: ['first_released_at', 'start_on', 'due_on', 'product'],
  },
].map((kind) => ({
  ...kind,
  // The first by the index. A material of an order that was released before materials were reserved may still hold nothing at all.
  waiting: { [kind.open]: { $gt: 0 }, $or: [{ reserved_quantity: { $lt: { $field: kind.open } } }, { reserved_quantity: null }], warehouse: { $ne: null } },
}));
/** Rule 266, as the settings have it in this round. */
let ahead = null;
/** Which lines of a kind wait and have their turn. The day of a material is on its order: \`withTurn\` looks at that. */
const waitingOf = ({ of, waiting }) => {
  if (!ahead || of !== 'sales_order') return waiting;
  const inTime = { $lte: plusDays(dayOf(Date.now()), ahead) };
  return { ...waiting, $and: [{ $or: [{ promised_on: inTime }, { promised_on: null, wanted_on: null }, { promised_on: null, wanted_on: inTime }] }] };
};
/** Of these work orders, those whose day is near enough. */
const near = async (orders) => {
  if (!ahead) return orders;
  const products = await byId('erp_item', orders.map((order) => order.product), ['days_to_get_it']);
  return orders.filter((order) => !waitsForDay(dayOfWork(order, products.get(order.product)?.days_to_get_it), dayOf(Date.now()), ahead));
};
const kindOf = (line) => KINDS.find(({ of }) => line[of]);
const AT_ONCE = 5000;
const PAGE = 1000;

/** Where a line or a material waits and something is free. The database adds up, so a place where nothing is free costs no line. */
const placesToServe = async () => {
  const waiting = new Map();
  for (const kind of KINDS)
    for (const { item, warehouse } of await ctx.api.object(kind.object).aggregate({ where: waitingOf(kind), groupBy: ['item', 'warehouse'], aggregations: [{ function: 'count', alias: 'lines' }] }))
      waiting.set(placeOf({ item, warehouse }), { item, warehouse });
  const places = [...waiting.values()];
  const [usable, reserved] = [await usableIn(places, dayOf(Date.now())), await reservedIn(places)];
  return places.filter((place) => !failedAt.has(placeOf(place)) && (usable.get(placeOf(place)) || 0) > (reserved.get(placeOf(place)) || 0));
};
/** Those of the lines of one kind whose order reserves by itself, each with its turn. */
const withTurn = async (lines, { of, open, reserves, told }) => {
  const orders = new Map();
  for (const ids of inChunks([...new Set(lines.map((line) => line[of]))], 500)) {
    const found = await ctx.api.object('erp_' + of).find({ where: { id: { $in: ids }, ...reserves }, fields: ['id', 'order_number', ...told], limit: 500 });
    for (const order of of === 'work_order' ? await near(found) : found) orders.set(order.id, order);
  }
  return lines.filter((line) => orders.has(line[of])).map((line) => {
    const { id, item, warehouse, base_unit, reserved_quantity, customer } = line;
    return { id, [of]: line[of], customer, item, warehouse, base_unit, [open]: line[open], reserved_quantity, turn: turnOf(line, orders.get(line[of])) };
  });
};
/** The first lines and materials whose turn it is at these places. However many wait, a page of them and twice \`AT_ONCE\` are in memory. */
const firstInTurn = async (places) => {
  const isFree = new Set(places.map(placeOf));
  const oneOf = (field) => ({ $in: [...new Set(places.map((place) => place[field]))] });
  const there = places.length > 200 ? [] : [{ item: oneOf('item'), warehouse: oneOf('warehouse') }];
  let queue = [];
  for (const kind of KINDS) {
    const { $and = [], ...waiting } = waitingOf(kind);
    for (let some; !some || some.length === PAGE; ) {
      some = await ctx.api.object(kind.object).find({
        where: { id: { $gt: some ? some[some.length - 1].id : '' }, ...waiting, $and: [...$and, ...there] },
        fields: ['id', kind.of, 'line_number', 'item', 'warehouse', 'base_unit', kind.open, 'reserved_quantity', ...kind.fields],
        orderBy: [{ field: 'id', order: 'asc' }], limit: PAGE,
      });
      let lines = await withTurn(some.filter((line) => isFree.has(placeOf(line))), kind);${HOLD_AT_SHARING_OUT}
      queue.push(...lines);
      if (queue.length > 2 * AT_ONCE) queue = queue.sort(byTurn).slice(0, AT_ONCE);
    }
  }
  return queue.sort(byTurn).slice(0, AT_ONCE);
};
/** Answers how much is still free at the line's place, or undefined when its order does not wait any more. */
const serve = (one) => ctx.api.transaction(async () => {
  const today = dayOf(Date.now()); // a run may go on past midnight
  const { of, object, reserves } = kindOf(one);
  if ((await ctx.api.object('erp_' + of).update({ status: reserves.status }, { multi: true, where: { id: one[of], ...reserves } })) !== 1) return undefined;
  const line = await ctx.api.object(object).findOne({ where: { id: one.id } });
  if (!line || !waitsFor(line)) return undefined;
  // Its day may have been changed since it was put in the queue.
  if (of === 'sales_order' && waitsForDay(dayOfLine(line), today, ahead)) return undefined;
  if (of === 'work_order' && ahead && !(await near([await ctx.api.object('erp_work_order').findOne({ where: { id: line.work_order } })])).length) return undefined;
  await lockStock(placesOf([line]), today);
  const wanted = waitsFor(line);
  const [more] = await shareFree([line], today);
  if (!more) return { taken: 0 };
  await ctx.api.object(object).update({ id: line.id, reserved_quantity: fromWhole(more.reserved) });
  return { taken: more.reserved - whole(line.reserved_quantity || 0), wanted };
}, { require: true });

let failed;
/** Where a line could not be written in this run. Other places go on without it, and the next run tries it again. */
const failedAt = new Set();
const late = () => Date.now() - started > 480_000;
for (let goesOn = true; goesOn && !late();) {
  goesOn = false;
  ahead = await daysAhead();
  const places = await placesToServe();
  const isFree = new Set(places.map(placeOf));
  const queue = places.length ? await firstInTurn(places) : [];
  await createMissingBalances([], placesOf(queue));
  for (const line of queue) {
    if (!isFree.has(placeOf(line))) continue;
    // What is served stays served. The next run goes on with whose turn it is then, so that nobody who comes later is served first.
    if (late()) break;
    try {
      const { taken, wanted } = (await serve(line)) || {};
      if (taken) goesOn = true;
      // It got less than it waits for, so nothing is left. What comes in from here on is this line's first: in the next round.
      if (taken < wanted || taken === 0) isFree.delete(placeOf(line));
    } catch (error) {
      failed ??= error;
      failedAt.add(placeOf(line));
      isFree.delete(placeOf(line));
      goesOn = true; // without this place
    }
  }
}

/** The orders show from which day on they reserve (\`reservesFrom\` in src/objects/order-lines.ts), and learn here that the settings have changed. What was delivered in full waits for nothing. One by one, so that no two wait for each other. */
const tellOrders = async () => {
  const other = ahead ? { $or: [{ reserve_days_ahead: null }, { reserve_days_ahead: { $ne: ahead } }] } : { reserve_days_ahead: { $ne: null } };
  for (const { of, reserves } of KINDS) {
    const undone = of === 'sales_order' ? { delivered: { $ne: 'all' } } : {};
    for (let some; !some || some.length === 500; ) {
      some = await ctx.api.object('erp_' + of).find({ where: { id: { $gt: some ? some[some.length - 1].id : '' }, ...reserves, ...undone, ...other }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 500 });
      for (const { id } of some) {
        if (late()) return;
        try {
          await ctx.api.object('erp_' + of).update({ id, reserve_days_ahead: ahead });
        } catch (error) {
          failed ??= error; // the others learn of it all the same
        }
      }
    }
  }
};
await tellOrders();
if (failed) throw failed; // after everybody else was served: the job's history shows it
`;

// The limit is the job's: the platform takes none in the body of a job.
const { timeoutMs: _, ...posting } = postingBody(RESERVING + SHARE_OUT);
const body = { ...posting, memoryMb: 64 };

/**
 * Rule 43 of docs/stages/02/design.md: every ten minutes the lines that wait take what has become free, the line promised earliest first. The materials
 * of a work order wait with them, by the day on which it starts. With *reserve at most n days ahead* in the settings, what is due later waits for its day.
 *
 * A run serves the first 5,000 lines whose turn it is, then the next, as long as it can serve somebody. It stops by itself after eight minutes, and the next one goes
 * on where it ended: whoever was served does not wait any more. Several servers on one database may run it at the same moment: each line is read again when its
 * order and its goods are held, so what is free is given once.
 */
export const ShareOutFreeStock = defineJob({
  name: 'erp_share_out_free_stock',
  label: 'Share Out Free Stock',
  description: 'Reserves what has become free for the orders that wait and whose day is near enough, every ten minutes.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000, // the longest a job may run
  body,
});
