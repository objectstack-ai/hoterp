import type { AppRecord } from '@objectstack/spec/data';
import type { JobContext } from '@objectstack/spec/system';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { onOneServer } from '../one-server.js';
import { NOT_MOVED_WITHIN } from '../only-moved.js';
import { inPages, many, mixed } from '../pages.js';
import { hasMany, JOINED, valueItem, type Figures, type LeftOut } from './average.js';
import { fromEarlierVersions, SAYS_ITS_VERSION } from './earlier-versions.js';
import { holdBehind } from './holding.js';
import { everConverted, valueJoined } from './joined.js';
import { grouped, moment, newMap, pagesBy, rowsBy, textOf } from './reading.js';
import { outsideWithoutCost } from './outside-expected.js';
import { valueOutsideLines } from './outside-costs.js';
import { valueMovementLines, valueOrderLines, type Source } from './value-rows.js';
import { FOR_ORDERS, ordersBehind } from './order-making.js';
import { judgedAnew, madeFrom, newCarrying, type Carrying } from './carrying.js';
import { leftOut, workOutOrders, type Round, type WorkedOut } from './order-figures.js';
import { circleOf, dueOrders, levelsOf, lookedAt, MOST_ORDERS, newTurns, ordersById, readLevels, type DueOrder } from './order-levels.js';
import { ALL, firstNewDay, isDue, isLeftOut, lastPosted, lastRate, RUNS, STILL_NEW } from './waiting.js';

/**
 * The costing job: rule 80 and *How it is posted* of docs/stages/03/design.md.
 *
 * - One item in one transaction, so that a run that is stopped half way has valued some items, and none by half. First its row of `erp_item_cost` is taken, on condition that nobody has valued the item since it
 *   was looked at. One server works at a time (src/logic/one-server.ts): what one has read, the other would not know that it is out of date.
 * - An item is due when something about it was posted after its *Valued Through* less two minutes: a posting says when it was made and can be seen only when it is done. Valuing an item twice changes nothing.
 * - What came in for an order in another currency has no cost while there is no exchange rate for it. An item with such goods is worked out like any other and does not count as valued: its *Valued Through* stays
 *   empty. It is tried again when something about it is posted, by the next run after somebody entered or changed a rate, and every night.
 * - An item that an earlier version valued says that a cost is missing, and `erp_goods_without_cost` does not say of which goods. It is worked out once more from the first of them on.
 * - An item that a version before rule 129 of docs/stages/04/design.md valued is worked out once more from the first day on which some of it came back from a work order. The same with goods that went back, which left
 *   at the average before *What goes back* of rule 77: from the first day on which such goods had come in. An item whose last known cost is nothing is worked out once more from its first day, to know whether that tells a cost.
 * - Items that conversions join are valued in one transaction: joined.ts.
 * - A run stops after eight of its ten minutes, and the next one goes on. An item that cannot be valued does not keep the others from it: it is in the log, and the run has failed in the end.
 * - A run can also be ended from outside while it is at an item, and then it can say nothing. So an item with very many rows is counted before it is valued (`runs_ended`). When two runs ended at it, the others leave it out
 *   and fail with its name, and the run of the night tries it once more after everything else.
 *
 * ⚠ The moments are those of the servers that post and of the one that runs the job: a body cannot ask the database for the time. Their clocks have to agree within 60 seconds, which README.md tells whoever installs it.
 */
const MINUTE = 60_000;
/** Orders that have more reports and issues together than this are not worked out at once. */
const DOCUMENTS_AT_ONCE = 200;
type ItemCost = AppRecord<'erp_item_cost'>;
type ItemRow = Pick<AppRecord<'erp_item'>, 'id' | 'code' | 'base_unit' | 'organization_id'>;
const itemRows = (ctx: Ctx, items: string[]): Promise<ItemRow[]> => rowsBy(ctx, 'erp_item', 'id', items, ['code', 'base_unit', 'organization_id']);
interface Run {
  ctx: JobContext;
  /** By how much what was posted before an item was valued counts as new, in milliseconds. */
  before: number;
  /** Whether it looks for an exchange rate that was missing. */
  again: boolean;
  until: number;
  currencies: Map<unknown, string | null>;
  /** The documents whose goods got their first value rows in this run already, by id: with the exchange rates of which moment. */
  seen: Map<string, number>;
  /** When an exchange rate was entered last. */
  rated: number;
  carrying: Carrying;
  /** The items that were not valued, those of which an order was not worked out or waits for the next run, and everything that was ever made from them. */
  broken: Set<string>;
  /** Whether it is the turn of the items at which runs ended: the run of the night tries them after everything else. */
  at_last: boolean;
  /** Why the first of what was not worked out was not. */
  failure: any;
}

/** Every ten minutes. */
export const workOutCosts = (ctx: JobContext) => workOutCostsWith(ctx, false);
/**
 * Once a night, for what a server posted that hung for longer, or whose clock was wrong: every item that something was posted about since a day before it was valued. And every item under *Costs missing*.
 */
export const workOutCostsAgain = (ctx: JobContext) => workOutCostsWith(ctx, true);

