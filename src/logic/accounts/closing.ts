import type { ActionContext } from '@objectstack/spec/ui';
import { mustSeeCosts, rowsOf, type Ctx, type Row } from '../context.js';
import { jobIsOff, waitingItems } from '../costs/waiting.js';
import { decimalsOf } from '../currencies.js';
import { dayOf, dayText, isDay } from '../days.js';
import { organizationOf, type Organization } from '../exchange-rates.js';
import { newestClosing, nextTurn } from '../newest-closing.js';
import { mayPress } from '../not-built-yet.js';
import { allOf, byId, compare, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { askBeforeClosing, passedOver } from '../checks/before-closing.js';
import { accountsClosedThrough, dayAfter } from './closed.js';
import { legible, monthInFigures, type MonthInFigures } from './month-in-figures.js';
import { onDay } from './not-billed.js';
import { takeTurn } from './taking-turns.js';

/**
 * Closing the accounts: rules 86 to 89 of docs/stages/03/design.md. Card 14 of stage 3 owns this file.
 *
 * Whoever closes the accounts, or closes and reopens stock, first takes the settings of the company, `takeTurn`: so the second of two waits, and finds what the first has done. What is posted does not take them. A
 * posting in the same instant is let through, as the design has it, and the figures are worked out once more when something came in between, and refused when it did again.
 */
type Closing = { id: string; closed_through: string; figures: MonthInFigures };

/**
 * Rule 89: every closing, the oldest first. One counts no more once the accounts were opened after it to a day before its own; `opened` is that day, and `turn` its place in the order. Opened to its own day, it still counts. So the days of those
 * that count go up, each one goes on where the one before it ends, and a document stands in one of them only.
 */
export const closingsOf = async (ctx: Ctx, organization: Organization): Promise<{ id: string; day: string; turn: number; opened: string | null }[]> => {
  const rows = (await allOf(ctx, 'erp_accounts_closing', organization ? { organization_id: organization } : {}, ['closed_through', 'reopens', 'turn', 'created_at']))
    .map(({ id, closed_through, reopens, turn, created_at }) => ({ id, day: dayText(closed_through), reopens, turn: turn ?? 0, at: new Date(created_at as string).getTime() })).sort((a, b) => a.turn - b.turn || a.at - b.at || compare(a.id, b.id));
  return rows.flatMap(({ id, day, turn, reopens }, i) => (reopens ? [] : [{ id, day, turn, opened: rows.slice(i + 1).find((later) => later.reopens && later.day < day)?.day ?? null }]));
};

/** After which closing the figures go on: the newest one that counts. Null when they begin with the first document. */
export const closingBefore = async (ctx: Ctx, organization: Organization): Promise<Closing | null> => {
  const last = (await closingsOf(ctx, organization)).filter(({ opened }) => opened == null).at(-1);
  if (!last) return null;
  const { figures } = (await ctx.api.object('erp_accounts_closing').findOne({ where: { id: last.id }, fields: ['figures'] }))!;
  return { id: last.id, closed_through: last.day, figures: figures as unknown as MonthInFigures };
};

/** Rule 87: a day that has a cost journal and is open is closed before a later one is. Otherwise the journal of the later day would book what was changed on the earlier one, and that of the earlier day once more. */
const refuseSkipped = async (ctx: Ctx, closed_through: string, now: string | null, organization: Organization) => {
  const exports = await allOf(ctx, 'erp_accounting_export', { status: { $ne: 'taken_back' }, ...(organization && { organization_id: organization }) }, ['closings']);
  const closings = await byId(ctx, 'erp_accounts_closing', exports.flatMap(({ closings: its }) => (its as string[] | null) ?? []), ['closed_through']);
  const [first] = [...closings.values()].map((closing) => dayText(closing.closed_through)).filter((day) => (!now || day > now) && day < closed_through).sort();
  if (first) throw { code: 'ACCOUNTS_NOT_CLOSED', reason: 'exported', params: { closed_through, exported: first } };
};

/** The figures from the day after that closing through a day, with what it had at its end where the start is another. */
export const figuresSince = async (ctx: Ctx, before: Closing | null, day: string, organization: Organization): Promise<MonthInFigures> => {
  const figures = await monthInFigures(ctx, before ? dayAfter(before.closed_through) : null, await onDay(ctx, day, organization));
  const ended = before?.figures.stock.end;
  return ended != null && ended !== figures.stock.start ? { ...figures, stock: { ...figures.stock, ended_before: ended } } : figures;
};

const DRAFTS = [
  ['sales_bills', 'erp_sales_bill', 'bill_date', 'bill_number', 'customer', 'total'],
  ['purchase_bills', 'erp_purchase_bill', 'bill_date', 'bill_number', 'supplier', 'total'],
  ['customer_payments', 'erp_customer_payment', 'payment_date', 'payment_number', 'customer', 'amount'],
  ['supplier_payments', 'erp_supplier_payment', 'payment_date', 'payment_number', 'supplier', 'amount'],
] as const;
/** The bills and payments of the period that are still drafts. They are never posted with the date they have. Only those there are, so that the dialog shows no empty lists. */
const draftsOf = async (ctx: Ctx, from: string | null, through: string, organization: Organization) => {
  const lists: Record<string, object[]> = {};
  for (const [list, object, date, number, party, amount] of DRAFTS) {
    const where = { status: 'draft', [date]: { ...(from && { $gte: from }), $lte: through }, ...(organization && { organization_id: organization }) };
    const drafts = (await allOf(ctx, object as 'erp_sales_bill', where as never, [date, number, party, amount, 'currency'] as never)) as unknown as Row[];
    if (!drafts.length) continue;
    const parties = await rowsById(ctx, `erp_${party}`, drafts.map((draft) => draft[party]), ['name']);
    lists[list] = drafts.map((draft) => ({ number: draft[number], party: parties.get(draft[party])?.name, date: dayText(draft[date]), amount: legible(Number(draft[amount] ?? 0).toFixed(decimalsOf(draft.currency))), currency: draft.currency }))
      .sort((a, b) => compare(a.date, b.date) || compare(a.number, b.number));
  }
  return lists;
};

/** Rule 88: nothing is closed while the cost of an item is not what its documents through that day say. */
const refuseWaiting = async (ctx: Ctx, closed_through: string, organization: Organization) => {
  const waiting = await waitingItems(ctx, organization, closed_through);
  if (!waiting.length) return;
  const items = await byId(ctx, 'erp_item', waiting.map(({ item }) => item), ['code']);
  /** At most ten by their codes, and how many more there are. */
  const named = (reason: string, some: typeof waiting, params = {}): Finding[] => {
    const codes = some.map(({ item }) => items.get(item)!.code!).sort(compare);
    return codes.length ? [{ reason, params: { items: codes.slice(0, 10).join(', '), ...params } }, ...(codes.length > 10 ? [{ reason: 'more', params: { count: String(codes.length - 10) } }] : [])] : [];
  };
  const off = await jobIsOff(ctx);
  const [out, others] = [waiting.filter((one) => one.left_out), waiting.filter((one) => !one.left_out)];
  const [rate, soon] = [others.filter((one) => one.rate), others.filter((one) => !one.rate)];
  refuseAll('ACCOUNTS_NOT_CLOSED', [
    ...(off ? named('job_off', waiting) : [...named('waiting', soon, { minutes: String(Math.max(...soon.map(({ minutes }) => minutes))) }), ...named('no_rate', rate), ...named('left_out', out)]),
  ], { closed_through });
};

/** Something posted in between would be in some of the figures and not in others. Nothing of these is ever deleted, so as many as before are the same ones. */
const postedThrough = async (ctx: Ctx, day: string, organization: Organization) => {
  const own = organization ? { organization_id: organization } : {};
  const until = { $lte: day };
  const counts: number[] = [];
  for (const [object, where] of [
    ['erp_stock_ledger', { ledger_date: until }], ['erp_value_ledger', { value_date: until }], ['erp_outside_cost', { value_date: until }], ['erp_receivable_entry', { entry_date: until }], ['erp_payable_entry', { entry_date: until }],
    ['erp_sales_bill', { bill_date: until, status: { $ne: 'draft' } }], ['erp_purchase_bill', { bill_date: until, status: { $ne: 'draft' } }],
  ] as const) counts.push(await rowsOf(ctx, object).count({ where: { ...own, ...where } }));
  return counts.join();
};
/** What a closing may take, less some seconds for the rest: a button has 30. */
const IN_TIME = 26_000;
/** Works it out once more when something was posted meanwhile, and then refuses: these figures are kept for good. ⛔ Not when there is no time for it: whoever closes would be cut off, and not be told why. */
const whileNothingIsPosted = async <T>(ctx: Ctx, day: string, organization: Organization, work: () => Promise<T>): Promise<T> => {
  const begun = Date.now();
  for (const tried of [1, 2]) {
    const before = await postedThrough(ctx, day, organization);
    const done = await work();
    if (before === (await postedThrough(ctx, day, organization))) return done;
    if (Date.now() - begun > IN_TIME / (tried + 1)) break;
  }
  throw { code: 'ACCOUNTS_NOT_CLOSED', reason: 'meanwhile', params: { closed_through: day } };
};

/** *Close Accounts* and *Reopen* are one button: an earlier day than the one in force opens the days after it again. */
interface Close {
  closed_through: string;
  close_anyway?: boolean;
  note?: string;
}
export const closeAccounts = async ({ closed_through, close_anyway, note }: Close, ctx: ActionContext<undefined, Close>) => {
  mayPress(ctx, ['erp_manage_money'], 'list');
  mustSeeCosts(ctx);
  const organization = organizationOf(ctx as Parameters<typeof organizationOf>[0]);
  const through = dayText(closed_through);
  const at = await accountsClosedThrough(ctx, organization);
  // ⛔ Before the transaction. Who opens days again needs no check.
  if (!at || through > at) await askBeforeClosing(ctx, organization);
  return ctx.api.transaction(async () => {
    await takeTurn(ctx, organization);
    // It came as text, and need not be a day.
    if (!isDay(through)) throw { code: 'ACCOUNTS_NOT_CLOSED', reason: 'no_day', params: { closed_through: through } };
    if (through >= dayOf(ctx, Date.now())) throw { code: 'ACCOUNTS_NOT_CLOSED', reason: 'today', params: { closed_through: through } };
    const stock = await stockClosedThrough(ctx, organization);
    if (!stock || stock < through) throw { code: 'ACCOUNTS_NOT_CLOSED', reason: stock ? 'stock' : 'stock_open', params: { closed_through: through, stock_through: stock ?? '' } };
    const now = await accountsClosedThrough(ctx, organization);
    const Closings = ctx.api.object('erp_accounts_closing');
    const turn = await nextTurn(ctx, 'erp_accounts_closing', organization);

    if (now && through < now) {
      await Closings.insert({ turn, closed_through: through, reopens: true, ...(note && { note }) });
      return { reopened: through };
    }
    // Whoever closes a day that is closed already changes nothing.
    if (through === now) return { already: through };
    await refuseSkipped(ctx, through, now, organization);
    const passed = await passedOver(ctx, organization, { of: 'accounts', through, anyway: Boolean(close_anyway) }, (found) => refuseAll('ACCOUNTS_NOT_CLOSED', found, { closed_through: through }));
    const before = await closingBefore(ctx, organization);
    const figures = await whileNothingIsPosted(ctx, through, organization, async () => {
      await refuseWaiting(ctx, through, organization);
      return figuresSince(ctx, before, through, organization);
    });
    await Closings.insert({ turn, closed_through: through, reopens: false, from_day: figures.from, figures: figures as never, ...passed, ...(note && { note }) });
    return { closed: through, ...(await draftsOf(ctx, figures.from, through, organization)) };
  }, { require: true });
};

/** Rule 13: the newest entry is in force, whatever its day. */
const stockClosedThrough = async (ctx: Ctx, organization: Organization) => {
  const closing = await newestClosing(ctx, 'erp_stock_closing', organization);
  return closing ? dayText(closing.closed_through) : null;
};

/** Before an entry of `erp_stock_closing` is added, by whomever: rule 87, stock is not reopened to a day before the accounts are. And it gets its turn.
 * It is for the company that whoever enters it works in. Only what runs without one, as the installation does, says for which. */
export const keepStockClosed = async (ctx: Ctx & { input: { closed_through?: unknown; closed_anyway?: boolean | null; organization_id?: string; turn?: number } }) => {
  const [own, named] = [organizationOf(ctx as Parameters<typeof organizationOf>[0]), ctx.input.organization_id];
  if (named != null && named !== own && (own || ctx.user)) throw { code: 'CLOSING_OF_ANOTHER_COMPANY' };
  const organization = own ?? named;
  if (own) ctx.input.organization_id = own;
  if (ctx.input.closed_through == null) return;
  await takeTurn(ctx, organization);
  const closed_through = await accountsClosedThrough(ctx, organization);
  if (closed_through && dayText(ctx.input.closed_through) < closed_through) throw { code: 'STOCK_STAYS_CLOSED', params: { closed_through } };
  // Rule 403, for a person who closes further. ⛔ It asks for no check: what a hook writes goes back with its refusal, so the sentence says to press *Check Now*, which stands on this list too.
  const now = await stockClosedThrough(ctx, organization);
  const further = Boolean(ctx.user) && (!now || dayText(ctx.input.closed_through) > now);
  Object.assign(ctx.input, further ? await passedOver(ctx, organization, { of: 'stock', through: dayText(ctx.input.closed_through), anyway: Boolean(ctx.input.closed_anyway) }, (found) => refuseAll('STOCK_NOT_CLOSED', found)) : { closed_anyway: false, not_checked: false, open_differences: 0, open_corrections: 0 });
  ctx.input.turn = await nextTurn(ctx, 'erp_stock_closing', organization);
};
