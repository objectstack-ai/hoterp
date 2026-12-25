import type { CUSTOMER_PAYMENT, PURCHASE_BILL, SALES_BILL, SUPPLIER_PAYMENT } from '../posting/drafts.js';
import { ADDRESS_LINES } from '../posting/addresses.js';
import { CURRENCY_OF_PARTY } from '../posting/parties.js';
import { DECIMALS_OF } from '../posting/pricing.js';
import { QUANTITIES } from '../posting/quantities.js';
import { AMOUNTS, TYPED_AMOUNTS } from './amounts.js';

/**
 * What the hooks of bills and payments write into a draft as it is saved: currency, due date, amounts, tax by rate and totals (rules 53 to 55 of docs/stages/03/design.md). Source texts, because
 * a body cannot import. ⛔ Never copy them by hand.
 *
 * They go behind `draftOnly` and `lineOfDraft` (src/posting/drafts.ts) and take `before` from those. What only one card needs is in the text of that card, which the hook puts behind these.
 */
type Bill = typeof SALES_BILL | typeof PURCHASE_BILL;
type Payment = typeof CUSTOMER_PAYMENT | typeof SUPPLIER_PAYMENT;
/** The field with the number that an opening document had in the old system (rule 60). */
const numberOf = ({ object }: Bill) => (object === 'erp_sales_bill' ? 'reference' : 'supplier_bill_number');
const partyOf = ({ object }: Bill | Payment) => (['erp_sales_bill', 'erp_customer_payment'].includes(object) ? 'customer' : 'supplier');

/** The command `os migrate recompute-home-amounts` writes these two fields and nothing else, and the platform converts again whenever one of them is written. */
const LEAVE_COMPANY_AMOUNT = `for (const field of ['company_amount', 'exchange_rate']) delete ctx.input[field];`;

const isEmpty = `
      const isEmpty = (value) => value == null || (typeof value === 'string' && !value.trim());
      const byAnAction = !ctx.user || ctx.session?.isSystem;`;
/** Leaves `next`, the document as it will be, and `party`, its customer or supplier. Both are undefined when it is deleted, or when an action changes it. */
const nextAndParty = (document: Bill | Payment) => `${isEmpty}
      let next;
      let party;
      if (ctx.event === 'beforeInsert' || (ctx.event === 'beforeUpdate' && !byAnAction)) {
        next = { ...before, ...ctx.input };
        // The platform refuses a document without one, or of one that does not exist.
        party = isEmpty(next.${partyOf(document)}) ? null : await ctx.api.object('erp_${partyOf(document)}').findOne({ where: { id: next.${partyOf(document)} } });${CURRENCY_OF_PARTY}
        if (ctx.input.currency) next.currency = ctx.input.currency;
      }
`;

/**
 * For the hook of a bill, after `draftOnly`.
 *
 * - **Currency**: as on an order, when it is empty.
 * - **Payment terms** come from the customer or supplier on a new bill, and when that changes. Terms that a person empties stay empty.
 * - **Due date**, rule 54: of a bill only. It is worked out anew when the bill date or the terms change, unless another one is entered with that. An opening item keeps what is entered, before its
 *   date too (rule 60). A credit has none.
 * - **Billing address** of a sales bill, a text: filled when it is empty, and again when the customer changes and no new text comes with that.
 * - **Opening**: the amount that is entered is the total, and the net is zero, because nobody knows here what it was for. It has no more decimals than its currency.
 *   Its number is kept in capitals, as Post compares it, so a row of an import finds the draft that has it. Of an **import**, a row is refused that has no date, which would be filled in with today, and
 *   one whose number is on another draft of the supplier. The reference of a customer's bill may be the number of an order, so it stops nothing.
 * - The **bill date** is the date of the exchange rate, on the bill and on every line, because the platform converts an amount with a date on the same record.
 * - The **company amounts** of a posted bill stay (rule 55) when the platform's command works them out again, after a rate was corrected.
 * - A change by a person takes the acceptance of a difference away (rule 71).
 * - A draft that is **deleted**: its lines and its tax rows go first, by the system. A person has no right to delete tax rows, so the platform would refuse them the draft too; and each line that the
 *   person deletes writes the tax anew.
 */