const workOutCostsWith = (ctx: JobContext, again: boolean) =>
  onOneServer(ctx, 'work_out_costs', again, (held, asked) => workOutAll(held, asked ? { before: 24 * 60 * MINUTE, again: true } : { before: STILL_NEW, again: false }));

const workOutAll = async (ctx: JobContext, { before, again }: Pick<Run, 'before' | 'again'>) => {
  const until = Date.now() + 8 * MINUTE;
  const run: Run = { ctx, before, again, until, currencies: newMap(), seen: newMap(), rated: await lastRate(ctx), carrying: newCarrying(), broken: new Set(), at_last: false, failure: undefined };
  // What did not fit into one round is found by the next one.
  while (await valueAll(run)) {
    if (Date.now() > until || run.failure) break;
    run.carrying = newCarrying();
    run.broken = new Set();
  }
  run.at_last = true;
  // ⛔ After everything else, because the run may end here. The next one finds what else is new by it.
  if (again) for (const [i, row] of (await putLast(ctx)).entries()) {
    // When everything else took all of the time, there is a little for one of them.
    run.until = Math.max(until, Date.now() + (i ? 0 : 1_000));
    if (!(await valueSome(run, [row], { from: newMap(), for_now: newMap(), without: () => undefined }, async () => undefined))) failed(run, notWorkedOut(row.code!), new Error('No time was left for it.'));
  }
  if (run.failure) throw run.failure;
};

/**
 * The items that the runs leave out. Read here and not where they are met: a run whose time is over has not met them all. A run may end at the first of them, night after night: every try is counted, so those with the fewest
 * come first and each has its turn.
 */
const putLast = async (ctx: Ctx): Promise<ItemRow[]> => {
  const costs = await ctx.api.object('erp_item_cost').find({ where: { runs_ended: { $gte: RUNS } }, fields: ['id', 'item'], orderBy: [{ field: 'runs_ended', order: 'asc' }, { field: 'id', order: 'asc' }], limit: 200 });
  const items = new Map((await itemRows(ctx, costs.map(({ item }) => item))).map((row) => [row.id, row]));
  return costs.flatMap(({ item }) => items.get(item) ?? []);
};

interface Due {
  /** The first day that is worked out again, whatever was posted since. */
  from: Map<string, string>;
  /**
   * Rule 130 of docs/stages/04/design.md, for an item of a circle in which orders take turns: what was made by those that have not had theirs. What such an item is worth for now says nothing about what was posted, so it
   * stays due until all of them have had their turn, also when the run is stopped before.
   *
   * Nothing for one with `many` rows once the turns are over: only `without` nothing can it be worked out in parts (average.ts). As at night, what the orders that still wait have made is then worth the average of its day until they have their turn.
   */
  without(item: string, many: boolean): LeftOut | undefined;
  /** The items that were valued like that, each from its first day on. Null when it was from the first movement. */
  for_now: Map<string, string | null>;
}
/** `orders`: the work orders that used the item and to which it is worth something else now. */
type Valued = { item: string; orders: string[]; cost: { id: string; looked_at: string } };

