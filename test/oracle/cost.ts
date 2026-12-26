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
import { compare, keyOf, refuse, type Day, type Decimal, type Goods, type Stock } from './stock';
import type { LineRef, Trade } from './trade';
import { createValuation, goodsKey, worthOf, type OrderCost, type PostedCostEntry, type Valuation } from './valuation';

/** A line of a posted receipt or count, named by its document. */
export interface CostLine { document: string; line: number }
export interface AddedCost {
  id: string;
  kind: 'added cost';
  date?: Day;
  /** The line of a supplier's bill that it comes from, whose amount it then has. One that is typed beside it has to be the same. */
  bill?: { bill: string; line: number };
  amount?: Decimal;
  spread: 'by value' | 'by quantity';
  /** A cost of its own is for *Set cost*, and is refused here. */
  lines: (CostLine & { cost?: Decimal })[];
}
export interface SetCost { id: string; kind: 'set cost'; date?: Day; lines: (CostLine & { cost: Decimal })[] }

/** What the value rows of a stock ledger row dated one day add up to, for each kind. The app may have more rows than one. */
export interface ValueRow {
  date: Day;
  /** Position in the stock ledger, from 1. */
  row: number;
  kind: 'price' | 'added' | 'average';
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
  /** What suppliers' bills *settled outside* cost, in this time, before credits that name them. */
  settledOutside: string;
}
/** Rule 91: the accounts with what is debited (above zero) or credited. */
export type Journal = { through: Day; lines: Record<string, string> };

const MAX_LINES = 500;
const LAST_DAY = '9999-12-31';

export type Costs = ReturnType<typeof createCosts>;

