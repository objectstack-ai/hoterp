/**
 * What work done outside costs: rules 291 to 293 of docs/stages/05/design.md, written from the design alone. ⛔ A card that writes posting code
 * does not edit it.
 *
 * It says what the pieces of each receipt line are worth, and what an order is expected to pay for its outside operations. What that does to
 * the cost of what is made is in `making-cost.ts`, which asks here, and `cost.ts` asks for the figures of the month. Both get nothing until
 * part 5C is installed.
 */
import type { Costs } from './cost';
import { formatDecimal, parseDecimal, PLACES } from './decimal';
import type { Making } from './making';
import { cent, type MoneyData } from './money-data';
import { divide } from './sharing';
import { compare, keyOf, type Day, type Stock } from './stock';
import type { LineRef, Trade } from './trade';
import { worthOf } from './valuation';

const ONE = 10n ** BigInt(PLACES);
const LAST_DAY = '9999-12-31';
/** Rule 292: what the outside operations of a whole order are expected to cost, those without a price, and what was confirmed for it by then. */
export interface ExpectedOutside { amount: bigint; withoutPrice: number[]; confirms: string }

const sum = (values: bigint[]) => values.reduce((all, one) => all + one, 0n);

export type OutsideCosts = ReturnType<typeof createOutsideCosts>;