/** Values those of these items that are due, each in a transaction of its own. Answers false when the time of the run is over. */
const valueSome = async (run: Run, items: ItemRow[], { from, for_now, without }: Due, done: (valued: Valued) => Promise<unknown>) => {
  const { ctx, before, again, until, currencies, seen, rated } = run;
  const Costs = ctx.api.object('erp_item_cost');
  const newest = await lastPosted(ctx, { item: { $in: items.map(({ id }) => id) } });
  const costs = new Map((await rowsBy(ctx, 'erp_item_cost', 'item', newest.keys(), [...KEPT])).map((cost) => [cost.item, cost]));
  /** Of these, those that are worked out again from a day on although nothing is new: what an earlier version worked out in another way, and what this run asks for. */
  const againFrom = async (some: ItemCost[]) => {
    const old = await fromEarlierVersions(ctx, some);
    for (const { item } of some) if (from.has(item) && !(old.get(item)! <= from.get(item)!)) old.set(item, from.get(item)!);
    return old;
  };
  const old = await againFrom([...costs.values()]);
  for (const { id } of items) if (from.has(id) && !old.has(id)) old.set(id, from.get(id)!);
  // ⛔ From when it was looked at last: an item that was valued `without` something says it was valued earlier (valueOne), and must not go back one more day every night that an order of its circle waits.
  const beforeOf = (cost?: ItemCost) => Math.max(STILL_NEW, before - (cost?.valued_through && cost.looked_at ? Math.max(0, moment(cost.looked_at) - moment(cost.valued_through)) : 0));
  const isNew = (item: string, last: number) => isDue(costs.get(item), last, beforeOf(costs.get(item)));
  const waitsForRate = (item: string) => costs.get(item)?.cost_missing && !costs.get(item)!.valued_through && isNew(item, rated);
  const due = items.filter(({ id }) => newest.has(id) && (isNew(id, newest.get(id)!) || old.has(id) || waitsForRate(id) || (again && costs.get(id)?.cost_missing)));
  const converted = await everConverted(ctx, due.map(({ id }) => id));
  const joined = new Set<string>();
  for (const row of mixed(due)) {
    const { id, code, base_unit, organization_id } = row;
    if (Date.now() > until) return false;
    // Valued together with an item before it.
    if (joined.has(id)) continue;
    const runs_ended = Number(costs.get(id)?.runs_ended ?? 0);
    if (isLeftOut(costs.get(id)) && !run.at_last) {
      if (!again) failed(run, notWorkedOut(code), new Error(`${RUNS} runs ended while they were at it, so it is tried once a night only.`));
      run.broken.add(id);
      continue;
    }
    let marked: string | undefined;
    /** The run goes on, so it did not end here. At night every try stays counted, or an item that fails each time would be before the others every night. */
    const unmark = async () => { if (marked && !run.at_last) await Costs.update({ runs_ended }, many({ id: marked })); };
    // Nothing has a cost, and no item counts as valued, until the company has chosen its currency.
    if (!currencies.has(organization_id)) currencies.set(organization_id, await companyCurrency(ctx, organization_id));
    if (!currencies.get(organization_id)) continue;
    try {
      // Before the transaction: in it, two servers that make the row at once would lose what else they did.
      if (!costs.has(id)) await Costs.insert({ item: id, unit: base_unit, ...(organization_id && { organization_id }) }).catch(unlessThere);
      const cost = costs.get(id) ?? (await Costs.findOne({ where: { item: id }, fields: ['id', 'item', 'valued_through', 'organization_id'] }))!;
      // ⛔ Before anything is read for it. A rate that is entered from now on may be missed, so it is new for the next run, whoever writes the row later.
      const looked_at = textOf();
      // Before the transaction, which would take it back: a run that ends in the middle of an item says nothing any more.
      const many_rows = run.at_last || (await hasMany(ctx, id));
      if (many_rows || converted.has(id)) {
        await Costs.update({ runs_ended: runs_ended + 1 }, many({ id: cost.id }));
        marked = cost.id;
      }
      if (!cost.valued_through || (again && cost.cost_missing)) {
        if (!(await valueOldDocuments(ctx, id, Boolean(cost.valued_through), organization_id, seen, until))) {
          await unmark();
          return false;
        }
        if (!old.has(id) && !isNew(id, newest.get(id)!) && !isNew(id, (await lastPosted(ctx, { item: id })).get(id)!)) {
          // There is still no rate for it. It has been looked at now, so that it is not until another one is entered.
          if (!cost.valued_through) await Costs.update({ looked_at }, many({ id: cost.id, valued_through: null }));
          await unmark();
          continue;
        }
      }
      const left = without(id, many_rows);
      /** These items and all that conversions join with them. */
      const together = (sure: boolean) => valueJoined(ctx, id, {
        organization: organization_id, without: left,
        costs: async (some) => costsOf(ctx, some, organization_id),
        prepare: async (own) => {
          if (isLeftOut(own) && !run.at_last && own.item !== id) throw new Error('Conversions join it with an item that is tried once a night only.');
          return Boolean(own.valued_through) || valueOldDocuments(ctx, own.item, false, organization_id, seen, until);
        },
        news: async (some) => {
          const earlier = await againFrom(some);
          const days = newMap<string, string | null>();
          for (const own of some) {
            const found = [await firstNewDay(ctx, own.item, sinceOf(own, beforeOf(own))), earlier.get(own.item)];
            days.set(own.item, found.flatMap((day) => day ?? []).sort()[0] ?? null);
          }
          return days;
        },
        keep: (own, figures, orders, now) => keep(ctx, own, figures, orders, { before: beforeOf(own), looked_at, now, without: left }),
      }, sure);
      let all = converted.has(id) ? await together(false) : undefined;
      if (all === null) {
        await unmark();
        return false;
      }
      if (!all) {
        const alone = await ctx.api.transaction(() => valueOne(ctx, cost, { before: beforeOf(cost), looked_at, old: old.get(id), without: left }), { require: true }).catch((error) => { if (error !== JOINED) throw error; return null; });
        all = alone === null ? await together(true) : alone && [{ item: id, cost: cost.id, orders: alone.orders, first: alone.first }];
        if (all === null) {
          await unmark();
          return false;
        }
      }
      if (!left) from.delete(id), for_now.delete(id);
      if (left && all?.length) await unmark();
      for (const { item, cost, orders, first } of all ?? []) {
        joined.add(item);
        // ⛔ Then only a part of what is new was written (average.ts), so the next time it begins no later than now.
        if (left) for_now.set(item, first);
        else from.delete(item), for_now.delete(item);
        if (left && first !== null) from.set(item, first);
        await done({ item, orders, cost: { id: cost, looked_at } });
      }
    } catch (error: any) {
      failed(run, notWorkedOut(code), error);
      run.broken.add(id);
      await unmark().catch(() => undefined);
    }
  }
  return true;
};
/** What is kept of an item that the next valuation asks for. */
const KEPT = [...SAYS_ITS_VERSION, 'valued_through', 'looked_at', 'runs_ended'] as const;
/** Their rows of `erp_item_cost` with everything that a valuation needs, made where there is none. ⛔ Not in the transaction: two servers that make one at once would lose what else they did. In it all are there. */
const costsOf = async (ctx: Ctx, items: string[], organization_id: string | null | undefined) => {
  const read = () => rowsBy(ctx, 'erp_item_cost', 'item', items, [...KEPT, 'unit', 'organization_id', 'margins_from', 'orders_from']);
  const there = await read();
  const has = new Set(there.map(({ item }) => item));
  const missing = await rowsBy(ctx, 'erp_item', 'id', items.filter((item) => !has.has(item)), ['base_unit']);
  for (const { id, base_unit } of missing) await ctx.api.object('erp_item_cost').insert({ item: id, unit: base_unit, ...(organization_id && { organization_id }) }).catch(unlessThere);
  return missing.length ? read() : there;
};
const sinceOf = ({ valued_through }: ItemCost, before: number) => (valued_through ? textOf(moment(valued_through) - before) : null);
const notWorkedOut = (code: string) => `The cost of ${code} was not worked out`;
const unlessThere = (error: any) => { if (error?.code !== 'DUPLICATE_RECORD') throw error; };
const failed = (run: Run, what: string, error: any) => {
  const text = `${what}: ${error?.message ?? error?.code ?? error}`;
  run.ctx.log.error(text);
  // The list of runs has this text alone, so it says which item or order it was.
  run.failure ??= new Error(text);
};

