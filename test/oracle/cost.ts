/**
 * What goods cost and what was earned: rules 73 to 82, 88, and the stock and cost of rules 89 and 91 of docs/stages/03/design.md,
 * written from the design alone. ⛔ A card that writes posting code does not edit it.
 *
 * `valuation.ts` works out what everything was worth from the documents through a day. Here are the documents of this part, and what
 * is read from the valuations: the value ledger, item costs, margins, the month in figures and the cost journal. As nothing is kept
 * step by step, the answers are those of the app after its costing job has run. `run` says when it did, for rule 88.
 */
import type { BillFigures } from './bills';
import { formatDecimal, parseDecimal } from './decimal';
import { addDays, cent, type MoneyData } from './money-data';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { divide, share } from './sharing';
import { compare, keyOf, isTransfer, refuse, type Day, type Decimal, type Done, type Goods, type Stock } from './stock';
import type { LineRef, Trade } from './trade';
import { createValuation, goodsKey, MADE_KINDS, worthOf, type ConvertedLines, type MadeKind, type Made, type MadeOn, type OrderCost, type PostedCostEntry, type Valuation } from './valuation';

/** A line of a posted receipt or count, named by its document. */
export interface CostLine { document: string; line: number }
export interface AddedCost {
  id: string;
  kind: 'added cost';
  date?: Day;
  /** The line of a supplier's bill that it comes from, whose amount it then has. One that is typed beside it has to be the same. */
  bill?: { bill: string; line: number };
  amount?: Decimal;
  /** Empty for a conversion. */
  spread?: 'by value' | 'by quantity';
  /** A cost of its own is for *Set cost*, and is refused here. */
  lines?: (CostLine & { cost?: Decimal })[];
  /** Rule 368: a conversion instead of receipt lines. */
  conversion?: string;
}
export interface SetCost {
  id: string;
  kind: 'set cost';
  date?: Day;
  /** `item`: what the goods were when the line was saved, if they were a draft then. Left out, it is what they are. */
  lines: (CostLine & { cost: Decimal; item?: string })[];
}

/** What the value rows of a stock ledger row dated one day add up to, for each kind. The app may have more rows than one. */
export interface ValueRow {
  date: Day;
  /** Position in the stock ledger, from 1. */
  row: number;
  kind: 'price' | 'added' | 'average' | 'converted' | MadeKind | 'taken off';
  expected: boolean;
  amount: string;
}
export interface Margin {
  bill: string;
  line: number;
  date: Day;
  customer: string;
  item: string | null;
  quantity: string;
  amount: string;
  /** `null` when the item is under *Costs missing*. */
  cost: string | null;
  margin: string | null;
}

/** Rule 89: what a change of stock value is counted under, by the reason of the stock movement. */
const CAUSES = {
  purchase: 'bought', 'returned to supplier': 'sent back to suppliers', sale: 'sold', 'returned by customer': 'sold', 'own use': 'own use',
  sample: 'samples', scrap: 'scrap', 'opening stock': 'opening stock', other: 'other', 'brought back': 'brought back', count: 'counts',
  found: 'counts', made: 'production', 'used in making': 'production',
  // Rule 371.
  converted: 'conversions',
} as const;
export type Cause = (typeof CAUSES)[keyof typeof CAUSES] | 'added cost';
export interface MonthInFigures {
  from: Day | null;
  through: Day;
  start: string;
  /** Only those that are not zero. */
  changes: Partial<Record<Cause, string>>;
  end: string;
  receivedNotBilled: string;
  billedNotHere: string;
  deliveredNotBilledAtCost: string;
  cameBackStillBilledAtCost: string;
  /** What suppliers' bills *settled outside* cost, in this time, before credits that name them. */
  settledOutside: string;
  /** Rule 293: *outside work received, not billed* and *outside work billed, not received*. With part 5C only. */
  outsideWorkNotBilled?: string;
  outsideWorkNotReceived?: string;
}
/** Rule 91: the accounts with what is debited (above zero) or credited. */
/** `date`: of a second entry, when that is another day than that of the closing. */
export type Journal = { through: Day; date?: Day; lines: Record<string, string> };
interface LineOfBill { bill: string; line: number }
/**
 * An entry of a cost journal as an export keeps it, also one that has no lines. `closing` is the one that the journal took, `through` its day,
 * and `date` the day of the entry: a later one for the second entry of a closing through a day in between. `figures` are what it books, by
 * what a row is for, and for added costs by account.
 */
export interface StoredJournal { closing: object; through: Day; date: Day; figures: Map<string, bigint>; lines: Record<string, string> }

const MAX_LINES = 500;
const LAST_DAY = '9999-12-31';

export type Costs = ReturnType<typeof createCosts>;

