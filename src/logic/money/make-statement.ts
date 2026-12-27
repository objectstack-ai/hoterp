import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { rowsOf } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { addressLines } from '../orders/addresses.js';
import { isEmpty, refuseUnseen } from '../pressed.js';
import { compare, inChunks } from '../records.js';
import { sumOf } from './amounts.js';
import { companyCurrency } from './currency.js';
import { OPEN_ITEMS, refuseReader, type MoneySide } from './open-items.js';
import { statementOf } from './statement.js';

/**
 * *Statement* on a customer and a supplier: rule 84 of docs/stages/03/design.md. It works the statement out and keeps it as a record of whoever pressed, which its page shows and prints
 * (src/objects/statement.object.ts says why).
 */
interface Period {
  currency?: string;
  from_date?: string;
  to_date?: string;
}
const makeStatement = (side: MoneySide) => async (input: Period, ctx: ActionContext<'erp_customer' | 'erp_supplier', unknown>) => {
  refuseUnseen(ctx);
  refuseReader(ctx, side);
  const { party: field, item } = OPEN_ITEMS[side];
  const party = (await rowsOf(ctx, `erp_${field}`).findOne({ where: { id: ctx.recordId } })) as AppRecord<'erp_customer'> | null;
  if (!party) throw { code: 'DOCUMENT_NOT_FOUND' };
  const today = dayOf(ctx, new Date());
  const to = isEmpty(input.to_date) ? today : dayText(input.to_date);
  // From the first day of the month before, unless another is said: what was billed last month is what most is asked about.
  const [year, month] = to.split('-').map(Number);
  const from = isEmpty(input.from_date) ? new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10) : dayText(input.from_date);
  if (from > to) throw { code: 'PERIOD_BACKWARDS', params: { from, to } };
  const currency = isEmpty(input.currency) ? party.currency || (await companyCurrency(ctx)) : String(input.currency).trim().toUpperCase();

  const { before, moved, after, open } = await statementOf(ctx, { side, party: party.id, currency, from, to });
  const others = await rowsOf(ctx, item).aggregate({
    where: { [field]: party.id, currency: { $ne: currency }, open_amount: { $ne: 0 } }, groupBy: ['currency'], aggregations: [{ function: 'count', alias: 'items' }],
  }) as { currency: string }[];
  const address = side === 'sales' ? addressLines(party.billing_address) : [];
  // Nobody waits for these rows, so they need no transaction. Without all its lines a statement would say something wrong, so then it goes.
  const Statement = ctx.api.object('erp_statement');
  const { id } = await Statement.insert({
    owner_id: ctx.user!.id, worked_out_at: new Date().toISOString(), party: party.name, [field]: party.id, currency, from_date: from, to_date: to, balance_before: before, balance_after: after,
    overdue: sumOf(open.filter(({ overdue }) => overdue > 0).map((line) => line.open), currency),
    other_currencies: others.map((other) => other.currency).sort(compare).join(', ') || null,
    billing_address: address.length ? [party.name, ...address].join('\n').slice(0, 1000) : null,
  });
  // To store a line is what takes the time, about a thousand in a second. So a bill of the period that is still open is one line for both parts. What is posted of an item is its amount, so the two have one.
  const left = new Map(open.map(({ item, amount, open: open_amount, overdue, due, ...line }, i) => [item, { ...line, amount, open_amount, due_date: due, days_overdue: overdue || null, open_number: i + 1 }]));
  const inPeriod = moved.map(({ item, ...line }) => {
    const rest = item === undefined ? undefined : left.get(item);
    if (!rest) return { part: 'moved' as const, ...line };
    left.delete(item!);
    return { part: 'both' as const, ...rest, ...line };
  });
  const lines = [...inPeriod, ...[...left.values()].map((line) => ({ part: 'open' as const, ...line }))]
    .map(({ date, document, ...line }, i) => ({ statement: id, line_number: i + 1, currency, line_date: date, document_number: document, ...line }));
  try {
    for (const some of inChunks(lines, 200)) await ctx.api.object('erp_statement_line').insert(some);
  } catch (error) {
    await Statement.delete({ where: { id } });
    throw error;
  }
  return { id };
};
export const statementOfCustomer = makeStatement('sales');
export const statementOfSupplier = makeStatement('purchase');
