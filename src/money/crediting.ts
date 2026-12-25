import type { Side } from '../objects/money.js';
import type { PURCHASE_BILL, SALES_BILL } from '../posting/drafts.js';
import type { RefusalCode } from '../posting/refusals.js';
import { READING } from '../posting/requests.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';
import { billing } from './billing.js';
import { ROWS_NAMING } from './goods-days.js';
import { TAX_ROWS } from './tax-rows.js';

/**
 * Credits on both sides: rule 57 of docs/stages/03/design.md, and what rules 56, 58, 59 and 72 say alike of both. What only one side has is in sales-credits.ts and supplier-bills.ts, and
 * `CreditTexts` has the places for it. Source texts, because a body cannot import. ⛔ Never copy them by hand.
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

/** Behind `QUANTITIES`, `DECIMALS_OF`, `AMOUNTS`, `ROWS_NAMING` and something that has `byId` and `inChunks`. `BILL` has `object` and `field`. */
export const CREDITS = `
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
  const credits = await byId(BILL.object, crediting.map((line) => line[BILL.field]), ['status', 'kind', 'bill_date']);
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
      if (bill && bill.kind === 'credit') {${READING}${ROWS_NAMING}${TAX_ROWS}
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

/** What one side says of its credits, as source texts: rule 58 for sales, rule 72 for purchases. They have what Post and Reverse have. */
export interface CreditTexts {
  /**
   * `onlyPrice(line, item)`: whether what this line names can be credited *price only* and in no other way.
   *
   * `goodsGivenBack({ lines, goods, items, date })`: what is wrong with the goods that these lines give back, by what was billed and delivered of the order lines, which are held. This credit is
   * among what `goodsByDay` answers, for it is posted by now; `goods.order_line` has the lines as they were before it.
   */
  goodsGivenBack: string;
  /**
   * What is wrong with the paper of a supplier, and what was typed over by too much, once it is known what the credit comes to: `bill`, `lines`, `items`, `amounts` and `taxes`. It refuses by itself.
   */
  onPaper?: string;
  /** For Reverse of a credit, when its bills and orders are held: adds to `found` what is wrong with billing the goods once more. `lines`, `goods`, `date` and `today`. */
  goodsBilledAgain?: string;
}

/** For `postingBill`, in the place of what a bill does with its goods. Gives `goods`, `amounts`, `taxes` and `credited`, what is matched with each bill that the lines name. */
export const postCredit = ({ goodsGivenBack, onPaper = '' }: CreditTexts) => `${CREDITS}${goodsGivenBack}
    // 2. The bills that the lines name, and the orders behind them. Then everything is checked.
    goods = await takeGoods(lines, bill.supplier);
    const left = await billLinesLeft(lines.map((line) => line.credited_line), id);
    const items = await byId('erp_item', lines.map((line) => line.item), ['code', 'decimals', 'kind']);
    const categories = await byId('erp_bill_category', lines.map((line) => line.category), ['name', 'active']);
    const parties = await byId('erp_' + BILL.party, [bill, ...[...left.values()].map((of) => of.bill)].map((one) => one[BILL.party]), ['name']);
    refuse(lines.flatMap((line) => {
      const found = [];
      const say = (reason, params = {}) => found.push({ reason, params: { line: String(line.line_number), ...params } });
      if (line.price == null && !line.amount_typed) say('price_missing');
      if (!line.credited_line) {
        if (goodsKey(line) || line.item) say('credits_no_line');
        else if (!line.category) say('names_nothing');
        else if (categories.get(line.category)?.active === false) say('category_inactive');
        return found;
      }
      const of = left.get(line.credited_line);
      if (!of) {
        say('credits_no_line');
        return found;
      }
      const params = { bill: of.bill.bill_number };
      const bill_date = dayOnly(of.bill.bill_date);
      const nameOf = (one) => parties.get(one[BILL.party])?.name ?? '';
      const order = orderOfLine(goods, line);
      const state = order && orderState(order);
      if (of.bill.status !== 'posted' || !['bill', 'settled_outside'].includes(of.bill.kind)) say('bill_not_in_force', params);
      else if (of.bill[BILL.party] !== bill[BILL.party]) say('bill_of_another', { ...params, party: nameOf(bill), other_party: nameOf(of.bill) });
      else if (of.bill.currency !== currency) say('other_currency', { order: of.bill.bill_number, currency, other_currency: of.bill.currency });
      else if (date < bill_date) say('credit_too_early', { ...params, bill_date });
      if (state) say(state, { order: order.order_number });
      const item = items.get(line.item);
      if (!line.price_only && (!item || onlyPrice(line, item))) say('price_only', { goods: item?.code ?? categories.get(line.category)?.name ?? '' });
      return found;
    }));

    // Rule 57: what is left is enough today, and on every day from the credit's date on.
    const FIGURES = ['amount', 'tax', 'quantity'];
    const had = new Map([...left].map(([credited_line, of]) => [credited_line, Object.fromEntries(FIGURES.map((field) => [field, of[field]]))]));
    const worked = creditAmounts(lines, left, currency);
    refuse([
      ...lines.flatMap((line, i) => (worked[i].amount === 0 && (line.price_only || !line.credited_line) ? [{ reason: 'line_is_nothing', params: { line: String(line.line_number) } }] : [])),
      ...[...left].flatMap(([credited_line, of]) => {
        const params = {
          line: lines.filter((line) => line.credited_line === credited_line).map(({ line_number }) => line_number).join(', '), bill: of.bill.bill_number, bill_line: String(of.line.line_number),
        };
        const before = had.get(credited_line);
        const goodsOf = items.get(of.line.item);
        const inWords = (quantity) => inDecimals(Number(quantity), Number(goodsOf.decimals));
        const coins = (amount) => inMoney(fromCoins(amount, currency), currency);
        if (of.quantity < 0n) return [{ reason: 'credit_quantity', params: { ...params, quantity: inWords(before.quantity - of.quantity), goods: goodsOf.code, left: inWords(before.quantity) } }];
        if (of.amount < 0n) return [{ reason: 'credit_amount', params: { ...params, amount: coins(before.amount - of.amount), left: coins(before.amount > 0n ? before.amount : 0n) } }];
        // As it was billed, less what this credit takes, and then day by day what the others took and gave back.
        const state = { date, ...Object.fromEntries(FIGURES.map((field) => [field, of.whole[field] - (before[field] - of[field])])) };
        const states = [{ ...state }];
        for (const day of of.days) {
          for (const field of FIGURES) state[field] += day[field];
          if (day.date > date) states.push({ ...state, date: day.date });
          else Object.assign(states[0], state);
        }
        const until = lastDayOn(states, (one) => FIGURES.some((field) => one[field] < 0n), today);
        return until ? [{ reason: 'credit_then', params: { ...params, date: until } }] : [];
      }),
    ]);
    refuse(await goodsGivenBack({ lines, goods, items, date }));

    amounts = worked.map(({ amount }) => amount);
    taxes = await creditTaxesOf(bill, lines.map((line, i) => ({ ...line, ...worked[i] })));
    if (taxes.totals.total < 0) refuse([{ reason: 'total_below_zero', params: { total: inMoney(taxes.totals.total, currency) } }]);${onPaper}
    // Each bill is matched with its lines and their tax, in line order.
    for (const [i, line] of lines.entries()) {
      const billed = left.get(line.credited_line)?.bill.id;
      if (billed) credited.set(billed, sumOf([credited.get(billed), amounts[i], taxes.owed[i]], currency));
    }`;

/** For `reversingBill`. */
export const reverseCredit = ({ goodsBilledAgain = '' }: CreditTexts) => goodsBilledAgain;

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

/** **Credit**, for both sides. Nothing is held meanwhile, as with Bill: Post stops the second of two drafts. */
export interface Crediting {
  /**
   * Makes drafts of what is *to credit* on these order lines, less what other drafts of credits hold, on the newest bill lines first: one for each customer or supplier and currency, of 500
   * lines at most. With `bill`, only on that bill. `deductions` has the numbers of the bills with a line below zero of which goods are credited. `movementLines` are goods that a supplier billed
   * without an order and whose receipt was reversed.
   */
  proposeCredits(orderLines: string[], bill?: string, movementLines?: string[]): Promise<Record<string, unknown>>;
  /** Makes one draft, *price only*, with a line for each line of the bill of which something is left. What is given back on each is entered afterwards. */
  proposePriceOnly(bill: string): Promise<Record<string, unknown>>;
  /** As `answerBills`. `bill` is the one on which Credit was pressed. */
  answerCredits(proposed: Record<string, unknown>, ticked: string[], rowOf: (line: Record<string, unknown>) => string, bill?: Record<string, unknown>): Promise<Record<string, unknown>>;
}
const CREDITING = `${CREDITS}
/** One draft for each customer or supplier and currency. Every line comes with \`of\`, the line of a bill and what is left of it, and its \`values\`. */
const insertCredits = async (goes, left) => {
  const groups = new Map();
  for (const one of goes) {
    const key = JSON.stringify([one.of.bill[BILL.party], one.of.bill.currency]);
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  const parties = await byId('erp_' + BILL.party, goes.map(({ of }) => of.bill[BILL.party]));
  const partyOf = ([{ of }]) => parties.get(of.bill[BILL.party]);
  const drafts = [];
  const sorted = [...groups.values()].sort((a, b) => compare(partyOf(a).code, partyOf(b).code) || compare(a[0].of.bill.currency, b[0].of.bill.currency));
  if (sorted.length)
    await ctx.api.transaction(async () => {
      for (const group of sorted)
        for (const some of inChunks(group, MOST_LINES)) {
          const [{ of: { bill: { currency } } }, party] = [some[0], partyOf(some)];
          const lines = some.map(({ of: { line }, values }) => ({
            ...Object.fromEntries(['order_line', 'movement_line', 'item', 'category', 'description', 'tax_rate'].map((field) => [field, line[field] ?? null])), credited_line: line.id, ...values,
          }));
          const worked = creditAmounts(lines, left, currency);
          lines.forEach((line, i) => Object.assign(line, worked[i]));
          const { rows, totals } = await creditTaxesOn(lines, currency);
          const credit = await insertBill({ [BILL.party]: party.id, currency, kind: 'credit', last_line_number: lines.length, ...totals });
          // With their numbers, so that the hook of the lines, which does the same for a person, passes them by.
          for (const page of inChunks(lines.map((line, i) => ({ [BILL.field]: credit.id, line_number: i + 1, rate_date: credit.rate_date, ...line })), 100))
            await ctx.api.object(BILL.object + '_line').insert(page);
          await writeTaxRows(BILL, credit.id, rows);
          drafts.push({ id: credit.id, number: credit.bill_number, party: party.name, currency, total: totals.total.toFixed(decimalsOf(currency)), lines: lines.length });
          for (const { row } of some) if (row) row.drafts = [credit.bill_number];
        }
    }, { require: true });
  return drafts;
};
const proposeCredits = async (ids, bill, movementLines = []) => {
  const ofOrders = [...(await byId(BILL.order + '_line', ids)).values()];
  const orders = await byId(BILL.order, ofOrders.map((line) => line[BILL.order_field]));
  const plain = [...(await byId('erp_stock_movement_line', movementLines)).values()];
  const movements = await byId('erp_stock_movement', plain.map((line) => line.stock_movement));
  const naming = [...(await rowsNaming(BILL.object + '_line', 'order_line', ids, [BILL.field])), ...(await rowsNaming(BILL.object + '_line', 'movement_line', movementLines, [BILL.field]))];
  const bills = await byId(BILL.object, naming.map((line) => line[BILL.field]));
  const inForce = naming.filter((line) => {
    const { id, status, kind } = bills.get(line[BILL.field]);
    return status === 'posted' && ['bill', 'settled_outside'].includes(kind) && (!bill || id === bill);
  });
  const left = await billLinesLeft(inForce.map(({ id }) => id));
  // The newest first.
  const newest = ({ line, bill: { bill_date, bill_number } }) => [String(bill_date).slice(0, 10), bill_number, line.line_number];
  const ofBills = [...left.values()].sort((a, b) => {
    const [one, other] = [newest(a), newest(b)];
    return compare(other[0], one[0]) || compare(other[1], one[1]) || other[2] - one[2];
  });
  const items = await byId('erp_item', [...ofOrders, ...plain].map((line) => line.item));
  const units = await unitsOf([...items.keys()]);
  const held = new Map([...(await onDrafts('order_line', ids, ['credit'])), ...(await onDrafts('movement_line', movementLines, ['credit']))]);
  const heldOfBills = await onDrafts('credited_line', [...left.keys()], ['credit']);

  const rowFor = (line, field, document, toCredit, isReady) => {
    const { quantity = 0, drafts = [] } = held.get(line.id) ?? {};
    const why = !isReady ? 'not_confirmed' : toCredit <= 0 ? 'nothing_open' : toCredit <= quantity ? 'drafts' : undefined;
    return { line, field, document, quantity: toCredit - quantity, why, drafts };
  };
  const lines = [
    ...ofOrders.map((line) => {
      const { status, order_number } = orders.get(line[BILL.order_field]);
      return rowFor(line, 'order_line', order_number, whole(toBillOn(line).to_credit_quantity), ['confirmed', 'closed'].includes(status));
    }),
    ...plain.map((line) => {
      const movement = movements.get(line.stock_movement);
      return rowFor(line, 'movement_line', movement.movement_number, whole(plainToBill(line, movement).not_here_quantity), true);
    }),
  ].sort((a, b) => compare(a.document, b.document) || a.line.line_number - b.line.line_number);
  const goes = [];
  for (const row of lines.filter(({ why }) => !why)) {
    let rest = row.quantity;
    for (const of of ofBills.filter(({ line }) => line[row.field] === row.line.id)) {
      const quantity = Math.min(rest, Number(of.quantity) - (heldOfBills.get(of.line.id)?.quantity ?? 0));
      if (quantity <= 0) continue;
      rest -= quantity;
      const item = items.get(of.line.item);
      const holds = Number(of.line.base_units_per_unit);
      // In the unit of the bill, as Bill takes that of the order: the paper then has the same unit and the same price as the bill.
      const said = inUnitOf(of.line, quantity, item, units, holds);
      goes.push({ row, of, values: {
        ...said, base_unit: item.base_unit, base_quantity: fromWhole(quantity),
        price: priceInUnit(Number(of.line.price), holds, said.base_units_per_unit), discount: Number(of.line.discount ?? 0),
      } });
    }
    if (rest === row.quantity) row.why = 'nothing_open';
  }
  const below = await rowsNaming(BILL.object + '_line', BILL.field, goes.map(({ of }) => of.bill.id), ['amount', BILL.field]);
  const deductions = below.filter(({ amount }) => Number(amount) < 0).map((line) => bills.get(line[BILL.field]).bill_number);
  return { drafts: await insertCredits(goes, left), lines, deductions };
};
const proposePriceOnly = async (bill) => {
  const naming = await rowsNaming(BILL.object + '_line', BILL.field, [bill], []);
  const left = await billLinesLeft(naming.map(({ id }) => id));
  const goes = [...left.values()].filter(({ amount }) => amount > 0n).sort((a, b) => a.line.line_number - b.line.line_number)
    .map((of) => ({ of, values: { price_only: true, quantity: 1, price: null, discount: 0 } }));
  return { drafts: await insertCredits(goes, left), lines: [], deductions: [] };
};
const answerCredits = async ({ deductions, ...proposed }, ticked, rowOf, bill) => {
  // Said of the bill, because that is what was pressed.
  if (bill && !proposed.drafts.length && !proposed.lines.some(({ why }) => why !== 'nothing_open')) throw { code: 'NOTHING_TO_CREDIT', reason: BILL.party === 'supplier' ? 'nothing_missing' : 'nothing_back', params: { documents: bill.bill_number } };
  return { ...(await answerBills(proposed, ticked, rowOf, { code: 'NOTHING_TO_CREDIT', reasons: ['not_confirmed'] })), deductions: listed(deductions) || undefined };
};
`;

export const creditingBody = (side: Side, source: string) => ({
  language: 'js' as const,
  source: billing(side) + CREDITING + source,
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
});