export const billAsSaved = (bill: Bill) => `${QUANTITIES}${DECIMALS_OF}${AMOUNTS}${TYPED_AMOUNTS}${nextAndParty(bill)}
      if (ctx.event === 'beforeDelete') {
        for (const rows of ['${bill.object}_line', '${bill.object}_tax']) await ctx.api.object(rows).delete({ multi: true, where: { ${bill.field}: id } });
      }
      if (ctx.event === 'beforeUpdate' && before.status !== 'draft') ${LEAVE_COMPANY_AMOUNT}
      if (next && next.status !== 'reversal') {
        const day = (date) => (date ? String(date).slice(0, 10) : null);
        const changed = (field) => !before || (next[field] ?? null) !== (before[field] ?? null);
        const write = (values) => Object.assign(next, Object.assign(ctx.input, values));
        const asNumber = (text) => String(text ?? '').trim().toUpperCase();
        const otherDate = !before || day(next.bill_date) !== day(before.bill_date);
        if (otherDate) write({ rate_date: day(next.bill_date) });
        if (party && changed('${partyOf(bill)}') && (isEmpty(next.payment_terms) || (before && !changed('payment_terms')))) write({ payment_terms: party.payment_terms ?? null });
        if (next.kind === 'bill') {
          const entered = day(next.due_date) && (!before || day(next.due_date) !== day(before.due_date));
          if (day(next.bill_date) && !entered && (otherDate || changed('payment_terms') || !next.due_date)) {
            const terms = next.payment_terms ? await ctx.api.object('erp_payment_terms').findOne({ where: { id: next.payment_terms } }) : null;
            write({ due_date: dueOn(day(next.bill_date), terms) });
          }
          if (day(next.due_date) < day(next.bill_date)) throw { code: 'DUE_BEFORE_BILL', params: { due_date: day(next.due_date), bill_date: day(next.bill_date) } };
        } else if (next.kind !== 'opening' || !(Number(next.opening_amount) > 0)) write({ due_date: null });
        if (next.kind === 'opening') {
          const number = asNumber(next.${numberOf(bill)});
          if (ctx.input.from_spreadsheet) {
            if (!ctx.input.spreadsheet_date) throw { code: 'OPENING_DATE_MISSING' };
${bill.object === 'erp_sales_bill' ? '' : `            const others = await ctx.api.object('erp_purchase_bill').find({ where: { supplier: next.supplier, status: 'draft', kind: { $ne: 'opening' } }, fields: ['id', 'supplier_bill_number'], limit: 5000 });
            if (number && others.some((other) => asNumber(other.supplier_bill_number) === number)) throw { code: 'OPENING_NUMBER_ON_DRAFT', params: { party: party?.name, number } };
`}          }
          if (number && number !== next.${numberOf(bill)}) write({ ${numberOf(bill)}: number });
          refuseDecimals(next.opening_amount, next.currency);
          write({ net: 0, tax: 0, total: next.opening_amount ?? 0 });
        } else if (!before) write({ opening_amount: null, net: next.net ?? 0, tax: next.tax ?? 0, total: next.total ?? 0 });
        else if (before.kind === 'opening') write({ opening_amount: null, net: 0, tax: 0, total: 0 });${bill.object === 'erp_sales_bill' ? `
        if (party) {${ADDRESS_LINES}
          const sameText = before && next.billing_address === before.billing_address;
          if (isEmpty(next.billing_address) || (sameText && changed('customer'))) {
            const lines = addressLines(party.billing_address);
            write({ billing_address: lines.length ? [party.name, ...lines].join('\\n').slice(0, 1000) : null });
          }
        }` : `
        if (before) write({ difference_accepted_by: null, difference_accepted_at: null });`}
        if (before && otherDate) {
          const Line = ctx.api.object('${bill.object}_line');
          for (const { id: line } of await Line.find({ where: { ${bill.field}: id }, fields: ['id'], orderBy: [{ field: 'id', order: 'asc' }], limit: 5000 }))
            await Line.update({ id: line, rate_date: day(next.bill_date) });
        }
      }
`;

