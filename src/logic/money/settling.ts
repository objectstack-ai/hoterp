import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { MANAGERS_REASONS } from '../../objects/write-off-reasons.js';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { inWords, refuseDecimals } from './amounts.js';
import { limitOf } from './approval.js';
import { entriesOfMatches, itemsReversed, openBooks, type Books, type Item } from './matching.js';

/**
 * Match, Write Off and Undo on what is open: rules 64 to 66 of docs/stages/03/design.md. One function for both sides.
 *
 * All that a function holds and writes is held and written by `openBooks` (matching.ts).
 */
const SIDES = {
  sales: { item: 'erp_receivable', entry: 'erp_receivable_entry', open_item: 'receivable', party: 'customer' },
  purchase: { item: 'erp_payable', entry: 'erp_payable_entry', open_item: 'payable', party: 'supplier' },
} as const satisfies Record<Side, unknown>;

/** Whether only the accounts manager writes off for this reason (rule 64). */
export const isForManager = (reason: string | null | undefined) => MANAGERS_REASONS.includes(reason!);
/** Money that a payment took out: to a supplier, in advance too, or back to a customer. What came in has the other sign. */
const tookMoneyOut = (side: Side, { kind, amount }: Item) => (kind === 'payment' || kind === 'deposit') && (side === 'purchase' ? Number(amount) < 0 : Number(amount) > 0);
/**
 * Rules 64 and 66: while large payments need an approval, with zero too, only the accounts manager opens such money again or writes it off. Otherwise a bill could be paid twice and nobody would be asked, or
 * what went out twice would show nowhere as owed.
 */
export const leaveToManager = async (ctx: Ctx, side: Side, items: Item[], reason: 'undoing_payment' | 'writing_off_payment') => {
  if (items.some((item) => tookMoneyOut(side, item)) && !callerMay(ctx, 'erp_manage_money') && (await limitOf(ctx, 'payments')) !== null) throw { code: 'MONEY_FOR_MANAGER', reason };
};
/** To show to a person: in the decimals of the currency, and without the sign. */
export const asText = (amount: unknown, currency: string) => inWords(Math.abs(Number(amount)), currency);
/** Rule 65: by due date, without one by date, then by number; deposits after everything else, those of one payment in line order. */
export const inTurnToPay = <One extends Item>(items: One[]): One[] => {
  const key = (item: One) => [item.kind === 'deposit' ? 1 : 0, dayText(item.due_date ?? item.item_date), item.source_document_number, item.source_line_number ?? 0];
  return items.map((item) => ({ item, key: key(item) })).sort((a, b) => {
    const at = a.key.findIndex((part, i) => part !== b.key[i]);
    return at < 0 ? 0 : a.key[at] < b.key[at] ? -1 : 1;
  }).map(({ item }) => item);
};

/** What of the ticked ones has nothing left to settle: somebody else may have been faster. */
const refuseSettled = async (ctx: Ctx, code: 'NOT_MATCHED' | 'NOT_WRITTEN_OFF', books: Books) => {
  const reversed = await itemsReversed(ctx, books.items.values());
  const found: Finding[] = [];
  for (const item of inTurnToPay([...books.items.values()])) {
    const params = { item: item.source_document_number };
    if (reversed.has(item.id)) found.push({ reason: 'reversed', params });
    else if (books.openOn(item) === 0) found.push({ reason: 'nothing_open', params });
  }
  if (found.length) refuseAll(code, found);
};
const inOwnTransaction = (ctx: Ctx, work: () => Promise<unknown>) => ctx.api.transaction(async () => {
  await work();
  return {};
}, { require: true });

