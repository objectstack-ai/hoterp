import type { HookContext } from '@objectstack/spec/data';
import type { Ctx } from '../context.js';
import { dayText } from '../days.js';
import { refuseAll, type Finding } from '../refusals.js';
import { rowsBy, sortedBy } from './reading.js';

/**
 * Rule 76 of docs/stages/03/design.md: while a posted cost entry adds a line of a supplier's bill to goods, that bill is not reversed, the line not credited, and no credit of it reversed. None of this is dated before such an entry was reversed. These hooks
 * read once the bill is held, which whoever posts or reverses the entry holds too, so one of two that press at once waits for the other.
 */

/** The posted cost entries that name one of these lines of bills, and those that were reversed, the one with the latest reversal first. ⛔ Whoever asks holds the bill. */
export const entriesWith = async (ctx: Ctx, billLines: string[], except?: string) => {
  const entries = (await rowsBy(ctx, 'erp_cost_entry', 'purchase_bill_line', billLines, ['entry_number', 'status', 'purchase_bill_line'], { kind: 'added_cost' })).filter(({ id }) => id !== except);
  const reversals = await rowsBy(ctx, 'erp_cost_entry', 'reverses', entries.map(({ id }) => id), ['reverses', 'entry_date']);
  const until = new Map(reversals.map((entry) => [entry.reverses!, dayText(entry.entry_date)]));
  const about = (entry: (typeof entries)[number]) => ({ number: entry.entry_number!, line: entry.purchase_bill_line!, until: until.get(entry.id) ?? '' });
  const byNumber = sortedBy(entries, (entry) => entry.entry_number ?? '');
  return {
    inForce: byNumber.filter(({ status }) => status === 'posted').map(about),
    reversed: byNumber.filter(({ status }) => status === 'reversed').map(about).sort((a, b) => (a.until < b.until ? 1 : -1)),
  };
};

/** `about` says what a sentence needs of the line. */
const refuseAdded = async (ctx: Ctx, code: 'BILL_NOT_POSTED' | 'BILL_NOT_REVERSED', document: string, date: string, lines: { id: string; about: Record<string, string> }[]) => {
  const { inForce, reversed } = await entriesWith(ctx, lines.map(({ id }) => id));
  const found = lines.flatMap(({ id, about }): Finding[] => {
    const own = inForce.find(({ line }) => line === id);
    if (own) return [{ reason: 'cost_entry', params: { ...about, entries: own.number } }];
    const last = reversed.find(({ line, until }) => line === id && until > date);
    return last ? [{ reason: 'cost_entry_then', params: { ...about, entries: last.number, date: last.until } }] : [];
  });
  if (found.length) refuseAll(code, found, { document });
};
const linesOf = async (ctx: Ctx, bill: string) => sortedBy(await rowsBy(ctx, 'erp_purchase_bill_line', 'purchase_bill', [bill], ['line_number', 'credited_line']), (line) => Number(line.line_number));

/** For the lines of a credit: the lines that they name. */
const creditedBy = async (ctx: Ctx, credit: string) => {
  const lines = (await linesOf(ctx, credit)).filter((line) => line.credited_line);
  const credited = new Map((await rowsBy(ctx, 'erp_purchase_bill_line', 'id', lines.map((line) => line.credited_line!), ['purchase_bill', 'line_number'])).map((line) => [line.id, line]));
  const bills = new Map((await rowsBy(ctx, 'erp_purchase_bill', 'id', [...credited.values()].map((line) => line.purchase_bill), ['bill_number'])).map(({ id, bill_number }) => [id, bill_number!]));
  return lines.map((line) => {
    const of = credited.get(line.credited_line!)!;
    return { id: of.id, about: { line: String(line.line_number), bill: bills.get(of.purchase_bill)!, bill_line: String(of.line_number) } };
  });
};

/** A credit is posted. */
export const creditChecked = async (ctx: HookContext<'erp_purchase_bill', 'afterUpdate'>) => {
  const credit = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.previous!.id }, fields: ['id', 'bill_number', 'bill_date'] }))!;
  await refuseAdded(ctx, 'BILL_NOT_POSTED', credit.bill_number!, dayText(credit.bill_date), await creditedBy(ctx, credit.id));
};
/** A bill or a credit is reversed: its reversal is written. Without its credit a line would cost more than was added. */
export const reversalChecked = async (ctx: HookContext<'erp_purchase_bill', 'afterInsert'>) => {
  const reversal = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: ctx.result!.id }, fields: ['id', 'reverses', 'bill_date'] }))!;
  const { id, bill_number, kind } = (await ctx.api.object('erp_purchase_bill').findOne({ where: { id: reversal.reverses! }, fields: ['id', 'bill_number', 'kind'] }))!;
  const lines = kind === 'credit' ? await creditedBy(ctx, id)
    : (await linesOf(ctx, id)).map((line) => ({ id: line.id, about: { line: String(line.line_number), bill: bill_number!, bill_line: String(line.line_number) } }));
  await refuseAdded(ctx, 'BILL_NOT_REVERSED', bill_number!, dayText(reversal.bill_date), lines);
};
