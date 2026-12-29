import type { ActionContext } from '@objectstack/spec/ui';
import { fromCoins } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { compare } from '../records.js';
import { inWords } from './amounts.js';
import { columnOf, daysOverdue, OPEN_ITEMS, openOn, steady } from './open-items.js';

type Says = Ctx & Pick<ActionContext, 'text'>;

/**
 * What a customer has overdue, as *Ageing* of today has it, in the language of the company: a line for each currency in which something is, by the texts `LATE` of src/posting/late.ts. Null when nothing is.
 * What is not used yet stands beside it and is not taken off, because it can be that the customer has paid. ⛔ Only for whoever may see what customers owe, and outside of a transaction: it asks for texts.
 */
export const lateOf = async (ctx: Says, customer: string): Promise<string | null> => {
  const today = dayOf(ctx, new Date());
  const theirs = { customer };
  const sums = await steady(ctx, 'sales', { [OPEN_ITEMS.sales.link]: theirs }, async () => {
    const found = new Map<string, { overdue: bigint; not_used: bigint; days: number }>();
    await openOn(ctx, 'sales', today, theirs, (some) => {
      for (const { item, coins } of some) {
        const column = columnOf(item, coins, today);
        if (column === 'not_due') continue;
        if (!found.has(item.currency)) found.set(item.currency, { overdue: 0n, not_used: 0n, days: 0 });
        const row = found.get(item.currency)!;
        if (column === 'not_used') row.not_used -= coins;
        else {
          row.overdue += coins;
          row.days = Math.max(row.days, daysOverdue(dayText(item.due_date || item.item_date), today));
        }
      }
    });
    return found;
  });
  const lines: string[] = [];
  for (const [currency, { overdue, not_used, days }] of [...sums].sort(([a], [b]) => compare(a, b))) {
    if (overdue <= 0n) continue;
    const said = { overdue: inWords(fromCoins(overdue, currency), currency), currency, days: String(days) };
    lines.push(not_used > 0n ? await ctx.text('overdue_and_not_used', { ...said, not_used: inWords(fromCoins(not_used, currency), currency) }) : await ctx.text('overdue', said));
  }
  return lines.length ? lines.join('\n') : null;
};

/** On the page of a draft, for its hook. After a save the page reads its record as a list of one. The app reads orders too, and nobody looks at them then. */
export const showLate = async (hook: Says & { result?: unknown }) => {
  if (hook.session?.isSystem) return;
  const [read, ...others] = [hook.result ?? []].flat() as Row[];
  if (!read || others.length || read.status !== 'draft') return;
  // The page may read the customer itself instead of its id.
  const customer = (read.customer as Row | null)?.id ?? read.customer;
  if (customer) read.customer_is_late = await lateOf(hook, customer);
};
