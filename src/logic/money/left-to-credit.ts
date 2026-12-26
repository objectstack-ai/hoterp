import type { Side } from '../../objects/money.js';
import { divided, fromCoins, inCoins } from '../amounts.js';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { dayText } from '../days.js';
import { PURCHASE_BILL, SALES_BILL } from '../drafts.js';
import { whole } from '../quantities.js';
import { rowsById } from '../records.js';
import { amountOnBill, taxOf } from './amounts.js';
import { rowsNaming } from './goods-days.js';

/**
 * What credits have left of a bill, and what the next one takes of that: rule 57 of docs/stages/03/design.md, for both sides. Credit, Post and the hook of a credit's line ask it. ⛔ It imports
 * nothing of the buttons, because that hook has this file in its script, and the platform refuses a script over 32 KB.
 */
/** The object of the bills and credits of a side, and the field of their lines that names it. */
export const creditsOf = (side: Side) => (side === 'sales' ? SALES_BILL : PURCHASE_BILL);

export const FIGURES = ['amount', 'tax', 'quantity'] as const;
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
 * What the credits in force have left of these lines of bills, by id. Those that were reversed are left out. `except` is the credit that is being posted or saved. ⛔ Call it while the bills of the lines are
 * held, or somebody else credits them meanwhile.
 */
export const billLinesLeft = async (ctx: Ctx, side: Side, ids: (string | null | undefined)[], except?: string): Promise<Map<string, LeftOfLine>> => {
  const { object, field } = creditsOf(side);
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
