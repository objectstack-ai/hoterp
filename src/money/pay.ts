import { DECIMALS_OF } from '../posting/pricing.js';
import { QUANTITIES } from '../posting/quantities.js';
import { REFUSE_ALL, type RefusalCode } from '../posting/refusals.js';
import { READING } from '../posting/requests.js';
import { AMOUNTS } from './amounts.js';
import { ROWS_NAMING } from './goods-days.js';

/**
 * **Pay**: makes drafts of payments to suppliers from what is ticked in *Payables*, as *Screens* of docs/stages/03/design.md says. `payingBody` puts the source text in front of the action's own source. ⛔ Never copy it by hand.
 *
 * Nothing is held meanwhile. Two people who press at the same moment get two drafts of the same bills, and Post stops the second (rule 62).
 */
export interface Paying {
  /**
   * One draft for each supplier and currency, of 500 lines at most, dated today, from this money account. It pays what is open on each ticked bill, less what other drafts hold. Ticked credits and earlier payments
   * are used in it, so its amount is what is left to pay. Answers what the dialog shows, and what became of each ticked row. Refuses when there is no draft.
   */
  payOpenItems(ticked: string[], money_account: string): Promise<Record<string, unknown>>;
}

export const PAY_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NO_PAYMENT_MADE', 'CURRENCY_MISSING'] satisfies RefusalCode[];

/** What the list says about a ticked row that is on no new draft. */
export const NOT_PAID = {
  nothing_open: { message: 'Nothing is open on it any more.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
  covered: { message: 'What was ticked comes to nothing to pay. Press Match to set the credits off against the bills.' },
};
export const DRAFT_PAYMENTS = {
  title: 'Draft Payments',
  description: 'Check each one and post it when the money has been sent.',
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [
        { path: 'number', label: 'Payment' }, { path: 'party', label: 'Supplier' }, { path: 'lines', label: 'Lines' }, { path: 'amount', label: 'Amount' }, { path: 'currency', label: 'Currency' },
      ],
    },
    { path: 'not_here', label: 'Billed, Not Here', format: 'text' as const },
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'covered', label: 'Left Out: Covered by Credits. Press Match', format: 'text' as const },
    { path: 'nothing_open', label: 'Left Out: Nothing Open', format: 'text' as const },
  ],
};

