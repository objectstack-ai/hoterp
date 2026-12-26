import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins, inCoins } from '../amounts.js';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, compare, inChunks, rowsById } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { rowsNaming } from './goods-days.js';

/**
 * **Pay**: makes drafts of payments to suppliers from what is ticked in *Payables*, as *Screens* of docs/stages/03/design.md says.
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

type Payable = AppRecord<'erp_payable'>;
type Why = 'nothing_open' | 'drafts' | 'covered';
/** What of an open item goes on a draft: below zero for a credit or an earlier payment that is used. */
interface Going {
  item: Payable;
  coins: bigint;
}

/**
 * One draft for each supplier and currency, of 500 lines at most, dated today, from this money account. It pays what is open on each ticked bill, less what other drafts hold. Ticked credits and earlier payments
 * are used in it, so its amount is what is left to pay. Answers what the dialog shows, and what became of each ticked row. Refuses when there is no draft.
 */
const payOpenItems = async (ctx: ActionContext<'erp_payable', unknown>, ticked: string[], money_account: string) => {
  const Payment = ctx.api.object('erp_supplier_payment');
  const Line = ctx.api.object('erp_supplier_payment_line');
  const items = [...(await byId(ctx, 'erp_payable', ticked)).values()];
  const suppliers = await byId(ctx, 'erp_supplier', items.map((item) => item.supplier));
  const lines = await rowsNaming(ctx, 'erp_supplier_payment_line', 'payable', ticked, ['payable', 'supplier_payment', 'amount', 'written_off']);
  const payments = await byId(ctx, 'erp_supplier_payment', lines.map((line) => line.supplier_payment), ['status', 'payment_number']);
  const why = new Map<string, Why>(); // by the id of the item, when it is on no new draft
  const drafts = new Map<string, string[]>();
  const groups = new Map<string, Going[]>();
  for (const item of items) {
    const currency = item.currency!;
    const held = lines.filter((line) => line.payable === item.id && payments.get(line.supplier_payment)!.status === 'draft');
    const open = inCoins(item.open_amount, currency);
    const size = open < 0n ? -open : open;
    const free = held.reduce((left, line) => left - inCoins(line.amount ?? 0, currency) - inCoins(line.written_off ?? 0, currency), size);
    drafts.set(item.id, held.map((line) => payments.get(line.supplier_payment)!.payment_number!));
    if (free <= 0n) {
      why.set(item.id, size ? 'drafts' : 'nothing_open');
      continue;
    }
    const key = suppliers.get(item.supplier!)!.code + ' ' + currency;
    groups.set(key, [...(groups.get(key) ?? []), { item, coins: open < 0n ? -free : free }]);
  }
  const made: { id: string; number: string; party: string; lines: number; amount: string; currency: string }[] = [];
  const paid: Payable[] = [];
  // By due date, without one by date, and what is used after what is paid.
  const turn = ({ item, coins }: Going) => JSON.stringify([coins < 0n ? 1 : 0, String(item.due_date ?? item.item_date).slice(0, 10), item.source_document_number, item.source_line_number ?? 0]);
  await ctx.api.transaction(async () => {
    for (const key of [...groups.keys()].sort())
      for (const some of inChunks(groups.get(key)!.sort((a, b) => compare(turn(a), turn(b))), 500)) {
        const supplier = some[0].item.supplier!;
        const currency = some[0].item.currency!;
        const sum = some.reduce((all, { coins }) => all + coins, 0n);
        if (sum <= 0n) {
          for (const { item } of some) why.set(item.id, 'covered');
          continue;
        }
        const amount = fromCoins(sum, currency);
        const payment = await Payment.insert({ kind: 'paid', supplier, currency, money_account, amount, last_line_number: some.length });
        // Numbered, so that the hook of the line has nothing to do for them.
        const values = some.map(({ item, coins }, i) => ({ supplier_payment: payment.id, supplier, line_number: i + 1, payable: item.id, amount: fromCoins(coins < 0n ? -coins : coins, currency) }));
        for (const page of inChunks(values, 100)) await Line.insert(page);
        made.push({ id: payment.id, number: payment.payment_number!, party: suppliers.get(supplier)!.name!, lines: some.length, amount: amount.toFixed(decimalsOf(currency)), currency });
        paid.push(...some.map(({ item }) => item));
      }
  }, { require: true });

  const listed = (names: string[]) => [...new Set(names)].sort().slice(0, 20).join(', ') + (new Set(names).size > 20 ? ', …' : '');
  const left = (reason: Why) => items.filter((item) => why.get(item.id) === reason);
  const documents = (reason: Why) => listed(left(reason).map((item) => item.source_document_number!));
  const onDrafts = listed(left('drafts').flatMap((item) => drafts.get(item.id)!));
  if (!made.length) {
    const found: Finding[] = (['nothing_open', 'covered'] as const).filter((reason) => left(reason).length).map((reason) => ({ reason, params: { documents: documents(reason) } }));
    if (onDrafts) found.push({ reason: 'drafts', params: { drafts: onDrafts } });
    refuseAll('NO_PAYMENT_MADE', found);
  }
  const bills = paid.filter((item) => item.kind === 'bill' && item.source_object === 'erp_purchase_bill');
  const missing = await notHereOn(ctx, bills.map((item) => item.source_record!));
  const not_here = bills.flatMap(({ source_record, source_document_number }) => {
    const goods = missing.get(source_record!);
    return goods ? [source_document_number + ': ' + goods.slice(0, 20).join(', ')] : [];
  }).slice(0, 20).join('; ');
  const answer = { drafts: made, not_here: not_here || undefined, on_drafts: onDrafts || undefined, covered: documents('covered') || undefined, nothing_open: documents('nothing_open') || undefined };
  if (ticked.length < 2) return answer;
  const failed: { id: string; message: string }[] = [];
  for (const { id } of items) {
    const reason = why.get(id);
    if (reason) failed.push({ id, message: await ctx.text(reason, reason === 'drafts' ? { drafts: listed(drafts.get(id)!) } : {}) });
  }
  return { ...answer, succeeded: paid.map(({ id }) => id), failed };
};

export const payPayables = async (input: Ticked & { money_account: string }, ctx: ActionContext<'erp_payable', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_enter_money');
  if (!(await ctx.api.object('erp_money_account').findOne({ where: { id: input.money_account } }))) throw { code: 'DOCUMENT_NOT_FOUND' };
  return payOpenItems(ctx, ticked, input.money_account);
};