/**
 * Values what is due, and works out the work orders in between: what is bought first, then each order after its materials and each product after its orders (rule 133 of docs/stages/04/design.md). `erp_work_order_cost` keeps
 * for each order how many steps of making its product is from what is bought, and the run goes through these levels from below. Where items go round in a circle it comes back to a lower one, until nothing changes.
 *
 * ⛔ What is still to be done has to be found again when the run is stopped anywhere: an item by what was posted about it, an order by its *Looked At*, and the orders of which a material has changed by *Work Orders From*
 * of that item.
 *
 * ⛔ What an order is expected to cost is worked out once for each Release (rule 130), so it must never rest on an item that is not worth yet what it will be. When an order is not worked out or an item is not valued, all
 * that was ever made from it is broken with it, also by orders that have nothing new and are not in this run. No order that uses something broken is worked out any more in this run, and its product is broken too: in a
 * circle that is every one that takes turns. The next run finds them as after one that was stopped there. Everything else goes on, so that an order that fails every time keeps nothing from it but what rests on it.
 */
const valueAll = async (run: Run) => {
  const { ctx, before, until } = run;
  const levels = newMap<string, number>();
  const work = newMap<number, { orders: Set<string>; items: Set<string> }>();
  const at = (level: number) => work.get(level) ?? work.set(level, { orders: new Set(), items: new Set() }).get(level)!;
  const orders = newMap<string, DueOrder>();
  /** The items whose *Work Orders From* is empty again once all this is done, unless another run values them meanwhile. */
  const kept = newMap<string, string>();
  /** By the same items, the orders that their new value led the job to. And those that wait for the next run, because of something that was not worked out. */
  const woke = newMap<string, string[]>();
  const put_off = new Set<string>();
  const looked = newMap<string, string>();
  /** The lists of other orders that are worked out in this run. */
  const asked = new Set<string[]>();
  let all = true;
  let done = false;

  const more = await dueOrders(ctx, before, run.rated, (found) => orders.set(found.id, found));
  const { first, circles, not_met } = await readLevels(ctx, [...orders.values()], levels, run.carrying);
  for (const item of first) at(0).items.add(item);
  // Those of a circle wait until everything else of their level is done, and take turns. One that is finished and has had its turn is settled anew before the next one has its own, when a material of it has changed or a report is met that decides whether it is settled (rule 130). One that is not finished waits after its turn for all the others: only its cost so far can still change, and that is nothing to them.
  const unmet = new Set(not_met.map(({ order }) => order));
  const turns = newTurns(circles, unmet);
  const had = new Set<string>();
  const unmet_now = () => not_met.filter(({ order }) => turns.has(order) && !had.has(order));
  /** Whether the turns are over although an order still waits for something that was not worked out. Then what was sold gets what it costs without what that order made, and not only when the order has its turn. */
  let sold = false;
  const due: Due = {
    from: newMap(),
    for_now: newMap(),
    without(item, many) {
      const left = first.has(item) && !(sold && many) ? unmet_now() : [];
      return left.length ? { ...leftOut(left), sold } : undefined;
    },
  };
  // ⛔ One that takes no turn is worked out before all that do: a document of it can make items go round on an earlier day, and then they are valued anew. After that it waits like those in progress.
  const toWork = (id: string) => at((levels.get(orders.get(id)!.product) ?? 1) + (!had.has(id) ? (turns.has(id) ? 0.5 : 0) : turns.has(id) && orders.get(id)!.finished_on ? 0.4 : turns.has(id) || turns.waits(id) ? 0.6 : 0)).orders.add(id);
  // What a Finish settled before is settled anew only when something that it used changes in this run: then `changes` lets it in.
  await turns.take(ctx, [...orders.values()].filter(({ id, settled, looked_at }) => !settled || !looked_at || unmet.has(id)), true);
  for (const id of orders.keys()) toWork(id);

  /** These orders, those that the run did not know yet read anew. */
  const bring = async (ids: string[]) => {
    for (const order of await ordersById(ctx, ids.filter((id) => !orders.has(id)))) orders.set(order.id, order);
    return ids.flatMap((id) => orders.get(id) ?? []);
  };
  /** The orders of which a material has another value now. */
  const changes = async ({ orders: users, cost }: Pick<Valued, 'orders' | 'cost'>) => {
    // Valued once more in this run, and no order cares.
    if (!users.length) return void (kept.has(cost.id) && kept.set(cost.id, cost.looked_at));
    const others = users.filter((id) => !orders.has(id));
    // The next run finds the rest.
    if (orders.size + others.length > MOST_ORDERS) return void (all = false);
    const known = await bring(users);
    await turns.take(ctx, known);
    await levelsOf(ctx, others.flatMap((id) => orders.get(id)?.product ?? []), levels);
    for (const { id } of known) toWork(id);
    kept.set(cost.id, cost.looked_at);
    woke.set(cost.id, users.concat(woke.get(cost.id) ?? []));
  };

  await inPages(ctx, 'erp_item', {}, ['code', 'base_unit', 'organization_id'], async (items) => {
    if (Date.now() > until) return;
    await levelsOf(ctx, items.map(({ id }) => id), levels);
    for (const { id } of items) if (levels.get(id)) at(levels.get(id)!).items.add(id);
    // A run that was stopped had valued these and not worked out their orders.
    for (const cost of await rowsBy(ctx, 'erp_item_cost', 'item', items.map(({ id }) => id), ['item', 'orders_from', 'looked_at'], { orders_from: { $ne: null } }))
      await changes({ orders: await changedSince(ctx, cost), cost: { id: cost.id, looked_at: cost.looked_at! } });
    await valueSome(run, items.filter(({ id }) => !levels.get(id)), due, changes);
  });

  /** Whether a turn did something that the next run does not do again: a report got its cost, or an order its expected cost. */
  let got_on = false;
  /** Whether an order was worked out that no later run does again, and not only settled anew. Then others took the time, and that says nothing about the items that wait for a turn. ⛔ Not one that keeps its *Looked At*, or that only the value of a material led the run to: with it in every run, the items would wait for good and the night would never try them. */
  let others_did = false;
  // The next run goes on after what is done. ⛔ Where not even one order had time for its turn none ever has, so for these items that counts as a run that ended at them.
  const timeIsUp = async () => {
    if (others_did && !got_on) return;
    for (const { id, runs_ended } of await rowsBy(ctx, 'erp_item_cost', 'item', due.for_now.keys(), ['runs_ended'])) await ctx.api.object('erp_item_cost').update({ runs_ended: got_on ? null : Number(runs_ended ?? 0) + 1 }, many({ id }));
  };
  const valuedAgain = () => { for (const item of due.for_now.keys()) at(levels.get(item)!).items.add(item); };
  let spread = 0;
  for (;;) {
    if (run.broken.size > spread) spread = (run.broken = await madeFrom(ctx, run.carrying, run.broken)).size;
    const level = [...work].filter(([, some]) => some.orders.size || some.items.size).map(([one]) => one).sort((a, b) => a - b)[0];
    if (level === undefined) {
      if (sold || !due.for_now.size) break;
      sold = true;
      valuedAgain();
      continue;
    }
    if (Date.now() > until) return timeIsUp();
    const { orders: these, items } = work.get(level)!;
    if (these.size) {
      const by_turns = level % 1 === 0.5;
      const taken = (by_turns ? [turns.first(these).id] : await atOnce(ctx, [...these].slice(0, 50))).map((id) => orders.get(id)!);
      for (const { id } of taken) these.delete(id);
      const some = await withoutBroken(run, taken);
      for (const order of taken) if (!some.includes(order)) put_off.add(order.id);
      if (!some.length) continue;
      const looked_at = textOf();
      const left = unmet_now().length;
      const answer = await workSome(run, some, levels, { items: first, not_met: unmet_now(), valued: due.for_now });
      // What its Finish settles comes after its reports have a cost, and before the next order's turn.
      const met = new Set(unmet_now().map(({ order }) => order));
      for (const id of [...answer.failed, ...answer.released]) put_off.add(id);
      for (const { id, finished_on } of some) if (finished_on && met.has(id) && !answer.failed.has(id) && !answer.released.has(id)) at(Math.floor(level) + 0.4).orders.add(id);
      for (const { id } of some) if (!answer.failed.has(id) && !answer.released.has(id)) had.add(id);
      if (some.some(({ id, released }) => released && had.has(id))) by_turns ? (got_on = true) : (others_did = true);
      if (answer.released.size) all = false;
      const early = new Set(run.carrying.early.keys());
      if (unmet_now().length < left) {
        got_on = true;
        for (const id of judgedAnew(run.carrying, unmet_now())) toWork(id);
      }
      if (!unmet_now().length) valuedAgain();
      for (const product of answer.changed) at(levels.get(product)!).items.add(product);
      done ||= answer.made.length > 0;
      const plain: string[] = [];
      for (const { making } of answer.made) {
        const order = orders.get(making.id)!;
        if (!order.due) continue;
        order.due = false;
        // An order that took items round changes what the other items of the circle are worth, also those that it does not name.
        const round = await circleOf(ctx, making);
        for (const item of round.items) {
          if (!(due.from.get(item)! <= round.day)) due.from.set(item, round.day);
          await levelsOf(ctx, [item], levels);
          at(levels.get(item)!).items.add(item);
        }
        // Whether another order used what it had made can be decided by what this one did (rule 131).
        const others = answer.others.get(making.id) ?? [];
        const first_time = !asked.has(others);
        asked.add(others);
        const woken = first_time ? await bring(others.filter((id) => id !== making.id)) : [];
        await turns.take(ctx, woken);
        await levelsOf(ctx, woken.map(({ product }) => product), levels);
        for (const { id } of woken) toWork(id);
        // An order that is judged once more later stays new until the end of the run: a run that is stopped before leaves it to the next one.
        if (round.items.length || others.length || early.has(making.id)) looked.set(making.id, looked_at);
        else {
          plain.push(making.id);
          others_did ||= !order.settled;
        }
      }
      await lookedAt(ctx, plain, looked_at);
    } else {
      const some = [...items].slice(0, 100);
      for (const id of some) items.delete(id);
      if (!(await valueSome(run, await itemRows(ctx, some), due, changes))) return timeIsUp();
    }
  }
  // When something was not worked out, whoever led the job to it does so again in the next run.
  if (!run.failure && !run.broken.size) for (const [id, looked_at] of looked) await lookedAt(ctx, [id], looked_at);
  // ⛔ The same for the items, but only for those that led it to an order that waits: *Close Accounts* waits for every item that still says so, and one that is never worked out would hold up all others. When another order led the
  // job to one that waits, nobody knows which item was at the beginning, and all of them stay. At night also for an order that is due, because the night looks further back than the next run.
  const known = new Set([...woke.values()].flat());
  const unknown = [...put_off].some((id) => !known.has(id) && (run.again || !orders.get(id)!.due));
  if (all && !unknown) for (const [id, looked_at] of kept) if (!woke.get(id)!.some((order) => put_off.has(order))) await ctx.api.object('erp_item_cost').update({ orders_from: null }, many({ id, looked_at }));
  return done && (more || !all);
};