/** Rule 65. */
const match = (ctx: Ctx, side: Side, ticked: string[]) => inOwnTransaction(ctx, async () => {
  const { item: object, party } = SIDES[side];
  const books = await openBooks(ctx, object, ticked);
  const items = [...books.items.values()];
  if (new Set(items.map((item) => item[party])).size > 1) throw { code: 'NOT_MATCHED', reason: 'two_parties' };
  if (new Set(items.map((item) => item.currency)).size > 1) throw { code: 'NOT_MATCHED', reason: 'two_currencies' };
  await refuseSettled(ctx, 'NOT_MATCHED', books);
  const above = inTurnToPay(items.filter((item) => books.openOn(item) > 0));
  const below = inTurnToPay(items.filter((item) => books.openOn(item) < 0));
  if (!above.length || !below.length) throw { code: 'NOT_MATCHED', reason: 'one_side' };
  for (const one of above) for (const other of below) books.match(one, other);
  await books.writeItems();
  await books.writeEntries();
});

/** What a person enters for Write Off. */
interface WriteOff extends Ticked {
  reason: string;
  amount?: number | '' | null;
}
/** Rule 64: all that is still open on each of the ticked ones, or of a single one the amount that is typed. */
const writeOff = async (ctx: Ctx, side: Side, ticked: string[], { reason, amount }: WriteOff) => {
  const today = dayOf(ctx, new Date());
  return inOwnTransaction(ctx, async () => {
    const books = await openBooks(ctx, SIDES[side].item, ticked);
    const items = [...books.items.values()];
    // Before the reason: another one would not help.
    await leaveToManager(ctx, side, items, 'writing_off_payment');
    if (isForManager(reason) && !callerMay(ctx, 'erp_manage_money')) throw { code: 'MONEY_FOR_MANAGER', reason: 'writing_off' };
    await refuseSettled(ctx, 'NOT_WRITTEN_OFF', books);
    const typed = amount === '' ? null : amount ?? null;
    if (typed !== null) {
      if (items.length > 1) throw { code: 'NOT_WRITTEN_OFF', reason: 'one_amount' };
      const [{ currency, source_document_number }] = items;
      const open = books.openOn(items[0]);
      refuseDecimals(typed, currency);
      if (!(typed > 0)) throw { code: 'NOT_WRITTEN_OFF', reason: 'amount' };
      if (typed > Math.abs(open))
        throw { code: 'NOT_WRITTEN_OFF', reason: 'more_than_open', params: { item: source_document_number, amount: asText(typed, currency), open: asText(open, currency) } };
    }
    for (const item of items) books.writeOff(item, typed ?? Math.abs(books.openOn(item)), reason, today);
    await books.writeItems();
    await books.writeEntries();
  });
};

interface NotUndone {
  code: 'NOT_UNDONE' | 'MONEY_FOR_MANAGER';
  /** Of `code`. An entry that is neither a match nor a write-off has none. */
  reason?: string;
  /** The same as a reason of `NONE_UNDONE`, where several are ticked. */
  ticked: string;
  document: string;
}
/** What stands in the way of one of the entries, or nothing. `undone` has the ids of those that are undone already, and `items` what the match or the write-off is of. */
const whyNotUndone = (ctx: Ctx, entry: Row, items: Item[], undone: Set<string>, forManager: (items: Item[]) => boolean): NotUndone | undefined => {
  if (entry.kind === 'posted') return { code: 'NOT_UNDONE', ticked: 'posted', document: entry.source_document_number };
  const refused = (reason: string, document: string = entry.source_document_number): NotUndone => ({ code: 'NOT_UNDONE', reason, ticked: reason, document });
  if (entry.reverses) return refused('is_undo');
  if (undone.has(entry.id)) return refused('already');
  const reversal = items.find(({ kind }) => kind === 'reversal');
  if (reversal) return refused('reversal', (items.find((item) => item !== reversal) ?? reversal).source_document_number);
  if (entry.kind === 'written_off' && isForManager(entry.reason) && !callerMay(ctx, 'erp_manage_money')) return { ...refused('undoing'), code: 'MONEY_FOR_MANAGER' };
  if (entry.kind === 'matched' && forManager(items)) return { ...refused('undoing_payment'), code: 'MONEY_FOR_MANAGER' };
};

