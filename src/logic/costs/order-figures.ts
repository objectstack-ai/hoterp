import type { AppRecord, AppRecordWrite } from '@objectstack/spec/data';
import { counted, divided, fromCoins, fromCounted, inCoins, sum } from '../amounts.js';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayOf, dayText } from '../days.js';
import { plannedMinutesOf } from '../production/order-numbers.js';
import { NOT_MOVED_WITHIN } from '../only-moved.js';
import { many } from '../pages.js';
import { averageToday, mayBeInARing } from './average.js';
import { judgeOf, keepMadeFrom, usedLater, type Carrying } from './carrying.js';
import { averageOver } from './joined.js';
import { CONVERSION } from './lines-of-conversions.js';
import { makingsOf, valueOf, type LedgerRow, type Made, type Unsettled } from './order-making.js';
import { grouped, inParts, rowsBy, textOf, writeAll } from './reading.js';
import { expectedOutside, outsideOf } from './outside-expected.js';
import { costOn, KINDS, lost, settle, type Kind, type Lost, type MadeValue } from './settling.js';
import { inForce, todayOf } from './value-rows.js';

/**
 * Works out work orders: rules 129 to 132 of docs/stages/04/design.md, and rule 292 of docs/stages/05/design.md. It writes the value rows of what they made, what they cost so far and the losses that they leave. It runs inside a transaction that takes the rows of
 * `erp_work_order_cost` first, one after the other by id, so that two servers never add the same. ⛔ It takes no row of `erp_item_cost`: whoever values an item holds that one, and never waits for an order.
 */
export type OrderCost = AppRecord<'erp_work_order_cost'>;
type Loss = AppRecordWrite<'erp_production_loss'>;
export interface ToWorkOut {
  cost: Pick<OrderCost, 'id' | 'work_order'>;
  making_level: number;
  /** The Release for which its expected cost may be worked out now. */
  revision: number | null;
}
export interface WorkedOut {
  made: Made[];
  /** The products of which the value has changed. */
  changed: Set<string>;
  /** By order, the others that may be settled or not because of it (rule 131). */
  others: Map<string, string[]>;
  /** Those that were released while the run was under way: nothing is worked out of them. */
  released: Set<string>;
}

/** Rule 130: the items of circles, and what was made by reports that have no cost yet, or one that is still to be taken back. */
export interface Round {
  items: Set<string>;
  not_met: Unsettled[];
  /** The items that were valued without that, each from its first day on: what it is worth is right again only when it is valued from there. */
  valued: Map<string, string | null>;
}

