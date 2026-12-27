import { fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { compare, rowsById } from '../records.js';
import { daysOverdue, OPEN_ITEMS, openOn, steady, type MoneySide, type Open } from './open-items.js';

/**
 * A statement: rule 84 of docs/stages/03/design.md. The balance before the period, every bill, credit, payment, write-off and Undo of a write-off in it with the balance after each, and what is open at the
 * end. Matches change no balance and do not appear.
 */
export interface StatementOf {
  side: MoneySide;
  party: string;
  currency: string;
  from: string;
  to: string;
}
/** What a line of a statement stands for: the kinds of open items, a write-off, and one that was undone. */
export type StatementKind = 'bill' | 'credit' | 'opening' | 'payment' | 'reversal' | 'written_off' | 'write_off_undone';
interface Line {
  date: string;
  document: string;
  kind: StatementKind;
  /** The number that the other side knows it by. */
  reference: string | null;
}
export interface Statement {
  before: number;
  /** `item` is the open item that the line is about, unless it is about several, or about a write-off. */
  moved: (Line & { item?: string; amount: number; balance: number })[];
  after: number;
  open: (Line & { item: string; due: string | null; amount: number; open: number; overdue: number })[];
}
/**
 * How the lines of one day stand. A bill that is paid on its day stands before its payment, and a reversal after all that had to be taken back before it. `number` is that of the document by which a line
 * stands: an Undo that a reversal makes stands by the number of the reversal, directly before it. `written` is when the write-off was written that a line is or directly follows.
 */
interface Place {
  rank: 'documents' | 'credits' | 'payments' | 'write_offs' | 'reversed_bills' | 'reversed_payments';
  number: string;
  written: number;
  follows: boolean;
}
const RANKS: Place['rank'][] = ['documents', 'credits', 'payments', 'write_offs', 'reversed_bills', 'reversed_payments'];
const RANK_OF: Record<string, Place['rank']> = { bill: 'documents', opening: 'documents', credit: 'credits', payment: 'payments', deposit: 'payments' };
const byPlace = (a: Place, b: Place) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank) || compare(a.number, b.number) || a.written - b.written || Number(a.follows) - Number(b.follows);
/** More than anybody reads, and about what one press can store. */
export const LONGEST = 2000;

export const statementOf = async (ctx: Ctx, { side, party, currency, from, to }: StatementOf): Promise<Statement> => {
  const { party: field, item: object, link, entry } = OPEN_ITEMS[side];
  const whose = { [field]: party, currency };
  const { before, entries, open } = await steady(ctx, side, { [link]: whose }, async () => {
    const [sum] = await rowsOf(ctx, entry).aggregate({ where: { [link]: whose, entry_date: { $lt: from } }, groupBy: ['currency'], aggregations: [{ function: 'sum', field: 'amount', alias: 'amount' }] });
    const entries = await rowsOf(ctx, entry).find({
      where: { [link]: whose, kind: { $in: ['posted', 'written_off'] }, entry_date: { $gte: from, $lte: to } }, fields: ['id', link, 'kind', 'amount', 'entry_date', 'reverses', 'source_record', 'posted_at'], orderBy: [{ field: 'id', order: 'asc' }], limit: LONGEST + 1,
    }) as Row[];
    if (entries.length > LONGEST) throw { code: 'STATEMENT_TOO_LONG', params: { lines: String(LONGEST) } };
    const open: Open[] = [];
    await openOn(ctx, side, to, whose, (some) => {
      open.push(...some);
      if (open.length > LONGEST) throw { code: 'STATEMENT_TOO_LONG', params: { lines: String(LONGEST) } };
    });
    return { before: inCoins(sum?.amount ?? 0, currency), entries, open };
  });

  const items = await rowsById(ctx, object, entries.map((one) => one[link]), ['kind', 'item_date', 'source_object', 'source_record', 'source_document_number', 'reference']);
  const lineOf = (item: Row): Line => ({
    date: dayText(item.item_date), document: item.source_document_number, kind: item.kind === 'deposit' ? 'payment' : item.kind, reference: item.reference || null,
  });
  // A payment that is for orders has an open item for each of them, and is one payment all the same.
  const documents = new Map<string, Line & { item?: string; coins: bigint; place: Place }>();
  const own = new Map(entries.map((one) => [one.id, one]));
  const reversals = new Map([...items.values()].filter(({ kind }) => kind === 'reversal').map((item) => [item.source_record as string, item]));
  const placeOf = (one: Row, item: Row): Place => {
    const written = new Date(one.posted_at).getTime();
    const ofReversal = (reversal: Row, follows: boolean): Place => ({
      rank: reversal.source_object.endsWith('_payment') ? 'reversed_payments' : 'reversed_bills', number: reversal.source_document_number, written, follows,
    });
    if (one.kind === 'posted') return item.kind === 'reversal' ? ofReversal(item, true) : { rank: RANK_OF[item.kind], number: item.source_document_number, written, follows: false };
    const day = dayText(one.entry_date);
    // What a reversal undoes is undone today, and the reversal itself can have an earlier date. Then it is an Undo like any other.
    const reversal = one.reverses ? reversals.get(one.source_record) : undefined;
    if (reversal && dayText(reversal.item_date) === day) return ofReversal(reversal, false);
    const undone = one.reverses ? own.get(one.reverses) : undefined;
    const follows = Boolean(undone && dayText(undone.entry_date) === day);
    return { rank: 'write_offs', number: item.source_document_number, written: follows ? new Date(undone!.posted_at).getTime() : written, follows };
  };
  for (const one of entries) {
    const item = items.get(one[link])!;
    const posted = one.kind === 'posted';
    const key = posted ? item.source_record : one.id;
    const coins = inCoins(one.amount, currency);
    const known = documents.get(key);
    if (known) Object.assign(known, { coins: known.coins + coins, item: undefined });
    else documents.set(key, { ...lineOf(item), coins, place: placeOf(one, item), ...(posted ? { item: item.id } : { date: dayText(one.entry_date), kind: one.reverses ? 'write_off_undone' : 'written_off' }) });
  }
  let balance = before;
  const moved = [...documents.values()].sort((a, b) => compare(a.date, b.date) || byPlace(a.place, b.place) || compare(a.document, b.document)).map(({ coins, place: _, ...line }) => {
    balance += coins;
    return { ...line, amount: fromCoins(coins, currency), balance: fromCoins(balance, currency) };
  });
  const due = ({ due_date }: Row) => (due_date ? dayText(due_date) : null);
  return {
    before: fromCoins(before, currency), moved, after: fromCoins(balance, currency),
    open: open.map(({ item, coins }) => ({
      ...lineOf(item), item: item.id, due: due(item), amount: Number(item.amount), open: fromCoins(coins, currency), overdue: coins > 0n ? Math.max(0, daysOverdue(due(item) ?? dayText(item.item_date), to)) : 0,
    })).sort((a, b) => compare(a.due ?? a.date, b.due ?? b.date) || compare(a.document, b.document)),
  };
};
