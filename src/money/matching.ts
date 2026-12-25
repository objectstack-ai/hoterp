/**
 * What is owed and how it is settled: open items, their entries, matches, write-offs and their undoing, by rules 56, 59 and 63 to 68 of docs/stages/03/design.md. Everything that writes
 * `erp_receivable`, `erp_payable` and their entries does it with this. The source text goes behind the posting routine (`postingBody`), `ORDERS`, `BEHIND`, `DECIMALS_OF` and `AMOUNTS`.
 * ⛔ Never copy it by hand.
 *
 * A body works out everything in memory, on open items that it holds, and then writes each of them once:
 *
 * ```ts
 * return settle(number, async () => {
 *   …                                                                   // 1. and 2.: see behind.ts
 *   const books = await openBooks('erp_receivable', ids);                // 3. holds these items; or `booksOfDocument`, for a reversal
 *   const item = books.add({ kind: 'bill', party, currency, date, due_date, amount });
 *   books.match(item, books.items.get(ids[0]));
 *   await books.writeItems(source);                                      //    what is left of each, by id, and the new ones
 *   await writeBilled(…);                                                // 4. billed
 *   await books.writeEntries(source);                                    //    and all entries
 * });
 * ```
 *
 * Amounts are numbers in the decimals of the currency, above zero when the customer owes us or we owe the supplier, as in the database. What is matched and written off is given without a sign.
 */
export interface Matching {
  /**
   * Runs `work` in a transaction. When it turns out that other open items are needed than were held, it is undone and starts again: so ⛔ `work` begins with step 1 and keeps nothing outside.
   * `document` is the number that MONEY_BUSY names when that goes on for too long.
   */
  settle<T>(document: string, work: () => Promise<T>): Promise<T>;
  /** Step 3: holds these open items, by id, and reads their entries. */
  openBooks(object: OpenItemObject, ids: (string | null | undefined)[]): Promise<Books>;
  /**
   * Step 3 for who reverses a document: holds its open items, those they are matched with, and those that its posting matched or wrote off (rule 68). Then `reverse`.
   * Only within `settle`.
   */
  booksOfDocument(object: OpenItemObject, document: { source_object: string; source_record: string }): Promise<BooksOfDocument>;
  /** The ids of the deposits for these orders of which something is left, for `openBooks` (rule 67). The orders are held, so nobody posts another one meanwhile. */
  depositsFor(object: OpenItemObject, orders: (string | null | undefined)[]): Promise<string[]>;
  /** Of these items those of a document that was reversed or that reverses another one, by id: nothing else is matched with them or written off (rule 66). The items are held. */
  itemsReversed(items: Iterable<Item>): Promise<Set<string>>;
  /** The day through which accounts are closed, or null. **The card of closing accounts (rule 86) fills this in**; until then nothing is closed. */
  accountsClosedThrough(): Promise<string | null>;
  /** Rule 86: refuses the date of a document in a closed period. */
  refuseClosedAccounts(date: string): Promise<void>;
}
export type OpenItemObject = 'erp_receivable' | 'erp_payable';
export type Item = Record<string, unknown>;
/** The document that writes: `source_document_number` is the number that people see. */
export interface Source {
  source_object: string;
  source_record: string;
  source_document_number: string;
  /** What the other side knows it by: kept on its open items, where a list can show and search it. */
  reference?: string | null;
}
export interface Books {
  /** The items that are held, by id. Their `open_amount` is what is in the database until `writeItems`; `openOn` answers what is left now. */
  items: Map<string, Item>;
  /** The entries that were there of the items held. */
  entries: Record<string, unknown>[];
  openOn(item: Item): number;
  /** A new open item, and its entry *posted*. ⛔ Not for an amount of zero (rule 56). */
  add(item: {
    kind: 'bill' | 'credit' | 'opening' | 'payment' | 'deposit' | 'reversal'; party: string; currency: string; date: string; due_date?: string | null; amount: number;
    /** Of a deposit: the order it is for, and the line of the payment. */
    order?: string | null; source_line_number?: number | null;
  }): Item;
  /**
   * Rule 65: sets one item that is above zero against one that is below, in whatever order they are given: `amount`, but never more than is open on both, and all that is when it is left out.
   * Answers the day it is dated, and null when there was nothing to match: the latest date among all entries of the two, or the first open day when that one is closed.
   */
  match(one: Item, other: Item, amount?: number): string | null;
  /** Rule 64. At most what is open, which the caller has checked. */
  writeOff(item: Item, amount: number, reason: string, date: string): void;
  /**
   * Rule 67: the held deposits pay for the orders of a bill, each for at most the amounts of its lines. `parts` has these in line order, with their tax: the caller works them out, lines
   * without goods included. An order may be there several times; those of the orders come after each other in the order in which they are named first.
   */
  useDeposits(bill: Item, parts: { order: string; amount: number }[]): void;
  /** Rule 66: the opposite of these entries, dated `today`. For a match, both of its entries are given. */
  undo(entries: Record<string, unknown>[], today: string): void;
  /** Step 3: writes what is left of the items, by id, and inserts the new ones, whose document `source` is. */
  writeItems(source?: Source): Promise<void>;
  /**
   * Step 4, last: all entries in the order they came about. `source` is the document that causes them, by which its reversal finds them again. Without one, as for Match and Write Off, each
   * says the document of its own item, and an Undo what the undone entry says.
   */
  writeEntries(source?: Source): Promise<void>;
}
export interface BooksOfDocument extends Books {
  /**
   * Rules 59 and 68: undoes, as of today, every match and write-off that still stands, and then sets each item of the document off against a new one of its reversal,
   * which is dated `date`. A document without an open item, such as a bill of zero, gets none.
   */
  reverse(dates: { date: string; today: string }): void;
}

