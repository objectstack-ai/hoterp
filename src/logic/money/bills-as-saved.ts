import type { HookContext } from '@objectstack/spec/data';
import { rowsOf, type LineHook, type Row, type Saves } from '../context.js';
import { draftOnly, lineOfDraft, operationOfDraft, PURCHASE_BILL, PURCHASE_BILL_TAXES, SALES_BILL, type LineOfDraft } from '../drafts.js';
import { organizationOf, rateOn } from '../exchange-rates.js';
import { addressLines } from '../orders/addresses.js';
import { isEmpty } from '../orders/parties.js';
import { amountOnBill, asNumber, dueOn, refuseDecimals, sumOf, taxOf, type Taxed } from './amounts.js';
import { approvalOfOther } from './approved.js';
import { creditedOnLine } from './credits-as-saved.js';
import { ratesOfOtherParty } from './goods-on-line.js';
import { moneyAndParty } from './party.js';
import { goodsOnSalesLine } from './sales-bills-as-saved.js';
import { goodsOnPurchaseLine, sentBackOnLine, supplierBillSaved } from './supplier-bills-as-saved.js';

/**
 * Rule 8 for bills and credits, and what is written into a draft as it is saved: currency, due date, amounts, tax by rate and totals (rules 53 to 55 of docs/stages/03/design.md). What only one card
 * needs is in the file of that card: sales-bills-as-saved.ts, credits-as-saved.ts and supplier-bills-as-saved.ts, whose functions are called here.
 */
type Bill = typeof SALES_BILL | typeof PURCHASE_BILL;
const isSales = ({ object }: Bill) => object === 'erp_sales_bill';
const day = (date: unknown) => (date ? String(date).slice(0, 10) : null);

/** The command `os migrate recompute-home-amounts` writes these two fields and nothing else, and the platform converts again whenever one of them is written. */
const leaveCompanyAmount = (ctx: LineHook) => { for (const field of ['company_amount', 'exchange_rate']) delete ctx.input[field]; };

/**
 * Rule 60, for an opening document: its number in the old system is kept in capitals and without spaces around it, as Post compares it, so a row of an import finds the draft that has it. Answers the
 * field where it was written otherwise. Of an **import**, a row is refused that has no date, which would be filled in with today, and one that found another document than the opening one of the same
 * customer or supplier with the same number: whoever calls the import may name the fields by which it finds a document, and those of the mapping do not count then. An ordinary bill to a customer stops
 * no row, because its reference is often the number of the customer's own order; that of a supplier does (`supplierBillSaved`).
 */
const openingNumber = (ctx: LineHook, bill: Bill, before: Row | null | undefined, next: Row, party: string) => {
  const field = isSales(bill) ? 'reference' : 'supplier_bill_number';
  const number = asNumber(next[field]);
  if (ctx.input.from_spreadsheet) {
    if (!ctx.input.spreadsheet_date) throw { code: 'OPENING_DATE_MISSING' };
    if (before && (before.kind !== 'opening' || before[party] !== next[party] || asNumber(before[field]) !== number)) throw { code: 'NOT_THE_OPENING_BILL', params: { document: before[bill.number], number } };
  }
  return number && number !== next[field] ? { [field]: number } : undefined;
};

/**
 * - **Currency**: as on an order, when it is empty. With lines it stays when the customer or supplier changes (rule 94).
 * - **Payment terms** come from the customer or supplier on a new bill, and when that changes. Terms that a person empties stay empty.
 * - **Due date**, rule 54: of a bill only. It is worked out anew when the bill date or the terms change, unless another one is entered with that. An opening item keeps what is entered, before its
 *   date too (rule 60). A credit has none.
 * - **Billing address** of a sales bill, a text: filled when it is empty, and again when the customer changes and no new text comes with that.
 * - **Opening**: the amount that is entered is the total, and the net is zero, because nobody knows here what it was for. It has no more decimals than its currency. See `openingNumber` for its number.
 *   The **total on the paper** of a supplier has no more decimals than its currency either.
 * - The **bill date** is the date of the exchange rate, on the bill and on every line, because the platform converts an amount with a date on the same record.
 * - The **company amounts** of a posted bill stay (rule 55) when the platform's command works them out again, after a rate was corrected.
 * - Without an **exchange rate** for the day it is not saved (rule 55), and the message says who enters one.
 * - A rate that is entered or corrected **later** reaches the draft and its lines when the draft is next saved (rule 55).
 * - A change by a person takes the acceptance of a difference away (rule 71).
 * - A draft that is **deleted**: the platform deletes its lines and its tax rows, as the person. ⛔ Not here: it copies them to the recycle bin after this hook, and without them the draft would come
 *   back empty. So whoever may delete a bill may delete tax rows (`src/security/permission-sets.ts`), and the objects of those rows take no delete of their own.
 */
