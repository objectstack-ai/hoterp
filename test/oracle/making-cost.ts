/**
 * What a product costs: rules 129 to 133 of docs/stages/04/design.md, written from the design alone. ⛔ A card that writes posting code
 * does not edit it.
 *
 * `valuation.ts` works out every day from the documents. Only two things hang on when the costing job ran, and are kept here from one run
 * to the next: what an order was expected to cost (rule 130), and what the Finish before a Reopen had brought its reports to (rule 131).
 */
import type { Costs } from './cost';
import { formatDecimal } from './decimal';
import { knots } from './fractions';
import type { Making } from './making';
import { cent } from './money-data';
import type { ExpectedOutside, OutsideCosts } from './outside-cost';
import { divide } from './sharing';
import { compare, type Day, type Stock } from './stock';
import { chargedOf, MADE_KINDS, type Made, type MadeKind, type MadeOn, type RowValue } from './valuation';

const LAST_DAY = '9999-12-31';
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);
const NONE: Made = { material: 0n, work: 0n, outside: 0n };
const add = (a: Made, b: Made, sign = 1n): Made => ({ material: a.material + sign * b.material, work: a.work + sign * b.work, outside: a.outside + sign * b.outside });

/** Rule 130: what a whole order is expected to cost, for so many pieces. */
interface Expected { revision: number; toMake: bigint; amounts: Made; withoutValue: string[]; outside: ExpectedOutside }
/** A row of the value ledger for what a report made. `row`: that of the stock ledger, from 0. */
interface Carried { date: Day; order: string; row: number; amounts: Made; finish: number | null }
/** As the lists of rule 132 show it. */
export type MadeAmounts = Record<MadeKind | 'together', string>;
/** `expected`: from the amounts of rule 130, or taking that back, and not from a Finish. `quantity`: the good pieces, on the kind *material* of the row that values them first. */
export interface ReportRow { date: Day; document: string; kind: MadeKind; expected: boolean; quantity: string; amount: string }

