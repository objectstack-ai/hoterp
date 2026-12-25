import { defineJob } from '@objectstack/spec';
import { postingBody } from '../posting/posting.js';
import { RESERVING } from '../posting/reserving.js';

/**
 * Each line in a transaction of its own, so that nobody waits long for the run. In it everything is taken and read in the order that Confirm and
 * the deliveries have: the order, the lock row, what is free, the line.
 */
const SHARE_OUT = `
const started = Date.now();
const Order = ctx.api.object('erp_sales_order');
const Line = ctx.api.object('erp_sales_order_line');
// ⛔ No condition on what the order of a line says: for a job the platform may ask for the orders first, and that ends at a thousand.
const waiting = { open_quantity: { $gt: 0 }, reserved_quantity: { $lt: { $field: 'open_quantity' } }, warehouse: { $ne: null } }; // the first by the index
const reserves = { status: 'confirmed', reserve_stock: 'when_confirmed' };
const AT_ONCE = 5000;
const PAGE = 1000;

/** Where a line waits and something is free. The database adds up, so a place where nothing is free costs no line. */
const placesToServe = async () => {
  const places = await Line.aggregate({ where: waiting, groupBy: ['item', 'warehouse'], aggregations: [{ function: 'count', alias: 'lines' }] });
  const [usable, reserved] = [await usableIn(places, dayOf(Date.now())), await reservedIn(places)];
  return places.filter((place) => !failedAt.has(placeOf(place)) && (usable.get(placeOf(place)) || 0) > (reserved.get(placeOf(place)) || 0));
};
/** Those of the lines whose order reserves by itself, each with its turn. */
const withTurn = async (lines) => {
  const orders = new Map();
  for (const ids of inChunks([...new Set(lines.map((line) => line.sales_order))], 500))
    for (const order of await Order.find({ where: { id: { $in: ids }, ...reserves }, fields: ['id', 'order_number', 'first_confirmed_at'], limit: 500 })) orders.set(order.id, order);
  return lines.filter((line) => orders.has(line.sales_order)).map(({ id, sales_order, line_number, item, warehouse, base_unit, open_quantity, reserved_quantity, promised_on }) =>
    ({ id, sales_order, item, warehouse, base_unit, open_quantity, reserved_quantity, turn: turnOf({ line_number, promised_on }, orders.get(sales_order)) }));
};
/** The first lines whose turn it is at these places. However many wait, a page of them and twice \`AT_ONCE\` are in memory. */
const firstInTurn = async (places) => {
  const isFree = new Set(places.map(placeOf));
  const oneOf = (field) => ({ $in: [...new Set(places.map((place) => place[field]))] });
  const there = places.length > 200 ? {} : { item: oneOf('item'), $and: [{ warehouse: oneOf('warehouse') }] };
  let queue = [];
  for (let last = ''; ;) {
    const some = await Line.find({
      where: { id: { $gt: last }, ...waiting, ...there },
      fields: ['id', 'sales_order', 'line_number', 'item', 'warehouse', 'base_unit', 'open_quantity', 'reserved_quantity', 'promised_on'],
      orderBy: [{ field: 'id', order: 'asc' }], limit: PAGE,
    });
    queue.push(...(await withTurn(some.filter((line) => isFree.has(placeOf(line))))));
    const isLast = some.length < PAGE;
    if (isLast || queue.length > 2 * AT_ONCE) queue = queue.sort(byTurn).slice(0, AT_ONCE);
    if (isLast) return queue;
    last = some[some.length - 1].id;
  }
};
/** Answers how much is still free at the line's place, or undefined when its order does not wait any more. */
const serve = ({ id, sales_order }) => ctx.api.transaction(async () => {
  const today = dayOf(Date.now()); // a run may go on past midnight
  if ((await Order.update({ status: 'confirmed' }, { multi: true, where: { id: sales_order, ...reserves } })) !== 1) return undefined;
  const line = await Line.findOne({ where: { id } });
  if (!line || !waitsFor(line)) return undefined;
  await lockStock(placesOf([line]), today);
  const wanted = waitsFor(line);
  const [more] = await shareFree([line], today);
  if (!more) return { taken: 0 };
  await Line.update({ id, reserved_quantity: fromWhole(more.reserved) });
  return { taken: more.reserved - whole(line.reserved_quantity), wanted };
}, { require: true });

let failed;
/** Where a line could not be written. It keeps nobody else waiting: the rest of its place has its turn in the next run. */
const failedAt = new Set();
const late = () => Date.now() - started > 480_000;
for (let goesOn = true; goesOn && !late();) {
  goesOn = false;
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
if (failed) throw failed; // after everybody else was served: the job's history shows it
`;

// The limit is the job's: the platform takes none in the body of a job.
const { timeoutMs: _, ...posting } = postingBody(RESERVING + SHARE_OUT);
const body = { ...posting, memoryMb: 64 };

/**
 * Rule 43 of docs/stages/02/design.md: every ten minutes the lines that wait take what has become free, the line promised earliest first.
 *
 * A run serves the first 5,000 lines whose turn it is, then the next, as long as it can serve somebody. It stops by itself after eight minutes, and the next one goes
 * on where it ended: whoever was served does not wait any more. Several servers on one database may run it at the same moment: each line is read again when its
 * order and its goods are held, so what is free is given once.
 */
export const ShareOutFreeStock = defineJob({
  name: 'erp_share_out_free_stock',
  label: 'Share Out Free Stock',
  description: 'Reserves what has become free for the orders that wait, every ten minutes.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000, // the longest a job may run
  body,
});