const billSaved = async (ctx: LineHook, bill: Bill) => {
  const { id, before } = await draftOnly(ctx, bill);
  const kind = isSales(bill) ? 'customer' : 'supplier';
  const { next, party, ofCompany } = (await moneyAndParty(ctx, before, kind)) ?? {};
  if (ctx.event === 'beforeUpdate' && before.status !== 'draft') leaveCompanyAmount(ctx);
  if (next && next.status !== 'reversal') {
    const changed = (field: string) => !before || (next[field] ?? null) !== (before[field] ?? null);
    const write = (values: object) => Object.assign(next, Object.assign(ctx.input, values));
    // From here on it is a draft like any other, and what is said of the rows of a file does not hold for it.
    if (before?.from_spreadsheet && !ctx.input.from_spreadsheet) write({ from_spreadsheet: false, spreadsheet_date: null });
    const otherDate = !before || day(next.bill_date) !== day(before.bill_date);
    if (otherDate) write({ rate_date: day(next.bill_date) });
    // Rule 94. The platform refuses it too, in words for whoever makes the app, and only after it has asked for a rate that would not help.
    if (before?.last_line_number > 0 && changed('currency')) throw { code: 'CURRENCY_STAYS', params: { currency: before.currency } };
    let otherRate = false;
    if (next.currency && next.rate_date) {
      const rate = await rateOn(ctx, next.currency, next.rate_date, organizationOf(ctx));
      // The platform converts again when the date of the rate is written, the same one too.
      otherRate = Boolean(before) && rate != null && Number(rate) !== Number(before.exchange_rate);
      if (otherRate) write({ rate_date: next.rate_date });
      // The platform refuses it too, in words for whoever may enter a rate.
      if (rate == null && (otherDate || changed('currency')) && next.currency !== ofCompany) throw { code: 'EXCHANGE_RATE_MISSING', params: { currency: next.currency, date: next.rate_date } };
    }
    if (party && changed(kind) && (isEmpty(next.payment_terms) || (before && !changed('payment_terms')))) write({ payment_terms: party.payment_terms ?? null });
    if (next.kind === 'bill') {
      const entered = day(next.due_date) && (!before || day(next.due_date) !== day(before.due_date));
      if (day(next.bill_date) && !entered && (otherDate || changed('payment_terms') || !next.due_date)) {
        const terms = next.payment_terms ? await ctx.api.object('erp_payment_terms').findOne({ where: { id: next.payment_terms } }) : null;
        write({ due_date: dueOn(day(next.bill_date)!, terms) });
      }
      if (day(next.due_date)! < day(next.bill_date)!) throw { code: 'DUE_BEFORE_BILL', params: { due_date: day(next.due_date), bill_date: day(next.bill_date) } };
    } else if (next.kind !== 'opening' || !(Number(next.opening_amount) > 0)) write({ due_date: null });
    if (next.kind === 'opening') {
      const number = openingNumber(ctx, bill, before, next, kind);
      if (number) write(number);
      refuseDecimals(next.opening_amount, next.currency);
      write({ net: 0, tax: 0, total: next.opening_amount ?? 0 });
    } else if (!before) write({ opening_amount: null, net: next.net ?? 0, tax: next.tax ?? 0, total: next.total ?? 0 });
    else if (before.kind === 'opening') write({ opening_amount: null, net: 0, tax: 0, total: 0 });
    if (!isSales(bill)) {
      refuseDecimals(next.total_on_paper, next.currency);
      if (before) write({ difference_accepted_by: null, difference_accepted_at: null });
    } else if (party) {
      const sameText = before && next.billing_address === before.billing_address;
      if (isEmpty(next.billing_address) || (sameText && changed('customer'))) {
        const lines = addressLines(party.billing_address);
        write({ billing_address: lines.length ? [party.name, ...lines].join('\n').slice(0, 1000) : null });
      }
    }
    if (before && (otherDate || otherRate)) {
      const Line = rowsOf(ctx, `${bill.object}_line`);
      // Without the rate, by which the hook of the line knows that nothing else changes (`BILL_LINE_WRITTEN_BY_HAND`). The platform writes the right one in its place.
      for (const line of await Line.find({ where: { [bill.field]: id }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 }))
        await Line.update({ id: line.id as string, rate_date: day(next.bill_date), exchange_rate: null });
    }
  }
  return { id, before: before as Row | undefined, next: next as Row | undefined, party: party as Row | null | undefined };
};
export const salesBillSaved = async (ctx: HookContext<'erp_sales_bill', Saves>) => {
  await ratesOfOtherParty(ctx, 'sales', await billSaved(ctx, SALES_BILL));
};
export const purchaseBillSaved = async (ctx: HookContext<'erp_purchase_bill', Saves>) => {
  const saved = await billSaved(ctx, PURCHASE_BILL);
  await supplierBillSaved(ctx, saved);
  approvalOfOther(ctx, PURCHASE_BILL.object, saved.before, saved.next);
  await ratesOfOtherParty(ctx, 'purchase', saved);
};