export const workOutOrders = async (ctx: Ctx, orders: ToWorkOut[], organization: string | null | undefined, carrying: Carrying, round: Round): Promise<WorkedOut> => {
  const Costs = ctx.api.object('erp_work_order_cost');
  const answer: WorkedOut = { made: [], changed: new Set(), others: new Map(), released: new Set() };
  // ⛔ In the order of the database, as a write of several rows takes them (order-levels.ts). A database that sorts by a language has another one than a sort here, and two runs would wait for each other.
  const by_cost = new Map(orders.map((order) => [order.cost.id, order]));
  const taken = (await rowsBy(ctx, 'erp_work_order_cost', 'id', by_cost.keys(), [])).map(({ id }) => by_cost.get(id)!);
  for (const { cost } of taken) await Costs.update({ work_order: cost.work_order }, many({ id: cost.id }));
  const force = await inForce(ctx, organization);
  if (!force) return answer;
  const { currency } = force;
  const coins = (amount: unknown) => inCoins(amount, currency);
  const ids = orders.map(({ cost }) => cost.work_order);
  const made = await makingsOf(ctx, ids, ['order_number', 'revision', 'reopened_at', 'to_make_quantity', 'bill_makes', 'base_unit', 'outside_revision']);
  const costs = new Map((await rowsBy(ctx, 'erp_work_order_cost', 'work_order', ids, ['work_order', 'revision', 'expected_material', 'expected_work', 'expected_outside', 'expected_quantity', 'cost_missing', 'outside_revision', 'outside_expected_missing'])).map((cost) => [cost.work_order, cost]));
  // ⛔ What an order is expected to cost is worked out once for each Release, after everything that it uses. The run knows what that is only of a Release that it has read at the beginning.
  const read = new Map(orders.map(({ cost, revision }) => [cost.work_order, revision]));
  for (const { order } of [...made.values()])
    if (costs.get(order.id)!.revision !== order.revision && read.get(order.id) !== order.revision) {
      answer.released.add(order.id);
      made.delete(order.id);
    }
  const here = [...made.values()].map(({ order }) => order);
  const work = await workOf(ctx, ids, decimalsOf(currency));
  const outside = await outsideOf(ctx, ids, force);
  const values = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', [...made.values()].flatMap(({ ledger }) => [...ledger.keys()]), ['stock_ledger', 'value_date', 'kind', 'expected', 'quantity', 'amount']), (row) => row.stock_ledger);
  const newest = await expectedOf(ctx, here.filter(({ id, revision }) => costs.get(id)!.revision !== revision), force, round);

  // Rule 292 of docs/stages/05/design.md: outside work alone also after every Confirm of a purchase order for it.
  const outsideAnew = await expectedOutside(ctx, here.filter((order) => {
    const cost = costs.get(order.id)!;
    return cost.revision !== order.revision || cost.expected_outside == null || (cost.outside_revision ?? 0) !== (order.outside_revision ?? 0);
  }), force, organization);

  await keepMadeFrom(ctx, carrying, [...made.values()].map(({ making }) => making), organization);
  const listed = grouped(await rowsBy(ctx, 'erp_production_loss', 'work_order', ids, ['work_order', 'kind', 'loss_date', 'amount'], { source_object: 'erp_work_order' }), (row) => row.work_order);

  const posted_at = textOf();
  const added: AppRecordWrite<'erp_value_ledger'>[] = [];
  const losses: Loss[] = [];
  for (const { cost: { id, work_order }, making_level } of taken) {
    const own = made.get(work_order);
    if (!own) continue;
    const { making, order, ledger } = own;
    const worth = (row: string) => (values.get(row) ?? []).filter(({ kind }) => kind !== 'taken_off').map((value) => ({ day: dayText(value.value_date), amount: coins(value.amount) }));
    const before = costs.get(work_order)!;
    const from_suppliers = outsideAnew.get(work_order) ?? { amount: coins(before.expected_outside ?? 0), missing: Boolean(before.outside_expected_missing) };
    const expected = {
      ...(newest.get(work_order) ?? { material: coins(before.expected_material ?? 0), work: coins(before.expected_work ?? 0), pieces: counted(before.expected_quantity ?? 0), missing: Boolean(before.cost_missing) }),
      outside: from_suppliers.amount,
    };
    const { rows: done_outside, without_price } = outside(work_order);
    const written = making.made.flatMap(({ row }) => (values.get(row) ?? []).filter(({ kind }) => KINDS.includes(kind as Kind)).map((value): MadeValue => ({
      row, day: dayText(value.value_date), kind: value.kind as Kind, expected: Boolean(value.expected), quantity: counted(value.quantity), amount: coins(value.amount),
    })));
    const { turnings, others } = await judgeOf(ctx, carrying, making, round.not_met);
    answer.others.set(work_order, others);
    const all = {
      order: making, values: new Map(making.used.map(({ row }) => [row, worth(row)])), work: work.get(work_order) ?? [], outside: done_outside, written, expected, open: force.open,
      turnings,
    };
    const rows = settle(all);
    if (rows.length) answer.changed.add(order.product);
    for (const { row, day, kind, expected, quantity, amount } of rows) added.push({ ...valueOf(ledger.get(row)!), value_date: day, quantity: fromCounted(quantity), amount: fromCoins(amount, currency), kind, expected, posted_at });
    answer.made.push(own);

    const [material, minutes, by_suppliers] = KINDS.map((kind) => costOn(all, kind));
    const made_value = sum([...written, ...rows].map(({ amount }) => amount));
    const total = material + minutes + by_suppliers;
    const left = total - made_value;
    const finished = making.finished_on;
    const lines = (listed.get(work_order) ?? []).map((row): Lost => ({ day: dayText(row.loss_date), kind: row.kind as Lost['kind'], amount: coins(row.amount) }));
    for (const { day, kind, amount } of lost(all, [...written, ...rows], lines, dayOf(ctx, order.reopened_at ?? new Date())))
      losses.push({ loss_date: day, kind, work_order, order_number: order.order_number!, amount: fromCoins(amount, currency), source_object: 'erp_work_order', source_record: work_order, source_document_number: order.order_number! });
    losses.push(...leftByReversals(work_order, ledger, (row) => [...worth(row), ...rows.filter((some) => some.row === row)]).map(({ amount, ...loss }) => ({ ...loss, order_number: order.order_number!, amount: fromCoins(amount, currency) })));
    await Costs.update({
      item: order.product, material: fromCoins(material, currency), work: fromCoins(minutes, currency), outside: fromCoins(by_suppliers, currency), total: fromCoins(total, currency), made_value: fromCoins(made_value, currency),
      in_progress: finished ? null : fromCoins(left, currency), revision: order.revision, expected_material: fromCoins(expected.material, currency), expected_work: fromCoins(expected.work, currency), expected_outside: fromCoins(expected.outside, currency),
      expected_quantity: fromCounted(expected.pieces), unit: order.base_unit, cost_missing: expected.missing, outside_missing: without_price || (!finished && from_suppliers.missing), outside_expected_missing: from_suppliers.missing, outside_revision: order.outside_revision ?? 0,
      making_level, used_later: usedLater(making).size > 0,
    }, many({ id }));
  }
  for (const some of inParts(added, 100)) await ctx.api.object('erp_value_ledger').insert(some);
  // ⛔ Only of those that were worked out: one that was released meanwhile keeps its lines, or those of a closed month would go.
  await listLosses(ctx, [...made.keys()], losses);
  return answer;
};

