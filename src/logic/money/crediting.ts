import type { AppRecord } from '@objectstack/spec/data';
import type { Side } from '../../objects/money.js';
import { fromCoins } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { inDecimals, whole } from '../quantities.js';
import { byId, rowsById } from '../records.js';
import type { Finding } from '../refusals.js';
import { sumOf } from './amounts.js';
import { goodsKey, lastDayOn } from './goods-days.js';
import { billLinesLeft, creditAmounts, FIGURES } from './left-to-credit.js';
import { orderState, otherUnit, otherUnitOf, POSTED, refuseUneven, takeGoods, unitsChanged, type CreditSteps, type Goods, type TakenBill } from './posting-bills.js';
import { creditTaxesOf, type Taxes } from './tax-rows.js';

/**
 * Credits on both sides: rule 57 of docs/stages/03/design.md, and what rules 56, 59 and 72 say alike of both, for Post and Reverse. What only one side has is in its `CreditRules`: sales-credits.ts
 * and supplier-credits.ts. What **Credit** does is in credit-drafts.ts, and what is written as a line is saved in credits-as-saved.ts.
 */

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
  refuseUneven(lines, items);
  const categories = await byId(ctx, 'erp_bill_category', lines.map((line) => line.category), ['name', 'active']);
  const parties = await rowsById(ctx, `erp_${of.party}`, [bill, ...[...left.values()].map((one) => one.bill)].map((one) => one[of.party]), ['name']);
  const nameOf = (one: Row): string => parties.get(one[of.party])?.name ?? '';
  refuse([...lines.flatMap((line) => {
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
    // The bill was a draft when this line was saved, and its line was saved again since.
    else if (!line.price_only && otherUnit(line, credited.line.unit, credited.line.base_units_per_unit)) say('other_unit', otherUnitOf(line, credited.line.base_units_per_unit, theirs.bill_number, items));
    if (state) say(state, { order: order.order_number });
    const item = items.get(line.item);
    if (!line.price_only && (!item || rules.onlyPrice(line, item))) say('price_only', { goods: item?.code ?? categories.get(line.category)?.name ?? '' });
    return found;
  }), ...(await unitsChanged(ctx, bill, lines, (line) => left.get(line.credited_line)?.line.unit, items))]);

  // Rule 57: what is left is enough today, and on every day from the credit's date on.
  const had = new Map([...left].map(([credited_line, { amount, tax, quantity }]) => [credited_line, { amount, tax, quantity }]));
  const worked = creditAmounts(lines, left, currency);
  refuse([
    ...lines.flatMap((line, i) => (worked[i].amount === 0 && (line.price_only || !line.credited_line) ? [{ reason: 'line_is_nothing', params: { line: String(line.line_number) } }] : [])),
    // It would leave more to credit than was billed.
    ...lines.flatMap((line, i) => (line.credited_line && worked[i].amount! < 0 ? [{ reason: 'credited_below_zero', params: { line: String(line.line_number), amount: inMoney(worked[i].amount!) } }] : [])),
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
  const taxes = await creditTaxesOf(ctx, POSTED[side], bill, lines.map((line, i) => ({ ...line, ...worked[i] })));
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
