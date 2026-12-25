/**
 * What rule 89 of docs/stages/03/design.md says of bills and money in the *month in figures*. What it says of stock and cost belongs to
 * part 3C. ⛔ A card that writes posting code does not edit it.
 */
import type { Bills, PostedBillLine } from './bills';
import { formatDecimal, PLACES } from './decimal';
import { cent, type MoneyData } from './money-data';
import type { Owed, Side } from './money';
import { divide } from './sharing';
import { refuse, type Day, type Goods, type Stock } from './stock';
import type { Trade } from './trade';

const SIDES: Side[] = ['sales', 'purchase'];
const HUNDRED = 100n * 10n ** BigInt(PLACES);

/** Adds up under a key and shows what is not zero, in order of key. */
const table = () => {
  const sums = new Map<string, bigint>();
  return {
    add: (key: string, amount: bigint) => void sums.set(key, (sums.get(key) ?? 0n) + amount),
    show: () => Object.fromEntries([...sums].filter(([, sum]) => sum !== 0n).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, sum]) => [key, formatDecimal(sum)])),
  };
};

export function createMonth(stock: Stock['inside'], trade: Trade['inside'], data: MoneyData['inside'], owed: Owed['inside'], bills: Bills['inside'], homeCurrency: string) {
  /** Amounts in company currency unless a currency is the key. A reversal counts as minus on its own date. *Settled outside* is a cost: see `cost.ts`. */
  const monthOfMoney = (from: Day, through: Day) => {
    const within = (date: Day) => date >= from && date <= through;
    const sides = SIDES.map((side) => {
      const sum = { billed: 0n, forGoods: 0n, opening: 0n };
      const taxes = table();
      for (const bill of bills.allBills()) {
        if (bill.side !== side || bill.status === 'draft' || !within(bill.date)) continue;
        const sign = (bill.kind === 'credit') === (bill.status === 'reversal') ? 1n : -1n;
        const total = (lines: PostedBillLine[]) => lines.reduce((all, { company }) => all + company, 0n);
        if (bill.kind === 'opening') sum.opening += sign * bill.company;
        else if (bill.kind !== 'settled outside') {
          sum.billed += sign * total(bill.posted);
          if (bill.kind === 'credit') sum.forGoods -= sign * total(bill.posted.filter((line) => line.forGoodsSentBack || (line.quantity !== null && isStocked(line))));
          for (const { rate, tax } of bill.taxes) taxes.add(rate, sign * data.toCompany(tax, bill.exchange!));
        }
      }
      const { billed, ...rest } = Object.fromEntries(Object.entries(sum).map(([name, value]) => [name, formatDecimal(value)])) as Record<keyof typeof sum, string>;
      return [side, { billed, taxes: taxes.show(), creditedForGoods: rest.forGoods, opening: rest.opening }] as const;
    });

    const [received, paid] = [table(), table()];
    for (const { kind, status, date, account, amount, inAccount } of owed.books.payments.values()) {
      if (status === 'draft' || !within(date)) continue;
      const comesIn = kind === 'received' || kind === 'received back';
      (comesIn ? received : paid).add(account, (status === 'reversal' ? -1n : 1n) * (inAccount ?? amount));
    }

    const writeOffs = { sales: table(), purchase: table() };
    for (const { item, date, kind, amount, reason } of owed.books.entries) {
      if (kind !== 'written off' || !within(date)) continue;
      const { side, currency } = owed.itemOf(item);
      writeOffs[side].add(`${reason} ${currency}`, -amount);
    }

    const ends = SIDES.map((side) => {
      const [atEnd, deposits] = [table(), table()];
      for (const item of owed.books.items.values()) {
        if (item.side !== side) continue;
        const open = owed.open(item.id, through);
        if (item.kind === 'deposit') deposits.add(item.currency, -open);
        else atEnd.add(item.currency, open);
      }
      return [side, { open: atEnd.show(), deposits: deposits.show() }] as const;
    });
    return {
      ...(Object.fromEntries(sides) as Record<Side, (typeof sides)[number][1]>),
      received: received.show(), paid: paid.show(),
      writtenOff: { sales: writeOffs.sales.show(), purchase: writeOffs.purchase.show() },
      atEnd: Object.fromEntries(ends) as Record<Side, (typeof ends)[number][1]>,
      deliveredNotBilled: formatDecimal(deliveredNotBilled(through)),
    };
  };
  const isStocked = ({ goods, item }: PostedBillLine) => goods !== null && stock.itemOf(item!).kind !== 'service';

  /** At price: after discount, without tax, at the price that was last confirmed and the rate of the day. */
  const deliveredNotBilled = (through: Day) => {
    const goods: Goods[] = [
      ...trade.allLines('sales').map(({ order, line }) => ({ order: order.id, line: line.line })),
      ...[...stock.movements.values()].filter(({ reason, partner, reverses }) => reason === 'sale' && partner !== undefined && !reverses)
        .flatMap(({ id, lines }) => lines.map(({ line }) => ({ movement: id, line }))),
    ];
    return goods.reduce((all, one) => {
      const left = bills.net(one, through) - bills.billedThrough(one, through);
      if (left <= 0n) return all;
      const partner = bills.partnerOn(one)!;
      const currency = 'order' in one ? trade.orderOf(one.order).currency : trade.partnerOf('sales', partner).currency ?? homeCurrency;
      const plain = () => bills.priceFrom(one, stock.itemOf(bills.itemOn(one)).unit, { side: 'sales', partner, currency });
      const ordered = 'order' in one ? bills.agreedOn(one) : null;
      const { price, discount, holds } = ordered ? { ...ordered, holds: bills.holdsOn(ordered) } : { price: plain(), discount: 0n, holds: HUNDRED / 100n };
      const amount = divide(left * (price ?? 0n) * (HUNDRED - discount), holds * HUNDRED, cent(currency));
      const rate = data.exchangeOn(currency, through) ?? refuse(55, `There is no exchange rate for ${currency} on ${through}`);
      return all + data.toCompany(amount, rate);
    }, 0n);
  };
  return { monthOfMoney };
}
