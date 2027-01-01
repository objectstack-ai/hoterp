/**
 * Checking what is kept: rules 401 to 407 and 411 of docs/stages/07/design.md, part 7F, written from the design alone. The model keeps none of
 * these numbers: it works each out when it is asked for. So what is *kept* is that, and what a test has changed *underneath*, until somebody
 * rebuilds it. ⛔ A card that writes posting code does not edit it.
 */
import type { Costs } from './cost';
import { formatDecimal, parseDecimal } from './decimal';
import type { Converting } from './converting';
import type { Making } from './making';
import { addDays } from './money-data';
import type { Owed } from './money';
import { ADMINISTRATOR, may, type Act, type PermissionSet } from './roles';
import { compare, keyOf, onShelf, placeKey, refuse, total, type Day, type Decimal, type Done, type Goods, type Row, type Stock } from './stock';
import type { Trade } from './trade';

/** The numbers of rule 401. The last kind is no sum: a line of a document beside its ledger rows. */
const STOCK = ['on hand', 'waiting', 'held', 'delivered', 'returned', 'to be replaced', 'taken'] as const;
const MONEY = ['billed', 'open', 'paid', 'credited', 'written off', 'quantity', 'value'] as const;
export type KeptNumber = (typeof STOCK)[number] | (typeof MONEY)[number];
/** The record that a number is kept on: a balance, a line of an order, a blanket order or a movement, an open item, or the costs of an item. */
export type KeptOn =
  | { item: string; warehouse: string; batch?: string | null; shelf?: string | null }
  | Goods | { blanket: string; line: number } | { openItem: string } | { costsOf: string };
export interface DocumentLineOn { document: string; line: number }
/** What a line of a document says of its goods, as text. A transfer has two warehouses. */
export interface SaidOfLine { item: string; batch: string; quantity: string; warehouse: string }

export interface Difference {
  number: number;
  of: KeptNumber | 'document line';
  on: KeptOn | DocumentLineOn;
  whose: 'stock' | 'money';
  /** `null` where there is no record. */
  kept: string | Partial<SaidOfLine> | null;
  /** Of a line what the ledger says where the two differ, `null` where it has no row. */
  workedOut: string | Partial<SaidOfLine> | null;
  foundBy: number;
  foundAt: number;
  status: 'open' | 'gone' | 'rebuilt';
  rebuiltBy: string | null;
  rebuiltAt: number | null;
  note: string | null;
}
export interface Check {
  number: number;
  why: 'night' | 'closing' | 'button';
  /** Who asked, or `null` for the nightly one. */
  by: string | null;
  allLines: boolean;
  status: 'waiting' | 'running' | 'done' | 'failed';
  askedAt: number;
  begunAt: number | null;
  /** How often it was begun: again each time that a server stopped in it. */
  begun: number;
  endedAt: number | null;
  /** How many differences it found, new or not. */
  found: number;
}
/** Rule 405. One for each group of people; whoever is in two of them gets one that holds both. */
export interface CheckNotice {
  to: 'stock manager' | 'accounts manager' | 'administrators';
  what: 'differences' | 'the check failed' | 'the check is late';
  check: number;
  /** How many are new, and the first three of them, without amounts of money for the administrators. */
  new?: number;
  first?: (Pick<Difference, 'of' | 'on'> & Partial<Pick<Difference, 'kept' | 'workedOut'>>)[];
}
/** Rule 403. */
export interface Closing { what: 'stock' | 'accounts'; through: Day; anyway: string | null; differences: number; corrections: number; noCheck: boolean }

interface Beside { of: KeptNumber; on: KeptOn; offset: bigint; /** There is no record, as long as its source gives this. */ missing?: bigint; /** Of the costs of an item: the day it was changed on. */ day?: Day }

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const isPlace = (on: KeptOn | DocumentLineOn): on is Extract<KeptOn, { warehouse: string }> => 'warehouse' in on;
const whoseIs = (of: KeptNumber | 'document line'): 'stock' | 'money' => ((MONEY as readonly string[]).includes(of) ? 'money' : 'stock');
const nameOn = (on: KeptOn | DocumentLineOn) => {
  if (isPlace(on)) return keyOf('place', placeKey({ ...on, batch: on.batch ?? null }));
  if ('order' in on) return keyOf('order', on.order, String(on.line));
  if ('movement' in on) return keyOf('movement', on.movement, String(on.line));
  if ('blanket' in on) return keyOf('blanket', on.blanket, String(on.line));
  if ('document' in on) return keyOf('document', on.document, String(on.line));
  return 'openItem' in on ? keyOf('open item', on.openItem) : keyOf('costs', on.costsOf);
};
const keyFor = (of: Difference['of'], on: KeptOn | DocumentLineOn) => keyOf(of, nameOn(on));

