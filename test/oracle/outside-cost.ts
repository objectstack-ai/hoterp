/**
 * What work done outside costs: rules 291 to 293 of docs/stages/05/design.md on top of rules 129 to 131 of stage 4, written from the
 * design alone. ⛔ A card that writes posting code does not edit it.
 *
 * It has the kinds *material* and *outside* of what an order made, and not *work*: no hourly rate is known here. It stands beside the
 * valuation of goods and does not go into it, so what was made has no value there, and an order that uses what another one made counts it
 * at nothing.
 */
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Making } from './making';
import { cent, type MoneyData } from './money-data';
import { divide } from './sharing';
import { compare, keyOf, type Day, type Stock } from './stock';
import type { LineRef, Trade } from './trade';
import { worthOf, type createValuation, type OrderCost, type Valuation } from './valuation';

const ONE = 10n ** BigInt(PLACES);
const LAST_DAY = '9999-12-31';
const KINDS = ['material', 'outside'] as const;
export type MadeKind = (typeof KINDS)[number];
/** A row of the value ledger for what a report made. `quantity` is the good pieces that the amount is for: zero where only the amount changes. */
export interface MadeRow { date: Day; report: string; kind: MadeKind; quantity: string; amount: string }
/** Rule 130: what a whole order is expected to cost, for so many pieces. */
interface Expected { revision: number; toMake: bigint; material: bigint; outside: bigint; confirms: string; withoutValue: string[]; withoutPrice: number[] }

type Valuations = ReturnType<typeof createValuation> & { orderCosts: Map<string, OrderCost[]> };
const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);