export function createCosts(stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], homeCurrency: string, bills: () => BillFigures[]) {
  const { ledger, movements, answer, allow, known, now, dayOf, itemOf } = stock;
  const { orders, documents } = trade;
  const step = cent(homeCurrency);
  const entries: PostedCostEntry[] = [];
  const orderCosts = new Map<string, OrderCost[]>();
  /** What an item was valued from. */
  const valued = new Map<string, Set<string>>();
  interface Closing { through: Day; figures: MonthInFigures; accounts: Map<string, bigint> }
  /** Closed and not reopened since, in order of their days. */
  let closed: Closing[] = [];
  const lastClosings: MonthInFigures[] = [];
  const exports: { through: Day; accounts: Map<string, bigint>; closing: Closing }[][] = [];
  let ownAccountForBroughtBack = true;

  const valuations = createValuation({ stock, trade, data, bills, entries, orderCosts, homeCurrency });
  const { through, days, itemOn, isStock, keeps, rowOf, orderLineOf, isReversed, billCosts, orderCost } = valuations;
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
  const confirmed = (id: string) => {
    if (!stock.costs.installed) return;
    const { currency } = trade.orderOf(id);
    if (!data.exchangeOn(currency, today())) refuse(55, `There is no exchange rate for ${currency} on ${today()}`);
    writeOrderCosts(id, today());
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
  /** The stock ledger row of a line that brought goods in and is in force. */
  const receiptRow = ({ document, line }: CostLine, rule: number) => {
    const index = rowOf(document, line);
    if (index === undefined || ledger[index].quantity < 0n || documents.get(document)?.kind === 'return') {
      return refuse(rule, `Line ${line} of ${document} received no goods`);
    }
    if (isReversed(index, LAST_DAY)) refuse(rule, `${document} is reversed`);
    return index;
  };
  const inForce = () => entries.filter(({ reversedOn }) => reversedOn === undefined);
  /** Rule 76: whether an entry that is in force after `day` names the line of a bill. */
  const names = (bill: string, line: number, day: Day = LAST_DAY) =>
    entries.some((entry) => entry.bill?.bill === bill && entry.bill.line === line && (entry.reversedOn === undefined || entry.reversedOn > day));

  /** Rule 76. */
  const spread = ({ bill, amount, spread: how, lines }: AddedCost, date: Day) => {
    const rows = lines.map((line) => {
      if (line.cost !== undefined) refuse(76, `A cost is typed on line ${line.line} of ${line.document}: that is what *Set cost* is for`);
      const index = receiptRow(line, 76);
      if (stock.counts.has(line.document)) refuse(76, 'Costs are added to receipts only');
      if (keeps(index, LAST_DAY) === 0n) refuse(76, `Line ${line.line} of ${line.document} keeps nothing`);
      return index;
    });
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
    const { rows: values } = through(LAST_DAY);
    const worth = rows.map((index) => values.get(index)!.final + values.get(index)!.expected);
    const byValue = how === 'by value' && worth.some((one) => one !== 0n);
    return share(whole, byValue ? worth : rows.map((index) => keeps(index, LAST_DAY)), step);
  };
  /** Rule 75. */
  const costToSet = (line: CostLine & { cost: Decimal }, date: Day) => {
    const index = receiptRow(line, 75);
    const document = documents.get(line.document);
    if (document) {
      const { order, line: orderLine } = orderLineOf(ledger[index])!;
      const cost = orderCost(date, order, orderLine);
      if (cost && cost.amount !== null) refuse(75, `Line ${orderLine} of ${order} has a price on ${date}`);
    }
    const cost = parseDecimal(line.cost);
    return cost === null || cost < 0n ? refuse(75, `Not a cost per unit: ${line.cost}`) : cost;
  };
  const post = (entry: AddedCost | SetCost, by: PermissionSet[]) => {
    allow(by, entry.kind === 'set cost' ? 'set a cost' : 'add a cost');
    const { id, kind, date = today(), lines } = entry;
    if (entries.some((one) => one.id === id)) throw new Error(`${id} is taken`);
    if (lines.length < 1 || lines.length > MAX_LINES) refuse('document', `A document is posted with 1 to ${MAX_LINES} lines, not ${lines.length}`);
    checkDate(date);
    if (new Set(lines.map(({ document, line }) => keyOf(document, String(line)))).size < lines.length) refuse('document', 'A line is named twice');
    const amounts = entry.kind === 'set cost' ? entry.lines.map((line) => costToSet(line, date)) : spread(entry, date);
    entries.push({
      id, kind, date, ...(entry.kind === 'added cost' && entry.bill ? { bill: entry.bill } : {}),
      lines: lines.map(({ document, line }, at) => ({ document, line, amount: amounts[at] })),
    });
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
    const found = new Map<string, Day>();
    ledger.forEach((row, index) => {
      if (row.item === item) found.set(keyOf('stock', String(index)), row.date);
    });
    for (const { id, date, lines } of bills()) if (lines.some((line) => isOf(line.goods))) found.set(keyOf('bill', id), date);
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
  const movedItems = () => [...new Set(ledger.map((row) => row.item))].sort(compare);
  const run = () => {
    for (const costs of orderCosts.values()) for (const cost of costs) cost.rate ??= rateFor(cost.currency, cost.confirmedOn);
    const wanting = new Set([...through(today()).rows].flatMap(([index, value]) => (value.wantsRate ? [ledger[index].item] : [])));
    for (const item of movedItems()) if (!wanting.has(item)) valued.set(item, new Set(postingsOf(item).keys()));
  };
  /** Rule 88: the items with a posting dated through a day that no run has seen. A later one changes nothing through that day. */
  const notValued = (day: Day = LAST_DAY) => movedItems().filter((item) => [...postingsOf(item)].some(([posting, date]) => date <= day && !valued.get(item)?.has(posting)));

  // ---- Costs missing ----

  const cameInLater = new Set(['found', 'count', 'returned by customer', 'brought back']);
  /** Rule 78. A return document and a reversal are not among them: no cost can be set for these. */
  const costsMissing = ({ rows }: Valuation) => [...rows].filter(([index, value]) => {
    const { reverses, reason } = ledger[index];
    return reverses === null && value.costlessQuantity > 0n && (!cameInLater.has(reason) || value.hadNoAverage);
  }).map(([index]) => ledger[index]);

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
      const cause = CAUSES[row.reason as keyof typeof CAUSES];
      count('added cost', value.added);
      count(cause, worthOf(value) - value.added);
      if (cause === 'bought') {
        if (documents.has(row.document) || movements.get(row.document)?.partner !== undefined) receivedNotBilled += value.expected + value.costless;
        sentBackAndReversed += row.quantity < 0n ? value.average : value.gone;
      }
      if (cause === 'sent back to suppliers') sentBackAndReversed += value.average;
    }

    const purchases = billCosts(day).filter(({ line }) => line.goods && isStock(line.goods));
    const settledOutside = purchases.reduce((sum, { bill, before }) => (bill.kind === 'settled outside' ? sum + before : sum), 0n);
    const creditedForGoodsSentBack = purchases.reduce((sum, one) => sum + one.creditedForGoodsSentBack, 0n);
    const creditedShort = valuation.creditedShort.reduce((sum, { amount }) => sum + amount, 0n);
    const rateDifference = purchases.reduce((sum, one) => sum + one.rateDifference, 0n);

    const added = new Map<string, bigint>();
    for (const [index] of valuation.rows) {
      const { document, line } = ledger[index];
      if (keeps(index, day) <= 0n || ledger[index].quantity < 0n) continue;
      for (const entry of entries) {
        if (entry.kind !== 'added cost' || entry.date > day || (entry.reversedOn !== undefined && entry.reversedOn <= day)) continue;
        const account = entry.bill ? accountOf(entry.bill) : '';
        for (const one of entry.lines) if (one.document === document && one.line === line) added.set(account, (added.get(account) ?? 0n) + one.amount);
      }
    }

    // What is delivered and to be billed, at cost.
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
    let deliveredNotBilled = 0n;
    for (const [key, { goods, net }] of sold) {
      const toBill = net - (billed.get(key) ?? 0n);
      if (toBill > 0n) deliveredNotBilled += costOf(toBill, deliveredOn(goods, valuation, day));
    }

    const stockValue = [...valuation.items.values()].reduce((sum, { value }) => sum + value, 0n);
    return {
      stock: stockValue, causes, receivedNotBilled, billedNotHere: valuation.billedNotHere, deliveredNotBilled, settledOutside, added,
      sentBackAndReversed: sentBackAndReversed + creditedForGoodsSentBack, creditedShort, rateDifference,
    };
  };
  type Figures = ReturnType<typeof sinceTheBeginning>;
  /** The account of a bill line: that of its category or of its item, or their code when they have none. */
  const accountOf = ({ bill, line }: { bill: string; line: number }) => {
    const { category, goods } = bills().find(({ id }) => id === bill)!.lines.find((one) => one.line === line)!;
    if (category !== undefined) return data.categoryOf(category).account ?? category;
    const item = itemOn(goods!);
    return data.accountOf('purchase', item) ?? item;
  };

  const figures = (from: Day | null, day: Day, end = sinceTheBeginning(day)): MonthInFigures => {
    const start = from === null ? undefined : sinceTheBeginning(addDays(from, -1));
    const changes = [...end.causes].map(([cause, amount]) => [cause, amount - (start?.causes.get(cause) ?? 0n)] as const).filter(([, amount]) => amount !== 0n);
    return {
      from, through: day, start: formatDecimal(start?.stock ?? 0n), end: formatDecimal(end.stock),
      changes: Object.fromEntries(changes.map(([cause, amount]) => [cause, formatDecimal(amount)])),
      receivedNotBilled: formatDecimal(end.receivedNotBilled), billedNotHere: formatDecimal(end.billedNotHere),
      deliveredNotBilledAtCost: formatDecimal(end.deliveredNotBilled), settledOutside: formatDecimal(end.settledOutside - (start?.settledOutside ?? 0n)),
    };
  };

  /** Rule 91: what every account has been debited with since the beginning. */
  const accountsOf = ({ stock: value, causes, receivedNotBilled, billedNotHere, settledOutside, added, sentBackAndReversed, creditedShort, rateDifference }: Figures) => {
    const of = (cause: Cause) => causes.get(cause) ?? 0n;
    const lines = new Map<string, bigint>([
      ['stock', value], ['received, not billed', -receivedNotBilled], ['billed, not here', billedNotHere], ['own use', -of('own use')], ['samples', -of('samples')],
      ['scrap', -of('scrap')], ['count differences', -of('counts')], ['production', -of('production')], ['opening stock', -of('opening stock') - settledOutside],
    ]);
    const broughtBack = ownAccountForBroughtBack ? 'brought back' : 'own use';
    lines.set(broughtBack, (lines.get(broughtBack) ?? 0n) - of('brought back'));
    // *Cost of goods* takes the rest anyway.
    for (const [account, amount] of added) if (account !== '' && account !== 'cost of goods') lines.set(account, (lines.get(account) ?? 0n) - amount);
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
    return { through: day, figures: figures(before ? addDays(before.through, 1) : null, day, end), accounts: accountsOf(end) };
  };
  /** Rule 88, and rule 89 for the figures that are stored. A reopening waits for nothing and stores none. */
  const mayClose = (day: Day) => {
    if (!stock.costs.installed) return;
    const isReopened = day <= stock.accountsClosedThrough();
    const waiting = isReopened ? [] : notValued(day);
    if (waiting.length > 0) refuse(88, `Not valued yet: ${waiting.join(', ')}`);
    const next = isReopened ? undefined : closingOf(day);
    closed = closed.filter((one) => one.through <= day);
    if (!next) return;
    closed.push(next);
    lastClosings.push(next.figures);
  };

  /** The journals of an export through a day: for each closing through it that no export has yet, less what earlier journals hold already. */
  const exportJournals = (last: Day, by: PermissionSet[]) => {
    allow(by, 'make an export');
    if (last > today()) refuse(90, `${last} is later than today`);
    const taken = exports.flat();
    const journals: (typeof exports)[number] = [];
    for (const closing of closed) {
      if (closing.through > last || taken.some((one) => one.closing === closing)) continue;
      const accounts = new Map(closing.accounts);
      for (const before of [...taken, ...journals]) {
        if (before.through > closing.through) continue;
        for (const [account, amount] of before.accounts) accounts.set(account, (accounts.get(account) ?? 0n) - amount);
      }
      journals.push({ through: closing.through, accounts, closing });
    }
    exports.push(journals);
  };
  const showJournal = ({ through: day, accounts }: { through: Day; accounts: Map<string, bigint> }): Journal => (
    { through: day, lines: Object.fromEntries([...accounts].filter(([, amount]) => amount !== 0n).map(([account, amount]) => [account, formatDecimal(amount)])) }
  );

  Object.assign(stock.costs, { confirmed, names, mayClose });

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
      for (const day of days()) {
        const { rows } = through(day);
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
        }
        before = rows;
      }
      return found;
    },
    /** What the lines of a document were worth on a day, now when it is left out: one amount for each stock ledger row. */
    worth: (document: string, day: Day = LAST_DAY) => {
      const { rows } = through(day);
      return ledger.flatMap((row, index) => (row.document === document && row.date <= day && row.reason !== 'transfer' ? [formatDecimal(worthOf(rows.get(index)))] : []));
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
    /** *Costs missing*, by line. */
    missing: () => costsMissing(through(LAST_DAY)).map(({ item, document, line }) => ({ item, document, line })),
    /** *Added to goods that are gone*: the cost entries that name a line which keeps nothing any more. */
    addedToGone: () => inForce().filter(({ kind, lines }) => kind === 'added cost' && lines.some((one) => keeps(rowOf(one.document, one.line)!, LAST_DAY) === 0n)).map(({ id }) => id),
    /** *Credited short*: lines of suppliers' bills whose goods are all credited, but not all the money. */
    creditedShort: () => through(LAST_DAY).creditedShort.map((one) => ({ ...one, amount: formatDecimal(one.amount) })),
    /** What an order line is expected to cost, from which day on. */
    orderCosts: ({ order, line }: LineRef) => (orderCosts.get(keyOf(order, String(line))) ?? []).map(({ day, amount, ordered, rate }) => (
      { day, amount: amount === null ? null : formatDecimal(amount), ordered: formatDecimal(ordered), rate: rate && Number(rate.digits) / Number(rate.scale) }
    )),
    margins: (by = ADMINISTRATOR) => seen(by, 'read margins', margins),
    /** For what work done outside costs. */
    inside: { ...valuations, orderCosts },

    // ---- The month ----

    /** The month in figures as far as it speaks of stock and cost. From the beginning when `from` is `null`. */
    figures: (from: Day | null, day: Day) => figures(from, day),
    /** The figures that the closings have stored, oldest first. */
    closings: () => [...lastClosings],
    /** The setting: brought back has an account of its own. */
    accountForBroughtBack: (isOwn: boolean) => void (ownAccountForBroughtBack = isOwn),
    /** Makes an export through a day, as far as cost journals go, and shows its journals. One without lines says that nothing has changed. */
    export: (by = ADMINISTRATOR, last = today()) => {
      const made = answer(() => exportJournals(last, by));
      return made.ok ? exports.at(-1)!.map(showJournal) : made;
    },
    takeBackExport: (by = ADMINISTRATOR) => answer(() => {
      allow(by, 'take back an export');
      if (!exports.pop()) refuse(90, 'There is no export');
    }),
  };
}
