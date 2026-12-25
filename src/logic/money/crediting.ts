import type { AppRecord } from '@objectstack/spec/data';
import type { Side } from '../../objects/money.js';
import { divided, fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, rowsById } from '../records.js';
import type { Finding } from '../refusals.js';
import { amountOnBill, sumOf, taxOf } from './amounts.js';
import { goodsKey, lastDayOn, rowsNaming } from './goods-days.js';
import { orderState, POSTED, takeGoods, type CreditSteps, type Goods, type TakenBill } from './posting-bills.js';
import { creditTaxesOn, typedTaxes, type CreditTaxed, type Taxes } from './tax-rows.js';

/**
 * Credits on both sides: rule 57 of docs/stages/03/design.md, and what rules 56, 59 and 72 say alike of both, for Post and Reverse. What only one side has is in its `CreditRules`: sales-credits.ts
 * and supplier-credits.ts. What **Credit** does is in credit-drafts.ts.
 *
 * `billLinesLeft` and `creditAmounts` do the same as the text `CREDITS` of src/money/crediting.ts, which the hook of a credit's line still needs. test/shared-code.test.ts holds the two together.
 */

const FIGURES = ['amount', 'tax', 'quantity'] as const;
/** In the smallest coin and in whole hundred-thousandths. */
interface OfLine {
  amount: bigint;
  /** Its share by rule 53, of the tax as it was worked out and not as somebody typed it over (rule 72). */
  tax: bigint;
  quantity: bigint;
}
/** What credits have left of a line of a bill. */
export interface LeftOfLine extends OfLine {
  line: Row;
  bill: Row;
  /** What it had when it was posted. */
  whole: OfLine;
  /** What credits and their reversals changed, by day and earliest first, those that were reversed since included. */
  days: (OfLine & { date: string })[];
}

/**
 * What the credits in force have left of these lines of bills, by id. Those that were reversed are left out. `except` is the credit that is being posted. ⛔ Call it while the bills of the lines are
 * held, or somebody else credits them meanwhile.
 */
export const billLinesLeft = async (ctx: Ctx, side: Side, ids: (string | null | undefined)[], except?: string): Promise<Map<string, LeftOfLine>> => {
  const { object, field } = POSTED[side];
  const wanted = await rowsById(ctx, `${object}_line`, ids);
  const left = new Map<string, LeftOfLine>();
  for (const bill of (await rowsById(ctx, object, [...wanted.values()].map((line) => line[field] as string).sort())).values()) {
    const currency: string = bill.currency;
    const ofBill = { where: { [field]: bill.id }, limit: 1000 };
    const lines = (await rowsOf(ctx, `${object}_line`).find({ ...ofBill, orderBy: [{ field: 'line_number', order: 'asc' }] })) as (Row & { amount: number | null })[];
    const percentages = new Map((await rowsOf(ctx, `${object}_tax`).find(ofBill)).map((row): [string, number] => [row.tax_rate, Number(row.percentage)]));
    const { ofLines } = taxOf(lines, percentages, currency);
    lines.forEach((line, i) => {
      if (!wanted.has(line.id)) return;
      const all = { amount: inCoins(line.amount ?? 0, currency), tax: inCoins(ofLines[i], currency), quantity: BigInt(whole(line.base_quantity ?? 0)) };
      left.set(line.id, { line, bill, whole: all, ...all, days: [] });
    });
  }
  const crediting = (await rowsNaming(ctx, `${object}_line`, 'credited_line', left.keys(), ['credited_line', field, 'amount', 'tax', 'base_quantity', 'price_only'])).filter((line) => line[field] !== except);
  const credits = await rowsById(ctx, object, crediting.map((line) => line[field]));
  for (const line of crediting) {
    const { status, kind, bill_date } = credits.get(line[field])!;
    if (status === 'draft' || kind !== 'credit') continue;
    const of = left.get(line.credited_line)!;
    const { currency } = of.bill;
    // The amounts of a reversal are the opposite already, and its quantities are not.
    const quantity = line.price_only ? 0n : BigInt(whole(line.base_quantity ?? 0));
    const taken = { amount: inCoins(line.amount ?? 0, currency), tax: inCoins(line.tax ?? 0, currency), quantity: status === 'reversal' ? -quantity : quantity };
    const date = dayText(bill_date);
    let day = of.days.find((one) => one.date === date);
    if (!day) of.days.push((day = { date, amount: 0n, tax: 0n, quantity: 0n }));
    for (const figure of FIGURES) {
      day[figure] -= taken[figure];
      if (status === 'posted') of[figure] -= taken[figure];
    }
  }
  for (const of of left.values()) of.days.sort((a, b) => (a.date < b.date ? -1 : 1));
  return left;
};