/**
 * Those of these orders that use nothing that is broken. Each of the others waits for the next run, and what is made of its product with it: worked out now, it would be expected to cost what such an item is worth without
 * what failed, and that would stay.
 */
const withoutBroken = async ({ ctx, broken }: Run, orders: DueOrder[]) => {
  if (!broken.size) return orders;
  const materials = await rowsBy(ctx, 'erp_work_order_material', 'work_order', orders.map(({ id }) => id), ['work_order', 'item']);
  const waiting = new Set(materials.filter(({ item }) => broken.has(item)).map(({ work_order }) => work_order));
  for (const { id, product } of orders) if (waiting.has(id)) broken.add(product);
  return orders.filter(({ id }) => !waiting.has(id));
};

/** The work orders to which the item is worth something else since the moment that it keeps. */
const changedSince = async (ctx: Ctx, { item, orders_from }: Pick<ItemCost, 'item' | 'orders_from'>) => {
  const orders = new Set<string>();
  await pagesBy(ctx, 'erp_value_ledger', 'item', [item], ['stock_ledger'], { kind: 'average', posted_at: { $gte: orders_from }, source_object: { $in: [...FOR_ORDERS] } }, async (rows) => {
    const moved = await rowsBy(ctx, 'erp_stock_ledger', 'id', rows.map((row) => row.stock_ledger), ['source_object', 'source_record']);
    for (const order of (await ordersBehind(ctx, moved)).values()) orders.add(order);
  });
  return [...orders];
};