const PAY = `${QUANTITIES}${REFUSE_ALL}${READING}${DECIMALS_OF}${AMOUNTS}${ROWS_NAMING}
const callerMay = (capability) => (ctx.user?.systemPermissions ?? []).includes(capability);
/**
 * What these bills have billed that is not here (rule 70), in words by the id of the bill. Goods that came are laid on the bill lines of their order line that were posted first, as rule 74 has it.
 */
const notHereOn = async (bills) => {
  const own = await rowsNaming('erp_purchase_bill_line', 'purchase_bill', bills, ['purchase_bill', 'order_line', 'movement_line', 'price_only']);
  const words = new Map();
  for (const [field, object] of [['order_line', 'erp_purchase_order_line'], ['movement_line', 'erp_stock_movement_line']]) {
    const goods = [...(await byId(object, own.filter((line) => !line.price_only).map((line) => line[field]).filter(Boolean))).values()].filter((line) => whole(line.not_here_quantity ?? 0) > 0);
    if (!goods.length) continue;
    const items = await byId('erp_item', goods.map((line) => line.item), ['code', 'decimals']);
    const billing = (await rowsNaming('erp_purchase_bill_line', field, goods.map((line) => line.id), [field, 'purchase_bill', 'credited_line', 'price_only', 'base_quantity', 'line_number'])).filter((line) => !line.price_only);
    const documents = await byId('erp_purchase_bill', billing.map((line) => line.purchase_bill), ['kind', 'status', 'posted_at']);
    const inForce = billing.filter((line) => documents.get(line.purchase_bill).status === 'posted');
    const credited = new Map();
    for (const line of inForce) if (line.credited_line) credited.set(line.credited_line, (credited.get(line.credited_line) ?? 0) + whole(line.base_quantity));
    const when = (line) => String(documents.get(line.purchase_bill).posted_at) + ' ' + line.purchase_bill + ' ' + String(line.line_number).padStart(4, '0');
    for (const { id, item, billed_quantity, not_here_quantity } of goods) {
      let here = whole(billed_quantity) - whole(not_here_quantity);
      for (const line of inForce.filter((one) => one[field] === id && !one.credited_line).sort((a, b) => (when(a) < when(b) ? -1 : 1))) {
        const left = whole(line.base_quantity) - (credited.get(line.id) ?? 0);
        const missing = Math.max(0, left - here);
        here = Math.max(0, here - left);
        const { code, decimals } = items.get(item);
        if (missing) words.set(line.purchase_bill, [...(words.get(line.purchase_bill) ?? []), inDecimals(missing, Number(decimals)) + ' ' + code]);
      }
    }
  }
  return words;
};
const payOpenItems = async (ticked, money_account) => {
  const Payment = ctx.api.object('erp_supplier_payment');
  const Line = ctx.api.object('erp_supplier_payment_line');
  const items = [...(await byId('erp_payable', ticked)).values()];
  const suppliers = await byId('erp_supplier', items.map((item) => item.supplier));
  const lines = await rowsNaming('erp_supplier_payment_line', 'payable', ticked, ['payable', 'supplier_payment', 'amount', 'written_off']);
  const payments = await byId('erp_supplier_payment', lines.map((line) => line.supplier_payment), ['status', 'payment_number']);
  const why = new Map(); // by the id of the item, when it is on no new draft
  const drafts = new Map();
  const groups = new Map();
  for (const item of items) {
    const held = lines.filter((line) => line.payable === item.id && payments.get(line.supplier_payment).status === 'draft');
    const open = inCoins(item.open_amount, item.currency);
    const size = open < 0n ? -open : open;
    const free = held.reduce((left, line) => left - inCoins(line.amount ?? 0, item.currency) - inCoins(line.written_off ?? 0, item.currency), size);
    drafts.set(item.id, [...new Set(held.map((line) => payments.get(line.supplier_payment).payment_number))].sort());
    if (free <= 0n) {
      why.set(item.id, size ? 'drafts' : 'nothing_open');
      continue;
    }
    const key = suppliers.get(item.supplier).code + ' ' + item.currency;
    groups.set(key, [...(groups.get(key) ?? []), { item, coins: open < 0n ? -free : free }]);
  }
  const made = [];
  const paid = [];
  // By due date, without one by date, and what is used after what is paid.
  const turn = ({ item, coins }) => JSON.stringify([coins < 0n ? 1 : 0, String(item.due_date ?? item.item_date).slice(0, 10), item.source_document_number, item.source_line_number ?? 0]);
  await ctx.api.transaction(async () => {
    for (const key of [...groups.keys()].sort())
      for (const some of inChunks(groups.get(key).sort((a, b) => (turn(a) < turn(b) ? -1 : 1)), 500)) {
        const [{ item: { supplier, currency } }] = some;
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
        made.push({ id: payment.id, number: payment.payment_number, party: suppliers.get(supplier).name, lines: some.length, amount: amount.toFixed(decimalsOf(currency)), currency });
        paid.push(...some.map(({ item }) => item));
      }
  }, { require: true });

  const listed = (names) => [...new Set(names)].sort().slice(0, 20).join(', ') + (new Set(names).size > 20 ? ', …' : '');
  const left = (reason) => items.filter((item) => why.get(item.id) === reason);
  const documents = (reason) => listed(left(reason).map((item) => item.source_document_number));
  const onDrafts = listed(left('drafts').flatMap((item) => drafts.get(item.id)));
  if (!made.length) {
    const found = ['nothing_open', 'covered'].filter((reason) => left(reason).length).map((reason) => ({ reason, params: { documents: documents(reason) } }));
    if (onDrafts) found.push({ reason: 'drafts', params: { drafts: onDrafts } });
    refuseAll('NO_PAYMENT_MADE', found);
  }
  const bills = paid.filter((item) => item.kind === 'bill' && item.source_object === 'erp_purchase_bill');
  const missing = await notHereOn(bills.map((item) => item.source_record));
  const not_here = bills.filter((item) => missing.has(item.source_record)).map((item) => item.source_document_number + ': ' + missing.get(item.source_record).slice(0, 20).join(', ')).slice(0, 20).join('; ');
  const answer = { drafts: made, not_here: not_here || undefined, on_drafts: onDrafts || undefined, covered: documents('covered') || undefined, nothing_open: documents('nothing_open') || undefined };
  if (ticked.length < 2) return answer;
  const failed = [];
  for (const item of items.filter(({ id }) => why.has(id))) {
    const reason = why.get(item.id);
    failed.push({ id: item.id, message: await ctx.text(reason, reason === 'drafts' ? { drafts: listed(drafts.get(item.id)) } : {}) });
  }
  return { ...answer, succeeded: paid.map(({ id }) => id), failed };
};
`;

export const payingBody = (source: string) => ({
  language: 'js' as const,
  source: PAY + source,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
});
