import { accountsClosedThrough, dayAfter } from '../accounts/closed.js';
import { fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { inChunks, rowsById } from '../records.js';
import { takeOpenItems, writeOpen, type OpenItemObject, type Settled } from './behind.js';

/**
 * What is owed and how it is settled: open items, their entries, matches, write-offs and their undoing, by rules 56, 59 and 63 to 68 of docs/stages/03/design.md. Everything that writes
 * `erp_receivable`, `erp_payable` and their entries does it with this. ⛔ Never write them by hand.
 *
 * An action works out everything in memory, on open items that it holds, and then writes each of them once:
 *
 * ```ts
 * return settle(ctx, number, async (startAgain) => {
 *   …                                                                    // 1. and 2.: see behind.ts
 *   const books = await openBooks(ctx, 'erp_receivable', ids);            // 3. holds these items; or `booksOfDocument`, for a reversal
 *   const item = books.add({ kind: 'bill', party, currency, date, due_date, amount });
 *   books.match(item, books.items.get(ids[0]));
 *   await books.writeItems(source);                                       //    what is left of each, by id, and the new ones
 *   await writeBilled(…);                                                 // 4. billed
 *   await books.writeEntries(source);                                     //    and all entries
 * });
 * ```
 *
 * Amounts are numbers in the decimals of the currency, above zero when the customer owes us or we owe the supplier, as in the database. What is matched and written off is given without a sign.
 */
export type Item = Record<string, any>;
/** The document that writes: `source_document_number` is the number that people see. */
export interface Source {
  source_object: string;
  source_record: string;
  source_document_number: string;
  /** What the other side knows it by: kept on its open items, where a list can show and search it. */
  reference?: string | null;
}
export interface NewItem {
  kind: 'bill' | 'credit' | 'opening' | 'payment' | 'deposit' | 'reversal';
  party: string;
  currency: string;
  date: string;
  due_date?: string | null;
  amount: number;
  /** Of a deposit: the order it is for, and the line of the payment. */
  order?: string | null;
  source_line_number?: number | null;
}
interface Matched {
  above: Item;
  below: Item;
}
interface Entry {
  kind: 'posted' | 'matched' | 'written_off';
  entry_date: string;
  matched?: Matched;
  /** The other item of a match. */
  other?: Item;
  match_number?: string | null;
  reason?: string | null;
  reverses?: string;
  source?: Source;
}

/**
 * Runs `work` in a transaction. When it turns out that other open items are needed than were held, `work` calls `startAgain`: all is undone and `work` runs anew. So ⛔ it begins with step 1 and
 * keeps nothing outside. `document` is the number that MONEY_BUSY names when that goes on for too long.
 */
export const settle = async <T>(ctx: Ctx, document: string, work: (startAgain: () => never) => Promise<T>): Promise<T> => {
  for (let tries = 1; ; tries++) {
    let again = false;
    try {
      return await ctx.api.transaction(() => work(() => {
        again = true;
        throw { code: 'MONEY_BUSY', params: { document } };
      }), { require: true });
    } catch (error) {
      if (!again) throw error;
      if (tries === 20) throw { code: 'MONEY_BUSY', params: { document } };
    }
  }
};

const ownField = (object: OpenItemObject) => object.slice('erp_'.length);
const partyField = (object: OpenItemObject) => (object === 'erp_receivable' ? 'customer' : 'supplier');
/** All entries of which a field has one of these values, however many. */
const entriesWith = async (ctx: Ctx, object: OpenItemObject, field: string, values: (string | null | undefined)[], where = {}) => {
  const found: Row[] = [];
  for (const some of inChunks([...new Set(values.filter(Boolean))], 100))
    for (let rows: Row[] | undefined; !rows || rows.length === 1000; found.push(...rows)) {
      const after: object = rows ? { id: { $gt: rows[rows.length - 1].id } } : {};
      rows = (await rowsOf(ctx, `${object}_entry`).find({ where: { ...where, [field]: { $in: some }, ...after }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[];
    }
  return found;
};
/** All entries of the matches that these entries are of. Every organization counts its documents from 1, so another one has matches of the same number. */
export const entriesOfMatches = async (ctx: Ctx, object: OpenItemObject, entries: Row[]) => {
  const own = new Set(entries.map(({ organization_id }) => organization_id));
  return (await entriesWith(ctx, object, 'match_number', entries.map(({ match_number }) => match_number))).filter(({ organization_id }) => own.has(organization_id));
};

/** The ids of the deposits for these orders of which something is left, for `openBooks` (rule 67). The orders are held, so nobody posts another one meanwhile. */
export const depositsFor = async (ctx: Ctx, object: OpenItemObject, orders: (string | null | undefined)[]) => {
  const ids: string[] = [];
  for (const some of inChunks([...new Set(orders.filter(Boolean))], 100))
    ids.push(...(await rowsOf(ctx, object).find({ where: { kind: 'deposit', order: { $in: some }, open_amount: { $ne: 0 } }, fields: ['id'], limit: 5000 })).map(({ id }) => id as string));
  return ids;
};

/** Of these items those of a document that was reversed or that reverses another one, by id: nothing else is matched with them or written off (rule 66). The items are held. */
export const itemsReversed = async (ctx: Ctx, items: Iterable<Item>) => {
  const reversed = new Set<string>();
  const all = [...items];
  for (const object of new Set(all.map(({ source_object }) => source_object as string))) {
    const own = all.filter(({ source_object }) => source_object === object);
    const documents = await rowsById(ctx, object, own.map(({ source_record }) => source_record), ['status']);
    for (const { id, source_record } of own) if (['reversed', 'reversal'].includes(documents.get(source_record)?.status)) reversed.add(id);
  }
  return reversed;
};

/** Step 3: holds these open items, by id, and reads their entries. */
export const openBooks = async (ctx: Ctx, object: OpenItemObject, ids: (string | null | undefined)[]) => {
  const items = await takeOpenItems(ctx, object, ids.filter((id): id is string => Boolean(id)));
  const entries = await entriesWith(ctx, object, ownField(object), [...items.keys()]);
  return booksOf(ctx, object, items, entries, await accountsClosedThrough(ctx));
};
export type Books = Awaited<ReturnType<typeof openBooks>>;
/** What a reversal undoes and Post of the same document does not do again (rule 408 of docs/stages/07/design.md): the documents that are open again, and whether something was written off. */
export interface Undone {
  matches: string[];
  written_off: boolean;
}

/**
 * Step 3 for who reverses a document: holds its open items, those they are matched with, and those that its posting matched or wrote off (rule 68). Then `reverse`. Only within `settle`, which gives
 * `startAgain`.
 */
export const booksOfDocument = async (ctx: Ctx, object: OpenItemObject, document: Omit<Source, 'source_document_number'>, startAgain: () => never) => {
  const field = ownField(object);
  const isOwn = (record: Item) => record.source_object === document.source_object && record.source_record === document.source_record;
  const settles = ({ kind, reverses }: Row) => kind !== 'posted' && !reverses;
  // A first look, at entries that are undone as well: it only says what to hold.
  const own = (await rowsOf(ctx, object).find({ where: { ...document }, fields: ['id'], limit: 1000 })).map(({ id }) => id as string);
  const theirs = [...(await entriesWith(ctx, object, field, own)), ...(await entriesWith(ctx, object, 'source_record', [document.source_record], { source_object: document.source_object }))].filter(settles);
  const matched = await entriesOfMatches(ctx, object, theirs);
  const books = await openBooks(ctx, object, [...own, ...[...theirs, ...matched].map((entry) => entry[field])]);
  // Nobody else settles anything of these from here on.
  const undone = new Set(books.entries.map(({ reverses }) => reverses));
  const standing = books.entries.filter((entry) => settles(entry) && !undone.has(entry.id));
  const ofDocument = new Set(standing.filter((entry) => isOwn(entry) || isOwn(books.items.get(entry[field])!)));
  // Both entries of a match have its number, and no other match has it.
  const numbers = new Set([...ofDocument].map(({ match_number }) => match_number).filter(Boolean));
  const toUndo = standing.filter((entry) => ofDocument.has(entry) || numbers.has(entry.match_number));
  if (toUndo.filter(({ kind }) => kind === 'matched').length !== 2 * numbers.size) startAgain();
  const isMatch = ({ kind }: Row) => kind === 'matched';
  return {
    ...books,
    undone: {
      // The other item of each match that nobody's posting of this document made: the document matched by itself what it names, and does so again.
      matches: [...new Set(toUndo.filter((entry) => isMatch(entry) && !isOwn(entry)).map((entry) => books.items.get(entry[field])!).filter((item) => !isOwn(item)).map((item) => item.source_document_number as string))].sort(),
      // A posting writes off on what its lines name, and never on its own item: that was the button, whose entries have the source of the item.
      written_off: toUndo.some((entry) => !isMatch(entry) && (!isOwn(entry) || isOwn(books.items.get(entry[field])!))),
    },
    /**
     * Rules 59 and 68: undoes, as of today, every match and write-off that still stands, and then sets each item of the document off against a new one of its reversal, which is dated `date`.
     * A document without an open item, such as a bill of zero, gets none.
     */
    reverse: ({ date, today }: { date: string; today: string }) => {
      books.undo(toUndo, today);
      for (const item of [...books.items.values()].filter(isOwn)) {
        const { currency, order, source_line_number } = item;
        books.match(item, books.add({ kind: 'reversal', party: item[partyField(object)], currency, date, amount: -Number(item.amount), order, source_line_number }));
      }
    },
  };
};

const PARTS = ['paid_amount', 'credited_amount', 'written_off_amount'] as const;
type Part = (typeof PARTS)[number];
const isMoney = (item: Item) => item.kind === 'payment' || item.kind === 'deposit';
/** What a settled part counts as. A document and its reversal settle each other with nothing: the bill is *Reversed*, and not paid or credited. */
const partOf = (item: Item, { kind, other }: Entry): Part | undefined => {
  if (kind === 'written_off') return 'written_off_amount';
  if (!other || item.kind === 'reversal' || other.kind === 'reversal') return undefined;
  return isMoney(item) || isMoney(other) ? 'paid_amount' : 'credited_amount';
};
/** Whether a bill is paid, in one word. Nothing for a credit or a payment, and nothing for a bill that was reversed. What is paid in part and credited for the rest is paid. */
export const paymentStateOf = (item: Item, left: bigint, parts: Record<Part, bigint>) => {
  if (!['bill', 'opening'].includes(item.kind) || Number(item.amount) <= 0) return null;
  if (left > 0n) return parts.paid_amount ? 'partly_paid' : 'open';
  return parts.paid_amount ? 'paid' : parts.credited_amount ? 'credited' : parts.written_off_amount ? 'written_off' : null;
};

const booksOf = (ctx: Ctx, object: OpenItemObject, items: Map<string, Item>, entries: Row[], closed_through: string | null) => {
  const [field, party] = [ownField(object), partyField(object)];
  const left = new Map<Item, bigint>(); // in the smallest coin
  const settled = new Map<Item, Record<Part, bigint>>();
  const latest = new Map<Item, string>();
  const added: Item[] = [];
  const written: ({ item: Item; amount: number; currency: string } & Entry)[] = [];
  const later = (item: Item, date: string) => { if (!latest.has(item) || latest.get(item)! < date) latest.set(item, date); };
  const begin = (item: Item, open: unknown) => {
    left.set(item, inCoins(open, item.currency));
    settled.set(item, Object.fromEntries(PARTS.map((part) => [part, inCoins(item[part] ?? 0, item.currency)])) as Record<Part, bigint>);
  };
  for (const item of items.values()) begin(item, item.open_amount);
  for (const entry of entries) later(items.get(entry[field])!, dayText(entry.entry_date));
  const enter = (item: Item, coins: bigint, entry: Entry) => {
    if (entry.kind !== 'posted') {
      left.set(item, left.get(item)! + coins);
      const part = partOf(item, entry);
      if (part) settled.get(item)![part] -= coins;
    }
    later(item, entry.entry_date);
    written.push({ item, amount: fromCoins(coins, item.currency), currency: item.currency, ...entry });
  };
  const openOn = (item: Item) => fromCoins(left.get(item)!, item.currency);
  const settledOn = (item: Item): Settled => {
    const parts = settled.get(item)!;
    return { ...(Object.fromEntries(PARTS.map((part) => [part, fromCoins(parts[part], item.currency)])) as Record<Part, number>), payment_state: paymentStateOf(item, left.get(item)!, parts) };
  };

  /** A new open item, and its entry *posted*. ⛔ Not for an amount of zero (rule 56). */
  const add = ({ kind, party: whose, currency, date, due_date, amount, order, source_line_number }: NewItem): Item => {
    const item: Item = { [party]: whose, kind, currency, item_date: date, due_date: due_date ?? null, amount, order: order ?? null, source_line_number: source_line_number ?? null };
    begin(item, amount);
    added.push(item);
    enter(item, left.get(item)!, { kind: 'posted', entry_date: date });
    return item;
  };

  /**
   * Rule 65: sets one item that is above zero against one that is below, in whatever order they are given: `amount`, but never more than is open on both, and all that is when it is left out.
   * Answers the day it is dated, and null when there was nothing to match: the latest date among all entries of the two, or the first open day when that one is closed.
   */
  const match = (one: Item, other: Item, amount?: number): string | null => {
    const [above, below] = left.get(one)! > 0n ? [one, other] : [other, one];
    if (!(left.get(above)! > 0n && left.get(below)! < 0n)) return null;
    const coins = [left.get(above)!, -left.get(below)!, ...(amount === undefined ? [] : [inCoins(amount, above.currency)])].reduce((least, some) => (some < least ? some : least));
    if (coins <= 0n) return null;
    let entry_date = latest.get(above)! > latest.get(below)! ? latest.get(above)! : latest.get(below)!;
    if (closed_through && entry_date <= closed_through) entry_date = dayAfter(closed_through);
    const matched = { above, below };
    enter(above, -coins, { kind: 'matched', entry_date, matched, other: below });
    enter(below, coins, { kind: 'matched', entry_date, matched, other: above });
    return entry_date;
  };

  /** Rule 64. At most what is open, which the caller has checked. */
  const writeOff = (item: Item, amount: number, reason: string, entry_date: string) => {
    const coins = inCoins(amount, item.currency);
    enter(item, left.get(item)! > 0n ? -coins : coins, { kind: 'written_off', reason, entry_date });
  };

  /**
   * Rule 67: the held deposits pay for the orders of a bill, each for at most the amounts of its lines. `parts` has these in line order, with their tax: the caller works them out, lines
   * without goods included. An order may be there several times; those of the orders come after each other in the order in which they are named first.
   */
  const useDeposits = (bill: Item, parts: { order: string; amount: number }[]) => {
    const orders = new Map<string, bigint>();
    for (const { order, amount } of parts) if (order) orders.set(order, (orders.get(order) ?? 0n) + inCoins(amount, bill.currency));
    const key = (deposit: Item) => dayText(deposit.item_date) + ' ' + deposit.source_document_number;
    const deposits = [...items.values()].filter((item) => item.kind === 'deposit' && item[party] === bill[party] && item.currency === bill.currency).sort((a, b) => (key(a) < key(b) ? -1 : 1));
    for (const [order, most] of orders) {
      let still = most;
      for (const deposit of deposits.filter((one) => one.order === order)) {
        const before = left.get(bill)!;
        if (still > 0n) match(bill, deposit, fromCoins(still, bill.currency));
        still -= before - left.get(bill)!;
      }
    }
  };

  /** Rule 66: the opposite of these entries, dated `today`. For a match, both of its entries are given. */
  const undo = (undone: Row[], today: string) => {
    // Both entries of a match have its number.
    const items_of = new Map<string, string[]>();
    for (const { kind, match_number, [field]: whose } of undone) if (kind === 'matched') items_of.set(match_number, [...(items_of.get(match_number) ?? []), whose]);
    for (const entry of undone) {
      const { id, kind, amount, match_number, reason, source_object, source_record, source_document_number, [field]: whose } = entry;
      const item = items.get(whose)!;
      enter(item, -inCoins(amount, item.currency), { kind, entry_date: today, match_number, reason, reverses: id, other: items.get(items_of.get(match_number)?.find((one) => one !== whose) ?? ''), source: { source_object, source_record, source_document_number } });
    }
  };

  /** Step 3: writes what is left of the items, by id, and inserts the new ones, whose document `source` is. */
  const writeItems = async (source?: Source) => {
    for (const item of items.values()) await writeOpen(ctx, object, item as Row, openOn(item), settledOn(item));
    for (const some of inChunks(added, 100)) {
      const saved = (await rowsOf(ctx, object).insert(some.map((item) => ({ ...item, ...source, open_amount: openOn(item), ...settledOn(item) })))) as Row[];
      // By the line of the payment, since nobody says in which order they are answered. A document has one item without a line at most.
      for (const item of some) Object.assign(item, saved.find((one) => (one.source_line_number ?? null) === item.source_line_number));
    }
  };

  /**
   * Step 4, last: all entries in the order they came about. `source` is the document that causes them, by which its reversal finds them again. Without one, as for Match and Write Off, each
   * says the document of its own item, and an Undo what the undone entry says.
   */
  const writeEntries = async (source?: Source) => {
    const now = new Date().toISOString();
    // SB-000012/CP-000003, and SB-000012/CP-000003/2 when the two were matched before. The item above zero is held, so nobody else counts at the same time.
    const taken = new Set(entries.map(({ match_number }) => match_number));
    const numbers = new Map<Matched, string>();
    const numberOfMatch = (matched: Matched) => {
      if (!numbers.has(matched)) {
        const base = [matched.above, matched.below].map((item) => String(item.source_document_number).slice(0, 45)).join('/');
        let number = base;
        for (let again = 2; taken.has(number); again++) number = base + '/' + again;
        taken.add(number);
        numbers.set(matched, number);
      }
      return numbers.get(matched)!;
    };
    const rows = written.map(({ item, matched, other, source: undone, ...entry }) => {
      const { source_object, source_record, source_document_number } = source ?? undone ?? (item as unknown as Source);
      return {
        match_number: matched ? numberOfMatch(matched) : null, ...entry, [field]: item.id, settled_with: other?.id ?? null, source_object, source_record, source_document_number, posted_by: ctx.user!.id, posted_at: now,
      };
    });
    for (const some of inChunks(rows, 100)) await rowsOf(ctx, `${object}_entry`).insert(some);
  };

  return {
    /** The items that are held, by id. Their `open_amount` is what is in the database until `writeItems`; `openOn` answers what is left now. */
    items,
    /** The entries that were there of the items held. */
    entries,
    openOn, add, match, writeOff, useDeposits, undo, writeItems, writeEntries,
  };
};