/** The first of these orders, as many as have so many documents together, and one at least: an order that goes on for a year can have hundreds. */
const atOnce = async (ctx: Ctx, ids: string[]) => {
  let all = 0;
  const documents = new Map(ids.map((id) => [id, 0]));
  for (const object of FOR_ORDERS)
    for (const { work_order, count } of await ctx.api.object(object).aggregate({ where: { work_order: { $in: ids } }, groupBy: ['work_order'], aggregations: [{ function: 'count', alias: 'count' }] })) documents.set(work_order, documents.get(work_order)! + Number(count));
  return ids.filter((id, i) => (all += documents.get(id)!) <= DOCUMENTS_AT_ONCE || !i);
};

/** Works these orders out, in one transaction, or each by itself when one of them fails. */
const workSome = async (run: Run, orders: DueOrder[], levels: Map<string, number>, round: Round) => {
  const { ctx } = run;
  const answer: WorkedOut & { failed: Set<string> } = { made: [], changed: new Set(), others: newMap(), released: new Set(), failed: new Set() };
  const Costs = ctx.api.object('erp_work_order_cost');
  for (const own of grouped(orders, ({ organization_id }) => organization_id ?? '').values()) {
    const { organization_id } = own[0];
    if (!run.currencies.has(organization_id)) run.currencies.set(organization_id, await companyCurrency(ctx, organization_id));
    if (!run.currencies.get(organization_id)) continue;
    const costsOf = async () => new Map((await rowsBy(ctx, 'erp_work_order_cost', 'work_order', own.map(({ id }) => id), ['work_order'])).map((cost) => [cost.work_order, cost]));
    const there = await costsOf();
    const others = own.filter(({ id }) => !there.has(id));
    for (const { id, product, order_number } of others) await Costs.insert({ work_order: id, order_number: order_number!, item: product, making_level: levels.get(product), ...(organization_id && { organization_id }) }).catch(unlessThere);
    const costs = others.length ? await costsOf() : there;
    const work = async (some: DueOrder[]) => {
      // *Upgrading*: what was ordered of suppliers for them before costs were kept. When the time of the run is over, the next one does all of this.
      const old = (await outsideWithoutCost(ctx, some.map(({ id }) => id))).map((id) => ({ object: 'erp_purchase_order' as const, id }));
      if (old.length && !(await valueDocuments(ctx, old, organization_id, run.seen, await lastRate(ctx), run.until))) return;
      const { made, changed, others: those, released } = await ctx.api.transaction(() => workOutOrders(ctx, some.flatMap(({ id, product, revision }) => (costs.has(id) ? [{ cost: costs.get(id)!, making_level: levels.get(product)!, revision }] : [])), organization_id, run.carrying, round), { require: true });
      answer.made.push(...made);
      for (const item of changed) answer.changed.add(item);
      for (const [id, named] of those) answer.others.set(id, named);
      // The next round, which reads it anew, works them out, and what is made of its product with it.
      for (const { id, product } of some) if (released.has(id)) run.broken.add((answer.released.add(id), product));
    };
    try {
      await work(own);
    } catch {
      for (const order of own)
        await work([order]).catch((error) => {
          failed(run, `What the work order ${order.order_number} cost was not worked out`, error);
          answer.failed.add(order.id);
          run.broken.add(order.product);
        });
    }
  }
  return answer;
};

