import type { ActionContext } from '@objectstack/spec/ui';
import type { Side } from '../../objects/money.js';
import { refuseClosedAccounts } from '../accounts/closed.js';
import { fromCoins, inCoins } from '../amounts.js';
import { callerMay, rowsOf, type Ctx, type Row } from '../context.js';
import type { AfterReverse, Reversed } from '../correct/correcting.js';
import { dayText } from '../days.js';
import { takeDocument } from '../goods/orders.js';
import { pressedBy } from '../pressed.js';
import { byId, inChunks, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { refuseFuture } from '../stock/posting.js';
import { sayApproval } from './approval-of-drafts.js';
import { APPROVED_CUSTOMER_PAYMENT, APPROVED_SUPPLIER_PAYMENT, askedOfPayment } from './approval-of-payments.js';
import { approvalAtPost, sayNeeded } from './approval-at-post.js';
import { takeBehind } from './behind.js';
import { booksOfDocument, itemsReversed, openBooks, settle, type Item, type Undone } from './matching.js';
import { asText, inTurnToPay, isForManager, leaveToManager } from './settling.js';

/** Post, Reverse and Propose of a payment: rules 61 to 63 and 68 of docs/stages/03/design.md, in the order of *How it is posted*. One function for both sides. */
export const SIDES = {
  sales: { payment: 'erp_customer_payment', field: 'customer_payment', order: 'erp_sales_order', item: 'erp_receivable', open_item: 'receivable', party: 'customer' },
  purchase: { payment: 'erp_supplier_payment', field: 'supplier_payment', order: 'erp_purchase_order', item: 'erp_payable', open_item: 'payable', party: 'supplier' },
} as const satisfies Record<Side, unknown>;
type Of = (typeof SIDES)[Side];

/** Which way the money goes: 1 when it is received from a customer or paid to a supplier, -1 when it goes back. */
const wayOf = ({ kind }: Row) => (['received', 'paid'].includes(kind) ? 1 : -1);
const linesOf = (ctx: Ctx, { payment, field }: Of, id: string) =>
  rowsOf(ctx, `${payment}_line`).find({ where: { [field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 }) as Promise<Row[]>;

/** A line that settles an open item, and how much of it is left to set against others. */
interface Settling {
  line: Row;
  item: Item;
  coins: bigint;
}

/**
 * Rules 62 to 64. The lines are read after the payment has been taken: from then on nobody changes them (rule 8).
 *
 * What the payment settles comes in line order, each first from what is used, in line order too, and then from the payment itself.
 */
const postPayment = (ctx: Ctx, side: Side, { id, number }: { id: string; number: string }) => sayNeeded(ctx, SIDES[side].payment, id, () => settle(ctx, number, async () => {
  const of = SIDES[side];
  const Payment = rowsOf(ctx, of.payment);
  // 1. The document's own status.
  const posted = await takeDocument(ctx, of.payment, id, 'draft', 'posted');
  const payment = (await Payment.findOne({ where: { id } })) as Row | null;
  if (!payment) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { payment_number: document, currency, [of.party]: party } = payment;
  if (!posted) throw { code: 'ALREADY_POSTED', params: { document } };
  const [date, today] = [dayText(payment.payment_date), dayText(payment.today)];
  refuseFuture(date, today);
  await refuseClosedAccounts(ctx, date);
  const lines = await linesOf(ctx, of, id);
  if (lines.length > 500) throw { code: 'TOO_MANY_LINES', params: { document, lines: String(lines.length) } };

  // 2. and 3. The orders, then the open items.
  const { orders } = await takeBehind(ctx, { orders: [{ object: of.order, ids: lines.map((line) => line.order).filter(Boolean) }] });
  const books = await openBooks(ctx, of.item, lines.map((line) => line[of.open_item]));
  const writing_off = lines.filter((line) => Number(line.written_off) > 0 && line[of.open_item]);
  await leaveToManager(ctx, side, writing_off.flatMap((line) => books.items.get(line[of.open_item]) ?? []), 'writing_off_payment');
  if (writing_off.some((line) => isForManager(line.write_off_reason)) && !callerMay(ctx, 'erp_manage_money')) throw { code: 'MONEY_FOR_MANAGER', reason: 'writing_off' };
  const reversed = await itemsReversed(ctx, books.items.values());
  const parties = await rowsById(ctx, `erp_${of.party}`, [party, ...[...books.items.values(), ...orders.values()].map((one) => (one as Item)[of.party])], ['name']);
  const account = await ctx.api.object('erp_money_account').findOne({ where: { id: payment.money_account } });

  const way = wayOf(payment);
  const amount = inCoins(payment.amount ?? 0, currency);
  const found: Finding[] = [];
  if (amount <= 0n) found.push({ reason: 'amount' });
  // The account may have got another currency since the payment was saved.
  if (account && account.currency !== currency && !(payment.account_currency === account.currency && Number(payment.account_amount) > 0))
    found.push({ reason: 'account_amount', params: { currency: account.currency! } });
  // By now it is the payment's own: there is no other amount (rule 63).
  if (account?.currency === currency && payment.account_currency) await Payment.update({ id, account_currency: null, account_amount: null });
  const seen = new Set<string>();
  const [paying, used]: [Settling[], Settling[]] = [[], []];
  let inAdvance = 0n;
  for (const line of lines) {
    const [item, order] = [books.items.get(line[of.open_item]), orders.get(line.order)];
    const named: string = item ? item.source_document_number : order?.order_number;
    const refuse = (reason: string, params: Record<string, string> = {}) => found.push({ reason, params: { line: String(line.line_number), item: named, order: named, ...params } });
    if (!item && !order) { refuse('names_nothing', { item: '', order: '' }); continue; }
    if (item && order) { refuse('names_two'); continue; }
    const one = (item ?? order) as Item;
    if (seen.has(one.id)) { refuse(item ? 'item_twice' : 'order_twice'); continue; }
    seen.add(one.id);
    if (one[of.party] !== party) { refuse('other_party', { other_party: parties.get(one[of.party])?.name ?? '', party: parties.get(party)?.name ?? '' }); continue; }
    if (one.currency !== currency) { refuse('other_currency', { other_currency: one.currency, currency }); continue; }
    const [coins, less] = [inCoins(line.amount ?? 0, currency), inCoins(line.written_off ?? 0, currency)];
    if (coins <= 0n) { refuse('line_amount'); continue; }
    if (order) {
      const live = order.status === 'confirmed' || order.status === 'closed' || (order.status === 'draft' && order.first_confirmed_at);
      if (way < 0) refuse('order_paid_back');
      else if (!live) refuse('order_state');
      else if (less > 0n) refuse('written_off_order');
      inAdvance += coins;
      continue;
    }
    if (reversed.has(one.id)) { refuse('reversed'); continue; }
    const open = books.openOn(one);
    const most = inCoins(Math.abs(open), currency);
    const texts = { amount: asText(line.amount, currency), open: asText(open, currency), written_off: asText(line.written_off ?? 0, currency) };
    if (coins > most) { refuse('more_than_open', texts); continue; }
    if (less > 0n && coins + less > most) { refuse('with_written_off', texts); continue; }
    if (less > 0n && !line.write_off_reason) { refuse('why', texts); continue; }
    (open * way > 0 ? paying : used).push({ line, item: one, coins });
  }
  const sum = (some: Settling[]) => some.reduce((all, { coins }) => all + coins, 0n);
  if (!found.length) {
    const net = sum(paying) + inAdvance - sum(used);
    const text = (coins: bigint) => asText(fromCoins(coins, currency), currency);
    if (sum(used) > sum(paying)) found.push({ reason: 'used_too_much', params: { used: text(sum(used)), paying: text(sum(paying)) } });
    else if (net > amount) found.push({ reason: 'lines_too_much', params: { lines: text(net), amount: text(amount) } });
  }
  if (found.length) refuseAll('PAYMENT_NOT_POSTED', found, { document });

  // Rule 95, with Settings and the orders as they are now.
  const approval = approvalAtPost(ctx, payment, document, await askedOfPayment(ctx, side, payment, lines));

  // Rule 63: one open item for each order, and one for everything else.
  const rest = amount - inAdvance;
  const own = rest === 0n ? undefined : books.add({ kind: 'payment', party, currency, date, amount: -way * fromCoins(rest, currency) });
  for (const line of lines) if (line.order)
    books.add({ kind: 'deposit', party, currency, date, amount: -Number(line.amount), order: line.order, source_line_number: line.line_number });
  const last = new Map<Row, string>();
  const set = (one: Settling, other: { line?: Row; item: Item }, coins: bigint) => {
    const day = books.match(one.item, other.item, fromCoins(coins, currency))!;
    for (const { line } of [one, other]) if (line && !(last.get(line)! > day)) last.set(line, day);
  };
  const usable = used.map((one) => ({ ...one }));
  for (const one of paying) {
    let still = one.coins;
    for (const other of usable) {
      const coins = still < other.coins ? still : other.coins;
      if (coins === 0n) continue;
      set(one, other, coins);
      still -= coins;
      other.coins -= coins;
    }
    if (still > 0n) set(one, { item: own! }, still);
  }
  for (const { line, item } of [...paying, ...used].sort((a, b) => a.line.line_number - b.line.line_number))
    if (Number(line.written_off) > 0) books.writeOff(item, line.written_off, line.write_off_reason, last.get(line)!);

  const source = { source_object: of.payment, source_record: id, source_document_number: document, reference: payment.reference };
  await books.writeItems(source);
  await books.writeEntries(source);
  await Payment.update({ id, approval, posted_at: new Date().toISOString() });
  return {};
}));

/** With what was undone. */
export interface ReversedPayment extends Reversed {
  undone: Undone;
}

/**
 * Rule 68. `after` is what *Correct* does then, in the same transaction. The new payment has the amount and the kind of the original, and its status says that it takes it back, as the quantities of a movement that reverses another one.
 * It has no lines: what they named is open again, and an order may have been cancelled since (rule 30).
 */
export const reversePayment = (ctx: Ctx, side: Side, { id, number }: { id: string; number: string }, wanted?: string, after?: AfterReverse<ReversedPayment>) => settle(ctx, number, async (startAgain) => {
  const of = SIDES[side];
  const Payment = rowsOf(ctx, of.payment);
  // 1. The document's own status.
  const taken = await takeDocument(ctx, of.payment, id, 'posted', 'reversed');
  const original = (await Payment.findOne({ where: { id } })) as Row | null;
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { payment_number: document, status, kind, money_account, method, reference, currency, amount, account_currency, account_amount, note, [of.party]: party } = original;
  if (!taken) {
    if (status === 'reversal') throw { code: 'IS_A_REVERSAL', reason: 'money', params: { document } };
    throw { code: status === 'draft' ? 'NOT_POSTED' : 'ALREADY_REVERSED', params: { document } };
  }
  const [today, document_date] = [dayText(original.today), dayText(original.payment_date)];
  const date = wanted || today;
  if (date < document_date) throw { code: 'REVERSED_TOO_EARLY', params: { document, document_date } };
  refuseFuture(date, today);
  await refuseClosedAccounts(ctx, date);

  const books = await booksOfDocument(ctx, of.item, { source_object: of.payment, source_record: id }, startAgain);
  // After what it waits for: from its number on nobody else can save a new payment until this is done.
  const reversal = (await Payment.insert({
    status: 'reversal', reverses: id, kind, [of.party]: party, payment_date: date, money_account, method, reference, currency, amount, account_currency, account_amount, note, posted_at: new Date().toISOString(),
  })) as Row;
  books.reverse({ date, today });
  const source = { source_object: of.payment, source_record: reversal.id, source_document_number: reversal.payment_number, reference };
  await books.writeItems(source);
  await books.writeEntries(source);
  if (after) return after({ original, lines: await linesOf(ctx, of, id), date, today, reversal: reversal.payment_number, undone: books.undone });
  return { id: reversal.id, payment_number: reversal.payment_number as string };
});

/** The button of a draft: open items by due date, on new lines, until the amount is used. What is on this payment or on another draft already is left out. */
const propose = (ctx: Ctx, side: Side, id: string): Promise<{ outcome?: 'used_up' | 'full' }> => ctx.api.transaction(async () => {
  const of = SIDES[side];
  const [Payment, Line] = [rowsOf(ctx, of.payment), rowsOf(ctx, `${of.payment}_line`)];
  const taken = await takeDocument(ctx, of.payment, id, 'draft', 'draft');
  const payment = (await Payment.findOne({ where: { id } })) as Row | null;
  if (!payment) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!taken) throw { code: 'ALREADY_POSTED', params: { document: payment.payment_number } };
  const { currency, [of.party]: party } = payment;
  const way = wayOf(payment);
  const lines = await linesOf(ctx, of, id);
  const named = await byId(ctx, of.item, lines.map((line) => line[of.open_item]), ['open_amount']);
  // As Post counts them: what is used pays as well.
  const net = lines.reduce((sum, line) => {
    const coins = inCoins(line.amount ?? 0, currency);
    return Number(named.get(line[of.open_item])?.open_amount) * way < 0 ? sum - coins : sum + coins;
  }, 0n);
  let left = inCoins(payment.amount ?? 0, currency) - net;
  if (left <= 0n) return { outcome: 'used_up' as const };

  const open: Row[] = [];
  for (let some: Row[] | undefined; !some || some.length === 1000; open.push(...some)) {
    const after: object = some ? { id: { $gt: some[some.length - 1].id } } : {};
    some = (await rowsOf(ctx, of.item).find({
      where: { [of.party]: party, currency, open_amount: way > 0 ? { $gt: 0 } : { $lt: 0 }, ...after }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
    })) as Row[];
  }
  const held = new Map<string, bigint>(); // on other drafts
  const drafts = new Set<string>();
  for (const some of inChunks(open.filter((item) => !named.has(item.id)).map((item) => item.id), 100)) {
    const theirs = await Line.find({ where: { [of.open_item]: { $in: some } }, limit: 5000 });
    const payments = await rowsById(ctx, of.payment, theirs.map((line) => line[of.field]), ['status', 'payment_number']);
    for (const line of theirs) {
      const of_payment = payments.get(line[of.field]);
      if (of_payment?.status !== 'draft') continue;
      const item: string = line[of.open_item];
      held.set(item, (held.get(item) ?? 0n) + inCoins(line.amount ?? 0, currency) + inCoins(line.written_off ?? 0, currency));
      drafts.add(of_payment.payment_number);
    }
  }
  const added: Record<string, unknown>[] = [];
  let full = false; // more is open than the lines that are posted at once can name
  let line_number = Number(payment.last_line_number ?? 0);
  for (const item of inTurnToPay(open.filter((one) => !named.has(one.id)))) {
    if (left <= 0n) break;
    const free = inCoins(Math.abs(item.open_amount), currency) - (held.get(item.id) ?? 0n);
    if (free <= 0n) continue;
    if (lines.length + added.length >= 500) { full = true; break; }
    const coins = free < left ? free : left;
    left -= coins;
    added.push({ [of.field]: id, line_number: ++line_number, [of.open_item]: item.id, amount: fromCoins(coins, currency) });
  }
  if (!added.length && !full) {
    const params = { party: (await rowsById(ctx, `erp_${of.party}`, [party], ['name'])).get(party)?.name ?? '', currency };
    if (drafts.size) refuseAll('NOTHING_TO_PAY', [{ reason: 'drafts', params: { drafts: [...drafts].sort().join(', ') } }], params, null);
    throw { code: 'NOTHING_TO_PAY', params };
  }
  // Numbered, and whose they are only afterwards, so that the hooks of the line have nothing to do for them.
  for (const some of inChunks(added, 100)) await Line.insert(some);
  if (added.length) await Line.update({ [of.party]: party }, { multi: true, where: { [of.field]: id, [of.party]: null } });
  await Payment.update({ last_line_number: line_number }, { multi: true, where: { id } });
  await sayApproval(ctx, side === 'sales' ? APPROVED_CUSTOMER_PAYMENT : APPROVED_SUPPLIER_PAYMENT, id);
  return full ? { outcome: 'full' as const } : {};
}, { require: true });

type OnCustomerPayment = ActionContext<'erp_customer_payment', unknown>;
type OnSupplierPayment = ActionContext<'erp_supplier_payment', unknown>;
const pressed = (ctx: OnCustomerPayment | OnSupplierPayment, capability: string) => {
  pressedBy(ctx, capability);
  return { id: ctx.recordId!, number: ctx.record!.payment_number! };
};
export const postCustomerPayment = async (_input: object, ctx: OnCustomerPayment) => postPayment(ctx, 'sales', pressed(ctx, 'erp_enter_money'));
export const postSupplierPayment = async (_input: object, ctx: OnSupplierPayment) => postPayment(ctx, 'purchase', pressed(ctx, 'erp_enter_money'));
export const reverseCustomerPayment = async (input: { payment_date?: string }, ctx: OnCustomerPayment) => reversePayment(ctx, 'sales', pressed(ctx, 'erp_manage_money'), input.payment_date);
export const reverseSupplierPayment = async (input: { payment_date?: string }, ctx: OnSupplierPayment) => reversePayment(ctx, 'purchase', pressed(ctx, 'erp_manage_money'), input.payment_date);
export const proposeReceivables = async (_input: object, ctx: OnCustomerPayment) => propose(ctx, 'sales', pressed(ctx, 'erp_enter_money').id);
export const proposePayables = async (_input: object, ctx: OnSupplierPayment) => propose(ctx, 'purchase', pressed(ctx, 'erp_enter_money').id);
