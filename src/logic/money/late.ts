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

/** The order that the page asks for. */
const askedFor = (where: unknown): string | undefined => {
  if (!where || typeof where !== 'object') return undefined;
  const { sales_order, $and } = where as { sales_order?: unknown; $and?: unknown[] };
  const id = (sales_order as { $eq?: unknown } | undefined)?.$eq ?? sales_order;
  return typeof id === 'string' ? id : ($and ?? []).map(askedFor).find(Boolean);
};

/** For the hook of `erp_late_customer`: the one row of the order that is asked for. It is there when nothing is overdue too, or the page would say that something is missing. Of all orders at once nobody asks. */
export const showLate = async (hook: Says & { input?: unknown; result?: unknown }) => {
  if (hook.session?.isSystem) return;
  const id = askedFor((hook.input as { options?: { where?: unknown } } | undefined)?.options?.where);
  if (!id || !Array.isArray(hook.result)) return;
  const order = await hook.api.object('erp_sales_order').findOne({ where: { id }, fields: ['id', 'status', 'customer'] } as never) as Row | null;
  if (!order) return;
  const late = order.status === 'draft' && order.customer ? await lateOf(hook, order.customer) : null;
  const customer = late && (await hook.api.object('erp_customer').findOne({ where: { id: order.customer }, fields: ['id', 'name'] } as never) as Row | null);
  hook.result = [{ id, sales_order: id, customer: customer ? customer.name : null, late }];
};