/**
 * A line, and its bill, which is held. `bill` is null where there is nothing to do: an action writes the amounts of the lines that it changes by itself.
 *
 * *Credited Line* and *Price Only* are a credit's alone. On any other document they are refused, because a line that has one of them does not count as billing its goods.
 */
export type LineOnBill = LineOfDraft & { bill: Row | null };
const lineTaken = async (ctx: LineHook, document: Bill): Promise<LineOnBill | undefined> => {
  if (ctx.referentialCascadeDelete) return undefined; // the bill is deleted, and its own hook holds it
  const taken = await lineOfDraft(ctx, document);
  if (!taken) return undefined;
  const billNow = async () => (await rowsOf(ctx, document.object).findOne({ where: { id: taken.id } })) as Row | null;
  const bill = !ctx.previous || taken.byPerson ? await billNow() : null;
  if (ctx.event === 'beforeUpdate' && ctx.input.company_amount !== undefined && !taken.byPerson && (await billNow())?.status !== 'draft') leaveCompanyAmount(ctx);
  if (bill && bill.kind !== 'credit' && ctx.event !== 'beforeDelete' && (taken.line.credited_line || taken.line.price_only)) throw { code: 'ONLY_ON_A_CREDIT' };
  return { ...taken, bill };
};

/** The amount of the line by rule 53. On a credit `creditLineAmounts` works it out, in the hook after this one. */
const amountOnSalesLine = (ctx: LineHook, { line, bill }: LineOnBill) => {
  if (bill && bill.kind !== 'credit' && ctx.event !== 'beforeDelete') ctx.input.amount = line.amount = amountOnBill(line, bill.currency);
};
/** On a supplier's bill an amount that is entered stays, to match the paper (rule 69), until quantity, price or discount changes. */
const amountOnPurchaseLine = (ctx: LineHook, { line, before, bill }: LineOnBill) => {
  if (!bill || bill.kind === 'credit' || ctx.event === 'beforeDelete') return;
  const amount = amountOnBill(line, bill.currency);
  const differs = (field: string) => Number(line[field] ?? 0) !== Number(before?.[field] ?? 0);
  // A line without a price has no amount, so a zero is entered there too.
  const entered = ctx.input.amount != null && (!before || before.amount == null || differs('amount')) && Number(ctx.input.amount) !== amount;
  const stays = before?.amount_typed && !['quantity', 'price', 'discount'].some(differs);
  ctx.input.amount_typed = Boolean(entered || (stays && line.amount != null && Number(line.amount) !== amount));
  if (ctx.input.amount_typed) refuseDecimals(line.amount, bill.currency);
  else ctx.input.amount = line.amount = amount;
};

/**
 * After the amount of the line: the tax by rate and the totals of the bill. On a supplier's bill a tax that is typed over stays, until what it is on changes.
 *
 * ⚠ When several new lines come at once, this can run for all of them before the first is there to be read, as `priceOnLine` says of an import. That shows by the newest line. Then the new
 * totals are the old ones and the difference that this line makes, worked out from the rows of the tax: the tax of a rate comes from the sum of its lines, so the result is the same.
 *
 * On a credit `creditLineAmounts` in credits-as-saved.ts does all of this, in a hook of its own after this one, because its lines take their amounts and their tax from what they credit.
 */
