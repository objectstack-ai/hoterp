import type { AppRecord } from '@objectstack/spec/data';
import { divided, inCoins } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { inDecimals, whole } from '../quantities.js';
import type { Finding } from '../refusals.js';
import { amountOnBill, priceInUnit } from './amounts.js';
import { goodsKey } from './goods-days.js';
import { pricesOfPlain } from './plain-prices.js';
import type { Taxes } from './tax-rows.js';
import { lastConfirmed } from './to-bill.js';

/**
 * What a supplier's bill asks for beyond the order, and what was typed over by more than a few cents: rules 69 and 71 of docs/stages/03/design.md. Post and *Accept Difference* both ask it, so that
 * one refuses exactly what the other accepts.
 */
export interface Difference extends Finding {
  params: Record<string, string>;
  /** What it is on, such as the price of line 2, and by how much it goes beyond what was agreed, as a whole number. */
  on: string;
  over: bigint;
}
type Items = Map<string, Pick<AppRecord<'erp_item'>, 'code' | 'decimals'>>;
interface Worked {
  amounts: (number | null)[];
  taxes: Pick<Taxes, 'rows'>;
}

const size = (coins: bigint) => (coins < 0n ? -coins : coins);
/** Whether an amount was typed over by more than five of the smallest units of its currency or, for a tax, 1 percent of it if that is more. */
export const tooFar = (typed: number, computed: number, currency: string, isTax = false) => {
  const off = size(inCoins(typed, currency) - inCoins(computed, currency));
  return off > 5n && !(isTax && off * 100n <= size(inCoins(computed, currency)));
};

/** What *Accept Difference* writes on the bill, in `accepted_differences`. */
export const acceptedOf = (found: Difference[]) => Object.fromEntries(found.map(({ on, over }) => [on, String(over)]));
/**
 * The reasons to refuse: an acceptance holds for the differences it was given for, also when they are smaller by now, and not for others or bigger ones, which another bill or a change of the order
 * makes.
 */
export const notAccepted = ({ difference_accepted_by, accepted_differences }: Row, found: Difference[]): Finding[] => {
  const accepted: Record<string, string> = difference_accepted_by ? (accepted_differences ?? {}) : {};
  return found.filter(({ on, over }) => !(over <= BigInt(accepted[on] ?? -1))).map(({ reason, params }) => ({ reason, params }));
};

/** For who does not see purchase prices: which line is dearer, and not what was agreed. */
export const withoutOrderPrice = ({ reason, params = {} }: Finding): Finding => {
  if (reason !== 'higher_price') return { reason, params };
  const { line, goods, price } = params;
  return { reason: 'higher_price_unseen', params: { line, goods, price } };
};

/**
 * The part of it that a credit has too: the amounts and the tax that were typed over by more than rule 69 allows. The amount of a line that names what it credits is free, up to what is left of
 * that. `lines` are in line order.
 */
export const typedOver = ({ currency }: Row, lines: Row[], { amounts, taxes }: Worked, items: Items): Difference[] => {
  const inMoney = (amount: number) => amount.toFixed(decimalsOf(currency));
  const between = (amount: number, expected: number) => ({ params: { amount: inMoney(amount), expected: inMoney(expected) }, over: size(inCoins(amount, currency) - inCoins(expected, currency)) });
  const found: Difference[] = [];
  lines.forEach((line, i) => {
    const [amount, computed] = [amounts[i] ?? 0, amountOnBill(line as Row & { quantity: number; price: number | null }, currency) ?? 0];
    if (!line.amount_typed || line.credited_line || !tooFar(amount, computed, currency)) return;
    const { params, over } = between(amount, computed);
    found.push({ reason: 'amount_typed', params: { line: String(line.line_number), goods: items.get(line.item)?.code ?? '', ...params }, on: 'amount ' + line.line_number, over });
  });
  for (const { tax_rate, tax, computed } of taxes.rows)
    if (computed !== undefined && tooFar(tax, computed, currency, true)) found.push({ reason: 'tax_typed', on: 'tax ' + tax_rate, ...between(tax, computed) });
  return found;
};