/**
 * The amount and the tax of each line of a credit, in line order, by *Sharing an amount*; of a line that names nothing only the amount. It takes both, and the quantity, off `left`, so that the next
 * line of the same credit finds what this one leaves. What is below zero afterwards was too much.
 */
export const creditAmounts = (lines: Omit<Row, 'id'>[], left: Map<string, LeftOfLine>, currency: string): { amount: number | null; tax: number | null }[] => lines.map((line) => {
  const entered = () => amountOnBill(line as { quantity: number; price: number | null }, currency);
  const of = left.get(line.credited_line);
  if (!of) return { amount: line.amount_typed ? Number(line.amount) : entered(), tax: null };
  const quantity = line.price_only ? 0n : BigInt(whole(line.base_quantity ?? 0));
  // Of a supplier's credit the amount is that of the paper.
  const said: number | null | undefined = line.amount_typed ? line.amount : line.price_only ? entered() : undefined;
  const amount = said !== undefined ? inCoins(said ?? 0, currency) : of.quantity > 0n ? divided(of.amount * quantity, of.quantity) : 0n;
  const tax = of.amount > 0n ? divided(of.tax * amount, of.amount) : 0n;
  Object.assign(of, { amount: of.amount - amount, tax: of.tax - tax, quantity: of.quantity - quantity });
  return { amount: said === null ? null : fromCoins(amount, currency), tax: fromCoins(tax, currency) };
});

/** The tax of a credit, with what was typed over to match a supplier's paper (rule 69). */
export const creditTaxesOf = async (ctx: Ctx, side: Side, { id, currency }: Row, lines: CreditTaxed[]) => {
  const taxes = await creditTaxesOn(ctx, lines, currency);
  const typed = await typedTaxes(ctx, POSTED[side], id, taxes.rows);
  return typed.size ? creditTaxesOn(ctx, lines, currency, typed) : taxes;
};

type CreditedItem = Pick<AppRecord<'erp_item'>, 'code' | 'decimals' | 'kind'>;
/** What one side says of its credits: rule 58 for sales, rule 72 for purchases. */
export interface CreditRules {
  /** Whether what this line names can be credited *price only* and in no other way. */
  onlyPrice(line: Row, item: CreditedItem): boolean;
  /**
   * What is wrong with the goods that these lines give back, by what was billed and delivered of the order lines, which are held. This credit is among what `goodsByDay` answers, for it is posted by now;
   * `goods.order_line` has the lines as they were before it.
   */
  goodsGivenBack(ctx: Ctx, given: { lines: Row[]; goods: Goods; items: Map<string, CreditedItem>; date: string; today: string }): Promise<Finding[]>;
  /** What is wrong with the paper of a supplier, and what was typed over by too much, once it is known what the credit comes to. It refuses by itself. */
  onPaper?(ctx: Ctx, bill: Row, credit: { lines: Row[]; amounts: (number | null)[]; taxes: Taxes; items: Map<string, CreditedItem> }): Promise<void>;
  /** For Reverse of a credit, when its bills and orders are held: what is wrong with billing the goods once more. */
  goodsBilledAgain?(ctx: Ctx, given: { lines: Row[]; goods: Goods; date: string; today: string }): Promise<Finding[]>;
}
/** What of each order line these lines of one document bill or give back, by its id and as whole numbers, and which lines those are. */
export const goodsOfOrders = (lines: Row[]) => {
  const goods = new Map<string, { quantity: number; own: Row[] }>();
  for (const line of lines.filter(({ order_line, price_only }) => order_line && !price_only)) {
    const { quantity, own } = goods.get(line.order_line) ?? { quantity: 0, own: [] };
    goods.set(line.order_line, { quantity: quantity + whole(line.base_quantity), own: [...own, line] });
  }
  return goods;
};
export const lineNumbers = (lines: Row[]) => lines.map(({ line_number }) => line_number).join(', ');