export function createOutsideCosts(stock: Stock['inside'], trade: Trade['inside'], making: Making['inside'], data: MoneyData['inside'], costs: Costs['inside'], homeCurrency: string) {
  type WorkOrder = ReturnType<typeof making.orderOf>;
  type Operation = WorkOrder['operations'][number];
  const step = cent(homeCurrency);
  const today = () => stock.dayOf(stock.now());
  const { through, billCosts, costOnOrder, orderCosts } = costs;
  let isInstalled = false;

  /** Every Confirm of a purchase order line for an operation, oldest first. */
  const confirms: { order: string; operation: number; line: LineRef }[] = [];

  /** Rule 292: without the lines that were deleted since or set to 0, and those of cancelled orders. */
  const inForce = (order: string) => confirms.filter((one) => one.order === order && trade.orderOf(one.line.order).status !== 'cancelled'
    && trade.orderOf(one.line.order).lines.some(({ line, ordered }) => line === one.line.line && ordered > 0n));
  /** Another one after every Confirm of a line for the order, and after such a line is deleted or its order cancelled. */
  const stateOf = (order: string) => `${isInstalled ? '' : 'not asked, '}${confirms.filter((one) => one.order === order).length} confirmed, ${inForce(order).length} in force`;

  const confirmGoods = stock.costs.confirmed;
  stock.costs.confirmed = (id) => {
    confirmGoods(id);
    for (const { line, operation } of trade.orderOf(id).lines) {
      if (operation) confirms.push({ order: operation.order, operation: operation.line, line: { order: id, line } });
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

  /** Rule 129: what an order has cost for its outside work through a day. */
  const costOn = (day: Day) => {
    let bills: ReturnType<typeof billCosts> | undefined;
    return (order: string) => (isInstalled ? sum(linesFor(order).flatMap((line) => receivedOn(line, day, (bills ??= billCosts(day))).map((one) => one.final + one.expected))) : 0n);
  };

  // ---- Rule 292: what it is expected to cost ----

  /** What its pieces cost on the newest confirmed purchase order line, or `null` when that has no price. */
  const onOrder = (order: WorkOrder, { line }: Operation) => {
    const newest = inForce(order.id).filter(({ operation }) => operation === line).at(-1);
    const cost = newest && orderCosts.get(keyOf(newest.line.order, String(newest.line.line)))?.at(-1);
    return cost && cost.amount !== null && cost.rate && cost.ordered > 0n ? divide(cost.amount * order.toMake * cost.rate.scale, cost.ordered * cost.rate.digits, step) : null;
  };
  /** At the supplier's price of rule 28, which may be for another unit. */
  const atPrice = ({ service, supplier }: Operation, pieces: bigint) => {
    const offer = supplier === null ? undefined : trade.supplierItems.get(keyOf(service!, supplier));
    const { unit, units } = stock.itemOf(service!);
    const [price, holds] = [offer?.price === undefined ? null : parseDecimal(offer.price), offer && (offer.unit === unit ? ONE : units.get(offer.unit))];
    const rate = offer && data.exchangeOn(offer.currency, today());
    return price === null || !holds || !rate ? null : divide(pieces * price * rate.scale, holds * rate.digits, step);
  };
  const expect = (order: WorkOrder): ExpectedOutside => {
    if (!isInstalled) return { amount: 0n, withoutPrice: [], confirms: stateOf(order.id) };
    const withoutPrice: number[] = [];
    const amounts = order.operations.filter(({ service }) => service !== null).map((operation) => {
      const amount = onOrder(order, operation) ?? atPrice(operation, order.toMake);
      if (amount === null) withoutPrice.push(operation.number);
      return amount ?? 0n;
    });
    return { amount: sum(amounts), withoutPrice, confirms: stateOf(order.id) };
  };

  // ---- Rule 293 ----

  const isOutside = (goods: LineRef) => trade.orderOf(goods.order).lines.some(({ line, operation }) => line === goods.line && operation !== null);
  const allLines = () => [...making.orders.keys()].flatMap((order) => linesFor(order));
  /** `settledOutside`: what bills cost that no export has, before the credits that name them. */
  const figures = (day: Day) => {
    const bills = billCosts(day);
    const lines = allLines();
    return {
      notBilled: sum(lines.flatMap((line) => receivedOn(line, day, bills)).map((line) => line.expected)),
      billedAhead: sum(lines.map((line) => layOn(line, day, bills).notHere)),
      settledOutside: sum(bills.filter(({ bill, line: { goods } }) => bill.kind === 'settled outside' && goods && 'order' in goods && isOutside(goods)).map(({ before }) => before)),
    };
  };
  /** What stands on the account of production, by where it comes from. The suppliers' bills and credits are booked there by themselves, at their own exchange rates. */
  const production = (day: Day) => {
    const { rows } = through(day);
    const its = [...rows].filter(([index]) => making.reports.has(stock.ledger[index].document) || making.issues.has(stock.ledger[index].document));
    const [used, made] = [false, true].map((isMade) => sum(its.filter(([index]) => (stock.ledger[index].reason === 'made') === isMade).map(([, value]) => -worthOf(value))));
    const billed = sum(billCosts(day).filter(({ line: { goods } }) => goods && 'order' in goods && isOutside(goods)).map(({ cost, rateDifference }) => cost + rateDifference));
    const { notBilled } = figures(day);
    return { billed, used, made, notBilled, left: billed + used + made + notBilled };
  };

  // ---- When it counts ----

  /** What touches a service that is done outside, with its date, for rule 88: receipts, their reversals, and pieces scrapped later. Bills and Confirms are among the postings of any item. */
  const postingsOf = (item: string) => [...trade.documents.values()].filter(({ status }) => status !== 'draft').flatMap(({ id, date, posted }) => posted
    .filter((one) => one.work && one.item === item)
    .flatMap((one): [string, Day][] => [[keyOf('outside', id), date], ...stock.quality.scrappedOf(`${id}/${one.line}`).map(({ date: on }, at): [string, Day] => [keyOf('scrapped', id, String(one.line), String(at)), on])]));
  const services = () => [...new Set([...trade.documents.values()].filter(({ status }) => status !== 'draft').flatMap(({ posted }) => posted.filter(({ work }) => work).map(({ item }) => item)))];
  const install = () => {
    isInstalled = true;
    Object.assign(costs.outside, { figures, postingsOf, services } satisfies typeof costs.outside);
  };

  const show = (values: Record<string, bigint>) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, formatDecimal(value)]));
  return {
    install,
    /** For the cost of what is made. */
    inside: { costOn, expect, stateOf },
    calls: {
      /** The rows of `erp_outside_cost`, added up through a day: what each receipt line keeps, and what of its worth is billed and what expected. */
      received: (order: string, line = 1, day: Day = LAST_DAY) => receivedOn({ order, line }, day).map(({ document, line: at, keeps, final, expected }) => (
        { document, line: at, keeps: formatDecimal(keeps), billed: formatDecimal(final), expected: formatDecimal(expected) }
      )),
      /** The receipt lines of a work order that cost nothing so far, because their order line has no price and no bill has come. */
      withoutPrice: (order: string) => linesFor(order).flatMap((line) => receivedOn(line, LAST_DAY)).filter(({ hasNoPrice }) => hasNoPrice).map(({ document, line }) => ({ document, line })),
      /** *Outside work received, not billed*. */
      notBilled: (day: Day = LAST_DAY) => formatDecimal(figures(day).notBilled),
      /** *Outside work billed, not received*: it stays on the account of production, where its bill was booked. */
      billedAhead: (day: Day = LAST_DAY) => formatDecimal(figures(day).billedAhead),
      production: (day: Day = LAST_DAY) => show(production(day)),
      /** Settings: services of outside operations whose item group has another account than this one. */
      elsewhere: (account: string) => [...new Set([...making.orders.values(), ...making.bills.values()].flatMap(({ operations }) => operations.flatMap(({ service }) => service ?? [])))]
        .filter((service) => data.accountOf('purchase', service) !== account).sort(compare),
    },
  };
}