export function createMakingCosts(stock: Stock['inside'], making: Making['inside'], costs: Costs['inside'], outside: OutsideCosts['inside'], homeCurrency: string) {
  type WorkOrder = ReturnType<typeof making.orderOf>;
  const { ledger, now, dayOf } = stock;
  const { through, without, costsMissing, days, isMade, isUsed, isMaterialBack, usedBy, isReversed, conversionsThrough, givesTo, takesFrom } = costs;
  const step = cent(homeCurrency);

  const expected = new Map<string, Expected>();
  /** The rows of the stock ledger that a run has met. */
  const met = new Set<number>();
  const carried: Carried[] = [];
  /** By work order: its last Finish that a run has seen. */
  const settledAt = new Map<string, number>();
  /** Those that a run has not come to yet, or is at: they are worth what the last run has left, whatever has changed since (rule 130). */
  let toCome = new Set<string>();
  /** The reports that a run has not valued yet, while something is worked out without them. */
  let absent = new Set<number>();
  let isInstalled = false;

  // ---- The rows of an order ----

  const orderOfDocument = (document: string) => (making.reports.get(document) ?? making.issues.get(document))?.order;
  let known = { length: -1, of: new Map<string, number[]>() };
  const rowsOf = (order: string) => {
    if (known.length !== ledger.length) {
      const of = new Map<string, number[]>();
      ledger.forEach(({ document }, index) => {
        const its = orderOfDocument(document);
        if (its !== undefined) of.set(its, [...(of.get(its) ?? []), index]);
      });
      known = { length: ledger.length, of };
    }
    return known.of.get(order) ?? [];
  };
  /** What its reports have brought into stock and is not taken back, in the order of posting. */
  const madeBy = (order: string, day: Day) => rowsOf(order).filter((index) => isMade(ledger[index]) && ledger[index].date <= day && !isReversed(index, day));
  const finishedBy = ({ status, finishedOn }: WorkOrder, day: Day) => status === 'finished' && finishedOn! <= day;

  // ---- Rule 131: an order that used what it had made ----

  /**
   * What it used, by day, that still counts: not what was undone on its own day or is reversed since, and nothing of an item and batch from
   * before a day on which the order had brought back all of that.
   */
  const usesOf = (order: string, day: Day) => {
    const inForce = rowsOf(order).filter((index) => ledger[index].date <= day && !isReversed(index, day));
    const things = new Map<string, Map<Day, { used: bigint; back: bigint }>>();
    const itemOf = new Map<string, string>();
    for (const index of inForce) {
      const row = ledger[index];
      if (!isUsed(row) && !isMaterialBack(row)) continue;
      const days = things.get(usedBy(row)) ?? new Map<Day, { used: bigint; back: bigint }>();
      things.set(usedBy(row), days);
      itemOf.set(usedBy(row), row.item);
      const { used, back } = days.get(row.date) ?? { used: 0n, back: 0n };
      days.set(row.date, isUsed(row) ? { used: used - row.quantity, back } : { used, back: back + row.quantity });
    }
    return [...things].flatMap(([key, days]) => {
      let [out, uses] = [0n, [] as { item: string; date: Day }[]];
      for (const [date, { used, back }] of [...days].sort(([a], [b]) => compare(a, b))) {
        out += used - back;
        if (used > back) uses.push({ item: itemOf.get(key)!, date });
        if (out <= 0n) uses = [];
      }
      return uses;
    });
  };
  interface Flows { orders: Map<string, { product: string; made: Day[]; uses: { item: string; date: Day }[] }>; conversions: { date: Day; from: string[]; to: string[] }[] }
  const flowsOn = (day: Day): Flows => ({
    orders: new Map([...making.orders.values()].flatMap(({ id, product }) => {
      const made = madeBy(id, day).filter((index) => !absent.has(index)).map((index) => ledger[index].date).sort();
      return made.length === 0 ? [] : [[id, { product, made, uses: usesOf(id, day) }] as const];
    })),
    conversions: conversionsThrough(day).map((one) => ({ date: one.date, from: takesFrom(one), to: givesTo(one) })),
  });
  const usedItsOwn = (order: string, { orders, conversions }: Flows) => {
    const { product, made: [first], uses } = orders.get(order)!;
    /** From which day on an item can carry its cost: a settled order's reports carry all that it used, also what it used after them. */
    const since = new Map([[product, first]]);
    const isIn = (item: string, date: Day) => since.has(item) && since.get(item)! <= date;
    const reaches = (item: string, date: Day) => {
      if (isIn(item, date)) return false;
      since.set(item, date);
      return true;
    };
    for (let again = true; again;) {
      again = false;
      for (const other of orders.values()) {
        if (other.uses.some(({ item, date }) => isIn(item, date)) && reaches(other.product, other.made[0])) again = true;
      }
      for (const { date, from, to } of conversions) {
        if (from.some((item) => isIn(item, date))) for (const item of to) if (reaches(item, date)) again = true;
      }
    }
    return uses.some(({ item, date }) => date > first && isIn(item, date));
  };

  // ---- Rule 129: what an order costs ----

  /** A return or report that is reversed counts for nothing, and so does its reversal. */
  const isTakenBack = (index: number, day: Day) => {
    const { reason, reverses, document } = ledger[index];
    return (reason === 'brought back' || making.reports.has(document)) && (reverses !== null || isReversed(index, day));
  };
  const reportsThrough = (order: string, day: Day) => {
    const reversals = new Map([...making.reports.values()].flatMap(({ reverses, date }) => (reverses === undefined ? [] : [[reverses, date] as const])));
    return [...making.reports.values()].filter(({ id, order: its, status, date }) => its === order && (status === 'posted' || status === 'reversed') && date <= day
      && !(reversals.has(id) && reversals.get(id)! <= day));
  };
  const workOf = (order: string, day: Day) => sum(reportsThrough(order, day).map(({ posted }) => divide(BigInt(posted!.minutes) * posted!.rate, 60n, step)));
  const costOf = (order: string, day: Day, values: Map<number, RowValue>, outsideOf = outside.costOn(day)): Made => ({
    material: -sum(rowsOf(order).filter((index) => ledger[index].date <= day && ledger[index].reason !== 'made' && !isTakenBack(index, day)).map((index) => chargedOf(values.get(index)))),
    work: workOf(order, day),
    outside: outsideOf(order),
  });

  // ---- What each report carries ----

  /** What the runs have written through a day, without what the Finish in force on it has added, or, for an order that is not settled, without what any has. */
  const writtenFor = (order: WorkOrder, row: number, day: Day, isExpectedOnly: boolean) => carried
    .filter((one) => one.row === row && one.date <= day && !(!toCome.has(order.id) && finishedBy(order, day) && one.finish === order.finishes) && !(isExpectedOnly && one.finish !== null))
    .reduce((all, { amounts }) => add(all, amounts), NONE);
  /** Rule 131: `null` for an order that is not finished by then or made nothing. */
  const settlesOn = (order: WorkOrder, day: Day, flows: () => Flows) => (!toCome.has(order.id) && finishedBy(order, day) && madeBy(order.id, day).length > 0 ? !usedItsOwn(order.id, flows()) : null);
  const flowsOnce = (day: Day) => {
    let flows: Flows | undefined;
    return () => (flows ??= flowsOn(day));
  };
  const on = (day: Day): MadeOn => {
    const [flows, outsideOf] = [flowsOnce(day), outside.costOn(day)];
    const carries = new Map<number, Made>();
    const settled: MadeOn['settled'] = [];
    for (const order of making.orders.values()) {
      const made = madeBy(order.id, day);
      const settles = settlesOn(order, day, flows);
      for (const index of rowsOf(order.id)) if (met.has(index) && ledger[index].date <= day) carries.set(index, writtenFor(order, index, day, settles === false));
      if (settles && made.every((index) => met.has(index))) {
        // It hangs on no value in stock.
        const paid = outsideOf(order.id);
        settled.push({ rows: made, costOf: (values) => costOf(order.id, day, values, () => paid) });
      }
    }
    return { carries, settled };
  };

  // ---- The costing job ----

  /** Rule 130. `orders`: this one and those that the run comes to after it. What they made and no run has valued is not there yet, nor what their Finish settles. */
  const expect = (order: WorkOrder, orders: WorkOrder[]) => {
    const notMet = orders.flatMap(({ id }) => madeBy(id, LAST_DAY)).filter((index) => !met.has(index));
    toCome = new Set(orders.map(({ id }) => id));
    absent = new Set(notMet);
    const valuation = without(absent, LAST_DAY);
    [toCome, absent] = [new Set(), new Set()];
    const today = dayOf(now());
    const missing = new Set(costsMissing(valuation).map(({ item }) => item));
    const withoutValue: string[] = [];
    const material = sum(order.materials.map(({ item, required }) => {
      const average = valuation.items.get(item)?.averageOn(today);
      // One of which nothing is needed misses nothing.
      if (required > 0n && (!average || average.isBlank || missing.has(item))) withoutValue.push(item);
      return average ? divide(required * average.value, average.quantity, step) : 0n;
    }));
    const work = sum(making.reportedOf(order.operations).map((operation) => divide(BigInt(making.plannedMinutes(order, operation)) * making.rateOf(operation), 60n, step)));
    const paid = outside.expect(order);
    expected.set(order.id, { revision: order.revision, toMake: order.toMake, amounts: { material, work, outside: paid.amount }, withoutValue, outside: paid });
  };
  /** Rule 292: that alone, after a line for the order was confirmed or deleted, or its purchase order cancelled. */
  const expectAgain = (order: WorkOrder) => {
    const before = expected.get(order.id)!;
    if (before.outside.confirms === outside.stateOf(order.id)) return;
    const paid = outside.expect(order);
    expected.set(order.id, { ...before, amounts: { ...before.amounts, outside: paid.amount }, outside: paid });
  };
  /** Values the reports that no run has met. One that is reversed already is not met any more. */
  const meet = (order: WorkOrder) => {
    const { toMake, amounts } = expected.get(order.id)!;
    for (const index of madeBy(order.id, LAST_DAY)) {
      if (met.has(index)) continue;
      met.add(index);
      const { date, quantity } = ledger[index];
      const part = (amount: bigint) => divide(amount * quantity, toMake, step);
      carried.push({ date, order: order.id, row: index, amounts: { material: part(amounts.material), work: part(amounts.work), outside: part(amounts.outside) }, finish: null });
    }
  };
  /** Its product, and what that was converted into. */
  const goesInto = ({ product }: WorkOrder, conversions = conversionsThrough(LAST_DAY)) => {
    const items = new Set([product]);
    for (let size = 0; size < items.size;) {
      size = items.size;
      for (const one of conversions) if (takesFrom(one).some((item) => items.has(item))) for (const item of givesTo(one)) items.add(item);
    }
    return items;
  };
  /**
   * Rule 130: in which order the run takes them. Those whose product others need, or used since its first report and are finished,
   * as it is or converted, come first.
   * In a circle the one released first does, then the rest of the circle as if that were not in it, and only then what needs something of it.
   */
  const inTurn = (orders: WorkOrder[]) => {
    const conversions = conversionsThrough(LAST_DAY);
    const uses = new Map(orders.map((order) => [order.id, order.status === 'finished' ? usesOf(order.id, LAST_DAY) : []]));
    const edges = orders.flatMap((from) => {
      const items = goesInto(from, conversions);
      const first = madeBy(from.id, LAST_DAY).map((index) => ledger[index].date).sort()[0];
      return orders.filter((to) => to !== from && (uses.get(to.id)!.some(({ item, date }) => items.has(item) && first !== undefined && date >= first) || to.materials.some(({ item, required }) => items.has(item) && required > 0n))).map((to): [string, string] => [from.id, to.id]);
    });
    const sorted = (some: WorkOrder[]): WorkOrder[] => {
      const within = edges.filter((edge) => edge.every((id) => some.some((order) => order.id === id)));
      return knots(some.map(({ id }) => id), within).flatMap((knot) => {
        const [first, ...rest] = some.filter(({ id }) => knot.includes(id)).sort((a, b) => a.firstReleasedAt! - b.firstReleasedAt! || a.number - b.number);
        return rest.length === 0 ? [first] : [first, ...sorted(rest)];
      });
    };
    return sorted(orders);
  };
  /** Rule 130: the orders for which a run works out amounts, values reports or settles a Finish, also anew because of a cost or of this run. */
  const thatNeedIt = (orders: WorkOrder[], isKnown: (order: WorkOrder) => boolean) => {
    const conversions = conversionsThrough(LAST_DAY);
    const { rows } = through(LAST_DAY);
    const isAsLeft = (row: number) => {
      const left = carried.filter((one) => one.row === row).reduce((all, { amounts }) => add(all, amounts), NONE);
      return MADE_KINDS.every((kind) => left[kind] === rows.get(row)![kind]);
    };
    const isChanged = (order: WorkOrder) => {
      const made = madeBy(order.id, LAST_DAY);
      return made.some((index) => !met.has(index)) || (order.status === 'finished' && made.length > 0 && (settledAt.get(order.id) !== order.finishes || !made.every(isAsLeft)));
    };
    // What these made is valued anew, and with it a finished order that used something of it on that day or later. New amounts alone change no value,
    // and an order that is not finished changes only what no run has met.
    const valuedFrom = ({ id, status }: WorkOrder) => madeBy(id, LAST_DAY).filter((index) => status === 'finished' || !met.has(index)).map((index) => ledger[index].date).sort()[0];
    const changed = new Set(orders.filter(isChanged));
    const found = new Set(orders.filter((order) => !isKnown(order) || changed.has(order)));
    const all = flowsOn(LAST_DAY);
    const { orders: flows } = all;
    for (const from of changed) {
      const since = new Map([[from.product, valuedFrom(from)]]);
      for (let size = 0; size < since.size;) {
        size = since.size;
        for (const one of conversions) {
          if (!takesFrom(one).some((item) => since.has(item) && since.get(item)! <= one.date)) continue;
          for (const item of givesTo(one)) {
            if (since.has(item) && since.get(item)! <= one.date) continue;
            since.set(item, one.date);
            size = 0;
          }
        }
      }
      for (const order of orders) {
        if (order.status !== 'finished' || !flows.has(order.id) || !flows.get(order.id)!.uses.some(({ item, date }) => since.has(item) && since.get(item)! <= date) || usedItsOwn(order.id, all)) continue;
        changed.add(order);
        found.add(order);
      }
    }
    return orders.filter((order) => found.has(order));
  };
  const settle = (order: WorkOrder) => {
    for (let at = carried.length - 1; at >= 0; at--) if (carried[at].order === order.id && carried[at].finish === order.finishes) carried.splice(at, 1);
    for (const day of [...new Set([order.finishedOn!, ...days()])].filter((one) => one >= order.finishedOn!).sort()) {
      const { rows } = through(day);
      for (const row of madeBy(order.id, day)) {
        const so = carried.filter((one) => one.row === row && one.date <= day).reduce((all, { amounts }) => add(all, amounts), NONE);
        const amounts = add(rows.get(row)!, so, -1n);
        if (MADE_KINDS.some((kind) => amounts[kind] !== 0n)) carried.push({ date: day, order: order.id, row, amounts, finish: order.finishes });
      }
    }
    settledAt.set(order.id, order.finishes);
  };
  const run = () => {
    if (!isInstalled) return;
    const orders = [...making.orders.values()].filter(({ revision }) => revision > 0);
    // A new Release comes before the reports: those that no run has met get its amounts, also when they were posted before it.
    const isKnown = (order: WorkOrder) => expected.get(order.id)?.revision === order.revision;
    const turns = inTurn(thatNeedIt(orders, isKnown));
    turns.forEach((order, at) => {
      if (isKnown(order)) expectAgain(order);
      else expect(order, turns.slice(at));
      meet(order);
    });
    for (const order of orders) expectAgain(order);
    for (const order of orders) if (order.status === 'finished') settle(order);
  };

  /** Rule 130: how much of a row's value is still what was expected. A Finish adds to it and does not take its place. */
  const expectedOn = (day: Day) => {
    const found = new Map<number, Made>();
    for (const { row, date, amounts, finish } of carried) if (finish === null && date <= day && !isReversed(row, day)) found.set(row, amounts);
    return found;
  };

  const install = () => {
    isInstalled = true;
    Object.assign(costs.making, {
      on, expectedOn,
      isInstalled: () => true,
      days: () => [...carried.map(({ date }) => date), ...[...making.orders.values()].flatMap(({ finishedOn }) => finishedOn ?? [])],
      waiting: (day: Day) => [...making.orders.values()].filter((order) => finishedBy(order, day) && settledAt.get(order.id) !== order.finishes).map(({ id }) => id),
    } satisfies typeof costs.making);
  };

  // ---- Rule 132: the lists ----

  /** The lists of the days before a Reopen keep what they say of an order that was finished on them (rule 131, and in the same way rule 132). */
  const wasFinished = (order: WorkOrder, day: Day) => finishedBy(order, day) || order.undone.some(({ from, until }) => from <= day && day < until);
  const isLost = (order: WorkOrder, day: Day) => wasFinished(order, day) && madeBy(order.id, day).length === 0;
  const isNotSettled = (order: WorkOrder, day: Day, flows: () => Flows) => wasFinished(order, day) && madeBy(order.id, day).length > 0 && usedItsOwn(order.id, flows());

  const show = (made: Made): MadeAmounts => ({
    material: formatDecimal(made.material), work: formatDecimal(made.work), outside: formatDecimal(made.outside), together: formatDecimal(made.material + made.work + made.outside),
  });
  /** One that was reversed before a run met it is worth an *average* on the days before (rule 130). */
  const outputOf = (order: string, day: Day, values: Map<number, RowValue>) => madeBy(order, day).reduce((all, index) => {
    const value = values.get(index)!;
    return add(add(all, value), { ...NONE, material: value.gone });
  }, NONE);
  const released = () => [...making.orders.values()].filter(({ revision }) => revision > 0);
  /** What an order has cost less what its reports are valued at, of those that are asked for. */
  const difference = (day: Day, isAsked: (order: WorkOrder) => boolean) => {
    const { rows } = through(day);
    return Object.fromEntries(released().filter(isAsked).flatMap((order) => {
      const amounts = add(costOf(order.id, day, rows), outputOf(order.id, day, rows), -1n);
      return MADE_KINDS.every((kind) => amounts[kind] === 0n) ? [] : [[order.id, show(amounts)]];
    })) as Record<string, MadeAmounts>;
  };
  /** What stands in stock for work orders and is in the cost of none, above zero where something was lost. */
  const beside = (day: Day) => {
    const { rows } = through(day);
    const its = released().flatMap(({ id }) => rowsOf(id)).filter((index) => ledger[index].date <= day && isTakenBack(index, day));
    const [returns, reports] = [true, false].map((isReturn) => -sum(its.filter((index) => (ledger[index].reason === 'brought back') === isReturn).map((index) => chargedOf(rows.get(index)))));
    return { returns, reports, takenOff: -sum([...rows.values()].map(({ takenOff }) => takenOff)) };
  };

  return {
    run, install,
    calls: {
      /** What a work order has cost through a day (rule 129). */
      cost: (order: string, day: Day = LAST_DAY) => show(costOf(making.orderOf(order).id, day, through(day).rows)),
      /** What the work of all orders has cost. */
      work: (day: Day = LAST_DAY) => formatDecimal(sum(released().map(({ id }) => workOf(id, day)))),
      /** What its reports that are not reversed are valued at. */
      output: (order: string, day: Day = LAST_DAY) => show(outputOf(making.orderOf(order).id, day, through(day).rows)),
      /** The amounts that the job has kept as the order's newest, with the materials and the outside operations that count at nothing. */
      expected: (order: string) => {
        const found = expected.get(order);
        return found && { toMake: formatDecimal(found.toMake), ...show(found.amounts), withoutValue: found.withoutValue, withoutPrice: found.outside.withoutPrice };
      },
      /** What a report's pieces are worth, but for the average of one that is reversed. */
      report: (report: string, day: Day = LAST_DAY) => {
        const { rows } = through(day);
        return show(ledger.reduce((all, { document }, index) => (document === report && isMade(ledger[index]) && rows.has(index) ? add(all, rows.get(index)!) : all), NONE));
      },
      /** The rows of the kinds *material*, *work* and *outside* on what an order made, as the runs of the job have added them, and what a reversal takes back. */
      rows: (order: string): ReportRow[] => {
        const reversed = rowsOf(order).flatMap((index) => {
          const back = ledger.findIndex(({ reverses }) => reverses === index + 1);
          return back < 0 || !met.has(index) ? [] : [true, false].map((isExpected) => ({
            date: ledger[back].date, row: index, isExpected, quantity: isExpected ? -ledger[index].quantity : 0n,
            amounts: carried.filter((one) => one.row === index && (one.finish === null) === isExpected).reduce((all, { amounts }) => add(all, amounts, -1n), NONE),
          }));
        });
        const added = carried.filter((one) => one.order === order).map((one) => ({ ...one, isExpected: one.finish === null, quantity: one.finish === null ? ledger[one.row].quantity : 0n }));
        return [...added, ...reversed].flatMap(({ date, row, isExpected, quantity, amounts }) => MADE_KINDS.flatMap((kind) => {
          const pieces = kind === 'material' ? quantity : 0n;
          return pieces === 0n && amounts[kind] === 0n ? [] : [{ date, document: ledger[row].document, kind, expected: isExpected, quantity: formatDecimal(pieces), amount: formatDecimal(amounts[kind]) }];
        }));
      },
      /** *Loss in production*: what finished orders have cost that made nothing. */
      losses: (day: Day = LAST_DAY) => difference(day, (order) => isLost(order, day)),
      /** Finished orders that used what they had made and are not settled: what they cost less what they made is valued at. */
      notSettled: (day: Day = LAST_DAY) => {
        const flows = flowsOnce(day);
        return difference(day, (order) => isNotSettled(order, day, flows));
      },
      /** *Work in progress* of the orders that are not finished. */
      inProgress: (day: Day = LAST_DAY) => {
        const flows = flowsOnce(day);
        return difference(day, (order) => !finishedBy(order, day) && !isLost(order, day) && !isNotSettled(order, day, flows));
      },
      /** Beside the losses: the differences of reversed returns and reports, and what was *taken off*. */
      beside: (day: Day = LAST_DAY) => {
        const { returns, reports, takenOff } = beside(day);
        return { returns: formatDecimal(returns), reports: formatDecimal(reports), takenOff: formatDecimal(takenOff) };
      },
      /** Rule 133: what went out at zero because a circle's orders used more than there was. */
      atZero: (day: Day = LAST_DAY) => [...through(day).rows].filter(([, { beyond }]) => beyond > 0n).sort(([a], [b]) => a - b)
        .map(([index, { beyond }]) => ({ row: index + 1, document: ledger[index].document, item: ledger[index].item, quantity: formatDecimal(beyond) })),
      /** Rule 133: the rows *taken off*. */
      takenOff: (day: Day = LAST_DAY) => [...through(day).rows].filter(([, value]) => value.takenOff !== 0n).map(([index, value]) => ({ row: index + 1, document: ledger[index].document, item: ledger[index].item, amount: formatDecimal(value.takenOff) })),
    },
  };
}