interface Parts {
  stock: Stock['inside']; trade: Trade['inside']; owed: Owed['inside']; making: Making['inside']; converting: Converting['inside']; costs: Costs['inside'];
  /** Rule 403: the corrections that are not posted and whose reversal is dated on or before the day, by the name of their draft. */
  corrections: (what: 'stock' | 'accounts', through: Day) => string[];
  timeZone: string;
}

export function createBalances({ stock, trade, owed, making, converting, costs, corrections, timeZone }: Parts, installed: boolean) {
  const { now, dayOf, allow, answer, known, ledger, quality, billing } = stock;
  let isInstalled = installed;
  const beside = new Map<string, Beside>();
  const changedLines = new Map<string, DocumentLineOn & { says: Partial<SaidOfLine> }>();
  const differences: Difference[] = [];
  let checks: Check[] = [];
  const notices: CheckNotice[] = [];
  const closings: Closing[] = [];
  let numbered = 0;
  /** *Check Now* waits for a check that looks at all lines, after the one that is there. */
  let followedBy: string | null | undefined;
  /** People know that a check failed or is late, and none has ended well since. */
  let isTold = false;
  let lastNight: Day | null = null;
  const settings = { stock: 45 as number | null, accounts: 45 as number | null };
  /** Items whose costs somebody had worked out anew: the job has not run since. */
  const toValue: Difference[] = [];
  const who = () => stock.approval.actor.who;

  // ---- What each number is worked out from (rule 401) ----

  /** The matches of an open item that count: undone ones, and those of a document with its reversal, do not. */
  const settledOn = (openItem: string) => {
    const sums = { paid: 0n, credited: 0n, 'written off': 0n };
    for (const { items, amount, reason, undone, forGood } of owed.books.matches) {
      if (undone !== null || forGood || !items.includes(openItem)) continue;
      const isPaid = items.some((one) => ['payment', 'deposit'].includes(owed.itemOf(one).kind));
      sums[reason !== null ? 'written off' : isPaid ? 'paid' : 'credited'] += amount;
    }
    return sums;
  };
  const numbersOn = (on: KeptOn): Partial<Record<KeptNumber, bigint>> => {
    if (isPlace(on)) {
      const isHere = (one: { item: string; warehouse: string; batch: string | null; shelf?: string | null }) => placeKey(one) === placeKey({ ...on, batch: on.batch ?? null });
      const [waiting, held] = [true, false].map((waits) => total(quality.keepers().filter((one) => one.waits === waits && isHere(one))));
      return { 'on hand': total(ledger.filter(isHere)), waiting, held };
    }
    if ('order' in on) {
      const { delivered, returned, toBeReplaced } = trade.moved(on);
      return { delivered, returned, 'to be replaced': toBeReplaced, billed: billing.billed(on) };
    }
    if ('movement' in on) return { billed: billing.billed(on) };
    if ('blanket' in on) {
      const its = trade.allLines().filter(({ line }) => line.blanket?.order === on.blanket && line.blanket.line === on.line);
      return { taken: its.reduce((sum, { order, line }) => sum + trade.takes(order, line), 0n) };
    }
    if ('openItem' in on) return { open: owed.open(on.openItem), ...settledOn(on.openItem) };
    if (!stock.costs.installed) return {};
    const { quantity, value } = costs.through('9999-12-31').items.get(on.costsOf) ?? { quantity: 0n, value: 0n };
    return { quantity, value };
  };
  /** Every record that has a source. */
  const records = (): KeptOn[] => {
    const places = [...ledger, ...quality.keepers()].map(({ item, warehouse, batch, shelf }) => ({ item, warehouse, batch, ...onShelf(shelf) }));
    const movements = [...stock.movements.values()].filter(({ status, reason }) => status !== 'draft' && (reason === 'sale' || reason === 'purchase'));
    const all: KeptOn[] = [
      ...places,
      ...trade.allLines().map(({ order, line }) => ({ order: order.id, line: line.line })),
      ...movements.flatMap(({ id, lines }) => lines.map(({ line }) => ({ movement: id, line }))),
      ...trade.allLines().flatMap(({ line }) => (line.blanket ? [{ blanket: line.blanket.order, line: line.blanket.line }] : [])),
      ...[...owed.books.items.keys()].map((openItem) => ({ openItem })),
      ...(stock.costs.installed ? [...new Set(ledger.map(({ item }) => item))].map((costsOf) => ({ costsOf })) : []),
    ];
    return [...new Map(all.map((on) => [nameOn(on), on])).values()];
  };
  const workedOut = (of: KeptNumber, on: KeptOn) => numbersOn(on)[of] ?? 0n;
  const keptOf = (of: KeptNumber, on: KeptOn, source = workedOut(of, on)): bigint | null => {
    const found = beside.get(keyFor(of, on));
    if (!found) return source;
    return found.missing === source ? null : source + found.offset;
  };

  /** What each line says of its goods, and since when it is posted. Services and work done outside have no rows. */
  const lines = (): (DocumentLineOn & { says: SaidOfLine })[] => {
    const isService = (item: string) => stock.itemOf(item).kind === 'service';
    const say = (item: string, batch: string | null | undefined, base: bigint, warehouse: string): SaidOfLine => ({ item, batch: batch ?? '', quantity: formatDecimal(base), warehouse });
    const isPosted = ({ status }: { status: string }) => status !== 'draft';
    return [
      ...[...stock.movements.values()].filter(isPosted).flatMap(({ id, from, to, postedLines }) => postedLines!.map(({ line, item, batch, baseQuantity }) => (
        { document: id, line, says: say(item, batch, parseDecimal(baseQuantity)!, [from, to].flatMap((one) => one ?? []).join(', ')) }))),
      ...[...trade.documents.values()].filter(isPosted).flatMap(({ id, warehouse, posted }) => posted.filter(({ item }) => !isService(item)).map(({ line, item, batch, base }) => (
        { document: id, line, says: say(item, batch, base, warehouse!) }))),
      ...[...making.issues.values()].filter(isPosted).flatMap(({ id, warehouse, posted }) => posted.map(({ line, item, batch, base }) => ({ document: id, line, says: say(item, batch, base, warehouse) }))),
      ...[...converting.conversions.values()].filter(isPosted).flatMap(({ id, warehouse, posted }) => posted!.map(({ line, item, batch, base }) => ({ document: id, line, says: say(item, batch, base, warehouse) }))),
    ].map((one) => ({ ...one, says: { ...one.says, ...changedLines.get(nameOn(one))?.says } }));
  };
  /** Of a line where it is not what its rows say. */
  const lineDiffers = ({ document, line, says }: ReturnType<typeof lines>[number]) => {
    const rows = ledger.filter((row) => row.document === document && row.line === line);
    if (rows.length === 0) return { kept: says, workedOut: null };
    const inOrder = [...rows].sort((a, b) => (a.quantity < b.quantity ? -1 : 1));
    const size = inOrder[0].quantity < 0n ? -inOrder[0].quantity : inOrder[0].quantity;
    const found: SaidOfLine = { item: rows[0].item, batch: rows[0].batch ?? '', quantity: formatDecimal(size), warehouse: inOrder.map(({ warehouse }) => warehouse).join(', ') };
    const which = (Object.keys(found) as (keyof SaidOfLine)[]).filter((field) => found[field] !== says[field]);
    if (which.length === 0) return null;
    const only = (all: SaidOfLine) => Object.fromEntries(which.map((field) => [field, all[field]])) as Partial<SaidOfLine>;
    return { kept: only(says), workedOut: only(found) };
  };

  // ---- Checks (rules 402 to 404) ----

  const isWorkedOn = ({ status }: Check) => status === 'waiting' || status === 'running';
  const newest = () => checks.at(-1);
  const done = () => checks.filter(({ status }) => status === 'done');
  const isLate = ({ askedAt }: Check) => now() >= askedAt + 2 * HOUR;
  /** Whoever asks while one is there gets that one. */
  const ask = (why: Check['why'], by: string | null): Check => {
    const there = newest();
    if (there && isWorkedOn(there)) {
      if (why === 'button' && !there.allLines) followedBy = by;
      return there;
    }
    const isDue = !done().some(({ allLines, endedAt }) => allLines && endedAt! > now() - 6 * DAY);
    const check: Check = { number: ++numbered, why, by, allLines: why === 'button' || isDue, status: 'waiting', askedAt: now(), begunAt: null, begun: 0, endedAt: null, found: 0 };
    checks.push(check);
    return check;
  };

  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  /** The first moment of a day at or after three o'clock, also where the clocks change. */
  const nightOf = (day: Day) => {
    for (let moment = Date.parse(`${day}T00:00:00Z`) - 14 * HOUR; ; moment += 15 * MINUTE) {
      if (dayOf(moment) === day && clock.format(moment) >= '03:00') return moment;
    }
  };
  /** The last sign of life of the check that is running, where a server has stopped in it. */
  let silentSince: number | null = null;
  const begin = (check: Check) => {
    silentSince = null;
    Object.assign(check, { status: 'running', begunAt: now(), begun: check.begun + 1 });
  };
  /** Counts as stopped after ten minutes without a sign of life. */
  const hasStopped = () => silentSince !== null && now() >= silentSince + 10 * MINUTE;
  /** One that was begun three times and stopped each time has failed. The next look of the job or the next *Check Now* writes it. */
  const giveUp = () => {
    if (hasStopped() && running().begun >= 3) fail();
  };
  /** One look of the job: the nightly check when it is time, a word about one that is late, and it begins what waits. */
  const lookAround = () => {
    const today = dayOf(now());
    giveUp();
    checks = checks.filter((one) => isWorkedOn(one) || one.askedAt > now() - 400 * DAY);
    if (lastNight !== today && now() >= nightOf(today)) {
      lastNight = today;
      ask('night', null);
    }
    const check = newest();
    if (!check || !isWorkedOn(check)) return;
    if (isLate(check)) tellAll('the check is late', check);
    if (check.status === 'waiting' || hasStopped()) begin(check);
  };
  const tell = (notice: CheckNotice) => void notices.push(notice);
  const tellAll = (what: CheckNotice['what'], { number }: Check) => {
    if (!isTold) for (const to of ['stock manager', 'accounts manager', 'administrators'] as const) tell({ to, what, check: number });
    isTold = true;
  };
  const running = () => known(checks.find(({ status }) => status === 'running'), 'a check that is running');
  const follow = () => {
    if (followedBy === undefined) return;
    const by = followedBy;
    followedBy = undefined;
    ask('button', by);
  };

  /** Everything that a check looks at now, with what differs. */
  const lookAtAll = (check: Check) => {
    const looked = new Set<string>();
    const found: Pick<Difference, 'of' | 'on' | 'kept' | 'workedOut'>[] = [];
    const waits = new Set(stock.costs.installed ? costs.notValued() : []);
    const open = differences.flatMap(({ status, on }) => (status === 'open' && !('document' in on) ? [on] : []));
    const sources = new Set(records().map(nameOn));
    const all = new Map([...[...beside.values()].map(({ on }) => on), ...open, ...records()].map((on) => [nameOn(on), on]));
    for (const on of all.values()) {
      // The costing job may not have seen a posting of the item yet.
      if ('costsOf' in on && waits.has(on.costsOf)) continue;
      for (const [of, source] of Object.entries(numbersOn(on)) as [KeptNumber, bigint][]) {
        looked.add(keyFor(of, on));
        const kept = keptOf(of, on, source);
        // Where neither a record nor a source is there, nothing is missing.
        if (kept !== source && (kept !== null || sources.has(nameOn(on)))) found.push({ of, on, kept: kept === null ? null : formatDecimal(kept), workedOut: formatDecimal(source) });
      }
    }
    const since = done().at(-1)?.begunAt ?? null;
    for (const one of lines()) {
      const { postedAt } = ledger.find(({ document }) => document === one.document) ?? { postedAt: 0 };
      if (!check.allLines && since !== null && postedAt < since - 2 * MINUTE) continue;
      const on = { document: one.document, line: one.line };
      looked.add(keyFor('document line', on));
      const differs = lineDiffers(one);
      if (differs) found.push({ of: 'document line', on, ...differs });
    }
    return { looked, found };
  };
  const finish = () => {
    const check = running();
    // It can write nothing any more.
    if (silentSince !== null) return;
    const { looked, found } = lookAtAll(check);
    const openOnes = differences.filter(({ status }) => status === 'open');
    const isIn = (one: Difference) => found.find(({ of, on }) => keyFor(of, on) === keyFor(one.of, one.on));
    for (const one of openOnes) {
      const again = isIn(one);
      if (again) Object.assign(one, { kept: again.kept, workedOut: again.workedOut });
      else if (looked.has(keyFor(one.of, one.on))) one.status = 'gone';
    }
    const news = found.filter(({ of, on }) => !openOnes.some((one) => keyFor(one.of, one.on) === keyFor(of, on))).map((one, index): Difference => ({
      number: differences.length + index + 1, ...one, whose: whoseIs(one.of), foundBy: check.number, foundAt: now(), status: 'open', rebuiltBy: null, rebuiltAt: null, note: null,
    }));
    differences.push(...news);
    Object.assign(check, { status: 'done', endedAt: now(), found: found.length });
    isTold = false;
    const first = (some: Difference[], seesMoney: boolean) => some.slice(0, 3)
      .map(({ of, on, kept, workedOut: right, whose }) => (seesMoney || whose === 'stock' ? { of, on, kept, workedOut: right } : { of, on }));
    for (const [to, whose] of [['stock manager', 'stock'], ['accounts manager', 'money']] as const) {
      const its = news.filter((one) => one.whose === whose);
      if (its.length > 0) tell({ to, what: 'differences', check: check.number, new: its.length, first: first(its, true) });
    }
    if (news.length > 0) tell({ to: 'administrators', what: 'differences', check: check.number, new: news.length, first: first(news, false) });
    follow();
  };
  const fail = () => {
    const check = running();
    silentSince = null;
    Object.assign(check, { status: 'failed', endedAt: now() });
    tellAll('the check failed', check);
    follow();
  };

  // ---- Rebuild from the Ledger (rule 406) ----

  const rebuildOne = (one: Difference, note: string, by: PermissionSet[]): string | null => {
    if (!may(by, `rebuild ${one.whose}`)) return `it is of ${one.whose}`;
    if (one.status !== 'open') return `it is ${one.status}`;
    if (one.of === 'document line' || 'document' in one.on) return 'a line and the ledger are two records of the same: neither is a sum';
    const { of, on } = one;
    const [source, kept] = [workedOut(of, on), keptOf(of, on)];
    if (kept === null && !isPlace(on)) return 'the record is missing';
    if (isPlace(on)) {
      const after = (['on hand', 'waiting', 'held'] as const).map((each) => (each === of ? source : keptOf(each, on) ?? 0n));
      if (after[0] < 0n || after[0] < after[1] + after[2]) return 'the ledger itself is wrong: ask whoever looks after the system';
    }
    if ('openItem' in on && of === 'open') {
      const { amount } = owed.itemOf(on.openItem);
      if (amount > 0n ? source < 0n || source > amount : source > 0n || source < amount) return 'the entries are wrong: ask whoever looks after the system';
    }
    Object.assign(one, { rebuiltBy: who(), rebuiltAt: now(), note, kept: kept === null ? null : formatDecimal(kept), workedOut: formatDecimal(source) });
    if ('costsOf' in on) {
      toValue.push(one);
      return null;
    }
    beside.delete(keyFor(of, on));
    one.status = 'rebuilt';
    // The balance is there now, with whatever else it keeps at zero.
    if (kept === null) for (const each of ['on hand', 'waiting', 'held'] as const) delete beside.get(keyFor(each, on))?.missing;
    return null;
  };
  /** The costing job values the items anew from the first day that no closing holds. What was wrong before stays, and stays open. */
  const valued = () => {
    for (const one of toValue.splice(0)) {
      const key = keyFor(one.of, one.on);
      const { costsOf } = one.on as { costsOf: string };
      const closed = stock.accountsClosedThrough();
      for (const of of ['quantity', 'value'] as const) if ((beside.get(keyFor(of, { costsOf }))?.day ?? '') > closed) beside.delete(keyFor(of, { costsOf }));
      if (!beside.has(key) && one.status === 'open') one.status = 'rebuilt';
    }
  };

  // ---- A closing (rule 403) ----

  const closing = (what: Closing['what'], through: Day, anyway: boolean) => {
    if (!isInstalled || through <= (what === 'stock' ? stock.closedThrough() : stock.accountsClosedThrough())) return () => {};
    const last = newest();
    const noCheck = !done().some(({ endedAt }) => endedAt! > now() - DAY);
    const isAsked = noCheck && !(last && (last.status === 'failed' || (isWorkedOn(last) && isLate(last))));
    if (isAsked) ask('closing', who());
    const open = differences.filter(({ status, whose }) => status === 'open' && (what === 'accounts' || whose === 'stock')).length;
    const waiting = corrections(what, through);
    const details = { differences: open, corrections: waiting, noCheck, asked: isAsked };
    if (isAsked) refuse(403, 'Nothing has checked the balances in the last 24 hours. A check was asked for: try again in some minutes', { closing: details });
    if (!anyway && (noCheck || open > 0 || waiting.length > 0)) {
      refuse(403, `${[...(noCheck ? ['the last check has not ended'] : []), ...(open > 0 ? [`${open} differences are open`] : []), ...waiting.map((id) => `${id} is not posted`)].join('; ')}: *Close anyway*`, { closing: details });
    }
    return () => void closings.push({ what, through, anyway: anyway ? who() : null, differences: open, corrections: waiting.length, noCheck });
  };

  // ---- A reminder to close (rule 411) ----

  const openSince = (what: Closing['what']): Day | null => {
    const after = settings[what];
    const closed = what === 'stock' ? stock.closedThrough() : stock.accountsClosedThrough();
    // No row of the value ledger is dated before its row of the stock ledger.
    const first = [...ledger, ...(what === 'stock' ? [] : [...owed.books.entries])].map(({ date }) => date).sort(compare)[0];
    const from = closed || first;
    if (after === null || from === undefined || from >= addDays(dayOf(now()), -after)) return null;
    return closed ? addDays(closed, 1) : from;
  };

  Object.assign(stock.checking, {
    closing,
    beside: () => [...beside.values()].flatMap(({ of, on, offset }) => (
      isPlace(on) && (of === 'on hand' || of === 'waiting' || of === 'held') ? [{ of, item: on.item, warehouse: on.warehouse, batch: on.batch ?? null, ...onShelf(on.shelf), quantity: offset }] : [])),
  } satisfies Partial<typeof stock.checking>);

  const calls = {
    /** The part comes to a company that has worked with the earlier stages. From then on a closing asks for a check. */
    install: () => {
      isInstalled = true;
      const today = dayOf(now());
      lastNight = now() >= nightOf(today) ? today : null;
    },

    // ---- What a test changes past every action ----

    /** Writes a kept number. `null`: the record is not there. */
    underneath: (of: KeptNumber, on: KeptOn, value: Decimal | null) => {
      const source = workedOut(of, on);
      const offset = (value === null ? 0n : parseDecimal(value)!) - source;
      if (offset === 0n && value !== null) beside.delete(keyFor(of, on));
      else beside.set(keyFor(of, on), { of, on, offset, ...(value === null ? { missing: source } : {}), ...('costsOf' in on ? { day: dayOf(now()) } : {}) });
    },
    /** Writes a row into the stock ledger. What is kept stays. */
    ledgerRow: (row: Pick<Row, 'item' | 'warehouse'> & Partial<Row> & { value: Decimal }) => {
      const { value, ...given } = row;
      const on = { item: given.item, warehouse: given.warehouse, batch: given.batch ?? null, ...onShelf(given.shelf) };
      const kept = keptOf('on hand', on) ?? 0n;
      const quantity = parseDecimal(value)!;
      ledger.push({ document: 'written underneath', line: 1, reason: 'other', reverses: null, date: dayOf(now()), postedAt: now(), ...given, ...on, quantity });
      calls.underneath('on hand', on, formatDecimal(kept));
    },
    /** Writes an entry on an open item. What is kept stays. */
    entry: (openItem: string, amount: Decimal) => {
      const kept = keptOf('open', { openItem }) ?? 0n;
      owed.books.entries = [...owed.books.entries, { item: openItem, date: dayOf(now()), amount: parseDecimal(amount)!, kind: 'matched', match: null, reason: null, reverses: null }];
      calls.underneath('open', { openItem }, formatDecimal(kept));
    },
    /** Changes what a line of a posted document says. The rules of the other parts go on with what was posted. */
    documentLine: (on: DocumentLineOn, says: Partial<SaidOfLine>) => void changedLines.set(nameOn(on), { ...on, says }),

    // ---- The job and the buttons ----

    checkNow: (by = ADMINISTRATOR) => answer((): Done => {
      allow(by, 'check now');
      giveUp();
      return { check: ask('button', who()).number };
    }),
    /** One look of the job. It begins what waits, also a check that a server stopped in, and `finish` ends it. */
    lookAround,
    finish,
    fail,
    /** The server stops in it, just after a sign of life. */
    stop: () => {
      running();
      silentSince = now();
    },
    /** The job works until nothing is left to do. */
    run: () => {
      lookAround();
      while (silentSince === null && checks.some(({ status }) => status === 'running')) {
        finish();
        lookAround();
      }
    },
    /** Of differences by their numbers. The note is asked for. */
    rebuild: (ticked: number[], note: string, by = ADMINISTRATOR) => answer((): Done => {
      if (!may(by, 'rebuild stock') && !may(by, 'rebuild money')) allow(by, 'rebuild stock');
      if (note.trim() === '') refuse(406, 'Say why');
      const notRebuilt = ticked.flatMap((number) => {
        const why = rebuildOne(known(differences.find((one) => one.number === number), `difference ${number}`), note, by);
        return why === null ? [] : [{ difference: number, why }];
      });
      if (notRebuilt.length === ticked.length) refuse(406, notRebuilt.map(({ difference, why }) => `${difference}: ${why}`).join('; '), { notRebuilt });
      return notRebuilt.length > 0 ? { notRebuilt } : {};
    }),
    /** For the costing job, which `costs.run` calls. */
    valued,
    /** Rule 411, in days: `null` never reminds. */
    remindAfter: (after: Partial<typeof settings>) => void Object.assign(settings, after),

    // ---- What people see ----

    checks: (by = ADMINISTRATOR) => (may(by, 'read the checks') ? checks.map((one) => ({ ...one })) : []),
    /** The open ones first. */
    differences: (by = ADMINISTRATOR) => [...differences.filter(({ status }) => status === 'open'), ...differences.filter(({ status }) => status !== 'open')]
      .filter(({ whose }) => may(by, `read differences of ${whose}` satisfies Act)).map((one) => structuredClone(one)),
    notices: () => structuredClone(notices),
    closings: () => closings.map((one) => ({ ...one })),
    kept: (of: KeptNumber, on: KeptOn) => {
      const value = keptOf(of, on);
      return value === null ? null : formatDecimal(value);
    },
    /** Every number of rule 401 as its source gives it, for a comparison with what an app keeps. */
    workedOut: () => records().flatMap((on) => (Object.entries(numbersOn(on)) as [KeptNumber, bigint][]).map(([of, value]) => ({ of, on, value: formatDecimal(value) }))),
    /** The lines of documents that rule 401 looks at, with what each says. */
    lines,
    /** Rule 411: since which day it is open, for whoever is reminded, or `null`. */
    openSince: (what: Closing['what'], by: PermissionSet[] = ADMINISTRATOR) => (may(by, what === 'stock' ? 'add a closing' : 'close the accounts') ? openSince(what) : null),
  };
  if (installed) calls.install();
  return calls;
}