export const MATCHING = `
let startAgain = false;
const settle = async (document, work) => {
  for (let tries = 1; ; tries++) {
    startAgain = false;
    try {
      return await ctx.api.transaction(work, { require: true });
    } catch (error) {
      if (!startAgain) throw error;
      if (tries === 20) throw { code: 'MONEY_BUSY', params: { document } };
    }
  }
};
const dayIn = (date) => (date ? String(date).slice(0, 10) : null);
const accountsClosedThrough = async () => null;
const refuseClosedAccounts = async (date) => {
  const closed_through = await accountsClosedThrough();
  if (closed_through && date <= closed_through) throw { code: 'ACCOUNTS_CLOSED', params: { date, closed_through } };
};
const ownField = (object) => object.slice('erp_'.length);
const partyField = (object) => (object === 'erp_receivable' ? 'customer' : 'supplier');
/** All entries of which a field has one of these values, however many. */
const entriesWith = async (object, field, values, where = {}) => {
  const found = [];
  for (const some of inChunks([...new Set(values.filter(Boolean))], 100))
    for (let rows; !rows || rows.length === 1000; found.push(...rows))
      rows = await ctx.api.object(object + '_entry').find({
        where: { ...where, [field]: { $in: some }, ...(rows ? { id: { $gt: rows[rows.length - 1].id } } : {}) }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
      });
  return found;
};
/** All entries of the matches that these entries are of. Every organization counts its documents from 1, so another one has matches of the same number. */
const entriesOfMatches = async (object, entries) => {
  const own = new Set(entries.map(({ organization_id }) => organization_id));
  return (await entriesWith(object, 'match_number', entries.map(({ match_number }) => match_number))).filter(({ organization_id }) => own.has(organization_id));
};
const depositsFor = async (object, orders) => {
  const ids = [];
  for (const some of inChunks([...new Set(orders.filter(Boolean))], 100))
    ids.push(...(await ctx.api.object(object).find({ where: { kind: 'deposit', order: { $in: some }, open_amount: { $ne: 0 } }, fields: ['id'], limit: 5000 })).map(({ id }) => id));
  return ids;
};
const itemsReversed = async (items) => {
  const reversed = new Set();
  const all = [...items];
  for (const object of new Set(all.map(({ source_object }) => source_object))) {
    const own = all.filter(({ source_object }) => source_object === object);
    const documents = await byId(object, own.map(({ source_record }) => source_record), ['status']);
    for (const { id, source_record } of own) if (['reversed', 'reversal'].includes(documents.get(source_record)?.status)) reversed.add(id);
  }
  return reversed;
};
const openBooks = async (object, ids) => {
  const items = await takeOpenItems(object, ids);
  const entries = await entriesWith(object, ownField(object), [...items.keys()]);
  return booksOf(object, items, entries, await accountsClosedThrough());
};
const booksOfDocument = async (object, document) => {
  const field = ownField(object);
  const isOwn = (record) => record.source_object === document.source_object && record.source_record === document.source_record;
  const settles = ({ kind, reverses }) => kind !== 'posted' && !reverses;
  // A first look, at entries that are undone as well: it only says what to hold.
  const own = (await ctx.api.object(object).find({ where: document, fields: ['id'], limit: 1000 })).map(({ id }) => id);
  const theirs = [...(await entriesWith(object, field, own)), ...(await entriesWith(object, 'source_record', [document.source_record], { source_object: document.source_object }))].filter(settles);
  const matched = await entriesOfMatches(object, theirs);
  const books = await openBooks(object, [...own, ...[...theirs, ...matched].map((entry) => entry[field])]);
  // Nobody else settles anything of these from here on.
  const undone = new Set(books.entries.map(({ reverses }) => reverses));
  const standing = books.entries.filter((entry) => settles(entry) && !undone.has(entry.id));
  const ofDocument = new Set(standing.filter((entry) => isOwn(entry) || isOwn(books.items.get(entry[field]))));
  // Both entries of a match have its number, and no other match has it.
  const numbers = new Set([...ofDocument].map(({ match_number }) => match_number).filter(Boolean));
  const toUndo = standing.filter((entry) => ofDocument.has(entry) || numbers.has(entry.match_number));
  if (toUndo.filter(({ kind }) => kind === 'matched').length !== 2 * numbers.size) {
    startAgain = true;
    throw { code: 'MONEY_BUSY', params: { document: '' } };
  }
  return { ...books, reverse: ({ date, today }) => {
    books.undo(toUndo, today);
    for (const item of [...books.items.values()].filter(isOwn)) {
      const { currency, order, source_line_number } = item;
      books.match(item, books.add({ kind: 'reversal', party: item[partyField(object)], currency, date, amount: -Number(item.amount), order, source_line_number }));
    }
  } };
};
const booksOf = (object, items, entries, closed_through) => {
  const [field, party] = [ownField(object), partyField(object)];
  const left = new Map(); // in the smallest coin
  const latest = new Map();
  const [added, written] = [[], []];
  const later = (item, date) => { if (!latest.has(item) || latest.get(item) < date) latest.set(item, date); };
  for (const item of items.values()) left.set(item, inCoins(item.open_amount, item.currency));
  for (const entry of entries) later(items.get(entry[field]), dayIn(entry.entry_date));
  const size = (coins) => (coins < 0n ? -coins : coins);
  const enter = (item, coins, entry) => {
    if (entry.kind !== 'posted') left.set(item, left.get(item) + coins);
    later(item, entry.entry_date);
    written.push({ item, amount: fromCoins(coins, item.currency), currency: item.currency, ...entry });
  };
  const openOn = (item) => fromCoins(left.get(item), item.currency);
  const add = ({ kind, party: whose, currency, date, due_date, amount, order, source_line_number }) => {
    const item = { [party]: whose, kind, currency, item_date: date, due_date: due_date ?? null, amount, order: order ?? null, source_line_number: source_line_number ?? null };
    left.set(item, inCoins(amount, currency));
    added.push(item);
    enter(item, left.get(item), { kind: 'posted', entry_date: date });
    return item;
  };
  const match = (one, other, amount) => {
    const [above, below] = left.get(one) > 0n ? [one, other] : [other, one];
    if (!(left.get(above) > 0n && left.get(below) < 0n)) return null;
    const coins = [left.get(above), -left.get(below), ...(amount === undefined ? [] : [inCoins(amount, above.currency)])].reduce((least, some) => (some < least ? some : least));
    if (coins <= 0n) return null;
    let entry_date = latest.get(above) > latest.get(below) ? latest.get(above) : latest.get(below);
    if (closed_through && entry_date <= closed_through) entry_date = new Date(Date.parse(closed_through) + 86_400_000).toISOString().slice(0, 10);
    const matched = { above, below };
    enter(above, -coins, { kind: 'matched', entry_date, matched });
    enter(below, coins, { kind: 'matched', entry_date, matched });
    return entry_date;
  };
  const writeOff = (item, amount, reason, entry_date) => {
    const coins = inCoins(amount, item.currency);
    enter(item, left.get(item) > 0n ? -coins : coins, { kind: 'written_off', reason, entry_date });
  };
  const useDeposits = (bill, parts) => {
    const orders = new Map();
    for (const { order, amount } of parts) if (order) orders.set(order, (orders.get(order) ?? 0n) + inCoins(amount, bill.currency));
    const key = (deposit) => dayIn(deposit.item_date) + ' ' + deposit.source_document_number;
    const deposits = [...items.values()].filter((item) => item.kind === 'deposit' && item[party] === bill[party] && item.currency === bill.currency).sort((a, b) => (key(a) < key(b) ? -1 : 1));
    for (const [order, most] of orders) {
      let still = most;
      for (const deposit of deposits.filter((one) => one.order === order)) {
        const before = left.get(bill);
        if (still > 0n) match(bill, deposit, fromCoins(still, bill.currency));
        still -= before - left.get(bill);
      }
    }
  };
  const undo = (undone, today) => {
    for (const { id, kind, amount, match_number, reason, source_object, source_record, source_document_number, [field]: item } of undone)
      enter(items.get(item), -inCoins(amount, items.get(item).currency), {
        kind, entry_date: today, match_number, reason, reverses: id, source: { source_object, source_record, source_document_number },
      });
  };
  const writeItems = async (source) => {
    for (const item of items.values()) await writeOpen(object, item, openOn(item));
    for (const some of inChunks(added, 100)) {
      const saved = await ctx.api.object(object).insert(some.map((item) => ({ ...item, ...source, open_amount: openOn(item) })));
      // By the line of the payment, since nobody says in which order they are answered. A document has one item without a line at most.
      for (const item of some) Object.assign(item, saved.find((one) => (one.source_line_number ?? null) === item.source_line_number));
    }
  };
  const writeEntries = async (source) => {
    const now = new Date().toISOString();
    // SB-000012/CP-000003, and SB-000012/CP-000003/2 when the two were matched before. The item above zero is held, so nobody else counts at the same time.
    const taken = new Set(entries.map(({ match_number }) => match_number));
    const numbers = new Map();
    const numberOfMatch = (matched) => {
      if (!numbers.has(matched)) {
        const base = [matched.above, matched.below].map((item) => String(item.source_document_number).slice(0, 45)).join('/');
        let number = base;
        for (let again = 2; taken.has(number); again++) number = base + '/' + again;
        taken.add(number);
        numbers.set(matched, number);
      }
      return numbers.get(matched);
    };
    const rows = written.map(({ item, matched, source: undone, ...entry }) => {
      const { source_object, source_record, source_document_number } = source ?? undone ?? item;
      return {
        match_number: matched ? numberOfMatch(matched) : null, ...entry, [field]: item.id, source_object, source_record, source_document_number, posted_by: ctx.user.id, posted_at: now,
      };
    });
    for (const some of inChunks(rows, 100)) await ctx.api.object(object + '_entry').insert(some);
  };
  return { items, entries, openOn, add, match, writeOff, useDeposits, undo, writeItems, writeEntries };
};
`;
