/**
 * Who owes what: rules 62 to 68, 83 and 84 of docs/stages/03/design.md, written from the design alone. Open items, their entries,
 * payments, matches and write-offs, on both sides. ⛔ A card that writes posting code does not edit it.
 *
 * Only the entries are kept. What is open is added up from them when it is asked for.
 */
import { isDeepStrictEqual } from 'node:util';
import type { Approval, ApprovalState, Approvals, Asked } from './approvals';
import { formatDecimal, parseDecimal } from './decimal';
import { addDays, cent, type MoneyData } from './money-data';
import { ADMINISTRATOR, may, type PermissionSet } from './roles';
import { compare, refuse, Refusal, Tried, type Broken, type Day, type Decimal, type Stock } from './stock';
import type { Order, Trade } from './trade';
import type { Undo } from './undo';

/** `sales` for customers and receivables, `purchase` for suppliers and payables. */
export type Side = Order['kind'];

export const REASONS_FOR_ACCOUNTS = ['early payment discount', 'bank charge', 'withheld tax'] as const;
export const WRITE_OFF_REASONS = [...REASONS_FOR_ACCOUNTS, 'small difference', 'will not be paid'] as const;
export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];

/**
 * Names an open item or an order. An amount is above zero, whatever the sign of the item. `line` is its number, which the system gives: when a
 * draft is saved again it says which line this is, and without one the line is new.
 */
export interface PaymentLine { line?: number; item?: string; order?: string; amount: Decimal; writeOff?: Decimal; reason?: WriteOffReason }
export interface Payment {
  id: string;
  /** The first two are of a customer, the others of a supplier. */
  kind: 'received' | 'paid back' | 'paid' | 'received back';
  partner: string;
  /** Today when left out. */
  date?: Day;
  account: string;
  /** That of the partner, or the organization's, when left out. */
  currency?: string;
  amount: Decimal;
  /** In the currency of the money account, if that is another one. */
  inAccount?: Decimal;
  /** What the bank says. */
  reference?: string;
  lines?: PaymentLine[];
}
export const sideOf = (kind: Payment['kind']): Side => (kind === 'received' || kind === 'paid back' ? 'sales' : 'purchase');
/** Money that a payment takes out: to a supplier, or back to a customer (rule 95). */
export const takesOut = (kind: Payment['kind']) => kind === 'paid' || kind === 'paid back';
/** Money that goes the usual way: from a customer, or to a supplier. */
export const isUsual = (kind: Payment['kind']) => kind === 'received' || kind === 'paid';

export interface OpenItem {
  /** The document's id; a deposit has `<payment>/<order>`. */
  id: string;
  side: Side;
  partner: string;
  currency: string;
  document: string;
  kind: 'bill' | 'credit' | 'opening' | 'payment' | 'deposit';
  date: Day;
  /** Only a bill has one. */
  due: Day | null;
  /** The order that a deposit is for. */
  order: string | null;
  /** That of its document: of a supplier's bill his number, of an *opening* document the number it had before. */
  reference: string | null;
  /** Of a document that was reversed, or that reverses one. */
  reversed: boolean;
  amount: bigint;
}
export interface Entry {
  item: string;
  date: Day;
  amount: bigint;
  kind: 'posted' | 'matched' | 'written off';
  /** The number of the match or write-off. */
  match: number | null;
  reason: WriteOffReason | null;
  /** For an entry that undoes: the position, from 1, of the one it takes back. */
  reverses: number | null;
}
/** A match has two items, a write-off one. `amount` is above zero. */
export interface Match {
  number: number;
  items: string[];
  amount: bigint;
  date: Day;
  reason: WriteOffReason | null;
  /** The payment whose line made it. */
  by: string | null;
  /** Of a document with its reversal: it cannot be undone. */
  forGood: boolean;
  undone: Day | null;
}
export interface StoredPayment extends Required<Omit<Payment, 'inAccount' | 'lines' | 'amount' | 'reference'>> {
  reference: string | null;
  amount: bigint;
  inAccount: bigint | null;
  lines: (PaymentLine & { line: number })[];
  lastLine: number;
  /** Rule 95. */
  approval: Approval | null;
  approvalState: ApprovalState;
  status: 'draft' | 'posted' | 'reversed' | 'reversal';
  reverses: string | null;
}

const MAX_LINES = 500;
/** So many refused ones the answer to *Undo* names. */
const MOST_NAMED = 5;
const size = (value: bigint) => (value < 0n ? -value : value);
const smallest = (...values: bigint[]) => values.reduce((least, one) => (one < least ? one : least));

