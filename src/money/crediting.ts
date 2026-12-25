import type { Side } from '../objects/money.js';
import type { PURCHASE_BILL, SALES_BILL } from '../posting/drafts.js';
import type { RefusalCode } from '../posting/refusals.js';
import { READING } from '../posting/requests.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';
import { TAX_ROWS } from './tax-rows.js';

/**
 * Credits on both sides as they are saved: rule 57 of docs/stages/03/design.md, for the hook of a line, and what the button **Credit** says. What Post, Reverse and Credit do is in
 * src/logic/money/crediting.ts and credit-drafts.ts.
 *
 * `CREDITS` does the same as `billLinesLeft` and `creditAmounts` there, because the body of a hook is still a text and cannot import. test/shared-code.test.ts holds the two together.
 * ⛔ Never copy it by hand.
 */
export interface Credits {
  /**
   * What the credits in force have left of these lines of bills, by id. Those that were reversed are left out. `except` is the credit that is being posted or saved. Call it while the bills of
   * the lines are held, or somebody else credits them meanwhile.
   */
  billLinesLeft(ids: string[], except?: string): Promise<Map<string, Left>>;
  /**
   * The amount and the tax of each line of a credit, in line order, by *Sharing an amount*; of a line that names nothing only the amount. It takes both, and the quantity, off `left`, so that the
   * next line of the same credit finds what this one leaves. What is below zero afterwards was too much.
   */
  creditAmounts(lines: Record<string, unknown>[], left: Map<string, Left>, currency: string): { amount: number | null; tax: number | null }[];
}
/** In the smallest coin and in whole hundred-thousandths. */
interface OfLine {
  amount: bigint;
  /** Its share by rule 53, of the tax as it was worked out and not as somebody typed it over (rule 72). */
  tax: bigint;
  quantity: bigint;
}
interface Left extends OfLine {
  line: Record<string, unknown>;
  bill: Record<string, unknown>;
  /** What it had when it was posted. */
  whole: OfLine;
  /** What credits and their reversals changed, by day and earliest first, those that were reversed since included. */
  days: (OfLine & { date: string })[];
}

/** As `rowsNaming` in src/logic/money/goods-days.ts. */
const ROWS_NAMING = `
const rowsNaming = async (object, field, ids, fields) => {
  const found = [];
  for (const some of inChunks([...new Set(ids)], 100))
    for (let page; !page || page.length === 2000; ) {
      const after = page ? { id: { $gt: page[page.length - 1].id } } : {};
      page = await ctx.api.object(object).find({ where: { [field]: { $in: some }, ...after }, fields: ['id', ...fields], orderBy: [{ field: 'id', order: 'asc' }], limit: 2000 });
      found.push(...page);
    }
  return found;
};
`;

/** Behind `QUANTITIES`, `DECIMALS_OF`, `AMOUNTS` and something that has `byId` and `inChunks`. `BILL` has `object` and `field`. */
export const CREDITS = `${ROWS_NAMING}
const billLinesLeft = async (ids, except) => {
  const BillLine = ctx.api.object(BILL.object + '_line');
  const wanted = new Set(ids.filter(Boolean));
  const left = new Map();
  if (!wanted.size) return left;
  const bills = await byId(BILL.object, [...(await byId(BILL.object + '_line', [...wanted])).values()].map((line) => line[BILL.field]));
  for (const bill of bills.values()) {
    const { currency } = bill;
    const ofBill = { where: { [BILL.field]: bill.id }, limit: 1000 };
    const lines = await BillLine.find({ ...ofBill, orderBy: [{ field: 'line_number', order: 'asc' }] });
    const percentages = new Map((await ctx.api.object(BILL.object + '_tax').find(ofBill)).map((row) => [row.tax_rate, Number(row.percentage)]));
    const { ofLines } = taxOf(lines, percentages, currency);
    lines.forEach((line, i) => {
      if (!wanted.has(line.id)) return;
      const all = { amount: inCoins(line.amount ?? 0, currency), tax: inCoins(ofLines[i], currency), quantity: BigInt(whole(line.base_quantity ?? 0)) };
      left.set(line.id, { line, bill, whole: all, ...all, days: new Map() });
    });
  }
  const crediting = (await rowsNaming(BILL.object + '_line', 'credited_line', [...left.keys()], ['credited_line', BILL.field, 'amount', 'tax', 'base_quantity', 'price_only']))
    .filter((line) => line[BILL.field] !== except);
  const credits = await byId(BILL.object, crediting.map((line) => line[BILL.field]));
  for (const line of crediting) {
    const { status, kind, bill_date } = credits.get(line[BILL.field]);
    if (status === 'draft' || kind !== 'credit') continue;
    const of = left.get(line.credited_line);
    const { currency } = of.bill;
    // The amounts of a reversal are the opposite already, and its quantities are not.
    const quantity = line.price_only ? 0n : BigInt(whole(line.base_quantity ?? 0));
    const taken = { amount: inCoins(line.amount ?? 0, currency), tax: inCoins(line.tax ?? 0, currency), quantity: status === 'reversal' ? -quantity : quantity };
    const date = String(bill_date).slice(0, 10);
    const day = of.days.get(date) ?? { date, amount: 0n, tax: 0n, quantity: 0n };
    for (const field of ['amount', 'tax', 'quantity']) {
      day[field] -= taken[field];
      if (status === 'posted') of[field] -= taken[field];
    }
    of.days.set(date, day);
  }
  for (const of of left.values()) of.days = [...of.days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  return left;
};
const creditAmounts = (lines, left, currency) => lines.map((line) => {
  const of = left.get(line.credited_line);
  if (!of) return { amount: line.amount_typed ? Number(line.amount) : amountOnBill(line, currency), tax: null };
  const quantity = line.price_only ? 0n : BigInt(whole(line.base_quantity ?? 0));
  const entered = line.amount_typed ? line.amount : line.price_only ? amountOnBill(line, currency) : undefined;
  const amount = entered !== undefined ? inCoins(entered ?? 0, currency) : of.quantity > 0n ? divided(of.amount * quantity, of.quantity) : 0n;
  const tax = of.amount > 0n ? divided(of.tax * amount, of.amount) : 0n;
  Object.assign(of, { amount: of.amount - amount, tax: of.tax - tax, quantity: of.quantity - quantity });
  return { amount: entered === null ? null : fromCoins(amount, currency), tax: fromCoins(tax, currency) };
});
`;