/** What the minutes of each order cost: each report at the rate that was kept with it. */
const workOf = async (ctx: Ctx, orders: string[], decimals: number) => {
  const reports = await rowsBy(ctx, 'erp_production_report', 'work_order', orders, ['work_order', 'report_date', 'minutes', 'reverses'], { status: { $ne: 'draft' } });
  const reversed = new Map(reports.flatMap(({ reverses, report_date }) => (reverses ? [[reverses, dayText(report_date)] as const] : [])));
  const own = reports.filter(({ reverses, minutes }) => !reverses && Number(minutes));
  const rates = new Map((await rowsBy(ctx, 'erp_production_report_cost', 'report', own.map(({ id }) => id), ['report', 'hourly_rate'])).map((cost) => [cost.report, cost.hourly_rate]));
  return new Map([...grouped(own, ({ work_order }) => work_order)].map(([order, some]) => [order, some.map(({ id, report_date, minutes }) => ({
    day: dayText(report_date), reversed: reversed.get(id) ?? null, amount: costOfMinutes(Number(minutes), rates.get(id), decimals),
  }))]));
};
const costOfMinutes = (minutes: number, rate: unknown, decimals: number) => divided(counted(minutes) * counted(rate ?? 0) * 10n ** BigInt(decimals), 60n * 10_000_000_000n);

/** What an average is worked out without, as long as this has no cost. */
export const leftOut = (not_met: Unsettled[]) => {
  const rowsOf = (reversed: boolean) => new Set(not_met.filter((some) => some.reversed === reversed).map(({ row }) => row));
  return { rows: rowsOf(false), costs: rowsOf(true) };
};