export type Owed = ReturnType<typeof createOwed>;

export function createOwed(stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], approvals: Approvals['inside'], { set, act }: Undo, homeCurrency: string) {
  const { allow, known, now, dayOf } = stock;
  const books = {
    items: new Map<string, OpenItem>(),
    entries: [] as Entry[],
    matches: [] as Match[],
    payments: new Map<string, StoredPayment>(),
    /** Every document that reverses one, with the rows of the entries that it undid: a statement shows those directly before it (rule 84). */
    reversals: new Map<string, number[]>(),
  };

  const itemOf = (id: string) => known(books.items.get(id), `the open item ${id}`);
  const paymentOf = (id: string) => known(books.payments.get(id), `the payment ${id}`);
  const matchOf = (number: number) => known(books.matches[number - 1], `the match ${number}`);
  const open = (id: string, through = '9999-12-31') =>
    books.entries.reduce((sum, entry) => (entry.item === id && entry.date <= through ? sum + entry.amount : sum), 0n);
  const today = () => dayOf(now());

  /** An amount of money: of a currency without decimals there is no half. */
  const amountIn = (currency: string, value: Decimal, rule: Broken): bigint => {
    const exact = parseDecimal(value);
    return exact === null || exact % cent(currency) !== 0n ? refuse(rule, `${value} is no amount in ${currency}`) : exact;
  };
  /** Rule 86. */
  const checkDay = (date: Day) => {
    if (date > today()) refuse(86, `${date} is later than today`);
    if (date <= stock.accountsClosedThrough()) refuse(86, `The accounts are closed through ${stock.accountsClosedThrough()}`);
  };

  // ---- Entries ----

  const write = (entry: Partial<Entry> & Pick<Entry, 'item' | 'date' | 'amount' | 'kind'>) =>
    set(books, { entries: [...books.entries, { match: null, reason: null, reverses: null, ...entry }] });
  /** A new open item with its first entry. */
  const addItem = (item: OpenItem) => {
    set(books, { items: new Map(books.items).set(item.id, item) });
    write({ item: item.id, date: item.date, amount: item.amount, kind: 'posted' });
  };
  const addMatch = (match: Omit<Match, 'number' | 'undone'>) => {
    const number = books.matches.length + 1;
    set(books, { matches: [...books.matches, { ...match, number, undone: null }] });
    return number;
  };

  /** Rule 65: the latest date among the entries that the items have; if that day is closed, the first open one. */
  const matchDay = (ids: string[]): Day => {
    const latest = books.entries.filter(({ item }) => ids.includes(item)).map(({ date }) => date).sort().at(-1)!;
    const closed = stock.accountsClosedThrough();
    return latest <= closed ? addDays(closed, 1) : latest;
  };
  /** Sets one item against another, as far as both are open and at most `most`. Gives the day and the amount, or `null` when there is nothing. */
  const match = (a: string, b: string, { most, by = null, forGood = false }: { most?: bigint; by?: string | null; forGood?: boolean } = {}) => {
    const [left, right] = [open(a), open(b)];
    if (left === 0n || right === 0n || left < 0n === right < 0n) return null;
    const amount = smallest(size(left), size(right), ...(most === undefined ? [] : [most]));
    if (amount <= 0n) return null;
    const date = matchDay([a, b]);
    const number = addMatch({ items: [a, b], amount, date, reason: null, by, forGood });
    write({ item: a, date, amount: left < 0n ? amount : -amount, kind: 'matched', match: number });
    write({ item: b, date, amount: right < 0n ? amount : -amount, kind: 'matched', match: number });
    return { date, amount };
  };
  /** Rule 64. */
  const writeOff = (id: string, amount: bigint, reason: WriteOffReason, date: Day, by: string | null = null) => {
    const number = addMatch({ items: [id], amount, date, reason, by, forGood: false });
    write({ item: id, date, amount: open(id) < 0n ? amount : -amount, kind: 'written off', match: number, reason });
  };
  /** Rule 66. */
  const undo = ({ number }: Match) => {
    books.entries.forEach((entry, index) => {
      if (entry.match === number && entry.reverses === null) write({ ...entry, date: today(), amount: -entry.amount, reverses: index + 1 });
    });
    set(matchOf(number), { undone: today() });
  };
  const undoAll = (which: (match: Match) => boolean) => {
    for (const one of books.matches) if (one.undone === null && which(one)) undo(one);
  };

  /** Rules 59 and 68: undoes everything an item was matched with and sets it against its opposite, which belongs to the reversal `as`. */
  const takeBack = (ids: string[], document: string, as: string, date: Day) => {
    const before = books.entries.length;
    undoAll(({ items, by }) => by === document || items.some((id) => ids.includes(id)));
    set(books, { reversals: new Map(books.reversals).set(as, books.entries.slice(before).map((_, index) => before + index + 1)) });
    for (const id of ids) {
      const item = itemOf(id);
      set(item, { reversed: true });
      const opposite: OpenItem = { ...item, id: item.order === null ? as : `${as}/${item.order}`, document: as, date, amount: -item.amount, due: null };
      addItem(opposite);
      match(id, opposite.id, { forGood: true });
    }
  };

  /** Rule 65: by due date, or date without one, then number. Of one payment its own item, then its deposits in line order. */
  const byDue = (a: OpenItem, b: OpenItem) =>
    compare(a.due ?? a.date, b.due ?? b.date) || compare(a.document, b.document) || Number(a.order !== null) - Number(b.order !== null) || placeOf(a) - placeOf(b);
  const placeOf = ({ id }: OpenItem) => [...books.items.keys()].indexOf(id);
  const checkUsable = (item: OpenItem) => {
    if (item.reversed) refuse(66, `${item.document} is reversed`);
  };
  const checkReason = (reason: WriteOffReason | undefined, by: PermissionSet[]): WriteOffReason => {
    if (reason === undefined) return refuse(64, 'A write-off needs a reason');
    allow(by, (REASONS_FOR_ACCOUNTS as readonly string[]).includes(reason) ? 'write off a discount, bank charge or withheld tax' : 'write off for any reason');
    return reason;
  };

  /**
   * Rules 64 and 66: while *approve payments above* is filled in, an open item of a payment that took money out is written off, and a match
   * with it undone, by the accounts manager alone. A write-off is undone by its reason, as ever.
   */
  const checkMoneyOut = (ids: string[], rule: 64 | 66, by: PermissionSet[]) => {
    if (approvals.amounts.payments === null || may(by, 'undo and write off money that a payment took out')) return;
    const out = ids.map((id) => ({ id, payment: books.payments.get(itemOf(id).document) })).find(({ payment }) => payment !== undefined && takesOut(payment.kind));
    if (out) refuse(rule, `A payment took out the money of ${out.id}: the accounts manager ${rule === 64 ? 'writes this off' : 'undoes this match'}`);
  };

  // ---- Payments ----

  /** Rule 95: what is left to pay in advance on a purchase order. `bills.ts` says it. */
  const advance = { leftOn: (_order: string): bigint => 0n };
  /** What the lines of a payment for something come to. A draft may hold what Post refuses, so nothing is refused here. */
  const partsOf = ({ lines }: StoredPayment, which: (line: PaymentLine) => boolean) =>
    lines.filter(which).reduce((all, { amount }) => all + (parseDecimal(amount) ?? 0n), 0n);
  /** Rule 95: what a payment asks to be let through. `null` for money that comes in. */
  const askedOf = (payment: StoredPayment): Asked | null => {
    const { id, kind, currency, date, amount, lines } = payment;
    if (!takesOut(kind)) return null;
    // The sign of an open item never changes, so its amount says what it is for.
    const isPaying = ({ item }: PaymentLine) => item === undefined || itemOf(item).amount > 0n === isUsual(kind);
    const leftOver = amount - partsOf(payment, isPaying) + partsOf(payment, (line) => !isPaying(line));
    const advances = kind === 'paid' ? lines.flatMap(({ line, order, amount: part }) => (order === undefined ? [] : [{ line, order, amount: parseDecimal(part) ?? 0n, left: advance.leftOn(order) }])) : [];
    return { id, against: 'payments', currency, date, amount, leftOver: leftOver > 0n ? leftOver : 0n, advances, hold: kind === 'paid' ? approvals.holdOn(payment.partner) : null };
  };
  /** Rule 95: whether a save leaves the approval on the draft. */
  const keepsApproval = (before: StoredPayment, after: StoredPayment) =>
    before.approval !== null && after.amount <= before.approval.amount && after.partner === before.partner && after.currency === before.currency && after.kind === before.kind
    && after.lines.every(({ line, order, amount }) => {
      if (order === undefined) return true;
      const old = before.lines.find((one) => one.line === line);
      return old?.order === order && (parseDecimal(amount) ?? 0n) <= (parseDecimal(old.amount) ?? 0n);
    });

  const savePayment = (given: Payment, by: PermissionSet[]) => {
    allow(by, 'write a payment');
    const before = books.payments.get(given.id);
    if (!before) notTaken(given.id);
    else if (before.status !== 'draft') refuse(8, `${given.id} is already ${before.status}`);
    const currency = given.currency ?? before?.currency ?? trade.partnerOf(sideOf(given.kind), given.partner).currency ?? homeCurrency;
    if (before && before.lines.length > 0 && currency !== before.currency) refuse(94, 'The currency stays once the payment has lines');
    const { currency: ofAccount } = data.moneyAccountOf(given.account);
    for (const { item, order } of given.lines ?? []) {
      if ((item === undefined) === (order === undefined)) throw new Error('A line of a payment names an open item or an order');
      if (item !== undefined) itemOf(item);
      else trade.orderOf(order!);
    }
    const { lines, lastLine } = stock.numbered(given.lines ?? [], before);
    const payment: StoredPayment = {
      ...given, currency, date: given.date ?? before?.date ?? today(), reference: given.reference?.trim() || null, amount: amountIn(currency, given.amount, 62),
      inAccount: given.inAccount === undefined ? null : amountIn(ofAccount, given.inAccount, 63),
      lines, lastLine, approval: null, approvalState: 'not needed', status: 'draft', reverses: null,
    };
    if (before && keepsApproval(before, payment)) payment.approval = before.approval;
    payment.approvalState = approvals.stateOf(payment.approval, askedOf(payment));
    // A save that changes nothing leaves *last changed* as it is.
    if (!isDeepStrictEqual(before, payment)) set(books, { payments: new Map(books.payments).set(given.id, payment) });
  };

  const postPayment = (id: string, by: PermissionSet[]) => {
    allow(by, 'write a payment');
    const payment = paymentOf(id);
    const { kind, partner, currency, date, amount, lines } = payment;
    const side = sideOf(kind);
    if (payment.status !== 'draft') refuse(8, `${id} is already ${payment.status}`);
    if (lines.length > MAX_LINES) refuse('document', `A payment has at most ${MAX_LINES} lines, not ${lines.length}`);
    checkDay(date);
    if (amount <= 0n) refuse(62, 'The amount of a payment is above zero');
    if (data.moneyAccountOf(payment.account).currency !== currency && payment.inAccount === null) refuse(63, `${payment.account} has another currency: what does the bank show?`);

    const named = new Set<string>();
    const worked = lines.map((line) => {
      const part = amountIn(currency, line.amount, 62);
      if (part <= 0n) refuse(62, 'The amount of a line is above zero');
      const key = line.item ?? `order ${line.order}`;
      if (named.has(key)) refuse(62, `${key} stands on two lines`);
      named.add(key);
      const off = line.writeOff === undefined ? 0n : amountIn(currency, line.writeOff, 64);
      if (off < 0n) refuse(64, 'A write-off is above zero');
      if (line.order !== undefined) {
        const order = trade.orderOf(line.order);
        if (!isUsual(kind)) refuse(62, 'Money paid back names no order');
        if (off > 0n) refuse(64, 'Only an open item is written off');
        if (order.kind !== side || order.partner !== partner || order.currency !== currency) refuse(62, `${line.order} is not an order of ${partner} in ${currency}`);
        if (order.status !== 'closed' && !trade.isLive(order)) refuse(62, `${line.order} is ${order.status}`);
        return { order: line.order, item: null, part, off, reason: null, isPaying: true };
      }
      const item = itemOf(line.item!);
      if (item.side !== side || item.partner !== partner || item.currency !== currency) refuse(62, `${item.id} is not an open item of ${partner} in ${currency}`);
      checkUsable(item);
      const there = open(item.id);
      if (part > size(there)) refuse(62, `${formatDecimal(part)} asked of ${item.id}, ${formatDecimal(size(there))} open`);
      if (part + off > size(there)) refuse(64, `${item.id} has only ${formatDecimal(size(there))} open`);
      if (off > 0n) checkMoneyOut([item.id], 64, by);
      return { order: null, item: item.id, part, off, reason: off > 0n ? checkReason(line.reason, by) : null, isPaying: there > 0n === isUsual(kind) };
    });
    const sum = (list: typeof worked) => list.reduce((all, { part }) => all + part, 0n);
    const orders = worked.filter((line) => line.order !== null);
    const paying = worked.filter((line) => line.item !== null && line.isPaying);
    const used = worked.filter((line) => !line.isPaying);
    if (sum(used) > sum(paying)) refuse(62, 'More is used than is paid');
    if (sum(paying) + sum(orders) - sum(used) > amount) refuse(62, `The lines come to more than ${formatDecimal(amount)}`);
    approvals.check(payment.approval, askedOf(payment));

    set(payment, { status: 'posted' });
    const common = { side, partner, currency, document: id, date, reference: payment.reference, reversed: false };
    const signed = (value: bigint) => (isUsual(kind) ? -value : value);
    for (const { order, part } of orders) {
      addItem({ ...common, id: `${id}/${order}`, kind: 'deposit', due: null, order, amount: signed(part) });
    }
    const rest = signed(amount - sum(orders));
    if (rest !== 0n) addItem({ ...common, id, kind: 'payment', due: null, order: null, amount: rest });

    // Rule 63: each paying item first from the used ones, then from the payment.
    const left = new Map(used.map(({ item, part }) => [item!, part]));
    const lastDay = new Map<string, Day>();
    const pay = (item: string, from: string, most: bigint) => {
      const done = match(item, from, { most, by: id });
      if (!done) return 0n;
      for (const one of [item, from]) lastDay.set(one, [lastDay.get(one) ?? '', done.date].sort()[1]);
      return done.amount;
    };
    for (const { item, part } of paying) {
      let wanted = part;
      for (const [from, there] of left) {
        const taken = pay(item!, from, smallest(wanted, there));
        left.set(from, there - taken);
        wanted -= taken;
      }
      if (wanted > 0n) pay(item!, id, wanted);
    }
    for (const { item, off, reason } of worked) if (item !== null && reason !== null) writeOff(item, off, reason, lastDay.get(item)!, id);
  };

  /** Rule 68. */
  const reversePayment = (id: string, as: string, date: Day, by: PermissionSet[]) => {
    allow(by, 'reverse a bill or payment');
    const payment = paymentOf(id);
    notTaken(as);
    if (payment.status !== 'posted') refuse(payment.status === 'reversed' ? 8 : 68, `${id} is ${payment.status}`);
    if (date < payment.date) refuse(68, `${date} is before ${id}, dated ${payment.date}`);
    checkDay(date);
    takeBack([...books.items.values()].filter(({ document }) => document === id).map((item) => item.id), id, as, date);
    set(payment, { status: 'reversed' });
    set(books, { payments: new Map(books.payments).set(as, { ...payment, id: as, date, lines: [], approval: null, status: 'reversal', reverses: id }) });
  };

  // ---- Matching by hand ----

  const matchTicked = (ids: string[], by: PermissionSet[]) => {
    allow(by, 'match and undo');
    const ticked = [...new Set(ids)].map(itemOf);
    if (ticked.some(({ side, partner, currency }) => side !== ticked[0].side || partner !== ticked[0].partner || currency !== ticked[0].currency)) {
      refuse(65, 'Only items of one party and one currency are matched');
    }
    ticked.forEach(checkUsable);
    // The rule is about open items: one that is settled is refused as *Write off* refuses it, and not passed over.
    const settled = ticked.find(({ id }) => open(id) === 0n);
    if (settled) refuse(65, `Nothing is open on ${settled.id}`);
    const [above, below] = [true, false].map((wanted) => ticked.filter(({ id }) => open(id) > 0n === wanted).sort(byDue));
    // Deposits after everything else below zero.
    below.sort((a, b) => Number(a.kind === 'deposit') - Number(b.kind === 'deposit'));
    if (above.length === 0 || below.length === 0) refuse(65, 'There is nothing to set against each other');
    for (const a of above) for (const b of below) match(a.id, b.id);
  };
  const writeOffTicked = (ticked: { item: string; amount?: Decimal }[], reason: WriteOffReason, by: PermissionSet[]) => {
    checkReason(reason, by);
    if (ticked.length > 1 && ticked.some(({ amount }) => amount !== undefined)) refuse(64, 'An amount is typed for one item: several are written off in full');
    for (const { item: id, amount } of ticked) {
      const item = itemOf(id);
      checkUsable(item);
      checkMoneyOut([id], 64, by);
      const there = size(open(id));
      const off = amount === undefined ? there : amountIn(item.currency, amount, 64);
      if (off <= 0n || off > there) refuse(64, `${formatDecimal(off)} asked of ${id}, ${formatDecimal(there)} open`);
      writeOff(id, off, reason, today());
    }
  };
  const undoTicked = (number: number, by: PermissionSet[]) => {
    allow(by, 'match and undo');
    const one = matchOf(number);
    if (one.reason !== null) checkReason(one.reason, by);
    else checkMoneyOut(one.items, 66, by);
    if (one.undone !== null) refuse(66, `The match ${number} is undone already`);
    if (one.forGood) refuse(66, 'A document stays matched with its reversal');
    undo(one);
  };
  /** All that are ticked or none. A match has two entries, and may be named by both. The first refusal gives the rule, the message names at most five and how many more there are, and `notUndone` has all of them. */
  const undoSeveral = (numbers: number[], by: PermissionSet[]) => {
    const refused = [...new Set(numbers)].flatMap((number) => {
      try {
        undoTicked(number, by);
        return [];
      } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        return [{ number, error }];
      }
    });
    if (refused.length > 0) refuse(refused[0].error.rule, [...refused.slice(0, MOST_NAMED).map(({ number, error }) => `Match ${number}: ${error.message}`), ...(refused.length > MOST_NAMED ? [`and ${refused.length - MOST_NAMED} more`] : [])].join('; '),
      { notUndone: refused.map(({ number, error }) => ({ match: number, rule: error.rule, says: error.message })) });
  };

  /** `bills.ts` adds its own. */
  const alsoTaken: ((id: string) => boolean)[] = [(id) => books.payments.has(id)];
  const notTaken = (id: string) => {
    trade.notTaken(id);
    if (alsoTaken.some((has) => has(id))) throw new Error(`${id} is taken`);
  };

  // ---- Who owes what ----

  const readable = (side: Side) => (side === 'sales' ? 'read receivables' : 'read payables');
  /** Rule 95a: what is owed to a supplier whose payments are on hold has the reason of it in `onHold`, and no other item has that. */
  const showItem = (item: OpenItem) => {
    const there = open(item.id);
    const hold = item.side === 'purchase' && there > 0n ? approvals.holdOn(item.partner) : null;
    return { ...item, amount: formatDecimal(item.amount), open: formatDecimal(there), ...(hold ? { onHold: hold.reason } : {}) };
  };
  /** What somebody owes on a day. Matches change nothing in it. */
  const balance = (side: Side, partner: string, currency: string, through?: Day) => [...books.items.values()]
    .filter((item) => item.side === side && item.partner === partner && item.currency === currency)
    .reduce((sum, { id }) => sum + open(id, through), 0n);

  /** Rule 83: by partner and currency. */
  const ageing = (side: Side, day: Day) => {
    const table = new Map<string, { partner: string; currency: string } & Record<'notDue' | 'to30' | 'to60' | 'to90' | 'more' | 'notUsed' | 'total', bigint>>();
    for (const item of books.items.values()) {
      const there = open(item.id, day);
      if (item.side !== side || there === 0n) continue;
      const key = JSON.stringify([item.currency, item.partner]);
      const row = table.get(key) ?? { partner: item.partner, currency: item.currency, notDue: 0n, to30: 0n, to60: 0n, to90: 0n, more: 0n, notUsed: 0n, total: 0n };
      const overdue = there < 0n && item.due === null ? null : (Date.parse(day) - Date.parse(item.due ?? item.date)) / 86_400_000;
      const column = overdue === null ? 'notUsed' : overdue <= 0 ? 'notDue' : overdue <= 30 ? 'to30' : overdue <= 60 ? 'to60' : overdue <= 90 ? 'to90' : 'more';
      row[column] += there;
      row.total += there;
      table.set(key, row);
    }
    return [...table].sort(([a], [b]) => compare(a, b)).map(([, { partner, currency, ...columns }]) => ({
      partner, currency, ...Object.fromEntries(Object.entries(columns).map(([name, value]) => [name, formatDecimal(value)])) as Record<keyof typeof columns, string>,
    }));
  };

  /**
   * Rule 85a: what the page of a draft or reopened sales order and the answer of its Confirm say of a customer who has overdue items: a line
   * for each currency with any. `days`: of the item that is overdue longest.
   */
  const overdueOf = (customer: string) => {
    const day = today();
    const days = (due: Day) => (Date.parse(day) - Date.parse(due)) / 86_400_000;
    const late = [...books.items.values()].filter((item) => item.side === 'sales' && item.partner === customer && (item.due ?? item.date) < day && open(item.id) > 0n);
    return ageing('sales', day).filter((row) => row.partner === customer).flatMap(({ currency, notUsed }) => {
      const mine = late.filter((item) => item.currency === currency);
      if (mine.length === 0) return [];
      return [{
        currency, overdue: formatDecimal(mine.reduce((sum, { id }) => sum + open(id), 0n)), days: Math.max(...mine.map(({ due, date }) => days(due ?? date))),
        ...(notUsed === '0' ? {} : { notUsed: formatDecimal(-parseDecimal(notUsed)!) }),
      }];
    });
  };

  /** What a row of a statement is, in the order in which these stand on one day (rule 84). An Undo stands with what it belongs to. */
  const PLACES = ['bill', 'credit', 'payment', 'write-off', 'reversal of a bill or credit', 'reversal of a payment'] as const;
  type Place = (typeof PLACES)[number];
  const placeOfDocument = ({ document, kind }: OpenItem): Place => {
    const isPayment = kind === 'payment' || kind === 'deposit';
    if (books.reversals.has(document)) return isPayment ? 'reversal of a payment' : 'reversal of a bill or credit';
    return isPayment ? 'payment' : kind === 'credit' ? 'credit' : 'bill';
  };
  /** Rule 84. An undone write-off is a row of its own, because it changes the balance. */
  const statement = (side: Side, partner: string, currency: string, from: Day, to: Day) => {
    const mine = [...books.items.values()].filter((item) => item.side === side && item.partner === partner && item.currency === currency);
    const dayOfRow = (row: number) => books.entries[row - 1].date;
    /** `at`: the number that a row goes by, then the entry that it stands directly after, or `last`; then the order in which rows were written. */
    interface Row { date: Day; document: string; reference: string | null; kind: 'document' | 'write-off'; amount: bigint; place: Place; at: { number: string; after: number }; row: number }
    const rows = new Map<string, Row>();
    const last = Infinity;
    books.entries.forEach((entry, index) => {
      const item = mine.find(({ id }) => id === entry.item);
      if (!item || entry.kind === 'matched' || entry.date < from || entry.date > to) return;
      const { document, reference } = item;
      const row = index + 1;
      const head = { date: entry.date, document, reference, row };
      if (entry.kind === 'posted') {
        // One row for a document, though a payment can have several open items.
        const one = rows.get(document) ?? { ...head, kind: 'document', amount: 0n, place: placeOfDocument(item), at: { number: document, after: last } };
        one.amount += entry.amount;
        rows.set(document, one);
        return;
      }
      // An Undo that a reversal of the same day made stands before it.
      const by = [...books.reversals].find(([, undone]) => undone.includes(row))?.[0];
      const reversal = by === undefined ? undefined : mine.find((one) => one.document === by && one.date === entry.date);
      const isOfTheDay = entry.reverses !== null && dayOfRow(entry.reverses) === entry.date;
      rows.set(`entry ${row}`, {
        ...head, kind: 'write-off', amount: entry.amount,
        ...(reversal
          ? { place: placeOfDocument(reversal), at: { number: reversal.document, after: row } }
          : { place: 'write-off', at: { number: document, after: isOfTheDay ? entry.reverses! : row } }),
      });
    });
    const before = balance(side, partner, currency, addDays(from, -1));
    let sum = before;
    const listed = [...rows.values()]
      .sort((a, b) => compare(a.date, b.date) || PLACES.indexOf(a.place) - PLACES.indexOf(b.place) || compare(a.at.number, b.at.number) || (a.at.after === b.at.after ? 0 : a.at.after - b.at.after) || a.row - b.row)
      .map(({ at: _, row: __, ...row }) => ({ ...row, amount: formatDecimal(row.amount), balance: formatDecimal((sum += row.amount)) }));
    return {
      before: formatDecimal(before), rows: listed, end: formatDecimal(sum),
      open: mine.filter(({ id }) => open(id, to) !== 0n).sort(byDue).map(({ id }) => ({ item: id, open: formatDecimal(open(id, to)) })),
    };
  };

  const { approve, page: paymentPage, takeBack: takeApprovalBack } = approvals.buttons(paymentOf, askedOf);

  const calls = {
    /** Creates a draft or replaces it with all its lines. */
    savePayment: (payment: Payment, by = ADMINISTRATOR) => act(() => savePayment(payment, by)),
    postPayment: (id: string, by = ADMINISTRATOR) => approvals.postingOf(() => paymentOf(id), () => act(() => postPayment(id, by))),
    reversePayment: (id: string, as: string, { date, by = ADMINISTRATOR }: { date?: Day; by?: PermissionSet[] } = {}) =>
      act(() => reversePayment(id, as, date ?? today(), by)),
    deletePayment: (id: string, by = ADMINISTRATOR) => act(() => {
      allow(by, 'write a payment');
      if (paymentOf(id).status !== 'draft') refuse(8, `${id} is already ${paymentOf(id).status}`);
      books.payments.delete(id);
    }),
    /** Rule 95: *Approve* on a draft, which says `needsNone` where nobody has to, and *Take Approval Back*. */
    approvePayment: approve,
    paymentPage,
    takePaymentApprovalBack: takeApprovalBack,
    /** Rule 65, on ticked open items. */
    match: (items: string[], by = ADMINISTRATOR) => act(() => matchTicked(items, by)),
    /** Rule 66, of a match or a write-off by its number, or of several that are ticked. */
    undo: (match: number | number[], by = ADMINISTRATOR) => act(() => (Array.isArray(match) ? undoSeveral(match, by) : undoTicked(match, by))),
    /** Rule 64, on ticked open items: of all that is open, or of a part. */
    writeOff: (items: { item: string; amount?: Decimal }[], reason: WriteOffReason, by = ADMINISTRATOR) => act(() => writeOffTicked(items, reason, by)),

    /** Rule 68: whether *Receipt for a payment* prints one. */
    printReceipt: (id: string) => act(() => {
      const { status } = paymentOf(id);
      if (status === 'reversed' || status === 'reversal') refuse(68, `${id} is ${status}`);
    }),

    payment: (id: string) => {
      const { amount, inAccount, lines, lastLine: _, approval, approvalState, ...head } = paymentOf(id);
      return {
        ...head, side: sideOf(head.kind), approval: approvals.show(approval),
        /** As of the last save of the draft, or of the last Post that was refused for want of an approval. */
        approvalState: head.status === 'draft' ? approvalState : null,
        amount: formatDecimal(amount), inAccount: inAccount === null ? null : formatDecimal(inAccount), lines: structuredClone(lines),
      };
    },
    /** Rule 95: what the page of a draft shows before somebody presses *Approve*. `null` for what needs no approval, and for whoever may not read the payment. */
    toApprove: (id: string, by = ADMINISTRATOR) => {
      const payment = paymentOf(id);
      return payment.status === 'draft' && may(by, readable(sideOf(payment.kind))) ? approvals.shown(askedOf(payment), may(by, 'see purchase prices')) : null;
    },
    payments: () => [...books.payments.keys()],
    /** The open items of one side, those that are used up too. Empty for whoever may not read them. */
    items: (side: Side, by = ADMINISTRATOR) => (may(by, readable(side)) ? [...books.items.values()].filter((item) => item.side === side).map(showItem) : []),
    item: (id: string) => showItem(itemOf(id)),
    /** What is open on an item, now or at the end of a day. */
    open: (item: string, through?: Day) => formatDecimal(open(itemOf(item).id, through)),
    entries: () => books.entries.map((entry, index) => ({ ...entry, row: index + 1, amount: formatDecimal(entry.amount) })),
    matches: () => books.matches.map((one) => ({ ...one, amount: formatDecimal(one.amount) })),
    /** What a customer owes us, or we owe a supplier; below zero the other way round. In the organization's currency when none is given. */
    balance: (side: Side, partner: string, { currency = homeCurrency, through }: { currency?: string; through?: Day } = {}) => formatDecimal(balance(side, partner, currency, through)),
    ageing,
    /** Rule 85a. Empty for a customer with nothing overdue, and for who may not see what customers owe. */
    overdue: (customer: string, by: PermissionSet[] = ADMINISTRATOR) => (may(by, 'read receivables') ? overdueOf(customer) : []),
    statement: (side: Side, partner: string, { currency = homeCurrency, from, to }: { currency?: string; from: Day; to: Day }) => statement(side, partner, currency, from, to),
  };
  /** Rule 409: whether Reverse would go through on that day. Nothing of it stays. */
  const tryReverse = (id: string, date: Day, by: PermissionSet[]) => act(() => {
    reversePayment(id, `${id}, tried`, date, by);
    throw new Tried();
  });
  return { calls, inside: { tryReverse, paymentOf, askedOf, books, itemOf, open, today, advance, savePayment, amountIn, checkDay, addItem, match, takeBack, byDue, notTaken, alsoTaken, balance } };
}
