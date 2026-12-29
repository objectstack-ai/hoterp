import { counted, divided, inCoins, scaled, shared, sum, taxOfLines } from '../amounts.js';
import type { Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import { byId } from '../records.js';
import { grouped, moment, rowsBy, sortedBy } from './reading.js';

/** What suppliers billed for goods, laid on what came in: the part of rules 74 and 75 of docs/stages/03/design.md about bills. It only reads bills. */

/** A line of a posted bill of a supplier, or of what was settled outside, with its credits. Those that were reversed since are among them. */
export interface BilledGoods {
  day: string;
  /** The day from which its reversal counts. */
  reversed: string | null;
  quantity: bigint;
  /** In coins of the bill's currency. */
  amount: bigint;
  /** In coins of the company's currency, at the bill's exchange rate: the amount and, where its tax rate counts as cost, its tax. */
  parts: bigint[];
  /** In the order in which they were posted. ⛔ Not those marked *for goods sent back*: they change no cost. */
  credits: { day: string; reversed: string | null; quantity: bigint; amount: bigint }[];
}
/** For each receipt line, in the order they were posted: how much of what it keeps is billed, and what that part costs. */
export interface Laid {
  quantities: bigint[];
  amounts: bigint[];
  /** What is *billed, not here*: billed on that day, and laid on no goods. */
  away: { quantity: bigint; amount: bigint };
}

const counts = (thing: { day: string; reversed: string | null }, day: string) => thing.day <= day && !(thing.reversed && thing.reversed <= day);
/** What the credits of that day have left of a bill line, in quantity and in cost. Each takes its part of the amount and of the tax by *Sharing an amount* over the bill line's amount. */
export const leftOf = (bill: BilledGoods, day: string) => {
  const credits = bill.credits.filter((credit) => counts(credit, day));
  const amounts = credits.map(({ amount }) => amount);
  return {
    quantity: bill.quantity - sum(credits.map(({ quantity }) => quantity)),
    cost: sum(bill.parts.map((part) => shared(part, [...amounts, bill.amount - sum(amounts)]).at(-1)!)),
  };
};
export const daysOfBill = (bill: BilledGoods) => [bill, ...bill.credits].flatMap(({ day, reversed }) => [day, ...(reversed ? [reversed] : [])]);

/** What is billed on that day, on what the receipt lines keep then: both in the order in which they were posted. `kept` is counted in hundred-thousandths, and the amounts are in coins of the company's currency. */
export const layBills = (bills: BilledGoods[], kept: bigint[], day: string): Laid => {
  const [quantities, amounts] = [kept.map(() => 0n), kept.map(() => 0n)];
  const away = { quantity: 0n, amount: 0n };
  for (const bill of bills) {
    if (!counts(bill, day)) continue;
    const { quantity, cost } = leftOf(bill, day);
    let left = quantity;
    const laid = kept.map((all, i) => {
      const free = all - quantities[i];
      const part = left < free ? left : free;
      left -= part;
      return part;
    });
    // Nothing is billed any more: what is left of the cost belongs to no goods.
    if (quantity === 0n) continue;
    const parts = shared(cost, [...laid, left]);
    away.quantity += left;
    away.amount += parts.pop()!;
    parts.forEach((amount, i) => {
      quantities[i] += laid[i];
      amounts[i] += amount;
    });
  }
  return { quantities, amounts, away };
};

/** The lines with the mark that count as goods sent back, for whatever adds them up. ⛔ Not the mark alone: a line posted before rule 72 left it off can have it for a service. */
export const FOR_GOODS_SENT_BACK = { for_goods_sent_back: true, price_only: true, credited_line: { $ne: null }, item: { kind: { $ne: 'service' } } } as const;

type Names = 'order_line' | 'movement_line' | 'id';
/** By what these lines of bills name: the order line, the line of a movement, or for a cost entry the line itself. In the order in which the bills were posted, and those of one bill in line order. */
export const billedLines = async (ctx: Ctx, by: Names, ids: Iterable<string>, company: string): Promise<Map<string, BilledGoods[]>> => {
  const LINE = ['purchase_bill', 'line_number', 'order_line', 'movement_line', 'credited_line', 'base_quantity', 'amount', 'company_amount', 'tax_rate', 'exchange_rate', 'price_only', 'for_goods_sent_back', 'item'] as const;
  const named = await rowsBy(ctx, 'erp_purchase_bill_line', by, ids, [...LINE], { credited_line: null });
  if (!named.length) return new Map();
  const bills = new Map((await rowsBy(ctx, 'erp_purchase_bill', 'id', named.map((line) => line.purchase_bill), ['bill_number', 'bill_date', 'currency', 'posted_at'], { kind: { $in: ['bill', 'settled_outside'] }, status: { $in: ['posted', 'reversed'] } })).map((bill) => [bill.id, bill]));
  const lines = named.filter((line) => bills.has(line.purchase_bill));

  const allCrediting = await rowsBy(ctx, 'erp_purchase_bill_line', 'credited_line', lines.map(({ id }) => id), [...LINE]);
  // As `FOR_GOODS_SENT_BACK`: on a service the mark counts for nothing.
  const marked = await byId(ctx, 'erp_item', allCrediting.flatMap((line) => (line.for_goods_sent_back && line.price_only && line.item) || []), ['kind']);
  const crediting = allCrediting.filter((line) => !(line.for_goods_sent_back && line.price_only && marked.has(line.item!) && marked.get(line.item!)!.kind !== 'service'));
  const credits = new Map((await rowsBy(ctx, 'erp_purchase_bill', 'id', crediting.map((line) => line.purchase_bill), ['bill_number', 'bill_date', 'posted_at'], { kind: 'credit', status: { $in: ['posted', 'reversed'] } })).map((bill) => [bill.id, bill]));
  const reversals = await rowsBy(ctx, 'erp_purchase_bill', 'reverses', [...bills.keys(), ...credits.keys()], ['reverses', 'bill_date']);
  const reversedOn = new Map(reversals.map((bill) => [bill.reverses!, dayText(bill.bill_date)]));
  const taxes = await taxesOf(ctx, lines, (bill) => bills.get(bill)!.currency!);

  const inOrder = <L extends { purchase_bill: string; line_number?: unknown }>(some: L[], of: Map<string, { posted_at?: unknown; bill_number?: string | null }>) =>
    sortedBy(some, (line) => moment(of.get(line.purchase_bill)!.posted_at), (line) => of.get(line.purchase_bill)!.bill_number ?? '', (line) => Number(line.line_number));
  const dates = (bill: { id: string; bill_date?: unknown }) => ({ day: dayText(bill.bill_date), reversed: reversedOn.get(bill.id) ?? null });
  const creditsOf = grouped(inOrder(crediting.filter((line) => credits.has(line.purchase_bill)), credits), (line) => line.credited_line!);
  return new Map([...grouped(inOrder(lines, bills), (line) => (by === 'id' ? line.id : line[by]!))].map(([name, own]) => [name, own.map((line): BilledGoods => {
    const bill = bills.get(line.purchase_bill)!;
    const currency = bill.currency!;
    const tax = taxes.get(line.id) ?? 0n;
    const rate = scaled(line.exchange_rate ?? 1, 12) * 10n ** BigInt(decimalsOf(currency));
    return {
      ...dates(bill), quantity: counted(line.base_quantity ?? 0), amount: inCoins(line.amount ?? 0, currency),
      parts: [inCoins(line.company_amount ?? 0, company), divided(tax * 10n ** BigInt(decimalsOf(company) + 12), rate)],
      credits: (creditsOf.get(line.id) ?? []).map((credit) => ({
        ...dates(credits.get(credit.purchase_bill)!), quantity: credit.price_only ? 0n : counted(credit.base_quantity ?? 0), amount: inCoins(credit.amount ?? 0, currency),
      })),
    };
  })]));
};

/** Rule 53: the tax of each of these lines whose rate counts as cost, in the bill's currency: its share of the tax on all lines of its bill with that rate. What somebody typed over is owed and costs nothing (rule 72). */
const taxesOf = async (ctx: Ctx, lines: { id: string; purchase_bill: string; tax_rate?: string | null }[], currencyOf: (bill: string) => string) => {
  const rates = await rowsBy(ctx, 'erp_tax_rate', 'id', lines.flatMap(({ tax_rate }) => (tax_rate ? [tax_rate] : [])), ['percentage'], { counts_as_cost: true });
  const percentages = new Map(rates.map(({ id, percentage }) => [id, percentage]));
  const taxed = lines.filter(({ tax_rate }) => tax_rate && percentages.has(tax_rate));
  const all = await rowsBy(ctx, 'erp_purchase_bill_line', 'purchase_bill', taxed.map((line) => line.purchase_bill), ['purchase_bill', 'line_number', 'amount', 'tax_rate']);
  return new Map([...grouped(all, (line) => line.purchase_bill)].flatMap(([bill, own]) => {
    const inOrder = sortedBy(own.filter(({ tax_rate }) => tax_rate && percentages.has(tax_rate)), ({ line_number }) => Number(line_number));
    const taxes = taxOfLines(inOrder.map(({ amount, tax_rate }) => ({ amount: inCoins(amount ?? 0, currencyOf(bill)), tax_rate })), percentages);
    return inOrder.map(({ id }, i) => [id, taxes[i]] as const);
  }));
};