type Document = typeof SALES_BILL | typeof PURCHASE_BILL;
/**
 * For the hook of a line, between `billLineAsSaved` and `billLineAmounts`: a line that names a `credited_line` has the goods, the category and the tax rate of that line, whatever is entered.
 * *With quantity* it has the price and the discount too, for the unit of this line, and *In Base Units*. *Price only* it has a quantity and a price of its own and no unit.
 */
export const creditedOnLine = ({ object }: Pick<Document, 'object'>) => `
      if (bill && ctx.event !== 'beforeDelete' && line.credited_line) {${UNIT_ENTERED}
        const put = (values) => { Object.assign(line, values); Object.assign(ctx.input, values); };
        const changed = (field) => (line[field] ?? null) !== (before?.[field] ?? null);
        const credited = await ctx.api.object('${object}_line').findOne({ where: { id: line.credited_line } });
        const others = !before || changed('credited_line');
        if (credited) {
          put(Object.fromEntries(['order_line', 'movement_line', 'item', 'category', 'tax_rate'].map((field) => [field, credited[field] ?? null])));
          if (others && !String(line.description ?? '').trim()) put({ description: credited.description ?? null });
          if (line.price_only || !credited.item) {
            put({ unit: null, base_unit: null, base_units_per_unit: null, base_quantity: null });
            // The discount is for the price that was billed. The price that is entered here is what is given back.
            if (before && !before.price_only && line.price_only && Number(line.discount ?? 0) === Number(before.discount ?? 0)) put({ discount: 0 });
          } else {
            const item = await ctx.api.object('erp_item').findOne({ where: { id: credited.item } });
            line.item = item.id;
            if (!line.unit || (others && ctx.input.unit === undefined)) line.unit = credited.unit;
            await refuseUnitEntered(item);
            const unit = line.unit === credited.unit ? credited : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
            const { refusal, base_units_per_unit, base_quantity } = baseQuantity(line, item, unit);
            if (refusal) throw refusal;
            put({
              unit: line.unit, base_unit: item.base_unit, base_units_per_unit, base_quantity,
              price: priceInUnit(Number(credited.price), Number(credited.base_units_per_unit), base_units_per_unit), discount: Number(credited.discount ?? 0),
            });
          }
        }
      }
`;
/**
 * For the hook of a line, last, on a credit in the place of `billLineAmounts`: the amounts and the tax of all lines of the credit, because what one of them leaves is for the next, the rows of
 * the tax and the totals. Post works all of it out again.
 *
 * ⚠ When several new lines come at once, the others may not be there to be read, as `billLineAmounts` says. Then only what this line makes is added to the rows and the totals.
 */
