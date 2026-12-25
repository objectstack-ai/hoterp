import { defineJob } from '@objectstack/spec';
import { postingBody } from '../posting/posting.js';
import { RESERVING } from '../posting/reserving.js';

/**
 * Each line in a transaction of its own, so that nobody waits long for the run. In it everything is taken and read in the order that Confirm and
 * the deliveries have: the order, the lock row, what is free, the line. Materials of work orders wait in the same queue as lines of sales orders (rule 125 of
 * docs/stages/04/design.md).
 */
const SHARE_OUT = `
const started = Date.now();
const dayOf = await dayWhereTheCompanyIs();
const WAITING = [
  { of: 'sales_order', object: 'erp_sales_order_line', open: 'open_quantity', fields: ['promised_on'], waiting: { status: 'confirmed', reserve_stock: 'when_confirmed' } },
  { of: 'work_order', object: 'erp_work_order_material', open: 'still_needed_quantity', fields: [], waiting: { status: 'released', reserve_stock: 'when_released' } },
];
const kindOf = (line) => WAITING.find(({ of }) => line[of]);

const linesThatWait = async () => {
  const lines = [];
  for (const { of, object, open, fields, waiting } of WAITING)
    for (let some; !some || some.length === 1000; ) {
      some = await ctx.api.object(object).find({
        where: { id: { $gt: some ? some[some.length - 1].id : '' }, [open]: { $gt: 0 }, [of]: waiting },
        fields: ['id', of, 'line_number', 'item', 'warehouse', 'base_unit', open, 'reserved_quantity', ...fields],
        orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
      });
      lines.push(...some.filter((line) => waitsFor(line) > 0));
    }
  return lines;
};
/** Answers how much is still free at the line's place, or undefined when its order does not wait any more. */
const serve = (one) => ctx.api.transaction(async () => {
  const today = dayOf(Date.now()); // a run may go on past midnight
  const { of, object, waiting } = kindOf(one);
  if ((await ctx.api.object('erp_' + of).update({ status: waiting.status }, { multi: true, where: { id: one[of], ...waiting } })) !== 1) return undefined;
  const line = await ctx.api.object(object).findOne({ where: { id: one.id } });
  if (!line || !waitsFor(line)) return undefined;
  await lockStock(placesOf([line]), today);
  const wanted = waitsFor(line);
  const [more] = await shareFree([line], today);
  if (!more) return { taken: 0 };
  await ctx.api.object(object).update({ id: line.id, reserved_quantity: fromWhole(more.reserved) });
  return { taken: more.reserved - whole(line.reserved_quantity || 0), wanted };
}, { require: true });

let failed;
const late = () => Date.now() - started > 480_000;
for (let served = 1; served > 0 && !late();) {
  served = 0;
  const lines = await linesThatWait();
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
 * Rule 43 of docs/stages/02/design.md: every ten minutes the lines that wait take what has become free, the line promised earliest first. The materials
 * of a work order wait with them, by the day on which it starts.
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
