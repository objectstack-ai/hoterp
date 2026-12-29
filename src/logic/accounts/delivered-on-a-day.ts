import type { ActionContext } from '@objectstack/spec/ui';
import { fromCounted } from '../amounts.js';
import type { Ctx } from '../context.js';
import { asked, codesOf, SHOWN } from '../costs/on-a-day.js';
import { grouped, inWords, rowsBy, sortedBy } from '../costs/reading.js';
import { dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { costOfOpen, onDay, openGoods, type OpenGoods } from './not-billed.js';

/**
 * *Delivered, Not Billed on a Day*: the goods lines of customers behind that amount of the month in figures, and those that came back and are still billed, at cost (*Screens* and rules 89 and 91 of
 * docs/stages/03/design.md). A line is that of the sales order, or of the movement of goods without an order.
 */
interface Asked { day?: string; customer?: string }

/** With a customer all lines of that one, and otherwise the oldest of all. */
const shown = async (ctx: Ctx, day: string, organization: Organization, customer?: string) => {
  const on = await onDay(ctx, day, organization);
  const goods = await openGoods(ctx, on);
  const names = await namesOf(ctx, goods);
  const named = goods.map((some) => ({ ...some, ...names.get(some.goods)! })).filter((some) => !customer || some.customer === customer);
  // Rule 89: services have no cost, and stand in none of this.
  const services = new Set((await rowsBy(ctx, 'erp_item', 'id', named.map(({ item }) => item), [], { kind: 'service' })).map(({ id }) => id));
  const all = named.filter(({ item }) => !services.has(item));
  const [items, customers] = [await codesOf(ctx, 'erp_item', all.map(({ item }) => item)), await codesOf(ctx, 'erp_customer', all.map((some) => some.customer))];
  const lines = sortedBy(all.map((some) => ({ ...some, item: items.get(some.item)!, customer: customers.get(some.customer)! })), ({ date }) => date, ({ document }) => document, ({ line }) => line);
  const amounts = (some: OpenGoods[]) => {
    const { at_cost, came_back } = costOfOpen(some);
    return { amount: inWords(at_cost, on.currency), came_back: inWords(came_back, on.currency) };
  };
  /** Of each kind above zero. */
  const listed = (some: typeof lines) => some.slice(0, customer ? some.length : SHOWN).map(({ date, document, line, item, customer: theirs, quantity, amount }) => {
    const sign = quantity < 0 ? -1 : 1;
    return { date, document, item, amount: inWords(BigInt(sign) * amount, on.currency), quantity: fromCounted(BigInt(sign * quantity)), customer: theirs, line };
  });
  const [delivered, back] = [lines.filter(({ quantity }) => quantity > 0), lines.filter(({ quantity }) => quantity < 0)];
  const not_shown = customer ? 0 : Math.max(0, delivered.length - SHOWN) + Math.max(0, back.length - SHOWN);
  const { amount, came_back } = amounts(lines);
  return {
    day,
    total: `${amount} ${on.currency}`,
    came_back: `${came_back} ${on.currency}`,
    customers: sortedBy([...grouped(lines, (some) => some.customer)], ([theirs]) => theirs).map(([theirs, own]) => ({ customer: theirs, ...amounts(own), lines: own.length })),
    goods: listed(delivered),
    ...(back.length && { goods_back: listed(back) }),
    ...(not_shown && { not_shown }),
  };
};
/** What people call each line: its document and the date of that, and whose goods they are. */
const namesOf = async (ctx: Ctx, goods: OpenGoods[]) => {
  const of = (object: OpenGoods['object']) => goods.filter((some) => some.object === object).map((some) => some.goods);
  const ordered = await rowsBy(ctx, 'erp_sales_order_line', 'id', of('erp_sales_order_line'), ['item', 'line_number', 'sales_order']);
  const orders = new Map((await rowsBy(ctx, 'erp_sales_order', 'id', ordered.map((line) => line.sales_order), ['order_number', 'order_date', 'customer'])).map((order) => [order.id, order]));
  const moved = await rowsBy(ctx, 'erp_stock_movement_line', 'id', of('erp_stock_movement_line'), ['item', 'line_number', 'stock_movement']);
  const movements = new Map((await rowsBy(ctx, 'erp_stock_movement', 'id', moved.map((line) => line.stock_movement), ['movement_number', 'movement_date', 'customer'])).map((movement) => [movement.id, movement]));
  return new Map([
    ...ordered.map(({ id, item, line_number, sales_order }) => {
      const { order_number, order_date, customer } = orders.get(sales_order)!;
      return [id, { item: item!, line: Number(line_number), document: order_number ?? '', date: dayText(order_date), customer: customer! }] as const;
    }),
    ...moved.map(({ id, item, line_number, stock_movement }) => {
      const { movement_number, movement_date, customer } = movements.get(stock_movement)!;
      return [id, { item: item!, line: Number(line_number), document: movement_number ?? '', date: dayText(movement_date), customer: customer! }] as const;
    }),
  ]);
};

/** The menu entry. */
export const deliveredNotBilledOn = async (input: Asked, ctx: ActionContext<'erp_value_ledger', Asked>) => {
  const { day, organization } = asked(input.day, ctx);
  return shown(ctx, day, organization, input.customer);
};
/** On a closing: the lines behind its figures, as they are worked out for its day now. */
export const deliveredNotBilledAtClosing = async (input: Pick<Asked, 'customer'>, ctx: ActionContext<'erp_accounts_closing', Pick<Asked, 'customer'>>) => {
  const closing = await ctx.api.object('erp_accounts_closing').findOne({ where: { id: ctx.recordId! }, fields: ['id', 'closed_through'] });
  if (!closing) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { day, organization } = asked(dayText(closing.closed_through), ctx);
  return shown(ctx, day, organization, input.customer);
};