export const creditLineAmounts = ({ object, field }: Pick<Document, 'object' | 'field'>) => {
  const ofSupplier = object === 'erp_purchase_bill';
  return `
      if (bill && bill.kind === 'credit') {${READING}${TAX_ROWS}
        const BILL = ${JSON.stringify({ object, field })};${CREDITS}
        const deleted = ctx.event === 'beforeDelete';
        if (!deleted) ctx.input.rate_date = String(bill.bill_date).slice(0, 10);
        const Line = ctx.api.object('${object}_line');
        const there = await Line.find({ where: { ${field}: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 5000 });
        const last = (bill.last_line_number || 0) - (ctx.previous ? 0 : 1); // the newest line but this one
        // The newest may have been deleted. Then nothing is missing where the lines that are there come to what the credit has.
        const seen = ctx.previous || !last || there.some(({ line_number }) => line_number === last) || sumOf(there.map(({ amount }) => amount), bill.currency) === Number(bill.net ?? 0);
        const all = [...(seen ? there.filter((other) => other.id !== before?.id) : []), ...(deleted ? [] : [line])].sort((a, b) => a.line_number - b.line_number);
        const saved = all.map(({ amount, tax }) => ({ amount, tax }));${ofSupplier ? `
        // An amount that is entered stays, to match the paper, until what it was entered for changes. The one that the line comes to by itself was not entered.
        if (!deleted) {
          const differs = (field) => (line[field] || null) !== (before?.[field] || null);
          const entered = ctx.input.amount != null && (!before || differs('amount'));
          const stays = before?.amount_typed && line.amount != null && !['quantity', 'price', 'discount', 'price_only', 'credited_line'].some(differs);
          line.amount_typed = false;
          if (entered || stays) {
            const own = creditAmounts(all.map((one) => ({ ...one })), await billLinesLeft(all.map((one) => one.credited_line), id), bill.currency)[all.indexOf(line)];
            line.amount_typed = own.amount !== Number(line.amount);
            refuseDecimals(line.amount, bill.currency);
          }
          ctx.input.amount_typed = line.amount_typed;
        }` : ''}
        const worked = creditAmounts(all, await billLinesLeft(all.map((one) => one.credited_line), id), bill.currency);
        all.forEach((one, i) => Object.assign(one, worked[i]));
        const { ofLines } = await creditTaxesOn(all, bill.currency);
        all.forEach((one, i) => { one.tax = ofLines[i]; });
        for (const [i, one] of all.entries())
          if (one === line) Object.assign(ctx.input, { amount: one.amount, tax: one.tax });
          else if (['amount', 'tax'].some((field) => (saved[i][field] == null ? null : Number(saved[i][field])) !== (one[field] ?? null))) await Line.update({ id: one.id, amount: one.amount, tax: one.tax });
        let summed = all;
        if (!seen) {
          const rows = await ctx.api.object('${object}_tax').find({ where: { ${field}: id }, orderBy: [{ field: 'id', order: 'asc' }], limit: 1000 });
          const known = (values) => ({ ...values, credited_line: true });
          summed = [
            ...rows.map(({ tax_rate, taxed_amount, tax }) => known({ tax_rate, amount: taxed_amount, tax })),
            known({ amount: sumOf([bill.net, ...rows.map(({ taxed_amount }) => -taxed_amount)], bill.currency) }),
            ...(before ? [known({ tax_rate: before.tax_rate, amount: -(before.amount ?? 0), tax: -(before.tax ?? 0) })] : []),
            ...all.map(known),
          ];
        }
        let taxes = await creditTaxesOn(summed, bill.currency);${ofSupplier ? `
        const typed = await typedTaxes(BILL, id, taxes.rows);
        if (typed.size) taxes = await creditTaxesOn(summed, bill.currency, typed);
        if (bill.difference_accepted_by) await Bill.update({ id, difference_accepted_by: null, difference_accepted_at: null });` : ''}
        const { rows, totals } = taxes;
        await writeTaxRows(BILL, id, rows);
        if (Object.entries(totals).some(([name, value]) => Number(bill[name] ?? NaN) !== value)) await Bill.update({ id, ...totals });
      }
`;
};

export const CREDITING_REFUSALS = ['DOCUMENT_NOT_FOUND', 'NOT_ALLOWED', 'NOTHING_TO_CREDIT', 'NOT_POSTED', 'ALREADY_REVERSED', 'CURRENCY_MISSING', 'EXCHANGE_RATE_MISSING'] satisfies RefusalCode[];

/** What a list says about a ticked row of which nothing is on a new draft: the `texts` of the actions. */
export const NOT_CREDITED = {
  not_confirmed: { message: 'Neither confirmed nor closed.' },
  nothing_open: { message: 'Nothing is to credit.' },
  drafts: { message: 'Already on these drafts: {{ drafts }}.', params: ['drafts'] },
};

/** The dialog after Credit: the new drafts, what was left out and why, and the bills on which something was deducted. */
export const draftCredits = (side: Side) => ({
  title: 'Draft Credits',
  description: 'Check them, then post them.',
  acknowledge: 'Close',
  fields: [
    {
      path: 'drafts', format: 'table' as const,
      columns: [{ path: 'number', label: 'Credit' }, { path: 'party', label: side === 'sales' ? 'Customer' : 'Supplier' }, { path: 'lines', label: 'Lines' }, { path: 'total', label: 'Total' }, { path: 'currency', label: 'Currency' }],
    },
    { path: 'on_drafts', label: 'Left Out: Already on Drafts', format: 'text' as const },
    { path: 'not_confirmed', label: 'Left Out: Neither Confirmed nor Closed', format: 'text' as const },
    {
      path: 'deductions', format: 'text' as const,
      label: side === 'sales' ? 'Something Was Deducted on These Bills. If It No Longer Applies, Charge It on a New Bill' : 'Something Was Deducted on These Bills. See What the Paper Says of It',
    },
  ],
});
