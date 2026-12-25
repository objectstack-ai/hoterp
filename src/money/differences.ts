import { ORDER_LINE_QUANTITY } from '../posting/quantities.js';
import { pricesOfPlain } from './goods-on-line.js';

/**
 * What a supplier's bill asks for beyond the order, and what was typed over by more than a few cents: rules 69 and 71 of docs/stages/03/design.md. The source text goes behind the posting routine,
 * `ORDERS`, `PRICING`, `AMOUNTS` and `LAST_CONFIRMED`. ⛔ Never copy it by hand. Post and *Accept Difference* both ask it, so that one refuses exactly what the other accepts.
 */
export interface Differences {
  /**
   * What *Purchasing* or the accounts manager has to accept, as reasons of `DIFFERENCE_NOT_ACCEPTED`, and nothing when it is all as agreed. `lines` are those of the bill with their `amounts`, `rows` its
   * tax by rate, and `goods` what `takeGoods` answers. The goods lines are as they were before this bill.
   */
  differencesOn(bill: Record<string, unknown>, lines: Record<string, unknown>[], worked: { amounts: number[]; taxes: { rows: object[] } }, goods: object, items: Map<string, Record<string, unknown>>): Promise<object[]>;
  /**
   * The part of it that a credit has too: the amounts and the tax that were typed over by more than rule 69 allows. The amount of a line that names what it credits is free, up to what is left of
   * that. `lines` are in line order.
   */
  typedOver(bill: Record<string, unknown>, lines: Record<string, unknown>[], worked: { amounts: number[]; taxes: { rows: object[] } }, items: Map<string, Record<string, unknown>>): object[];
  /** Whether an amount was typed over by more than five of the smallest units of its currency or, for a tax, 1 percent of it if that is more. */
  tooFar(typed: number, computed: number, currency: string, isTax?: boolean): boolean;
}

export const DIFFERENCES = `${ORDER_LINE_QUANTITY}${pricesOfPlain('purchase')}
const tooFar = (typed, computed, currency, isTax) => {
  const size = (coins) => (coins < 0n ? -coins : coins);
  const off = size(inCoins(typed, currency) - inCoins(computed, currency));
  return off > 5n && !(isTax && off * 100n <= size(inCoins(computed, currency)));
};
const typedOver = ({ currency }, lines, { amounts, taxes }, items) => {
  const params = (amount, expected) => ({ amount: inMoney(amount, currency), expected: inMoney(expected, currency) });
  return [
    ...lines.flatMap((line, i) => {
      const computed = amountOnBill(line, currency);
      if (!line.amount_typed || line.credited_line || !tooFar(amounts[i], computed ?? 0, currency)) return [];
      return [{ reason: 'amount_typed', params: { line: String(line.line_number), goods: items.get(line.item)?.code ?? '', ...params(amounts[i], computed ?? 0) } }];
    }),
    ...taxes.rows.filter(({ typed, tax, computed }) => typed && tooFar(tax, computed, currency, true)).map(({ tax, computed }) => ({ reason: 'tax_typed', params: params(tax, computed) })),
  ];
};
const differencesOn = async (bill, lines, worked, goods, items) => {
  const found = [];
  // How much of each goods line is billed with this bill. Several lines may name the same one.
  const sums = new Map();
  for (const line of lines) {
    const key = goodsKey(line);
    if (!key) continue;
    if (!sums.has(key)) sums.set(key, { ...line, numbers: [], quantity: 0 });
    sums.get(key).numbers.push(line.line_number);
    sums.get(key).quantity += whole(line.base_quantity);
  }
  for (const { order_line, movement_line, item, numbers, quantity } of sums.values()) {
    const { code, decimals } = items.get(item);
    const named = order_line ? goods.order_line.get(order_line) : goods.movement_line.get(movement_line);
    const billed = whole(named.billed_quantity ?? 0) + quantity;
    const most = order_line ? mostFor(whole(named.ordered_quantity), items.get(item)) : whole(named.base_quantity);
    const inWords = (count) => inDecimals(count, Number(decimals));
    if (billed > most) found.push({ reason: 'more_than_ordered', params: { line: numbers.join(', '), goods: code, quantity: inWords(billed), rest: inWords(most) } });
  }
  const plain = lines.filter((line) => line.movement_line);
  const prices = await pricesOfPlain(bill, plain.map((line) => {
    const moved = goods.movement_line.get(line.movement_line);
    return { moved, movement_date: goods.movements.get(moved.stock_movement).movement_date, values: line };
  }));
  const proposed = new Map(plain.map((line, i) => [line.id, prices[i]]));
  // A price after its discount, in nine decimals.
  const net = (price, discount) => BigInt(whole(price)) * BigInt(10000 - Math.round(Number(discount ?? 0) * 100));
  const shown = (product) => String(fromWhole(Number(divided(product, 10000n))));
  for (const line of lines) {
    const params = { line: String(line.line_number), goods: items.get(line.item)?.code ?? '' };
    if (goodsKey(line)) {
      // Compared as Bill has it, so rounded to five decimals for the unit of this line.
      const ordered = line.order_line ? lastConfirmed(goods.order_line.get(line.order_line)) : { price: proposed.get(line.id), discount: 0 };
      const price = !line.order_line || ordered.price == null || ordered.holds == null ? ordered.price : priceInUnit(Number(ordered.price), ordered.holds, Number(line.base_units_per_unit));
      if (price == null || (line.order_line && ordered.holds == null)) found.push({ reason: 'no_price', params });
      else {
        const [asked, agreed] = [net(line.price, line.discount), net(price, ordered.discount)];
        if (asked > agreed) found.push({ reason: 'higher_price', params: { ...params, price: shown(asked), order_price: shown(agreed) } });
      }
    }
  }
  return [...found, ...typedOver(bill, lines, worked, items)];
};
`;