type Expected = Record<Exclude<Kind, 'outside'>, bigint> & { pieces: bigint; missing: boolean };
/** Rule 130: what these orders are expected to cost, at what the items cost now and at the rates of now. In a circle without what the reports made that the job has not met yet. */
const expectedOf = async (ctx: Ctx, orders: Made['order'][], force: { currency: string; open: string }, round: Round) => {
  const { currency } = force;
  const ids = orders.map(({ id }) => id);
  const materials = await rowsBy(ctx, 'erp_work_order_material', 'work_order', ids, ['work_order', 'item', 'required_quantity']);
  const today = todayOf(ctx);
  const needed = [...new Set(materials.filter(({ required_quantity }) => Number(required_quantity)).map(({ item }) => item))];
  const items = new Map((await rowsBy(ctx, 'erp_item_cost', 'item', needed, ['item', 'value', 'quantity', 'last_value', 'last_quantity', 'last_tells_cost', 'cost_missing'])).map((cost) => [cost.item, cost]));
  const moved_today = new Set<string>();
  for (const some of inParts(needed, 200))
    for (const { item } of await ctx.api.object('erp_stock_ledger').aggregate({ where: { item: { $in: some }, ledger_date: { $gte: today }, ...NOT_MOVED_WITHIN }, groupBy: ['item'], aggregations: [{ function: 'count', alias: 'moved' }] })) moved_today.add(item);
  const pool = (value: unknown, quantity: unknown) => ({ amount: inCoins(value ?? 0, currency), quantity: counted((quantity as number | null) ?? 0) });
  const averages = new Map(needed.map((item) => {
    const cost = items.get(item);
    return [item, { average: averageToday({ closing: pool(cost?.value, cost?.quantity), last_known: pool(cost?.last_value, cost?.last_quantity), moved_today: moved_today.has(item) }), missing: Boolean(cost?.cost_missing) || cost?.last_tells_cost === false }];
  }));
  // In a ring of conversions its lines into the ring leave at amounts of their own, and what is left beside them is stored nowhere.
  const converted = grouped(await rowsBy(ctx, 'erp_stock_ledger', 'item', moved_today, ['item', 'quantity', 'reason', 'reverses', 'source_object'], { source_object: CONVERSION, ledger_date: { $gte: today } }), ({ item }) => item);
  for (const [item, rows] of converted) if (mayBeInARing(rows)) averages.set(item, await averageOver(ctx, item, { rows: new Set(), costs: new Set() }, today, today, force));
  if (round.not_met.length) {
    const day = round.not_met.map((some) => some.day).sort()[0];
    for (const item of needed) if (round.items.has(item)) {
      const since = round.valued.has(item) ? round.valued.get(item)! : day;
      averages.set(item, await averageOver(ctx, item, leftOut(round.not_met), since === null || since < day ? since : day, today, force));
    }
  }
  const operations = await rowsBy(ctx, 'erp_work_order_operation', 'work_order', ids, ['work_order', 'setup_minutes', 'minutes', 'work_center'], { reported: true, service: null });
  const rates = new Map((await rowsBy(ctx, 'erp_work_center', 'id', operations.flatMap(({ work_center }) => work_center ?? []), ['hourly_rate'])).map((center) => [center.id, center.hourly_rate]));
  const found = new Map<string, Expected>(orders.map(({ id, to_make_quantity }) => [id, { material: 0n, work: 0n, pieces: counted(to_make_quantity ?? 0), missing: false }]));
  for (const { work_order, item, required_quantity } of materials) {
    const required = counted(required_quantity ?? 0);
    if (!required) continue;
    const { average, missing } = averages.get(item)!;
    const { amount, quantity } = average ?? { amount: 0n, quantity: 0n };
    const order = found.get(work_order)!;
    if (quantity > 0n) order.material += divided(required * amount, quantity);
    if (quantity <= 0n || missing || average?.tells_none) order.missing = true;
  }
  const of = new Map(orders.map((order) => [order.id, order]));
  for (const { work_order, work_center, setup_minutes, minutes } of operations) {
    const { to_make_quantity, bill_makes } = of.get(work_order)!;
    found.get(work_order)!.work += costOfMinutes(plannedMinutesOf({ setup_minutes, minutes }, { quantity: to_make_quantity ?? 0, bill_makes: bill_makes ?? 1 } as never), rates.get(work_center ?? ''), decimalsOf(currency));
  }
  return found;
};

/** Rule 132: what a document and its reversal leave together, on a line for each. Above zero is what production lost. */
const leftByReversals = (work_order: string, ledger: Map<string, LedgerRow>, worth: (row: string) => { day: string; amount: bigint }[]) => {
  const pairs = [...ledger.values()].filter(({ reverses }) => reverses);
  return [...grouped(pairs, ({ source_record }) => source_record).values()].flatMap((rows) => {
    const [{ ledger_date, source_object, source_record, source_document_number }] = rows;
    const from = dayText(ledger_date);
    const by_day = grouped(rows.flatMap(({ id, reverses }) => [...worth(id), ...worth(reverses!)]), ({ day }) => (day < from ? from : day));
    return [...by_day].flatMap(([loss_date, some]) => {
      const amount = -sum(some.map((value) => value.amount));
      return amount ? [{ loss_date, kind: 'reversed' as const, work_order, amount, source_object, source_record, source_document_number }] : [];
    });
  });
};

/** Brings what the orders themselves lost to what it is now. What one of their items leaves, average.ts lists. */
const listLosses = async (ctx: Ctx, orders: string[], losses: Loss[]) => {
  const Losses = ctx.api.object('erp_production_loss');
  const key = ({ kind, source_record, loss_date }: Pick<Loss, 'kind' | 'source_record' | 'loss_date'>) => `${kind} ${source_record} ${dayText(loss_date)}`;
  const there = new Map((await rowsBy(ctx, 'erp_production_loss', 'work_order', orders, ['kind', 'source_record', 'amount', 'loss_date'], { stock_ledger: null })).map((row) => [key(row), row]));
  const added: Loss[] = [];
  for (const loss of losses) {
    const row = there.get(key(loss));
    there.delete(key(loss));
    if (!row) added.push(loss);
    else if (Number(row.amount) !== loss.amount) await Losses.update({ amount: loss.amount }, many({ id: row.id }));
  }
  await writeAll(ctx, 'erp_production_loss', [...there.values()], null);
  for (const some of inParts(added, 100)) await Losses.insert(some);
};