/**
 * For the hook of a bill's line, after `lineOfDraft`: puts the functions there. The texts of the cards, which fill in what comes from the goods or from the line that is credited, go between this
 * and `billLineAmounts`. They change `line` and `ctx.input` both. Leaves `bill`, which is held, and null where there is nothing to do: an action writes the amounts of the lines that it
 * changes by itself.
 *
 * ⚠ Every line that a person saves reads all lines of the bill: 500 imported at once take 40 seconds and more. An action that inserts lines numbers them, and then this hook does not run
 * (`BILL_LINE_WRITTEN_BY_HAND`): it writes their amounts and `rate_date`, the rows of the tax and the totals by itself, with the functions of amounts.ts, and is done in a tenth of the time.
 */
export const billLineAsSaved = (document: Bill) => `${QUANTITIES}${DECIMALS_OF}${AMOUNTS}${document.object === 'erp_sales_bill' ? '' : TYPED_AMOUNTS}
      const Bill = ctx.api.object('${document.object}');
      const bill = !ctx.previous || byPerson ? await Bill.findOne({ where: { id } }) : null;
      if (ctx.event === 'beforeUpdate' && ctx.input.company_amount !== undefined && !byPerson && (await Bill.findOne({ where: { id } }))?.status !== 'draft') ${LEAVE_COMPANY_AMOUNT}
`;

/**
 * For the text of a side that goes between them: `refuseInactiveRate()`, for a line whose rate can be chosen. Whoever has a rate that is inactive by now keeps it. What comes from an order, or from
 * the line that is credited, is taken as it is, so there it is not called.
 */
export const INACTIVE_RATE = `
      const refuseInactiveRate = async () => {
        const chosen = line.tax_rate && line.tax_rate !== before?.tax_rate ? await ctx.api.object('erp_tax_rate').findOne({ where: { id: line.tax_rate } }) : null;
        if (chosen && chosen.active === false) throw { code: 'TAX_RATE_INACTIVE', params: { tax_rate: chosen.name } };
      };
`;

/**
 * The amount of the line by rule 53, and then the tax by rate and the totals of the bill.
 *
 * On a supplier's bill an amount that is entered stays, to match the paper (rule 69), until quantity, price or discount changes. So does a tax that is typed over, until what it is on changes.
 *
 * ⚠ When several new lines come at once, this can run for all of them before the first is there to be read, as `priceOnLine` says of an import. That shows by the newest line. Then the new
 * totals are the old ones and the difference that this line makes, worked out from the rows of the tax: the tax of a rate comes from the sum of its lines, so the result is the same.
 *
 * On a credit `creditLineAmounts` in crediting.ts does all of this, because its lines take their amounts and their tax from what they credit.
 */