/** The goods that a bill names, as they were before it. */
interface Goods {
  order_line: Map<string, Row>;
  movement_line: Map<string, Row>;
  movements: Map<string, Row>;
}
/** What *Purchasing* or the accounts manager has to accept, as reasons of `DIFFERENCE_NOT_ACCEPTED`, and nothing when it is all as agreed. `worked` is what the lines and the tax come to. */
export const differencesOn = async (ctx: Ctx, bill: Row, lines: Row[], worked: Worked, goods: Goods, items: Items): Promise<Difference[]> => {
  const found: Difference[] = [];
  // How much of each goods line is billed with this bill. Several lines may name the same one.
  const sums = new Map<string, { line: Row; numbers: number[]; quantity: number }>();
  for (const line of lines) {
    const key = goodsKey(line);
    if (!key) continue;
    const { numbers, quantity } = sums.get(key) ?? { numbers: [], quantity: 0 };
    sums.set(key, { line, numbers: [...numbers, line.line_number], quantity: quantity + whole(line.base_quantity) });
  }
  for (const { line: { order_line, movement_line, item }, numbers, quantity } of sums.values()) {
    const { code, decimals } = items.get(item)!;
    const named = (order_line ? goods.order_line.get(order_line) : goods.movement_line.get(movement_line))!;
    const billed = whole(named.billed_quantity ?? 0) + quantity;
    // What came and was kept, and what is still to come. Goods without an order are all here, until their movement is reversed: Post refuses that by itself, Accept Difference comes this far.
    const most = order_line ? whole(named.delivered_quantity ?? 0) - whole(named.returned_quantity ?? 0) + whole(named.open_quantity ?? 0)
      : goods.movements.get(named.stock_movement)?.status === 'posted' ? whole(named.base_quantity) : 0;
    const inWords = (count: number) => inDecimals(count, Number(decimals));
    if (billed > most)
      found.push({ reason: 'more_than_comes', params: { line: numbers.join(', '), goods: code!, quantity: inWords(billed), rest: inWords(most) }, on: 'quantity ' + numbers.join(', '), over: BigInt(billed - most) });
  }
  const plain = lines.filter((line) => line.movement_line);
  const prices = await pricesOfPlain(ctx, 'purchase', { party: bill.supplier, currency: bill.currency }, plain.map((line) => {
    const moved = goods.movement_line.get(line.movement_line)!;
    return { moved, movement_date: goods.movements.get(moved.stock_movement)!.movement_date, values: line as Row & { item: string; unit: string; base_unit: string; base_units_per_unit: number } };
  }));
  const proposed = new Map(plain.map((line, i) => [line.id, prices[i]]));
  // A price after its discount, in nine decimals.
  const net = (price: unknown, discount: unknown) => BigInt(whole(price)) * BigInt(10000 - Math.round(Number(discount ?? 0) * 100));
  // Two of them that differ, in five decimals or in as many as it takes to tell them apart.
  const apart = (...products: [bigint, bigint]): string[] => {
    for (let decimals = 5; ; decimals++) {
      const texts = products.map((product) => (Number(divided(product, 10n ** BigInt(9 - decimals))) / 10 ** decimals).toFixed(decimals).replace(/\.?0+$/, ''));
      if (texts[0] !== texts[1] || decimals === 9) return texts;
    }
  };
  // What Bill gives, so rounded to five decimals for the unit of this line, and whether the line is above the order's exact price of a base unit.
  const agreedOn = (line: Row) => {
    if (!line.order_line) return { price: proposed.get(line.id), discount: 0, isAbove: true };
    const { price, discount, holds } = lastConfirmed(goods.order_line.get(line.order_line)!);
    if (price == null || holds == null) return { price: null, discount, isAbove: true };
    const isAbove = net(line.price, line.discount) * BigInt(whole(holds)) > net(price, discount) * BigInt(whole(line.base_units_per_unit));
    return { price: priceInUnit(Number(price), holds, Number(line.base_units_per_unit)), discount, isAbove };
  };
  for (const line of lines.filter(goodsKey)) {
    const params = { line: String(line.line_number), goods: items.get(line.item)?.code ?? '' };
    const agreed = agreedOn(line);
    if (agreed.price == null) {
      found.push({ reason: 'no_price', params, on: 'no price ' + params.line, over: 0n });
      continue;
    }
    // Dearer is what is above both. Bill rounds up or down, so either of them alone would ask for somebody because of the rounding.
    const over = net(line.price, line.discount) - net(agreed.price, agreed.discount);
    if (over > 0n && agreed.isAbove) {
      const [price, order_price] = apart(net(line.price, line.discount), net(agreed.price, agreed.discount));
      found.push({ reason: 'higher_price', params: { ...params, price, order_price }, on: 'price ' + params.line, over });
    }
  }
  return [...found, ...typedOver(bill, lines, worked, items)];
};