const valueOne = async (ctx: Ctx, { id, item, valued_through }: ItemCost, { before, looked_at, old, without }: { before: number; looked_at: string; old?: string; without?: LeftOut }) => {
  const Costs = ctx.api.object('erp_item_cost');
  // Whoever writes this row first values the item, and the other one waits here and then finds that it is done.
  if ((await Costs.update({ item }, many({ id, valued_through: valued_through ?? null }))) !== 1) return;
  const cost = (await Costs.findOne({ where: { id }, fields: ['id', 'item', 'organization_id', 'valued_through', 'looked_at', 'cost_missing', 'margins_from', 'orders_from'] }))!;
  // Whatever is posted from now on may or may not be read below: so it is new for the next run.
  const now = textOf();
  const since = sinceOf(cost, before);
  const news = since ? await firstNewDay(ctx, item, since) : null;
  const from = since && old && !(news && news < old) ? old : news;
  const { orders, first, ...figures } = await valueItem(ctx, { item, from, organization_id: cost.organization_id, ...(without && { without }) });
  await keep(ctx, cost, figures, orders, { before, looked_at, now, without });
  return { orders, first };
};
/** Writes what an item costs now, and until when it is valued. `now`: when this began to read what there is. */
const keep = async (ctx: Ctx, { id, item, valued_through, looked_at: seen_at, cost_missing, margins_from, orders_from }: ItemCost, figures: Figures, orders: string[], { before, looked_at, now, without }: { before: number; looked_at: string; now: string; without?: LeftOut }) => {
  const since = sinceOf({ valued_through } as ItemCost, before);
  let waits = false;
  if (figures.cost_missing) await cameWithoutPrice(ctx, item, async (came) => !(waits = (await ordersWithoutCost(ctx, came)).length > 0));
  // What is new for the margins of the item. All of it, when it is valued for the first time and when its cost was missing or is now: then they say so.
  // ⛔ Never later than `since`: the margins may have gone on with an earlier change to a moment after it, and what was posted before that moment may be seen only now.
  const all = !since || Boolean(cost_missing) !== figures.cost_missing;
  // An item from before there was a *Looked At* gets one with that, or it would go back once more every night (beforeOf).
  // ⛔ `without` something, most of what follows from the news is not written yet. When this run is stopped, the next one looks only two minutes back: so the item says it was valued as long ago as this one looked, or what only the night finds would be lost. Once what was sold is written too nothing is, and *Close Accounts* need not wait for what was valued long ago: then it says again what it said before.
  await ctx.api.object('erp_item_cost').update({ ...figures, ...(!without ? { runs_ended: null, orders_counted: true, returns_counted: true, looked_at, valued_through: waits ? null : now } : since && { valued_through: without.sold && seen_at ? seen_at : textOf(moment(since) + STILL_NEW), looked_at: seen_at ?? valued_through }), margins_from: all ? ALL : margins_from && moment(margins_from) < moment(since) ? margins_from : since, orders_from: orders_from ?? (orders.length ? now : null) }, many({ id }));
};