export function createOutsideCosts(stock: Stock['inside'], trade: Trade['inside'], making: Making['inside'], data: MoneyData['inside'], valuations: Valuations, homeCurrency: string) {
  type WorkOrder = ReturnType<typeof making.orderOf>;
  type Operation = WorkOrder['operations'][number];
  const step = cent(homeCurrency);
  const today = () => stock.dayOf(stock.now());
  const { through, days, billCosts, costOnOrder, isReversed, orderCosts } = valuations;

  /** Every Confirm of a purchase order line for an operation, oldest first. */
  const confirms: { order: string; operation: number; line: LineRef }[] = [];
  const expected = new Map<string, Expected>();
  const rows: { date: Day; order: string; report: string; kind: MadeKind; quantity: bigint; amount: bigint }[] = [];

  /** Rule 292: without the lines that were deleted since or set to 0, and those of cancelled orders. */
  const inForce = (order: string) => confirms.filter((one) => one.order === order && trade.orderOf(one.line.order).status !== 'cancelled'
    && trade.orderOf(one.line.order).lines.some(({ line, ordered }) => line === one.line.line && ordered > 0n));
  /** Another one after every Confirm of a line for the order, and after such a line is deleted or its order cancelled. */
  const stateOf = (order: string) => `${confirms.filter((one) => one.order === order).length} confirmed, ${inForce(order).length} in force`;

  const confirmGoods = stock.costs.confirmed;
  stock.costs.confirmed = (id) => {
    confirmGoods(id);
    for (const { line, operation, confirmed } of trade.orderOf(id).lines) {
      if (operation && confirmed) confirms.push({ order: operation.order, operation: operation.line, line: { order: id, line } });
    }
  };

  // ---- Rule 291: what was received ----

  /** The receipt lines of a purchase order line that count on a day, in the order of posting, with the costs laid on them. */
  const layOn = (goods: LineRef, day: Day, bills: ReturnType<typeof billCosts>) => {
    const isReversed = (id: string) => [...trade.documents.values()].some(({ reverses, date }) => reverses === id && date <= day);
    const lines = [...trade.documents.values()]
      .filter(({ status, date }) => (status === 'posted' || status === 'reversed') && date <= day)
      .flatMap((document) => document.posted.filter(({ order, orderLine }) => order === goods.order && orderLine === goods.line)
        .map((one) => ({ document: document.id, line: one.line, at: making.reports.get(`${document.id}/${one.line}`)!.at!, keeps: isReversed(document.id) ? 0n : trade.addedBy(document, one, day) })))
      .sort((a, b) => a.at - b.at);
    return { lines, ...costOnOrder(day, bills, goods, lines.map(({ keeps }) => keeps)) };
  };
  /** What each of them is worth. */
  const receivedOn = (goods: LineRef, day: Day, bills = billCosts(day)) => {
    const { lines, final, expected: rest, open, hasCost } = layOn(goods, day, bills);
    return lines.map((line, index) => ({ ...line, final: final[index], expected: rest[index], hasNoPrice: open[index] > 0n && !hasCost }));
  };
  const linesFor = (order: string) => [...trade.orders.values()].filter(({ kind }) => kind === 'purchase').flatMap(({ id, lines }) =>
    lines.filter((line) => line.operation?.order === order).map(({ line }): LineRef => ({ order: id, line })));

  // ---- Rule 129: what an order costs ----

  /** The stock ledger rows of what it used and what came back of it. */
  const usedBy = (order: WorkOrder, day: Day) => {
    const isIts = (document: string) => (making.reports.get(document) ?? making.issues.get(document))?.order === order.id;
    return stock.ledger.flatMap((row, index) => (row.date <= day && row.reason !== 'made' && isIts(row.document) ? [index] : []));
  };
  const worthOfAll = (rows: number[], valued: Valuation) => -sum(rows.map((index) => worthOf(valued.rows.get(index))));
  /** A return or report that is reversed counts for nothing, and so does its reversal: that of a return leaves at the average of another day. */
  const isTakenBack = (index: number, day: Day) => {
    const { reason, reverses, document } = stock.ledger[index];
    return (reason === 'brought back' || making.reports.has(document)) && (reverses !== null || isReversed(index, day));
  };
  /** Rule 132: what reversed returns came in at, less what their reversals left at, and what the materials of reversed reports came back at, less what they had left at. */
  const onNoOrder = (day: Day) => {
    const valued = through(day);
    const rows = [...making.orders.values()].flatMap((order) => usedBy(order, day)).filter((index) => isTakenBack(index, day));
    return -worthOfAll(rows, valued);
  };
  const costOf = (order: WorkOrder, day: Day, valued = through(day), bills = billCosts(day)): Record<MadeKind, bigint> => {
    const used = usedBy(order, day).filter((index) => !isTakenBack(index, day));
    const received = linesFor(order.id).flatMap((line) => receivedOn(line, day, bills));
    return { material: worthOfAll(used, valued), outside: sum(received.map((line) => line.final + line.expected)) };
  };

  // ---- Rules 130 and 292: what it is expected to cost ----

  /** What so many pieces cost on the newest confirmed purchase order line that has a price, or `null`. */
  const onOrder = (order: WorkOrder, { line }: Operation, pieces: bigint) => {
    const newest = inForce(order.id).filter(({ operation }) => operation === line).at(-1);
    const cost = newest && orderCosts.get(keyOf(newest.line.order, String(newest.line.line)))?.at(-1);
    return cost && cost.amount !== null && cost.rate && cost.ordered > 0n ? divide(cost.amount * pieces * cost.rate.scale, cost.ordered * cost.rate.digits, step) : null;
  };
  /** At the supplier's price of rule 28, which may be for another unit. */
  const atPrice = ({ service, supplier }: Operation, pieces: bigint) => {
    const offer = supplier === null ? undefined : trade.supplierItems.get(keyOf(service!, supplier));
    const { unit, units } = stock.itemOf(service!);
    const [price, holds] = [offer?.price === undefined ? null : parseDecimal(offer.price), offer && (offer.unit === unit ? ONE : units.get(offer.unit))];
    const rate = offer && data.exchangeOn(offer.currency, today());
    return price === null || !holds || !rate ? null : divide(pieces * price * rate.scale, holds * rate.digits, step);
  };
  const expectOutside = (order: WorkOrder, toMake: bigint) => {
    const withoutPrice: number[] = [];
    const amounts = order.operations.filter(({ service }) => service !== null).map((operation) => {
      const amount = onOrder(order, operation, toMake) ?? atPrice(operation, toMake);
      if (amount === null) withoutPrice.push(operation.number);
      return amount ?? 0n;
    });
    return { outside: sum(amounts), withoutPrice, confirms: stateOf(order.id) };
  };
  const expect = (order: WorkOrder) => {
    const before = expected.get(order.id);
    if (before?.revision === order.revision) {
      if (stateOf(order.id) !== before.confirms) expected.set(order.id, { ...before, ...expectOutside(order, before.toMake) });
      return;
    }
    const { items } = through(LAST_DAY);
    const withoutValue: string[] = [];
    const material = sum(order.materials.map(({ item, required }) => {
      const average = items.get(item)?.averageOn(today());
      if (!average || average.value === 0n) withoutValue.push(item);
      return average ? divide(required * average.value, average.quantity, step) : 0n;
    }));
    expected.set(order.id, { revision: order.revision, toMake: order.toMake, material, withoutValue, ...expectOutside(order, order.toMake) });
  };

  // ---- Rule 131: what each report carries ----

  const valueOf = (report: string, kind: MadeKind, day: Day = LAST_DAY) => sum(rows.filter((row) => row.report === report && row.kind === kind && row.date <= day).map(({ amount }) => amount));
  /** Reports of the last operation with good pieces, in the order of posting. */
  const madeBy = (order: WorkOrder) => {
    const last = [...order.operations].sort((a, b) => a.number - b.number).at(-1);
    return making.reportsOf(order).filter(({ status, operation, posted }) => (status === 'posted' || status === 'reversed') && operation === last?.line && posted!.good > 0n)
      .sort((a, b) => a.at! - b.at!);
  };
  /** Adds what a report is missing on a day. Rule 130: the pieces count on *material* alone, whose row is there also without an amount. */
  const bring = (order: WorkOrder, report: string, kind: MadeKind, date: Day, target: bigint, pieces = 0n) => {
    const amount = target - valueOf(report, kind, date);
    const quantity = kind === 'material' ? pieces : 0n;
    if (amount !== 0n || quantity !== 0n) rows.push({ date, order: order.id, report, kind, quantity, amount });
  };
  const settle = (order: WorkOrder) => {
    const reports = madeBy(order).filter(({ status }) => status === 'posted');
    const all = sum(reports.map(({ posted }) => posted!.good));
    for (const day of [...new Set([order.finishedOn!, ...days(), ...[...trade.documents.values()].map(({ date }) => date)])].filter((one) => one >= order.finishedOn!).sort()) {
      const cost = costOf(order, day);
      for (const kind of KINDS) {
        let left = cost[kind];
        reports.forEach(({ id, posted }, index) => {
          const part = index === reports.length - 1 ? left : divide(cost[kind] * posted!.good, all, step);
          left -= part;
          bring(order, id, kind, day, part);
        });
      }
    }
  };
  /** The costing job. */
  const run = () => {
    if (!stock.costs.installed) return;
    for (const order of making.orders.values()) {
      if (order.revision === 0) continue;
      // Rule 130: the amounts are worked out at the end of a run, so reports get those that were there before, if there were any.
      if (!expected.has(order.id)) expect(order);
      const { toMake, ...amounts } = expected.get(order.id)!;
      for (const { id, date, posted, status } of madeBy(order)) {
        const isValued = rows.some(({ report }) => report === id);
        if (!isValued && status === 'posted') for (const kind of KINDS) bring(order, id, kind, date, divide(amounts[kind] * posted!.good, toMake, step), posted!.good);
        const reversal = [...making.reports.values()].find(({ reverses }) => reverses === id);
        if (reversal) for (const kind of KINDS) bring(order, id, kind, reversal.date, 0n, -sum(rows.filter((row) => row.report === id && row.kind === kind).map(({ quantity }) => quantity)));
      }
      if (order.status === 'finished') settle(order);
      expect(order);
    }
  };

  // ---- Rule 293 ----

  const isOutside = (goods: LineRef) => trade.orderOf(goods.order).lines.some(({ line, operation }) => line === goods.line && operation !== null);
  const billedAhead = (day: Day) => {
    const bills = billCosts(day);
    return sum([...making.orders.keys()].flatMap((order) => linesFor(order)).map((line) => layOn(line, day, bills).notHere));
  };
  const notBilled = (day: Day) => {
    const bills = billCosts(day);
    return sum([...making.orders.keys()].flatMap((order) => linesFor(order)).flatMap((line) => receivedOn(line, day, bills)).map((line) => line.expected));
  };
  /** What stands on the account of production, by where it comes from: bills are booked there by the bill itself. */
  const production = (day: Day) => {
    const valued = through(day);
    const bills = billCosts(day);
    const used = sum([...making.orders.values()].map((order) => worthOfAll(usedBy(order, day), valued)));
    const made = sum(rows.filter(({ date }) => date <= day).map(({ amount }) => amount));
    const billed = sum(bills.filter(({ line: { goods } }) => goods && 'order' in goods && isOutside(goods)).map(({ cost }) => cost));
    const waiting = notBilled(day);
    return { billed, used, made: -made, notBilled: waiting, left: billed + used - made + waiting };
  };

  const show = (values: Record<string, bigint>) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, formatDecimal(value)]));
  return {
    run,
    calls: {
      /** The rows of `erp_outside_cost`, added up through a day: what each receipt line keeps, and what of its worth is billed and what expected. */
      received: (order: string, line = 1, day: Day = LAST_DAY) => receivedOn({ order, line }, day).map(({ document, line: at, keeps, final, expected: rest }) => (
        { document, line: at, keeps: formatDecimal(keeps), billed: formatDecimal(final), expected: formatDecimal(rest) }
      )),
      /** What a work order has cost through a day. */
      cost: (order: string, day: Day = LAST_DAY) => show(costOf(making.orderOf(order), day)),
      /** What reversed returns and reports of work orders have left behind, together. It is on no order. */
      onNoOrder: (day: Day = LAST_DAY) => formatDecimal(onNoOrder(day)),
      /** The receipt lines of a work order that cost nothing so far, because their order line has no price and no bill has come. */
      withoutPrice: (order: string) => linesFor(order).flatMap((line) => receivedOn(line, LAST_DAY)).filter(({ hasNoPrice }) => hasNoPrice).map(({ document, line }) => ({ document, line })),
      /** The expected amounts that the job has kept as the order's newest, with the materials and operations that count at nothing. */
      expected: (order: string) => {
        const found = expected.get(order);
        return found && { toMake: formatDecimal(found.toMake), material: formatDecimal(found.material), outside: formatDecimal(found.outside), withoutValue: found.withoutValue, withoutPrice: found.withoutPrice };
      },
      /** What a report's pieces are worth. */
      worth: (report: string, day: Day = LAST_DAY) => {
        const [material, outside] = KINDS.map((kind) => valueOf(report, kind, day));
        return show({ material, outside, together: material + outside });
      },
      /** The rows of the value ledger on what an order made, as the runs of the job have added them. */
      rows: (order: string): MadeRow[] => rows.filter((row) => row.order === order).map(({ date, report, kind, quantity, amount }) => ({ date, report, kind, quantity: formatDecimal(quantity), amount: formatDecimal(amount) })),
      /** *Outside work received, not billed*. */
      notBilled: (day: Day = LAST_DAY) => formatDecimal(notBilled(day)),
      /** *Outside work billed, not received*: it stays on the account of production, where its bill was booked. */
      billedAhead: (day: Day = LAST_DAY) => formatDecimal(billedAhead(day)),
      production: (day: Day = LAST_DAY) => show(production(day)),
      /** Settings: services of outside operations whose item group has another account than this one. */
      elsewhere: (account: string) => [...new Set([...making.orders.values(), ...making.bills.values()].flatMap(({ operations }) => operations.flatMap(({ service }) => service ?? [])))]
        .filter((service) => data.accountOf('purchase', service) !== account).sort(compare),
    },
  };
}