export const billLineAmounts = (document: Bill) => `
      if (bill && bill.kind !== 'credit') {
        const deleted = ctx.event === 'beforeDelete';
        if (!deleted) {
          const amount = amountOnBill(line, bill.currency);
          ctx.input.rate_date = String(bill.bill_date).slice(0, 10);${document.object === 'erp_sales_bill' ? `
          ctx.input.amount = line.amount = amount;` : `
          const differs = (field) => Number(line[field] ?? 0) !== Number(before?.[field] ?? 0);
          const entered = ctx.input.amount != null && (!before || differs('amount')) && Number(ctx.input.amount) !== amount;
          const stays = before?.amount_typed && !['quantity', 'price', 'discount'].some(differs);
          ctx.input.amount_typed = Boolean(entered || (stays && line.amount != null && Number(line.amount) !== amount));
          if (ctx.input.amount_typed) refuseDecimals(line.amount, bill.currency);
          else ctx.input.amount = line.amount = amount;`}
        }
        const Tax = ctx.api.object('${document.object}_tax');
        const rows = await Tax.find({ where: { ${document.field}: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
        const others = await ctx.api.object('${document.object}_line').find({
          where: { ${document.field}: id }, fields: ['id', 'amount', 'tax_rate', 'line_number'], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000,
        });
        const last = (bill.last_line_number || 0) - (ctx.previous ? 0 : 1); // the newest line but this one
        const all = !last || others.some(({ line_number }) => line_number === last)
          ? others.filter((other) => other.id !== before?.id)
          : [
              ...rows.map(({ tax_rate, taxed_amount }) => ({ tax_rate, amount: taxed_amount })),
              { amount: sumOf([bill.net, ...rows.map(({ taxed_amount }) => -taxed_amount)], bill.currency) },
              ...(before ? [{ tax_rate: before.tax_rate, amount: -(before.amount ?? 0) }] : []),
            ];
        if (!deleted) all.push({ amount: line.amount, tax_rate: line.tax_rate });
        const rates = await ctx.api.object('erp_tax_rate').find({ where: { id: { $in: [...new Set(all.map(({ tax_rate }) => tax_rate).filter(Boolean))] } }, limit: 1000 });
        const taxes = taxOf(all, new Map(rates.map((rate) => [rate.id, Number(rate.percentage)])), bill.currency).rows;
        for (const row of rows) if (!taxes.some(({ tax_rate }) => tax_rate === row.tax_rate)) await Tax.delete({ where: { id: row.id } });
        for (const one of taxes) {
          const row = rows.find(({ tax_rate }) => tax_rate === one.tax_rate);
          const typed = Boolean(row?.tax_typed) && Number(row.taxed_amount) === one.taxed;
          if (typed) one.tax = Number(row.tax);
          const values = { percentage: one.percentage, taxed_amount: one.taxed, tax: one.tax${document.object === 'erp_sales_bill' ? '' : ', tax_typed: typed'} };
          if (!row) await Tax.insert({ ${document.field}: id, tax_rate: one.tax_rate, ...values });
          else if (Object.entries(values).some(([field, value]) => (typeof value === 'number' ? Number(row[field]) !== value : Boolean(row[field]) !== value))) await Tax.update({ id: row.id, ...values });
        }
        const net = sumOf(all.map(({ amount }) => amount), bill.currency);
        const tax = sumOf(taxes.map((one) => one.tax), bill.currency);
        const totals = { net, tax, total: sumOf([net, tax], bill.currency) };
        // By id: the platform converts the total into the company's currency.
        if (Object.entries(totals).some(([field, value]) => Number(bill[field] ?? NaN) !== value)) await Bill.update({ id, ...totals });${document.object === 'erp_sales_bill' ? '' : `
        if (bill.difference_accepted_by) await Bill.update({ id, difference_accepted_by: null, difference_accepted_at: null });`}
      }
`;

/** For the hook of the tax rows of a supplier's bill, after `lineOfDraft`: a tax that a person types over to match the paper (rule 69) goes into the totals. The hook of the lines writes the rows itself. */
export const taxTypedOver = (document: typeof PURCHASE_BILL) => `${QUANTITIES}${DECIMALS_OF}${AMOUNTS}${TYPED_AMOUNTS}
      if (byPerson && ctx.event === 'beforeUpdate' && Number(line.tax ?? 0) !== Number(before.tax ?? 0)) {
        const Bill = ctx.api.object('${document.object}');
        const bill = await Bill.findOne({ where: { id } });
        refuseDecimals(line.tax, bill.currency);
        ctx.input.tax_typed = true;
        const tax = sumOf([bill.tax, line.tax, -(before.tax ?? 0)], bill.currency);
        await Bill.update({ id, tax, total: sumOf([bill.net, tax], bill.currency), difference_accepted_by: null, difference_accepted_at: null });
      }
`;

/**
 * For the hook of a payment, after `draftOnly`: the currency as on a bill, and that of the money account, where it is another one. Only then is the amount entered in it too (rule 63).
 */
export const paymentAsSaved = (payment: Payment) => `${nextAndParty(payment)}
      if (next) {
        const account = isEmpty(next.money_account) ? null : await ctx.api.object('erp_money_account').findOne({ where: { id: next.money_account } });
        const account_currency = account && account.currency !== next.currency ? account.currency : null;
        Object.assign(ctx.input, { account_currency, ...(account_currency ? {} : { account_amount: null }) });
      }
`;

/** For the hook of a payment's line, after `lineOfDraft`: whose it is, by which the lookups of the line offer what is open and what was ordered. */
export const paymentLineAsSaved = (payment: Payment) => `
      if (ctx.event === 'beforeInsert') {
        const paid = await ctx.api.object('${payment.object}').findOne({ where: { id } });
        if (paid) ctx.input.${partyOf(payment)} = line.${partyOf(payment)} = paid.${partyOf(payment)};
      }
`;
