import { defineJob } from '@objectstack/spec';
import { HOLD_AT_SHARING_OUT } from '../money/credit-limit.js';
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
const dayOf = await dayWhereTheCompanyIs();
const waiting = { status: 'confirmed', reserve_stock: 'when_confirmed' };

const linesThatWait = async () => {
  const lines = [];
  for (let last = ''; ;) {
    const some = await Line.find({
      where: { id: { $gt: last }, open_quantity: { $gt: 0 }, sales_order: waiting },
      fields: ['id', 'sales_order', 'line_number', 'item', 'warehouse', 'base_unit', 'open_quantity', 'reserved_quantity', 'promised_on', 'customer'],
      orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    });
    lines.push(...some.filter((line) => waitsFor(line) > 0));
    if (some.length < 1000) return lines;
    last = some[some.length - 1].id;
  }
};
/** Answers how much is still free at the line's place, or undefined when its order does not wait any more. */
const serve = ({ id, sales_order }) => ctx.api.transaction(async () => {
  const today = dayOf(Date.now()); // a run may go on past midnight
  if ((await Order.update({ status: 'confirmed' }, { multi: true, where: { id: sales_order, ...waiting } })) !== 1) return undefined;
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
const late = () => Date.now() - started > 480_000;
for (let served = 1; served > 0 && !late();) {
  served = 0;
  let lines = await linesThatWait();${HOLD_AT_SHARING_OUT}
  const places = placesOf(lines);
  const [usable, reserved] = [await usableIn(places, dayOf(Date.now())), await reservedIn(places)];
  const isFree = new Set(places.map(placeOf).filter((place) => (usable.get(place) || 0) > (reserved.get(place) || 0)));
  const queue = await inTurn(lines.filter((line) => isFree.has(placeOf(line))));
  await createMissingBalances([], placesOf(queue));
  for (const line of queue) {
    if (!isFree.has(placeOf(line))) continue;
    // The next run starts from the top, so that nobody who comes later is served first.
    if (late()) break;
    try {
      const { taken, wanted } = (await serve(line)) || {};
      if (taken) served++;
      // It got less than it waits for, so nothing is left. What comes in from here on is this line's first: in the next round.
      if (taken < wanted || taken === 0) isFree.delete(placeOf(line));
    } catch (error) {
      failed ??= error;
      isFree.delete(placeOf(line));
    }
  }
}
if (failed) throw failed; // after everybody else was served: the job's history shows it
`;

// The limit is the job's: the platform takes none in the body of a job.
const { timeoutMs: _, ...body } = postingBody(RESERVING + SHARE_OUT);

/**
 * Rule 43 of docs/stages/02/design.md: every ten minutes the lines that wait take what has become free, the line promised earliest first.
 *
 * A run goes on while it can serve somebody, and stops by itself after eight minutes. Several servers on one database may run it at the same moment:
 * each line is read again when its order and its goods are held, so what is free is given once.
 *
 * ⛔ It is switched off until the app is on a version of the platform that gives the body of a job a transaction (objectstack-ai/objectstack#44521 and
 * hoterp#129). 19.0.0 runs it without one and does not say so: it would hold no lock, and could give the same goods to two orders. Only `enabled: false`
 * protects the stock there. Part 2A is not accepted before this job runs.
 */
export const ShareOutFreeStock = defineJob({
  name: 'erp_share_out_free_stock',
  label: 'Share Out Free Stock',
  description: 'Reserves what has become free for the orders that wait, every ten minutes.',
  enabled: false,
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000, // the longest a job may run
  body,
});
