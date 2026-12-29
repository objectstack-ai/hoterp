import type { AppObjectName, AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { mayPressOn, pressedBy, tickedOf, type Ticked } from '../pressed.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';
import { openTheOnly } from '../only-draft.js';
import { refuseAll, type Finding } from '../refusals.js';
import { sayApproval } from './approval-of-drafts.js';
import { APPROVED_CUSTOMER_PAYMENT, APPROVED_SUPPLIER_PAYMENT } from './approval-of-payments.js';
import { rowsNaming } from './goods-days.js';
import { paymentsHeld, type Held } from './supplier-hold.js';
import type { Side } from '../../objects/money.js';

/**
 * **Pay**: makes drafts of payments to suppliers from what is ticked in *Payables*, as *Screens* of docs/stages/03/design.md says.
 *
 * The page of a posted bill has it too, for that bill alone, and the page of a bill to a customer has **Receive Payment**, which does the same for what a customer pays.
 *
 * Nothing is held meanwhile. Two people who press at the same moment get two drafts of the same bills, and Post stops the second (rule 62).
 */

/**
 * What these bills have billed that is not here (rule 70), in words by the id of the bill. Goods that came are laid on the bill lines of their order line that were posted first, as rule 74 has it.
 */
const notHereOn = async (ctx: Ctx, bills: string[]) => {
  const own = await rowsNaming(ctx, 'erp_purchase_bill_line', 'purchase_bill', bills, ['purchase_bill', 'order_line', 'movement_line', 'price_only']);
  const words = new Map<string, string[]>();
  for (const [field, object] of [['order_line', 'erp_purchase_order_line'], ['movement_line', 'erp_stock_movement_line']] as const) {
    const goods = [...(await rowsById(ctx, object, own.filter((line) => !line.price_only).map((line) => line[field]))).values()].filter((line) => whole(line.not_here_quantity ?? 0) > 0);
    if (!goods.length) continue;
    const items = await byId(ctx, 'erp_item', goods.map((line) => line.item), ['code', 'decimals']);
    const naming = await rowsNaming(ctx, 'erp_purchase_bill_line', field, goods.map((line) => line.id), [field, 'purchase_bill', 'credited_line', 'price_only', 'base_quantity', 'line_number']);
    const documents = await byId(ctx, 'erp_purchase_bill', naming.map((line) => line.purchase_bill), ['kind', 'status', 'posted_at']);
    const inForce = naming.filter((line) => !line.price_only && documents.get(line.purchase_bill)!.status === 'posted');
    const credited = new Map<string, number>();
    for (const line of inForce) if (line.credited_line) credited.set(line.credited_line, (credited.get(line.credited_line) ?? 0) + whole(line.base_quantity));
    const when = (line: (typeof inForce)[number]) => String(documents.get(line.purchase_bill)!.posted_at) + ' ' + line.purchase_bill + ' ' + String(line.line_number).padStart(4, '0');
    for (const { id, item, billed_quantity, not_here_quantity } of goods) {
      let here = whole(billed_quantity) - whole(not_here_quantity);
      for (const line of inForce.filter((one) => one[field] === id && !one.credited_line).sort((a, b) => compare(when(a), when(b)))) {
        const left = whole(line.base_quantity) - (credited.get(line.id) ?? 0);
        const missing = Math.max(0, left - here);
        here = Math.max(0, here - left);
        const { code, decimals } = items.get(item)!;
        if (missing) words.set(line.purchase_bill, [...(words.get(line.purchase_bill) ?? []), inDecimals(missing, Number(decimals)) + ' ' + code]);
      }
    }
  }
  return words;
};

const PAYS = {
  sales: { payment: 'erp_customer_payment', document: 'customer_payment', item: 'erp_receivable', link: 'receivable', party: 'customer', kind: 'received', bill: 'erp_sales_bill', saves: APPROVED_CUSTOMER_PAYMENT },
  purchase: { payment: 'erp_supplier_payment', document: 'supplier_payment', item: 'erp_payable', link: 'payable', party: 'supplier', kind: 'paid', bill: 'erp_purchase_bill', saves: APPROVED_SUPPLIER_PAYMENT },
} as const satisfies Record<Side, unknown>;
type OpenItem = Omit<AppRecord<'erp_payable'>, 'supplier'> & { supplier?: string | null; customer?: string | null };
type Why = 'nothing_open' | 'drafts' | 'covered' | 'on_hold';
/** What of an open item goes on a draft: below zero for a credit or an earlier payment that is used. */
interface Going {
  item: OpenItem;
  coins: bigint;
}

/**
 * One draft for each supplier and currency, of 500 lines at most, dated today, from this money account. It pays what is open on each ticked bill, less what other drafts hold. Ticked credits and earlier payments
 * are used in it, so its amount is what is left to pay. Answers what the dialog shows, and what became of each ticked row. Refuses when there is no draft.
 */
const payOpenItems = async (ctx: Ctx & Pick<ActionContext<AppObjectName>, 'text'>, side: Side, ticked: string[], money_account: string) => {
  const of = PAYS[side];
  const Payment = rowsOf(ctx, of.payment);
  const Line = rowsOf(ctx, `${of.payment}_line`);
  const items = [...(await rowsById(ctx, of.item, ticked)).values()] as OpenItem[];
  const parties = await rowsById(ctx, `erp_${of.party}`, items.map((item) => item[of.party]));
  const held = side === 'purchase' ? await paymentsHeld(ctx, items.map((item) => item.supplier)) : new Map<string, Held>();
  const lines = await rowsNaming(ctx, `${of.payment}_line`, of.link, ticked, [of.link, of.document, 'amount', 'written_off']);
  const payments = await rowsById(ctx, of.payment, lines.map((line) => line[of.document]), ['status', 'payment_number']);
  const why = new Map<string, Why>(); // by the id of the item, when it is on no new draft
  const drafts = new Map<string, string[]>();
  const groups = new Map<string, Going[]>();
  for (const item of items) {
    const currency = item.currency!;
    // Rule 95a. Nothing is made for them, also of what is on a draft already.
    if (held.has(item[of.party]!)) {
      why.set(item.id, 'on_hold');
      continue;
    }
    const onDraft = lines.filter((line) => line[of.link] === item.id && payments.get(line[of.document])!.status === 'draft');
    const open = inCoins(item.open_amount, currency);
    const size = open < 0n ? -open : open;
    const free = onDraft.reduce((left, line) => left - inCoins(line.amount ?? 0, currency) - inCoins(line.written_off ?? 0, currency), size);
    drafts.set(item.id, onDraft.map((line) => payments.get(line[of.document])!.payment_number as string));
    if (free <= 0n) {
      why.set(item.id, size ? 'drafts' : 'nothing_open');
      continue;
    }
    const key = parties.get(item[of.party]!)!.code + ' ' + currency;
    groups.set(key, [...(groups.get(key) ?? []), { item, coins: open < 0n ? -free : free }]);
  }
  const made: { id: string; number: string; party: string; lines: number; amount: string; currency: string }[] = [];
  const paid: OpenItem[] = [];
  // By due date, without one by date, and what is used after what is paid.
  const turn = ({ item, coins }: Going) => JSON.stringify([coins < 0n ? 1 : 0, String(item.due_date ?? item.item_date).slice(0, 10), item.source_document_number, item.source_line_number ?? 0]);
  await ctx.api.transaction(async () => {
    for (const key of [...groups.keys()].sort())
      for (const some of inChunks(groups.get(key)!.sort((a, b) => compare(turn(a), turn(b))), 500)) {
        const party = some[0].item[of.party]!;
        const currency = some[0].item.currency!;
        const sum = some.reduce((all, { coins }) => all + coins, 0n);
        if (sum <= 0n) {
          for (const { item } of some) why.set(item.id, 'covered');
          continue;
        }
        const amount = fromCoins(sum, currency);
        const payment = await Payment.insert({ kind: of.kind, [of.party]: party, currency, money_account, amount, last_line_number: some.length });
        // Numbered, and whose they are only afterwards, so that the hooks of the line have nothing to do for them.
        const values = some.map(({ item, coins }, i) => ({ [of.document]: payment.id, line_number: i + 1, [of.link]: item.id, amount: fromCoins(coins < 0n ? -coins : coins, currency) }));
        for (const page of inChunks(values, 100)) await Line.insert(page);
        await Line.update({ [of.party]: party }, { multi: true, where: { [of.document]: payment.id } });
        await sayApproval(ctx, of.saves, payment.id);
        made.push({ id: payment.id, number: payment.payment_number as string, party: parties.get(party)!.name as string, lines: some.length, amount: amount.toFixed(decimalsOf(currency)), currency });
        paid.push(...some.map(({ item }) => item));
      }
  }, { require: true });

  const listed = (names: string[]) => [...new Set(names)].sort().slice(0, 20).join(', ') + (new Set(names).size > 20 ? ', …' : '');
  const left = (reason: Why) => items.filter((item) => why.get(item.id) === reason);
  const documents = (reason: Why) => listed(left(reason).map((item) => item.source_document_number!));
  const onDrafts = listed(left('drafts').flatMap((item) => drafts.get(item.id)!));
  const passed = [...held.values()].sort((a, b) => compare(a.name, b.name));
  if (!made.length) {
    const found: Finding[] = passed.map(({ name, why }) => ({ reason: 'on_hold', params: { supplier: name, why } }));
    found.push(...(['nothing_open', 'covered'] as const).filter((reason) => left(reason).length).map((reason) => ({ reason, params: { documents: documents(reason) } })));
    if (onDrafts) found.push({ reason: 'drafts', params: { drafts: onDrafts } });
    refuseAll('NO_PAYMENT_MADE', found);
  }
  const bills = side === 'sales' ? [] : paid.filter((item) => item.kind === 'bill' && item.source_object === 'erp_purchase_bill');
  const missing = await notHereOn(ctx, bills.map((item) => item.source_record!));
  const not_here = bills.flatMap(({ source_record, source_document_number }) => {
    const goods = missing.get(source_record!);
    return goods ? [source_document_number + ': ' + goods.slice(0, 20).join(', ')] : [];
  }).slice(0, 20).join('; ');
  const answer = {
    drafts: made, on_hold: passed.slice(0, 20).map(({ name, why }) => name + ': ' + why).join('; ') + (passed.length > 20 ? '; …' : '') || undefined, not_here: not_here || undefined, on_drafts: onDrafts || undefined, covered: documents('covered') || undefined, nothing_open: documents('nothing_open') || undefined,
  };
  if (ticked.length < 2) return openTheOnly(of.payment, made, answer, 'drafts');
  const failed: { id: string; message: string }[] = [];
  for (const item of items) {
    const { id } = item;
    const reason = why.get(id);
    if (reason) failed.push({ id, message: await ctx.text(reason, reason === 'drafts' ? { drafts: listed(drafts.get(id)!) } : reason === 'on_hold' ? { why: held.get(item[of.party]!)!.why } : {}) });
  }
  return openTheOnly(of.payment, made, { ...answer, succeeded: paid.map(({ id }) => id), failed }, 'drafts');
};

const needAccount = async (ctx: Ctx, id: string) => {
  if (!(await ctx.api.object('erp_money_account').findOne({ where: { id } }))) throw { code: 'DOCUMENT_NOT_FOUND' };
};
export const payPayables = async (input: Ticked & { money_account: string }, ctx: ActionContext<'erp_payable', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  await needAccount(ctx, input.money_account);
  return payOpenItems(ctx, 'purchase', ticked, input.money_account);
};

/** From the page of one posted bill: one draft for what is still open on it, less what other drafts hold. Answers that draft, which the page then opens. */
const payBill = async (input: { money_account: string }, ctx: ActionContext<'erp_sales_bill' | 'erp_purchase_bill', unknown>, side: Side) => {
  pressedBy(ctx, 'erp_enter_money');
  const { item: object, link, bill } = PAYS[side];
  const now = await rowsOf(ctx, bill).findOne({ where: { id: ctx.recordId! }, fields: ['bill_number', link] });
  const item = now?.[link] && (await rowsOf(ctx, object).findOne({ where: { id: now[link] }, fields: ['id', 'amount'] }));
  // What we give back for a credit is entered as a payment of its own.
  if (!item || !(Number(item.amount) > 0)) refuseAll('NO_PAYMENT_MADE', [{ reason: 'nothing_open', params: { documents: String(now?.bill_number ?? '') } }]);
  await needAccount(ctx, input.money_account);
  const { drafts, not_here } = await payOpenItems(ctx, side, [item.id], input.money_account);
  return { id: drafts[0].id, number: drafts[0].number, ...(not_here ? { outcome: 'not_here', not_here } : {}) };
};
export const payPurchaseBill = (input: { money_account: string }, ctx: ActionContext<'erp_purchase_bill', unknown>) => payBill(input, ctx, 'purchase');
export const receiveForSalesBill = (input: { money_account: string }, ctx: ActionContext<'erp_sales_bill', unknown>) => payBill(input, ctx, 'sales');