/**
 * *Upgrading*: before an item is valued for the first time, what came in of it before costs were kept gets the value rows that the posting would have written. It adds only what is missing, so it may come again after a
 * run that was stopped. Answers false when the time of the run is over.
 *
 * Each document has a transaction of its own and gets the rows of all its lines at once: first the purchase order or the movement is taken, as a posting does, so whoever posts for it waits, or is waited for. ⛔ Never in
 * the transaction of the item: that would take a document of a hundred items a hundred times, and two servers would wait for each other at every one (docs/stages/03/trials.md). `seen` are those that this run has done:
 * what has no cost would bring them back with every item. They are taken once more when an exchange rate was entered since.
 *
 * A receipt for an order stays without a row when there is no exchange rate for it, neither of the day the order was first confirmed nor of a later one. `valued`: the item was valued before, and only such orders are left.
 */
const valueOldDocuments = async (ctx: Ctx, item: string, valued: boolean, organization: string | null | undefined, seen: Map<string, number>, until: number) => {
  let done = true;
  await cameWithoutPrice(ctx, item, async (came) => {
    const documents = [
      ...(await (valued ? ordersWithoutCost : ordersOf)(ctx, came)).map((id) => ({ object: 'erp_purchase_order' as const, id })),
      ...(valued ? [] : came.filter((row) => row.source_object === 'erp_stock_movement').map((row) => ({ object: 'erp_stock_movement' as const, id: row.source_record }))),
    ];
    // ⛔ Not only whether it was done: a rate that was entered since would be missed, and by the next runs too, because this item is looked at after it.
    if (documents.length) done = await valueDocuments(ctx, documents, organization, seen, await lastRate(ctx), until);
    return done;
  });
  return done;
};
const valueDocuments = async (ctx: Ctx, documents: { object: 'erp_purchase_order' | 'erp_stock_movement'; id: string }[], organization: string | null | undefined, seen: Map<string, number>, rated: number, until: number) => {
  for (const { object, id } of documents) {
    if (seen.get(id) === rated) continue;
    if (Date.now() > until) return false;
    await ctx.api.transaction(() => valueDocument(ctx, object, id, organization), { require: true });
    seen.set(id, rated);
  }
  return true;
};

type Came = AppRecord<'erp_stock_ledger'>[];
/** What came in of the item and has no price, or none yet: a part at a time, until `take` answers false. */
const cameWithoutPrice = async (ctx: Ctx, item: string, take: (came: Came) => Promise<boolean>) => {
  let goes_on = true;
  await inPages(ctx, 'erp_stock_ledger', { item, reverses: null, quantity: { $gt: 0 }, ...NOT_MOVED_WITHIN }, ['source_object', 'source_record', 'source_line'], async (rows) => {
    if (!goes_on) return;
    const priced = new Set((await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', rows.map(({ id }) => id), ['stock_ledger'], { kind: 'price' })).map((row) => row.stock_ledger));
    const came = rows.filter(({ id }) => !priced.has(id));
    if (came.length) goes_on = await take(came);
  });
};
const orderLinesOf = async (ctx: Ctx, came: Came) => {
  const received = came.filter((row) => row.source_object === 'erp_purchase_receipt').map((row) => row.source_line);
  return rowsBy(ctx, 'erp_purchase_order_line', 'id', (await rowsBy(ctx, 'erp_purchase_receipt_line', 'id', received, ['order_line'])).map((line) => line.order_line!), ['purchase_order']);
};
const ordersOf = async (ctx: Ctx, came: Came) => (await orderLinesOf(ctx, came)).map((line) => line.purchase_order);
/** The orders of these goods that say nothing about their cost, not even that they have no price: they are from before costs were kept, and there is no exchange rate for them. */
const ordersWithoutCost = async (ctx: Ctx, came: Came) => {
  const lines = await orderLinesOf(ctx, came);
  const known = new Set((await rowsBy(ctx, 'erp_purchase_order_cost', 'purchase_order_line', lines.map(({ id }) => id), ['purchase_order_line'])).map((cost) => cost.purchase_order_line));
  return lines.filter(({ id }) => !known.has(id)).map((line) => line.purchase_order);
};

const valueDocument = async (ctx: Ctx, object: 'erp_purchase_order' | 'erp_stock_movement', id: string, organization: string | null | undefined) => {
  await holdBehind(ctx, id, { [object]: [id] });
  const by = { posted_at: textOf(), posted_by: null };
  // The rows say where they come from: the order that has the price, or the movement itself.
  if (object === 'erp_purchase_order') {
    const { order_number } = (await ctx.api.object(object).findOne({ where: { id }, fields: ['id', 'order_number'] }))!;
    const lines = new Map((await rowsBy(ctx, 'erp_purchase_order_line', 'purchase_order', [id], ['line_number'])).map((line) => [line.id, line]));
    const source: Source = { ...by, of: (line) => ({ object, record: id, number: order_number!, line: lines.get(line) }) };
    await valueOrderLines(ctx, [...lines.keys()], source, organization);
    await valueOutsideLines(ctx, [...lines.keys()], source, organization, true);
  } else {
    const { movement_number } = (await ctx.api.object(object).findOne({ where: { id }, fields: ['id', 'movement_number'] }))!;
    const lines = new Map((await rowsBy(ctx, 'erp_stock_movement_line', 'stock_movement', [id], ['line_number'])).map((line) => [line.id, line]));
    await valueMovementLines(ctx, [...lines.keys()], { ...by, of: (line) => ({ object, record: id, number: movement_number!, line: lines.get(line) }) }, organization);
  }
};