export function createCosts(stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], homeCurrency: string, bills: () => BillFigures[],
  /** The days that a cost journal was made for, in exports that are not taken back. */
  journalDays: () => Day[],
  /** Stage 4: the work order that an issue, a return, a report or the reversal of one is for. */
  workOrderOf: (document: string) => string | undefined,
  /** Part 7D. */
  conversionOf: (document: string) => ConvertedLines | undefined) {
  const { ledger, movements, answer, allow, known, now, dayOf, itemOf } = stock;
  const { orders, documents } = trade;
  const step = cent(homeCurrency);
  const entries: PostedCostEntry[] = [];
  const orderCosts = new Map<string, OrderCost[]>();
  /** What an item was valued from. */
  const valued = new Map<string, Set<string>>();
  interface Closing { through: Day; figures: MonthInFigures; booked: Map<string, bigint> }
  /** Closed and not reopened since, in order of their days. */
  let closed: Closing[] = [];
  const lastClosings: MonthInFigures[] = [];
  let ownAccountForBroughtBack = true;
  let isBeforeDeliveredNotBilled = false;

  /** Part 4C puts itself here. */
  const making = {
    on: (_: Day): MadeOn | null => null,
    /** What of the rows is expected (rule 130), by their place in the stock ledger. */
    expectedOn: (_: Day): Map<number, Made> => new Map(),
    /** The days on which something of it counts from. */
    days: (): Day[] => [],
    /** Rule 88: the work orders finished through a day that no run has settled since. */
    waiting: (_: Day): string[] => [],
    isInstalled: () => false,
  };
  /** Part 5C puts itself here. */
  const outside = {
    /** Rule 293. */
    figures: (_: Day): { notBilled: bigint; billedAhead: bigint; settledOutside: bigint } | null => null,
    /** The services that suppliers have done for work orders, and what touches one of them beside bills and Confirms. */
    services: (): string[] => [],
    postingsOf: (_: string): [posting: string, date: Day][] => [],
  };
  const valuations = createValuation({ stock, trade, data, bills, entries, orderCosts, homeCurrency, workOrderOf, conversionOf, madeOn: (day) => making.on(day) });
  const { through, itemOn, isStock, keeps, rowOf, orderLineOf, isReversed, billCosts, orderCost } = valuations;
  const days = () => [...new Set([...valuations.days(), ...making.days()])].sort();
  const today = () => dayOf(now());

  // ---- What an order line is expected to cost ----

  /** Rule 74: the amount of each line with the tax that counts as cost, as rule 53 shares it. */
  const amountsWithTax = (id: string) => {
    const order = trade.orderOf(id);
    const lines = order.lines.map(trade.asConfirmed);
    const amounts = lines.map((line) => trade.amountOf(line, order.currency));
    const taxes = lines.map(() => 0n);
    for (const code of new Set(lines.flatMap(({ taxRate }) => taxRate ?? []))) {
      if (!data.taxRateOf(code).isCost) continue;
      const of = lines.flatMap(({ taxRate }, at) => (taxRate === code && amounts[at] !== null ? [at] : []));
      const net = of.map((at) => amounts[at]!);
      const tax = data.taxOn(net.reduce((sum, one) => sum + one, 0n), code, order.currency);
      share(tax, net, cent(order.currency)).forEach((part, index) => (taxes[of[index]] = part));
    }
    return amounts.map((amount, at) => (amount === null ? null : amount + taxes[at]));
  };
  /** *Upgrading*: an order from before the costs may have to wait for the first rate of its currency. */
  const rateFor = (currency: string, day: Day) => data.exchangeOn(currency, day) ?? data.exchangeAfter(currency, day) ?? null;
  /** Adds a row to each line where it differs from the newest one, also one that says that there is no price any more. */
  const writeOrderCosts = (id: string, day: Day) => {
    const { currency, lines } = trade.orderOf(id);
    const amounts = amountsWithTax(id);
    lines.forEach((line, at) => {
      // Rule 291: work done outside is a service with a cost.
      if (!line.confirmed || (itemOf(line.item).kind === 'service' && line.operation === null)) return;
      const key = keyOf(id, String(line.line));
      const before = orderCosts.get(key) ?? [];
      const row: OrderCost = { day, amount: amounts[at], ordered: line.ordered, currency, confirmedOn: day, rate: rateFor(currency, day) };
      const newest = before.at(-1);
      const same = newest && newest.amount === row.amount && newest.ordered === row.ordered && newest.rate?.digits === row.rate?.digits && newest.rate?.scale === row.rate?.scale;
      if (!same) orderCosts.set(key, [...before, row]);
    });
  };
  /** Rule 74: Confirm of a purchase order. */
  const mayConfirm = (id: string) => {
    const { currency } = trade.orderOf(id);
    if (stock.costs.installed && !data.exchangeOn(currency, today())) refuse(55, `There is no exchange rate for ${currency} on ${today()}`);
  };
  const confirmed = (id: string) => {
    if (stock.costs.installed) writeOrderCosts(id, today());
  };
  /** *Upgrading*: the orders confirmed before the costs were installed. */
  const install = () => {
    stock.costs.installed = true;
    for (const order of orders.values()) {
      if (order.kind === 'purchase' && order.firstConfirmedAt !== null) writeOrderCosts(order.id, dayOf(order.firstConfirmedAt));
    }
  };

  // ---- Cost entries ----

  /** Rule 86. */
  const checkDate = (date: Day) => {
    if (date > today()) refuse(86, `${date} is later than today`);
    if (date <= stock.accountsClosedThrough()) refuse(86, `The accounts are closed through ${stock.accountsClosedThrough()}`);
  };
  /** What brought goods in that a cost can be set for. */
  const isReceipt = (index: number) => {
    const { document, line, quantity } = ledger[index];
    return quantity > 0n && rowOf(document, line) === index && !conversionOf(document) && documents.get(document)?.kind !== 'return' && workOrderOf(document) === undefined;
  };
  /** The stock ledger row of a line that brought goods in, reversed or not. */
  const receiptRow = ({ document, line }: CostLine, rule: number) => {
    if (conversionOf(document)) refuse(rule, `${document} is a conversion: its cost comes from what went out`);
    const index = rowOf(document, line);
    return index !== undefined && isReceipt(index) ? index : refuse(rule, `Line ${line} of ${document} received no goods`);
  };
  const inForce = () => entries.filter(({ reversedOn }) => reversedOn === undefined);
  /** Rule 76: whether an entry that is in force after `day` names the line of a bill. */
  const names = (bill: string, line: number, day: Day = LAST_DAY) =>
    entries.some((entry) => entry.bill?.bill === bill && entry.bill.line === line && (entry.reversedOn === undefined || entry.reversedOn > day));

  /** Rule 76. */
  const spread = (entry: AddedCost, date: Day) => {
    const { spread: how, lines = [] } = entry;
    const rows = lines.map((line) => {
      if (line.cost !== undefined) refuse(76, `A cost is typed on line ${line.line} of ${line.document}: that is what *Set cost* is for`);
      const index = receiptRow(line, 76);
      if (stock.counts.has(line.document)) refuse(76, 'Costs are added to receipts only');
      if (isReversed(index, LAST_DAY)) refuse(76, `${line.document} is reversed`);
      if (keeps(index, LAST_DAY) === 0n) refuse(76, `Line ${line.line} of ${line.document} keeps nothing`);
      return index;
    });
    const whole = toAdd(entry, date);
    const { rows: values } = through(LAST_DAY);
    const worth = rows.map((index) => values.get(index)!.final + values.get(index)!.expected);
    const byValue = how === 'by value' && worth.some((one) => one !== 0n);
    return share(whole, byValue ? worth : rows.map((index) => keeps(index, LAST_DAY)), step);
  };
  /** Rule 368: one line for each in line, which share as the conversion shares its cost. */
  const spreadOnConversion = (entry: AddedCost, date: Day) => {
    const { conversion: id, spread: how, lines } = entry;
    if (lines !== undefined || how !== undefined) refuse(368, 'A cost entry names receipt lines or a conversion, and spreads nothing by itself for a conversion');
    const found = valuations.conversionsThrough(LAST_DAY).find(({ document }) => document === id);
    if (!found) return refuse(368, `${id} is not a conversion in force`);
    const amounts = share(toAdd(entry, date), found.weights, step);
    return found.in.map((index, at) => ({ document: id!, line: ledger[index].line, amount: amounts[at] }));
  };
  /** Rule 76: the amount of an added cost. */
  const toAdd = ({ bill, amount }: AddedCost, date: Day) => {
    let whole: bigint;
    if (bill) {
      const found = billCosts(LAST_DAY).find((one) => one.bill.id === bill.bill && one.line.line === bill.line);
      if (!found) return refuse(76, `${bill.bill} has no line ${bill.line} in force`);
      if (found.line.goods && isStock(found.line.goods)) refuse(76, `Line ${bill.line} of ${bill.bill} is for goods, whose receipt has its cost`);
      if (date < found.bill.date) refuse(76, `${date} is before ${bill.bill}, dated ${found.bill.date}`);
      if (names(bill.bill, bill.line, date)) refuse(76, `Another cost entry has line ${bill.line} of ${bill.bill} after ${date}`);
      whole = found.cost;
      if (amount !== undefined && parseDecimal(amount) !== whole) refuse(76, `Line ${bill.line} of ${bill.bill} comes to ${formatDecimal(whole)}, not ${amount}`);
    } else whole = parseDecimal(known(amount, 'an added cost without an amount')) ?? 0n;
    if (whole <= 0n || whole % step !== 0n) refuse(76, `Not an amount to add: ${amount ?? formatDecimal(whole)}`);
    return whole;
  };
  /** Rule 75: the day from which a receipt line keeps nothing any more, as the documents stand now. */
  const goneOn = (index: number) => {
    if (keeps(index, LAST_DAY) > 0n) return undefined;
    const days = [...new Set(ledger.map((row) => row.date))].filter((day) => day >= ledger[index].date).sort();
    return days.find((_, at) => days.slice(at).every((day) => keeps(index, day) === 0n))!;
  };
  /** Rule 75. */
  const costToSet = (line: SetCost['lines'][number], date: Day) => {
    const index = receiptRow(line, 75);
    const gone = goneOn(index);
    if (gone !== undefined && date >= gone) refuse(75, `The last goods of line ${line.line} of ${line.document} went on ${gone}`);
    // All of it went on the day on which it came: there is no day on which it kept anything.
    if (gone === ledger[index].date) refuse(75, `The goods of line ${line.line} of ${line.document} went on ${gone}, the day on which they came`);
    const { item } = ledger[index];
    if (line.item !== undefined && line.item !== item) refuse(75, `The cost of line ${line.line} of ${line.document} was typed for ${line.item}, and it is ${item} now`);
    const document = documents.get(line.document);
    if (document) {
      const { order, line: orderLine } = orderLineOf(ledger[index])!;
      const cost = orderCost(date, order, orderLine);
      if (cost && cost.amount !== null) refuse(75, `Line ${orderLine} of ${order} has a price on ${date}`);
    }
    const cost = parseDecimal(line.cost);
    return cost === null || cost < 0n ? refuse(75, `Not a cost per unit: ${line.cost}`) : cost;
  };
  const post = (entry: AddedCost | SetCost, by: PermissionSet[]): Done | void => {
    allow(by, entry.kind === 'set cost' ? 'set a cost' : 'add a cost');
    const { id, kind, date = today(), lines = [] } = entry;
    if (entries.some((one) => one.id === id)) throw new Error(`${id} is taken`);
    if (entry.kind === 'added cost' && entry.conversion !== undefined) {
      checkDate(date);
      return void entries.push({ id, kind, date, ...(entry.bill ? { bill: entry.bill } : {}), lines: spreadOnConversion(entry, date) });
    }
    if (lines.length < 1 || lines.length > MAX_LINES) refuse('document', `A document is posted with 1 to ${MAX_LINES} lines, not ${lines.length}`);
    checkDate(date);
    if (new Set(lines.map(({ document, line }) => keyOf(document, String(line)))).size < lines.length) refuse('document', 'A line is named twice');
    const amounts = entry.kind === 'set cost' ? entry.lines.map((line) => costToSet(line, date)) : spread(entry, date);
    entries.push({
      id, kind, date, ...(entry.kind === 'added cost' && entry.bill ? { bill: entry.bill } : {}),
      lines: lines.map(({ document, line }, at) => ({ document, line, amount: amounts[at] })),
    });
    if (entry.kind !== 'set cost') return;
    const setUntil = lines.flatMap(({ document, line }) => {
      const gone = goneOn(rowOf(document, line)!);
      return gone === undefined ? [] : [{ document, line, day: addDays(gone, -1) }];
    });
    if (setUntil.length > 0) return { setUntil };
  };
  const reverse = (id: string, date: Day, by: PermissionSet[]) => {
    allow(by, 'reverse a cost entry');
    const entry = known(entries.find((one) => one.id === id), `cost entry ${id}`);
    if (entry.reversedOn !== undefined) refuse(8, `${id} is already reversed`);
    if (date < entry.date) refuse(18, `${date} is before ${id}, dated ${entry.date}`);
    checkDate(date);
    entry.reversedOn = date;
  };

  // ---- The costing job ----

  /** The postings that touch an item, each with its date. A reversal is one of its own. */
  const postingsOf = (item: string) => {
    const isOf = (goods: Goods | undefined) => goods !== undefined && itemOn(goods) === item;
    const found = new Map<string, Day>(outside.postingsOf(item));
    ledger.forEach((row, index) => {
      if (row.item === item) found.set(keyOf('stock', String(index)), row.date);
    });
    // A service costs something here only on the order lines for outside work (rule 291).
    const counts = (goods: Goods) => isStock(goods) || ('order' in goods && trade.lineOf(goods).operation !== null);
    for (const { id, date, lines } of bills()) if (lines.some(({ goods }) => isOf(goods) && counts(goods!))) found.set(keyOf('bill', id), date);
    for (const { id, date, reversedOn, lines } of entries) {
      if (!lines.some(({ document, line }) => ledger[rowOf(document, line)!].item === item)) continue;
      found.set(keyOf('cost entry', id), date);
      if (reversedOn !== undefined) found.set(keyOf('reversal of a cost entry', id), reversedOn);
    }
    for (const [key, costs] of orderCosts) {
      const [order, line] = JSON.parse(key) as [string, string];
      if (trade.orderOf(order).lines.some((one) => one.line === Number(line) && one.item === item)) costs.forEach(({ day }, at) => found.set(keyOf('confirmed', key, String(at)), day));
    }
    return found;
  };
  const movedItems = () => [...new Set([...ledger.map((row) => row.item), ...outside.services()])].sort(compare);
  /** How long the stock ledger was at the last run. */
  let seenThrough = 0;
  const run = () => {
    for (const costs of orderCosts.values()) for (const cost of costs) cost.rate ??= rateFor(cost.currency, cost.confirmedOn);
    const wanting = new Set([...through(today()).rows].flatMap(([index, value]) => (value.wantsRate ? [ledger[index].item] : [])));
    for (const item of movedItems()) if (!wanting.has(item)) valued.set(item, new Set(postingsOf(item).keys()));
    seenThrough = ledger.length;
  };
  /**
   * Rule 133: the items of the circles that one posting has brought about, changed or ended, as they were and as they are, on its date or, by what
   * was posted before and is dated later, on a later day; and those of the circle whose order made what it reverses. By the day on which it counts.
   * A posting changes nothing of an earlier one, so what is found of one stays.
   */
  const touchedBy = new Map<number, { on: Day; items: string[] }[]>();
  const touchesOf = (from: number, to: number) => {
    const known = touchedBy.get(from);
    if (known) return known;
    const { date } = ledger[from];
    const found = [...new Set(ledger.slice(0, to).map((row) => row.date))].filter((one) => one >= date).sort(compare).map((on) => {
      const [before, after] = [from, to].map((length) => new Map(valuations.circlesOn(on, length).map((one) => [JSON.stringify(one), one])));
      const reversed = ledger.slice(from, to).flatMap(({ reverses }) => (reverses !== null && valuations.isMade(ledger[reverses - 1]) ? [ledger[reverses - 1]] : []));
      const wasIn = [...before.values()].filter((one) => reversed.some((row) => row.date === one.date && one.orders.includes(workOrderOf(row.document)!)));
      const changed = [...before, ...after].filter(([key]) => !before.has(key) || !after.has(key)).map(([, one]) => one);
      return { on, items: [...wasIn, ...changed].flatMap(({ items }) => items) };
    });
    touchedBy.set(from, found);
    return found;
  };
  /** By all postings since the last run. The rows of one follow each other. */
  const touched = (day: Day) => {
    const items = new Set<string>();
    if (!making.isInstalled()) return items;
    for (let from = seenThrough; from < ledger.length;) {
      let to = from + 1;
      while (to < ledger.length && ledger[to].document === ledger[from].document) to++;
      for (const { on, items: some } of touchesOf(from, to)) if (on <= day) for (const item of some) items.add(item);
      from = to;
    }
    return items;
  };
  /** Rule 88: the items with a posting dated through a day that no run has seen. A later one changes nothing through that day. */
  const notValued = (day: Day = LAST_DAY) => {
    const inCircles = touched(day);
    return movedItems().filter((item) => inCircles.has(item) || [...postingsOf(item)].some(([posting, date]) => date <= day && !valued.get(item)?.has(posting)));
  };

  // ---- What *Reverse* says ----

  /**
   * Rule 77, for a receipt of either kind that is reversed: the items that have left since its day although nothing else of them was there
   * then, neither on hand nor coming in. What left has no cost then unless the right receipt has the same day.
   */
  const leftWithout = (document: string) => {
    if (workOrderOf(document) !== undefined || documents.get(document)?.kind === 'return') return [];
    const own = ledger.filter((row) => row.document === document && row.quantity > 0n && row.reverses === null && row.reason !== 'transfer');
    return [...new Set(own.map(({ item }) => item))].flatMap((item) => {
      const { date } = own[0];
      const others = ledger.map((row, index) => ({ ...row, inForce: row.reverses === null && !isReversed(index, LAST_DAY) }))
        .filter((row) => row.item === item && row.document !== document && row.reason !== 'transfer');
      const wasThere = others.filter((row) => row.date < date).reduce((sum, { quantity }) => sum + quantity, 0n) > 0n;
      const cameIn = others.some((row) => row.date === date && row.quantity > 0n && (row.inForce || (row.reverses !== null && ledger[row.reverses - 1].date < date)));
      const hasLeft = others.some((row) => row.date >= date && row.quantity < 0n && row.inForce);
      return !wasThere && !cameIn && hasLeft ? [{ item, date }] : [];
    });
  };

  // ---- Costs missing ----

  const cameInLater = new Set(['found', 'count', 'returned by customer', 'brought back']);
  /** Rule 78. A return document and a reversal are not among them: no cost can be set for these. */
  const costsMissing = ({ rows }: Valuation) => {
    const own = [...rows].filter(([index, value]) => {
      const { reverses, reason } = ledger[index];
      return reverses === null && value.costlessQuantity > 0n && (!cameInLater.has(reason) || value.hadNoAverage);
    }).map(([index]) => ledger[index]);
    // Rule 364: and what conversions made of it since. `since`: the first day on which an item misses a cost.
    const conversions = valuations.conversionsThrough(LAST_DAY);
    const since = new Map<string, Day>();
    const misses = (item: string, day: Day) => {
      if ((since.get(item) ?? LAST_DAY) <= day) return false;
      since.set(item, day);
      return true;
    };
    for (const { item, date } of own) misses(item, date);
    const passesOn = (one: (typeof conversions)[number]) => valuations.takesFrom(one).some((item) => (since.get(item) ?? LAST_DAY) <= one.date);
    while (conversions.some((one) => passesOn(one) && valuations.givesTo(one).map((item) => misses(item, one.date)).includes(true)));
    return [...own, ...conversions.filter(passesOn).flatMap((one) => one.in.filter((_, at) => one.weights[at] > 0n).map((index) => ledger[index]))];
  };

  // ---- Margins ----

  /**
   * What was delivered on a goods line of the sales side through a day, less what came back and what was reversed: how much, and what it
   * had left at. When all came back, what came back is not taken off.
   */
  const deliveredOn = (goods: Goods, { rows }: Valuation, day: Day) => {
    const [out, back] = [{ quantity: 0n, worth: 0n }, { quantity: 0n, worth: 0n }];
    ledger.forEach((row, index) => {
      if (row.date > day || (row.reason !== 'sale' && row.reason !== 'returned by customer') || row.reverses !== null || isReversed(index, day)) return;
      const of: Goods = orderLineOf(row) ?? { movement: row.document, line: row.line };
      if (goodsKey(of) !== goodsKey(goods)) return;
      const found = row.quantity < 0n ? out : back;
      found.quantity -= row.quantity;
      found.worth -= worthOf(rows.get(index));
    });
    const rest = { quantity: out.quantity + back.quantity, worth: out.worth + back.worth };
    return rest.quantity === 0n ? out : rest;
  };
  /** Rule 82. */
  const costOf = (quantity: bigint, delivered: { quantity: bigint; worth: bigint }) =>
    (delivered.quantity === 0n ? 0n : divide(quantity * delivered.worth, delivered.quantity, step));
  const margins = (): Margin[] => {
    const valuation = through(LAST_DAY);
    const missing = new Set(costsMissing(valuation).map(({ item }) => item));
    const posted = bills().filter(({ side }) => side === 'sales');
    const billLine = (ref: { bill: string; line: number }) => posted.find(({ id }) => id === ref.bill)!.lines.find(({ line }) => line === ref.line)!;
    return posted.flatMap((bill) => bill.lines.map((line) => {
      // A bill that is reversed keeps its rows, and its reversal has them as minus.
      const sign = (bill.kind === 'credit') === (bill.reverses === null) ? -1n : 1n;
      const quantity = line.quantity ?? 0n;
      const goods = line.goods ?? (line.credits && billLine(line.credits).goods);
      const item = goods ? itemOn(goods) : null;
      const amount = sign * data.toCompany(line.amount, bill.rate);
      const cost = goods && quantity > 0n ? sign * costOf(quantity, deliveredOn(goods, valuation, LAST_DAY)) : 0n;
      const isMissing = item !== null && missing.has(item);
      return {
        bill: bill.id, line: line.line, date: bill.date, customer: bill.partner, item, quantity: formatDecimal(sign * quantity), amount: formatDecimal(amount),
        cost: isMissing ? null : formatDecimal(cost), margin: isMissing ? null : formatDecimal(amount - cost),
      };
    }));
  };

  // ---- The month ----

  /** The figures of rule 89 that speak of stock and cost, from the beginning through a day. */
  const sinceTheBeginning = (day: Day) => {
    const valuation = through(day);
    const causes = new Map<Cause, bigint>();
    const count = (cause: Cause, amount: bigint) => causes.set(cause, (causes.get(cause) ?? 0n) + amount);
    let [receivedNotBilled, sentBackAndReversed] = [0n, 0n];
    for (const [index, value] of valuation.rows) {
      const row = ledger[index];
      const cause = workOrderOf(row.document) === undefined ? CAUSES[row.reason as keyof typeof CAUSES] : 'production';
      count('added cost', value.added);
      count(cause, worthOf(value) - value.added);
      if (cause === 'bought') {
        if (documents.has(row.document) || movements.get(row.document)?.partner !== undefined) receivedNotBilled += value.expected + value.costless;
        sentBackAndReversed += row.quantity < 0n ? value.average : value.gone;
      }
      if (cause === 'sent back to suppliers') sentBackAndReversed += value.average;
    }

    const purchases = billCosts(day).filter(({ line }) => line.goods && isStock(line.goods));
    const outsideWork = outside.figures(day);
    const settledOutside = purchases.reduce((sum, { bill, before }) => (bill.kind === 'settled outside' ? sum + before : sum), outsideWork?.settledOutside ?? 0n);
    const creditedForGoodsSentBack = purchases.reduce((sum, one) => sum + one.creditedForGoodsSentBack, 0n);
    const creditedShort = valuation.creditedShort.reduce((sum, { amount }) => sum + amount, 0n);
    const rateDifference = purchases.reduce((sum, one) => sum + one.rateDifference, 0n);

    const added = new Map<string, bigint>();
    for (const [index] of valuation.rows) {
      const { document, line } = ledger[index];
      if (keeps(index, day) <= 0n || ledger[index].quantity < 0n) continue;
      for (const entry of entries) {
        if (entry.kind !== 'added cost' || entry.date > day || (entry.reversedOn !== undefined && entry.reversedOn <= day)) continue;
        const account = entry.bill ? bookedBy(entry.bill) : '';
        for (const one of entry.lines) if (one.document === document && one.line === line) added.set(account, (added.get(account) ?? 0n) + one.amount);
      }
    }

    // What is delivered and to be billed, and what came back and is still billed, at cost.
    const billed = new Map<string, bigint>();
    for (const { line, quantity } of billCosts(day, 'sales')) {
      if (line.goods) billed.set(goodsKey(line.goods), (billed.get(goodsKey(line.goods)) ?? 0n) + quantity);
    }
    const sold = new Map<string, { goods: Goods; net: bigint }>();
    ledger.forEach((row, index) => {
      if (row.date > day || (row.reason !== 'sale' && row.reason !== 'returned by customer')) return;
      const ref = orderLineOf(row);
      const original = row.reverses === null ? index : row.reverses - 1;
      if (!ref && (row.reason !== 'sale' || movements.get(ledger[original].document)?.partner === undefined)) return;
      const goods: Goods = ref ?? { movement: ledger[original].document, line: ledger[original].line };
      const found = sold.get(goodsKey(goods)) ?? { goods, net: 0n };
      found.net -= row.quantity;
      sold.set(goodsKey(goods), found);
    });
    const notBilled = [...sold].flatMap(([key, { goods, net }]) => {
      const quantity = net - (billed.get(key) ?? 0n);
      return quantity === 0n ? [] : [{ goods, quantity, cost: costOf(quantity, deliveredOn(goods, valuation, day)) }];
    });
    const [deliveredNotBilled, cameBackStillBilled] = [notBilled.filter(({ quantity }) => quantity > 0n), notBilled.filter(({ quantity }) => quantity < 0n)]
      .map((lines) => lines.reduce((sum, { cost }) => sum + cost, 0n));

    const stockValue = [...valuation.items.values()].reduce((sum, { value }) => sum + value, 0n);
    return {
      stock: stockValue, causes, receivedNotBilled, billedNotHere: valuation.billedNotHere, deliveredNotBilled, cameBackStillBilled: -cameBackStillBilled, notBilled, settledOutside, outsideWork, added,
      sentBackAndReversed: sentBackAndReversed + creditedForGoodsSentBack, creditedShort, rateDifference,
    };
  };
  type Figures = ReturnType<typeof sinceTheBeginning>;
  /** An added cost is kept by the bill line that it names, until an export knows its account. */
  const ADDED = 'added ';
  const bookedBy = ({ bill, line }: LineOfBill) => ADDED + JSON.stringify([bill, line]);
  /** What an added cost is for once its account is known. It never names a line of stock items (rule 76). */
  const addedOn = (ref: LineOfBill, exportedOn: (ref: LineOfBill) => string | null | undefined) => {
    const { category, goods } = bills().find(({ id }) => id === ref.bill)!.lines.find((one) => one.line === ref.line)!;
    const code = category ?? itemOn(goods!);
    const found = exportedOn(ref);
    const account = found !== undefined ? found : category !== undefined ? data.categoryOf(category).account : data.accountOf('purchase', code);
    return `${ADDED}on ${account ?? code}`;
  };
  /** The account of a figure: for an added cost the code of the category or item when it has none. The others are fields in Settings. */
  const accountOf = (figure: string) => {
    if (figure.startsWith(ADDED)) return figure.slice(`${ADDED}on `.length);
    return data.inSettings(figure === 'brought back' && !ownAccountForBroughtBack ? 'own use' : figure);
  };

  const figures = (from: Day | null, day: Day, end = sinceTheBeginning(day)): MonthInFigures => {
    const start = from === null ? undefined : sinceTheBeginning(addDays(from, -1));
    const changes = [...end.causes].map(([cause, amount]) => [cause, amount - (start?.causes.get(cause) ?? 0n)] as const).filter(([, amount]) => amount !== 0n);
    return {
      from, through: day, start: formatDecimal(start?.stock ?? 0n), end: formatDecimal(end.stock),
      changes: Object.fromEntries(changes.map(([cause, amount]) => [cause, formatDecimal(amount)])),
      receivedNotBilled: formatDecimal(end.receivedNotBilled), billedNotHere: formatDecimal(end.billedNotHere),
      deliveredNotBilledAtCost: formatDecimal(end.deliveredNotBilled), cameBackStillBilledAtCost: formatDecimal(end.cameBackStillBilled),
      settledOutside: formatDecimal(end.settledOutside - (start?.settledOutside ?? 0n)),
      ...(end.outsideWork ? { outsideWorkNotBilled: formatDecimal(end.outsideWork.notBilled), outsideWorkNotReceived: formatDecimal(end.outsideWork.billedAhead) } : {}),
    };
  };

  /** Rule 91: what has been debited since the beginning, by figure. */
  const bookedFor = (all: Figures) => {
    const { stock: value, causes, receivedNotBilled, billedNotHere, settledOutside, outsideWork, added, sentBackAndReversed, creditedShort, rateDifference } = all;
    const deliveredNotBilled = isBeforeDeliveredNotBilled ? 0n : all.deliveredNotBilled - all.cameBackStillBilled;
    const of = (cause: Cause) => causes.get(cause) ?? 0n;
    const lines = new Map<string, bigint>([
      ['stock', value], ['received, not billed', -receivedNotBilled - (outsideWork?.notBilled ?? 0n)], ['billed, not here', billedNotHere],
      ['delivered, not billed', deliveredNotBilled], ['own use', -of('own use')], ['samples', -of('samples')],
      ['scrap', -of('scrap')], ['count differences', -of('counts')], ['production', -of('production') + (outsideWork ? outsideWork.notBilled + outsideWork.settledOutside : 0n)], ['brought back', -of('brought back')], ['opening stock', -of('opening stock') - settledOutside],
    ]);
    for (const [figure, amount] of added) if (figure !== '') lines.set(figure, -amount);
    const apart = [
      ['cost of goods: other, and costs added without a bill', -of('other') - (added.get('') ?? 0n)],
      ['cost of goods: sent back and reversed', -sentBackAndReversed],
      ['cost of goods: credited short', creditedShort],
      ["cost of goods: exchange rate of a credit and its bill's", rateDifference],
    ] as const;
    const booked = [...lines.values(), ...apart.map(([, amount]) => amount)].reduce((sum, amount) => sum + amount, 0n);
    return new Map([...lines, ...apart, ['cost of goods', -booked] as const]);
  };

  const closingOf = (day: Day): Closing => {
    const end = sinceTheBeginning(day);
    const before = closed.at(-1);
    return { through: day, figures: figures(before ? addDays(before.through, 1) : null, day, end), booked: bookedFor(end) };
  };
  /** Rules 87 and 88, and rule 89 for the figures that are stored. A reopening waits for nothing and stores none. */
  const mayClose = (day: Day) => {
    if (!stock.costs.installed) return;
    const isReopened = day <= stock.accountsClosedThrough();
    const open = isReopened ? undefined : journalDays().filter((one) => one > stock.accountsClosedThrough() && one < day).sort()[0];
    if (open !== undefined) refuse(87, `A cost journal was made for ${open}: close the accounts through that day first`);
    const waiting = isReopened ? [] : notValued(day);
    if (waiting.length > 0) refuse(88, `Not valued yet: ${waiting.join(', ')}`);
    const toSettle = isReopened ? [] : making.waiting(day);
    if (toSettle.length > 0) refuse(88, `Not settled yet: ${toSettle.join(', ')}`);
    const next = isReopened ? undefined : closingOf(day);
    closed = closed.filter((one) => one.through <= day);
    if (!next) return;
    closed.push(next);
    lastClosings.push(next.figures);
  };

  /**
   * The entries of the journals of an export through a day: for each closing through it that no export has yet, less what the `earlier` ones book
   * by its day. `exportedOn`: the account that a bill line was exported with, `undefined` for a line that is in no export.
   */
  const journals = (last: Day, earlier: StoredJournal[], exportedOn: (ref: LineOfBill) => string | null | undefined) => {
    const all = [...earlier];
    const enter = (closing: Closing, date: Day, booked: Map<string, bigint>) => {
      const accounts = new Map<string, bigint>();
      for (const [figure, amount] of booked) accounts.set(accountOf(figure), (accounts.get(accountOf(figure)) ?? 0n) + amount);
      const lines = Object.fromEntries([...accounts].filter(([, amount]) => amount !== 0n).map(([account, amount]) => [account, formatDecimal(amount)]));
      all.push({ closing, through: closing.through, date, figures: booked, lines });
    };
    for (const closing of closed) {
      if (closing.through > last || earlier.some((one) => one.closing === closing)) continue;
      const booked = new Map<string, bigint>();
      const add = (figure: string, amount: bigint) => booked.set(figure, (booked.get(figure) ?? 0n) + amount);
      for (const [figure, amount] of closing.booked) {
        if (!figure.startsWith(ADDED)) add(figure, amount);
        else {
          const [bill, line] = JSON.parse(figure.slice(ADDED.length)) as [string, number];
          add(addedOn({ bill, line }, exportedOn), amount);
        }
      }
      for (const before of all) if (before.date <= closing.through) for (const [figure, amount] of before.figures) add(figure, -amount);
      const days = all.map(({ through: day }) => day);
      const later = days.includes(closing.through) ? undefined : days.filter((day) => day > closing.through).sort()[0];
      enter(closing, closing.through, booked);
      // A day in between: the later journal has booked this already.
      if (later !== undefined) enter(closing, later, new Map([...booked].map(([figure, amount]) => [figure, -amount])));
    }
    return all.slice(earlier.length);
  };

  Object.assign(stock.costs, { mayConfirm, confirmed, names, mayClose });

  /** For who may see it. */
  const seen = <T>(by: PermissionSet[], act: Parameters<typeof may>[1], work: () => T): T | null => (may(by, act) ? work() : null);

  return {
    /** Installs part 3C on what is there already. */
    install,

    // ---- Documents ----

    /** Enters and posts a cost entry. */
    post: (entry: AddedCost | SetCost, by = ADMINISTRATOR) => answer(() => post(entry, by)),
    reverse: (id: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) => answer(() => reverse(id, date ?? today(), by)),
    /** One run of the costing job, over all items. */
    run,
    notValued,
    entries: () => entries.map(({ id, kind, date, reversedOn }) => ({ id, kind, date, reversedOn: reversedOn ?? null })),
    /** Whether a cost entry in force names the line of a supplier's bill. */
    isUsed: names,

    // ---- What the rules leave behind ----

    /** The value ledger, added up by stock ledger row, day, kind and *expected*. What comes to nothing is left out. */
    valueRows: (): ValueRow[] => {
      const found: ValueRow[] = [];
      let before: Valuation['rows'] = new Map();
      let expectedBefore = new Map<number, Made>();
      for (const day of days()) {
        const { rows } = through(day);
        const expected = making.expectedOn(day);
        for (const index of [...rows.keys()].sort((a, b) => a - b)) {
          const [value, was] = [rows.get(index)!, before.get(index)];
          const add = (kind: ValueRow['kind'], expected: boolean, amount: bigint) => {
            if (amount !== 0n) found.push({ date: day, row: index + 1, kind, expected, amount: formatDecimal(amount) });
          };
          const average = (of: typeof was) => (of ? of.gone + of.costless + of.average : 0n);
          add('price', true, value.expected - (was?.expected ?? 0n));
          add('price', false, value.final - (was?.final ?? 0n));
          add('added', false, value.added - (was?.added ?? 0n));
          add('average', false, average(value) - average(was));
          add('converted', false, value.converted - (was?.converted ?? 0n));
          for (const kind of MADE_KINDS) {
            const more = (expected.get(index)?.[kind] ?? 0n) - (expectedBefore.get(index)?.[kind] ?? 0n);
            add(kind, true, more);
            add(kind, false, value[kind] - (was?.[kind] ?? 0n) - more);
          }
          add('taken off', false, value.takenOff - (was?.takenOff ?? 0n));
        }
        before = rows;
        expectedBefore = expected;
      }
      return found;
    },
    /** What the lines of a document were worth on a day, now when it is left out: one amount for each stock ledger row. */
    worth: (document: string, day: Day = LAST_DAY) => {
      const { rows } = through(day);
      return ledger.flatMap((row, index) => (row.document === document && row.date <= day && !isTransfer(row) ? [formatDecimal(worthOf(rows.get(index)))] : []));
    },
    /** An item's quantity and value at the end of a day. */
    onDay: (item: string, day: Day = LAST_DAY) => {
      const { quantity, value } = through(day).items.get(item) ?? { quantity: 0n, value: 0n };
      return { quantity: formatDecimal(quantity), value: formatDecimal(value) };
    },
    /** The average now, which is never rounded: a value and the quantity it is for. It is the last known one where nothing is left. */
    average: (item: string, by = ADMINISTRATOR) => seen(by, 'read what goods cost', () => {
      const { known: last } = through(LAST_DAY).items.get(item) ?? { known: null };
      return last && { value: formatDecimal(last.value), quantity: formatDecimal(last.quantity) };
    }),
    /** What is in each warehouse is worth its share of the item. */
    byWarehouse: (item: string, day: Day = LAST_DAY) => {
      const quantities = new Map<string, bigint>();
      for (const row of ledger) if (row.item === item && row.date <= day) quantities.set(row.warehouse, (quantities.get(row.warehouse) ?? 0n) + row.quantity);
      const there = [...quantities].filter(([, quantity]) => quantity > 0n).sort(([a], [b]) => compare(a, b));
      const parts = share(through(day).items.get(item)?.value ?? 0n, there.map(([, quantity]) => quantity), step);
      return there.map(([warehouse, quantity], at) => ({ warehouse, quantity: formatDecimal(quantity), value: formatDecimal(parts[at]) }));
    },
    /** What the answer of *Reverse* says of a receipt that was reversed: the right one belongs on that day. */
    leftWithout,
    /** *Costs missing*, by line. */
    missing: () => costsMissing(through(LAST_DAY)).map(({ item, document, line }) => ({ item, document, line })),
    /** Rule 75: the receipt lines that keep nothing any more and did so once, each with the first and the last day for a *set cost* that is posted now. */
    emptied: () => ledger.flatMap((row, index) => {
      const gone = isReceipt(index) ? goneOn(index) : undefined;
      return gone === undefined || gone === row.date ? [] : [{ document: row.document, line: row.line, from: row.date, to: addDays(gone, -1) }];
    }),
    /** *Added to goods that are gone*: the cost entries that name a line which keeps nothing any more. */
    addedToGone: () => inForce().filter(({ kind, lines }) => kind === 'added cost' && lines.some((one) => keeps(rowOf(one.document, one.line)!, LAST_DAY) === 0n)).map(({ id }) => id),
    /** *Credited short*: lines of suppliers' bills whose goods are all credited, but not all the money. */
    creditedShort: () => through(LAST_DAY).creditedShort.map((one) => ({ ...one, amount: formatDecimal(one.amount) })),
    /** What an order line is expected to cost, from which day on. */
    orderCosts: ({ order, line }: LineRef) => (orderCosts.get(keyOf(order, String(line))) ?? []).map(({ day, amount, ordered, rate }) => (
      { day, amount: amount === null ? null : formatDecimal(amount), ordered: formatDecimal(ordered), rate: rate && Number(rate.digits) / Number(rate.scale) }
    )),
    margins: (by = ADMINISTRATOR) => seen(by, 'read margins', margins),
    /** For what work done outside costs, and for the exports. */
    inside: {
      ...valuations, days, orderCosts, journals, making, outside, costsMissing, notValued, leftWithout,
      /** The cost entries in force that name a line of a document. */
      entriesOn: (document: string) => inForce().filter(({ lines }) => lines.some((one) => one.document === document)).map(({ id }) => id),
      /** Whether a run has seen the posting of a stock ledger row. */
      isValued: (index: number) => valued.get(ledger[index].item)?.has(keyOf('stock', String(index))) ?? false,
    },

    // ---- The month ----

    /** The month in figures as far as it speaks of stock and cost. From the beginning when `from` is `null`. */
    figures: (from: Day | null, day: Day) => figures(from, day),
    /** The lines behind *delivered, not billed* at cost, and as minus those that came back and are still billed. */
    notBilled: (day: Day = LAST_DAY) => sinceTheBeginning(day).notBilled.map(({ goods, quantity, cost }) => ({ goods, quantity: formatDecimal(quantity), cost: formatDecimal(cost) })),
    /** *Upgrading*: closes and exports as the version did whose journals had no line for *delivered, not billed*. */
    beforeDeliveredNotBilled: <T>(work: () => T): T => {
      isBeforeDeliveredNotBilled = true;
      try {
        return work();
      } finally {
        isBeforeDeliveredNotBilled = false;
      }
    },
    /** Rule 77: each row that takes something back, with what that came in at and what it leaves at: the same but in two cases. */
    wentBack: (day: Day = LAST_DAY) => [...through(day).rows].flatMap(([index, value]) => (value.cameInAt === undefined ? []
      : [{ row: index + 1, date: ledger[index].date, item: ledger[index].item, cameInAt: formatDecimal(value.cameInAt), leftAt: formatDecimal(-value.average) }])),
    /** The figures that the closings have stored, oldest first. */
    closings: () => [...lastClosings],
    /** The setting: brought back has an account of its own. */
    accountForBroughtBack: (isOwn: boolean) => void (ownAccountForBroughtBack = isOwn),
  };
}