/**
 * Rule 66, for all that is ticked or for none of it. The two entries of a match never change, so what has to be held is known from the start. Somebody may have ticked both: then it is one match.
 */
const undo = (ctx: Ctx, side: Side, ticked: string[]) => inOwnTransaction(ctx, async () => {
  const { item: object, entry: entries, open_item } = SIDES[side];
  const found = await rowsById(ctx, entries, ticked);
  if (ticked.some((id) => !found.has(id))) throw { code: 'DOCUMENT_NOT_FOUND' };
  const isMatch = ({ kind, reverses }: Row) => kind === 'matched' && !reverses;
  const ofMatches = new Map<string, Row[]>();
  const matches = [...found.values()].filter(isMatch);
  for (const entry of matches.length ? (await entriesOfMatches(ctx, object, matches)).filter(isMatch) : [])
    ofMatches.set(entry.match_number, [...(ofMatches.get(entry.match_number) ?? []), entry]);
  // One entry of each match, and all others.
  const wanted = [...new Map([...found.values()].map((entry) => [isMatch(entry) ? `match ${entry.match_number}` : entry.id, entry])).values()];
  const both = (entry: Row) => (isMatch(entry) ? ofMatches.get(entry.match_number)! : [entry]);

  const books = await openBooks(ctx, object, wanted.flatMap(both).map((one) => one[open_item]));
  const undone = new Set(books.entries.map(({ reverses }) => reverses as string));
  const asks = !callerMay(ctx, 'erp_manage_money') && (await limitOf(ctx, 'payments')) !== null;
  const forManager = (items: Item[]) => asks && items.some((item) => tookMoneyOut(side, item));
  const refused = wanted.flatMap((entry) => {
    const why = whyNotUndone(ctx, entry, both(entry).map((one) => books.items.get(one[open_item])!), undone, forManager);
    return why ? [{ ...why, entry: (entry.match_number as string | null) ?? entry.source_document_number }] : [];
  });
  if (refused.length && wanted.length === 1) {
    const [{ code, reason, document }] = refused;
    throw { code, ...(reason ? { reason } : {}), params: { document } };
  }
  if (refused.length) {
    // The two entries of an Undo say the same.
    const found = new Map(refused.map((one) => [one.ticked + ' ' + one.entry, { reason: one.ticked, params: { entry: one.entry, document: one.document } }]));
    refuseAll('NONE_UNDONE', [...found.values()], {}, null);
  }
  books.undo(wanted.flatMap(both), dayOf(ctx, new Date()));
  await books.writeItems();
  await books.writeEntries();
});

const mayMatch = <C extends Parameters<typeof tickedOf>[1]>(input: Ticked, ctx: C) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  return ticked;
};
export const matchReceivables = async (input: Ticked, ctx: ActionContext<'erp_receivable', unknown>) => match(ctx, 'sales', mayMatch(input, ctx));
export const matchPayables = async (input: Ticked, ctx: ActionContext<'erp_payable', unknown>) => match(ctx, 'purchase', mayMatch(input, ctx));
export const writeOffReceivables = async (input: WriteOff, ctx: ActionContext<'erp_receivable', unknown>) => writeOff(ctx, 'sales', mayMatch(input, ctx), input);
export const writeOffPayables = async (input: WriteOff, ctx: ActionContext<'erp_payable', unknown>) => writeOff(ctx, 'purchase', mayMatch(input, ctx), input);
export const undoReceivableEntry = async (input: Ticked, ctx: ActionContext<'erp_receivable_entry', unknown>) => undo(ctx, 'sales', mayMatch(input, ctx));
export const undoPayableEntry = async (input: Ticked, ctx: ActionContext<'erp_payable_entry', unknown>) => undo(ctx, 'purchase', mayMatch(input, ctx));