const totalsOfBill = async (ctx: LineHook, { line, before, id, bill }: LineOnBill, document: Bill) => {
  if (!bill || bill.kind === 'credit') return;
  const deleted = ctx.event === 'beforeDelete';
  if (!deleted) ctx.input.rate_date = String(bill.bill_date).slice(0, 10);
  const Tax = rowsOf(ctx, `${document.object}_tax`);
  const rows = (await Tax.find({ where: { [document.field]: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 })) as Row[];
  const others = (await rowsOf(ctx, `${document.object}_line`).find({
    where: { [document.field]: id }, fields: ['id', 'amount', 'tax_rate', 'line_number'], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000,
  })) as Row[];
  const last = (bill.last_line_number || 0) - (ctx.previous ? 0 : 1); // the newest line but this one
  const all: Taxed[] = ctx.restored || !last || others.some(({ line_number }) => line_number === last)
    ? others.filter((other) => other.id !== before?.id).map(({ amount, tax_rate }) => ({ amount, tax_rate }))
    : [
        ...rows.map(({ tax_rate, taxed_amount }) => ({ tax_rate, amount: taxed_amount })),
        { amount: sumOf([bill.net, ...rows.map(({ taxed_amount }) => -taxed_amount)], bill.currency) },
        ...(before ? [{ tax_rate: before.tax_rate, amount: -(before.amount ?? 0) }] : []),
      ];
  if (!deleted) all.push({ amount: line.amount, tax_rate: line.tax_rate });
  const wanted = [...new Set(all.map(({ tax_rate }) => tax_rate).filter((one): one is string => Boolean(one)))];
  const rates = await ctx.api.object('erp_tax_rate').find({ where: { id: { $in: wanted } }, limit: 1000 });
  const taxes = taxOf(all, new Map(rates.map((rate) => [rate.id, Number(rate.percentage)])), bill.currency).rows;
  for (const row of rows) if (!taxes.some(({ tax_rate }) => tax_rate === row.tax_rate)) await Tax.delete({ where: { id: row.id } });
  for (const one of taxes) {
    const row = rows.find(({ tax_rate }) => tax_rate === one.tax_rate);
    const typed = Boolean(row?.tax_typed) && Number(row!.taxed_amount) === one.taxed;
    if (typed) one.tax = Number(row!.tax);
    const values = { percentage: one.percentage, taxed_amount: one.taxed, tax: one.tax, ...(isSales(document) ? {} : { tax_typed: typed }) };
    if (!row) await Tax.insert({ [document.field]: id, tax_rate: one.tax_rate, ...values });
    else if (Object.entries(values).some(([field, value]) => (typeof value === 'number' ? Number(row[field]) !== value : Boolean(row[field]) !== value))) await Tax.update({ id: row.id, ...values });
  }
  const net = sumOf(all.map(({ amount }) => amount), bill.currency);
  const tax = sumOf(taxes.map((one) => one.tax), bill.currency);
  const totals = { net, tax, total: sumOf([net, tax], bill.currency) };
  const BillNow = rowsOf(ctx, document.object);
  // By id: the platform converts the total into the company's currency.
  if (Object.entries(totals).some(([field, value]) => Number(bill[field] ?? NaN) !== value)) await BillNow.update({ id, ...totals });
  if (!isSales(document) && bill.difference_accepted_by) await BillNow.update({ id, difference_accepted_by: null, difference_accepted_at: null });
};

/**
 * The line of a bill or credit. First what comes from the goods or from the line that is credited, which changes `line` and `ctx.input` both, and then the amount, the tax and the totals. On a credit
 * the hook after this one does the second half: together they are over the 32 KB that the platform takes.
 *
 * ⛔ In this order: the bill is taken first, and each step uses what the ones before it leave.
 *
 * ⚠ Every line that a person saves reads all lines of the bill: 500 imported at once take 40 seconds and more. An action that inserts lines numbers them, and then this hook does not run
 * (`BILL_LINE_WRITTEN_BY_HAND`): it writes their amounts and `rate_date`, the rows of the tax and the totals by itself, with the functions of amounts.ts, and is done in a tenth of the time.
 */
export const salesBillLineSaved = async (ctx: HookContext<'erp_sales_bill_line', Saves>) => {
  const taken = await lineTaken(ctx, SALES_BILL);
  if (!taken) return;
  await goodsOnSalesLine(ctx, taken);
  await creditedOnLine(ctx, 'sales', taken);
  amountOnSalesLine(ctx, taken);
  await totalsOfBill(ctx, taken, SALES_BILL);
};
export const purchaseBillLineSaved = async (ctx: HookContext<'erp_purchase_bill_line', Saves>) => {
  const taken = await lineTaken(ctx, PURCHASE_BILL);
  if (!taken) return;
  await goodsOnPurchaseLine(ctx, taken);
  await creditedOnLine(ctx, 'purchase', taken);
  await sentBackOnLine(ctx, taken);
  amountOnPurchaseLine(ctx, taken);
  await totalsOfBill(ctx, taken, PURCHASE_BILL);
};

/** The tax rows of a supplier's bill: a tax that a person types over to match the paper (rule 69) goes into the totals. The hook of the lines writes the rows itself. */
export const purchaseBillTaxSaved = async (ctx: HookContext<'erp_purchase_bill_tax', 'beforeUpdate'>) => {
  const taken = await operationOfDraft(ctx, PURCHASE_BILL_TAXES);
  if (!taken) return;
  const { line, before, byPerson, id } = taken;
  if (!byPerson || Number(line.tax ?? 0) === Number(before.tax ?? 0)) return;
  const Bill = ctx.api.object('erp_purchase_bill');
  const bill = (await Bill.findOne({ where: { id } }))!;
  refuseDecimals(line.tax, bill.currency!);
  ctx.input.tax_typed = true;
  const tax = sumOf([bill.tax, line.tax, -(before.tax ?? 0)], bill.currency!);
  await Bill.update({ id, tax, total: sumOf([bill.net, tax], bill.currency!), difference_accepted_by: null, difference_accepted_at: null });
};