/** In the place of what a bill does with its goods. */
const postCredit = async (ctx: Ctx, side: Side, { bill, lines, date, today, refuse }: TakenBill, rules: CreditRules) => {
  const of = POSTED[side];
  const { currency } = bill;
  const inMoney = (amount: number) => amount.toFixed(decimalsOf(currency));
  // 2. The bills that the lines name, and the orders behind them. Then everything is checked.
  const goods = await takeGoods(ctx, of, lines, bill.supplier);
  const left = await billLinesLeft(ctx, side, lines.map((line) => line.credited_line), bill.id);
  const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['code', 'decimals', 'kind']);
  const categories = await byId(ctx, 'erp_bill_category', lines.map((line) => line.category), ['name', 'active']);
  const parties = await rowsById(ctx, `erp_${of.party}`, [bill, ...[...left.values()].map((one) => one.bill)].map((one) => one[of.party]), ['name']);
  const nameOf = (one: Row): string => parties.get(one[of.party])?.name ?? '';
  refuse(lines.flatMap((line) => {
    const found: Finding[] = [];
    const say = (reason: string, params: Record<string, string> = {}) => found.push({ reason, params: { line: String(line.line_number), ...params } });
    if (line.price == null && !line.amount_typed) say('price_missing');
    if (!line.credited_line) {
      if (goodsKey(line) || line.item) say('credits_no_line');
      else if (!line.category) say('names_nothing');
      else if (categories.get(line.category)?.active === false) say('category_inactive');
      return found;
    }
    const credited = left.get(line.credited_line);
    if (!credited) {
      say('credits_no_line');
      return found;
    }
    const theirs = credited.bill;
    const params = { bill: theirs.bill_number };
    const bill_date = dayText(theirs.bill_date);
    const order = goods.orderOfLine(line);
    const state = order && orderState(order);
    if (theirs.status !== 'posted' || !['bill', 'settled_outside'].includes(theirs.kind)) say('bill_not_in_force', params);
    else if (theirs[of.party] !== bill[of.party]) say('bill_of_another', { ...params, party: nameOf(bill), other_party: nameOf(theirs) });
    else if (theirs.currency !== currency) say('other_currency', { order: theirs.bill_number, currency, other_currency: theirs.currency });
    else if (date < bill_date) say('credit_too_early', { ...params, bill_date });
    if (state) say(state, { order: order.order_number });
    const item = items.get(line.item);
    if (!line.price_only && (!item || rules.onlyPrice(line, item))) say('price_only', { goods: item?.code ?? categories.get(line.category)?.name ?? '' });
    return found;
  }));

  // Rule 57: what is left is enough today, and on every day from the credit's date on.
  const had = new Map([...left].map(([credited_line, { amount, tax, quantity }]) => [credited_line, { amount, tax, quantity }]));
  const worked = creditAmounts(lines, left, currency);
  refuse([
    ...lines.flatMap((line, i) => (worked[i].amount === 0 && (line.price_only || !line.credited_line) ? [{ reason: 'line_is_nothing', params: { line: String(line.line_number) } }] : [])),
    ...[...left].flatMap(([credited_line, now]): Finding[] => {
      const params = { line: lineNumbers(lines.filter((line) => line.credited_line === credited_line)), bill: now.bill.bill_number, bill_line: String(now.line.line_number) };
      const before = had.get(credited_line)!;
      const coins = (amount: bigint) => inMoney(fromCoins(amount, currency));
      if (now.quantity < 0n) {
        const { code, decimals } = items.get(now.line.item)!;
        const inWords = (quantity: bigint) => inDecimals(Number(quantity), Number(decimals));
        return [{ reason: 'credit_quantity', params: { ...params, quantity: inWords(before.quantity - now.quantity), goods: code!, left: inWords(before.quantity) } }];
      }
      if (now.amount < 0n) return [{ reason: 'credit_amount', params: { ...params, amount: coins(before.amount - now.amount), left: coins(before.amount > 0n ? before.amount : 0n) } }];
      // As it was billed, less what this credit takes, and then day by day what the others took and gave back.
      const state = { date, amount: 0n, tax: 0n, quantity: 0n };
      for (const figure of FIGURES) state[figure] = now.whole[figure] - (before[figure] - now[figure]);
      const states = [{ ...state }];
      for (const day of now.days) {
        for (const figure of FIGURES) state[figure] += day[figure];
        if (day.date > date) states.push({ ...state, date: day.date });
        else Object.assign(states[0], state);
      }
      const until = lastDayOn(states, (one) => FIGURES.some((figure) => one[figure] < 0n), today);
      return until ? [{ reason: 'credit_then', params: { ...params, date: until } }] : [];
    }),
  ]);
  refuse(await rules.goodsGivenBack(ctx, { lines, goods, items, date, today }));

  const amounts = worked.map(({ amount }) => amount);
  const taxes = await creditTaxesOf(ctx, side, bill, lines.map((line, i) => ({ ...line, ...worked[i] })));
  if (taxes.totals.total < 0) refuse([{ reason: 'total_below_zero', params: { total: inMoney(taxes.totals.total) } }]);
  await rules.onPaper?.(ctx, bill, { lines, amounts, taxes, items });
  // Each bill is matched with its lines and their tax, in line order.
  const credited = new Map<string, number>();
  for (const [i, line] of lines.entries()) {
    const theirs = left.get(line.credited_line)?.bill.id;
    if (theirs) credited.set(theirs, sumOf([credited.get(theirs), amounts[i], taxes.owed[i]], currency));
  }
  return { goods, amounts, taxes, credited };
};

/** For `postBill` and `reverseBill`. */
export const creditSteps = (side: Side, rules: CreditRules): CreditSteps => ({
  post: (ctx, taken) => postCredit(ctx, side, taken, rules),
  reverse: async (ctx, given) => (await rules.goodsBilledAgain?.(ctx, given)) ?? [],
});
