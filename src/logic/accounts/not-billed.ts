import { counted, divided, inCoins, scaled, sum } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import { costOf } from '../costs/margins.js';
import { grouped, rowsBy } from '../costs/reading.js';
import { decimalsOf } from '../currencies.js';
import { dayOf, dayText } from '../days.js';
import { companyCurrency, rateOn, type Organization } from '../exchange-rates.js';
import { amountOnBill, priceInUnit } from '../money/amounts.js';
import { inUnitOf } from '../money/billing.js';
import { daysFrom, goodsByDay, goodsKey, rowsNaming, type GoodsDay } from '../money/goods-days.js';
import { lastConfirmed } from '../money/to-bill.js';
import { findPrices } from '../orders/pricing.js';
import { allOf, byId, inChunks, pagesOf } from '../records.js';
import { unitsOf } from '../requests/requests.js';

/**
 * What customers were delivered and is on no bill, and what came back and is still on one, at the end of a day: rule 89 of docs/stages/03/design.md. What came from suppliers and is not billed, and the other way round, is in
 * ../costs/on-a-day.ts.
 *
 * A line of an order knows only how much of it is to bill now. So the lines to look at are those with something to bill or to credit now, those of which others are still to come for what came back, and those that something happened to after the day. ⛔ Never all lines there are: that grows
 * from year to year.
 */
export interface OnDay {
  /** The day at whose end this is. */
  day: string;
  /** What day it is now: nothing is dated later. */
  today: string;
  /** The company's currency. */
  currency: string;
  organization: Organization;
}
export const onDay = async (ctx: Ctx, day: string, organization: Organization): Promise<OnDay> => {
  const currency = await companyCurrency(ctx, organization);
  if (!currency) throw { code: 'COMPANY_CURRENCY_MISSING' };
  return { day, today: dayOf(ctx, Date.now()), currency, organization };
};
const ofCompany = ({ organization }: OnDay) => (organization ? { organization_id: organization } : {});
type Lines = { orderLines: string[]; movementLines: string[] };

/** The goods lines of customers that were billed after the day, or whose goods moved after it. */
const changedSince = async (ctx: Ctx, on: OnDay): Promise<Lines> => {
  const [orderLines, movementLines] = [new Set<string>(), new Set<string>()];
  if (on.day < on.today) {
    const [own, since] = [ofCompany(on), { $gt: on.day }];
    // Of the lines only the goods that they name are kept: after a long time without a closing there are many.
    const keep = async (document: string, dated: string, fields: string[]) => {
      for await (const some of pagesOf(ctx, document as 'erp_sales_bill', { ...own, status: { $ne: 'draft' }, [dated]: since } as never, []))
        for (const { order_line, movement_line } of await rowsNaming(ctx, `${document}_line`, document.slice('erp_'.length), idsOf(some), fields)) {
          if (order_line) orderLines.add(order_line);
          if (movement_line) movementLines.add(movement_line);
        }
    };
    await keep('erp_sales_bill', 'bill_date', ['order_line', 'movement_line']);
    await keep('erp_delivery', 'delivery_date', ['order_line']);
    const undone = await allOf(ctx, 'erp_stock_movement', { ...own, status: 'reversal', reason: 'sale', movement_date: since }, ['reverses']);
    for (const { id } of await rowsBy(ctx, 'erp_stock_movement_line', 'stock_movement', undone.map(({ reverses }) => reverses!), [])) movementLines.add(id);
  }
  return { orderLines: [...orderLines], movementLines: [...movementLines] };
};
const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);

/** What is delivered on a goods line and on no bill, in whole hundred-thousandths. Below zero when more is billed than is delivered, because goods came back. By the key of `goodsKey`. */
const openOn = (days: Map<string, GoodsDay[]>, line: { order_line?: string; movement_line?: string }, day: string) => {
  const [{ moved, billed }] = daysFrom(days.get(goodsKey(line)!), day);
  return moved - billed;
};

/** Goods of customers of which a day saw more delivered than billed, or below zero more billed than delivered. */
export interface OpenGoods {
  object: 'erp_sales_order_line' | 'erp_stock_movement_line';
  goods: string;
  /** In whole hundred-thousandths of the base unit. */
  quantity: number;
  /** What they cost, in coins of the company's currency, with the sign of the quantity. */
  amount: bigint;
}
/** Asks of every goods line of customers that can have something open at the end of the day, each once and a part at a time: ⛔ whoever bills once a month has very many. */
const eachPart = async (ctx: Ctx, on: OnDay, part: (lines: Lines) => Promise<void>) => {
  const own = ofCompany(on);
  const changed = await changedSince(ctx, on);
  const add = (lines: Partial<Lines>) => part({ orderLines: [], movementLines: [], ...lines });
  const seen = new Set([...changed.orderLines, ...changed.movementLines]);
  // Those of a page as one text: as many in a Set take more than the memory of a function.
  const pages: string[] = [];
  const notSeen = (ids: string[]) => ids.filter((id) => !seen.has(id) && !pages.some((page) => page.includes(` ${id} `)));
  const keep = (ids: string[]) => {
    pages.push(` ${ids.join(' ')} `);
    return ids;
  };
  // ⛔ Only what can stand on an earlier page is looked for in their texts: with 10,000 lines that takes seconds.
  const first = (some: { id: string }[]) => keep(idsOf(some).filter((id) => !seen.has(id)));
  for (const orderLines of inChunks(changed.orderLines, 2000)) await add({ orderLines });
  for (const movementLines of inChunks(changed.movementLines, 2000)) await add({ movementLines });
  for await (const some of pagesOf(ctx, 'erp_sales_order_line', { ...own, to_bill_quantity: { $gt: 0 } }, [])) await add({ orderLines: first(some) });
  // More is billed than delivered: what came back is to credit, or others are still to come for it (rule 58). ⛔ One question for both: a line whose order is closed goes from one to the other.
  const cameBack = { $or: [{ to_credit_quantity: { $gt: 0 } }, { to_replace_quantity: { $gt: 0 }, open_quantity: { $gt: 0 } }] };
  for await (const some of pagesOf(ctx, 'erp_sales_order_line', { ...own, ...cameBack }, [])) await add({ orderLines: keep(notSeen(idsOf(some))) });
  for await (const some of pagesOf(ctx, 'erp_stock_movement_line', { ...own, to_bill_quantity: { $gt: 0 }, customer: { $ne: null } }, [])) await add({ movementLines: first(some) });
  // What was billed with a later day while this read is not to bill any more, and was not changed yet when it began. Whoever closes would not notice: only what is dated through the day counts there.
  const late = await changedSince(ctx, on);
  await add({ orderLines: notSeen(late.orderLines), movementLines: notSeen(late.movementLines) });
};

/** The lines of which something is open at the end of the day, and what it costs. */
export const openGoods = async (ctx: Ctx, on: OnDay): Promise<OpenGoods[]> => {
  const found: OpenGoods[] = [];
  await eachPart(ctx, on, async (lines) => { found.push(...(await withCosts(ctx, on, await openOf(ctx, on, lines)))); });
  return found;
};
/** *Delivered, not billed* at cost, and *came back, still billed*, both above zero. */
export const costOfOpen = (goods: { quantity: number; amount: bigint }[]) => ({
  at_cost: sum(goods.filter(({ quantity }) => quantity > 0).map(({ amount }) => amount)), came_back: -sum(goods.filter(({ quantity }) => quantity < 0).map(({ amount }) => amount)),
});
/**
 * The same for the month in figures, and what was delivered and is on no bill at price, in coins of the company's currency. At price without tax: each line as *Bill* would write it, at the price last confirmed, converted
 * by itself at the rate in force on the day.
 */
export const deliveredNotBilled = async (ctx: Ctx, on: OnDay) => {
  const total = { at_cost: 0n, came_back: 0n, at_price: 0n };
  await eachPart(ctx, on, async (lines) => {
    const open = await openOf(ctx, on, lines);
    const { at_cost, came_back } = costOfOpen(await withCosts(ctx, on, open));
    total.at_cost += at_cost;
    total.came_back += came_back;
    total.at_price += await priceOf(ctx, on, open);
  });
  return total;
};
/** What `lastConfirmed` and `inUnitOf` ask of a line of an order. */
const OF_ORDER = [
  'sales_order', 'line_number', 'item', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'unit_changed', 'price', 'discount', 'tax_rate',
  'confirmed', 'confirmed_quantity', 'confirmed_unit', 'confirmed_price', 'confirmed_discount', 'confirmed_tax_rate',
] as const;
type Movement = { customer?: string | null; reason?: string | null; movement_date?: unknown };
interface Open {
  /** By the line of the order, what is open. */
  ordered: Map<string, number>;
  /** Goods without an order. What nobody is named for is never billed. */
  plain: { line: Row; movement: Movement; open: number }[];
}
const openOf = async (ctx: Ctx, on: OnDay, lines: Lines): Promise<Open> => {
  const days = await goodsByDay(ctx, 'sales', lines);
  const moved = [...(await byId(ctx, 'erp_stock_movement_line', lines.movementLines, ['stock_movement', 'line_number', 'item', 'quantity', 'unit', 'base_units_per_unit'])).values()];
  const movements = await byId(ctx, 'erp_stock_movement', moved.map((line) => line.stock_movement), ['customer', 'reason', 'movement_date']);
  return {
    ordered: new Map(lines.orderLines.map((line) => [line, openOn(days, { order_line: line }, on.day)] as const).filter(([, open]) => open)),
    plain: moved
      .map((line) => ({ line: line as Row, movement: movements.get(line.stock_movement)! as Movement, open: openOn(days, { movement_line: line.id }, on.day) }))
      .filter(({ open, movement }) => open && movement.customer && movement.reason === 'sale'),
  };
};

/** Rule 82: the part of what was delivered on a goods line, less what came back, each rounded by itself. */
const withCosts = async (ctx: Ctx, on: OnDay, { ordered, plain }: Open): Promise<OpenGoods[]> => {
  const deliveries = await rowsBy(ctx, 'erp_delivery_line', 'order_line', ordered.keys(), ['order_line']);
  const goodsOf = new Map([...deliveries.map((line) => [line.id, line.order_line!] as const), ...plain.map(({ line }) => [line.id, line.id] as const)]);
  const rows = (await rowsBy(ctx, 'erp_stock_ledger', 'source_line', goodsOf.keys(), ['source_line', 'reverses', 'ledger_date', 'quantity'], { ledger_date: { $lte: on.day } })).filter(({ source_line }) => goodsOf.has(source_line));
  // Deliveries and returns that were reversed by then are left out, with their reversals.
  const reversals = await rowsBy(ctx, 'erp_stock_ledger', 'reverses', idsOf(rows.filter(({ reverses }) => !reverses)), ['reverses'], { ledger_date: { $lte: on.day } });
  const gone = new Set(reversals.map(({ reverses }) => reverses));
  const standing = new Map(rows.filter(({ id, reverses }) => !reverses && !gone.has(id)).map((row) => [row.id, { goods: goodsOf.get(row.source_line)!, quantity: counted(row.quantity), amount: 0n }]));
  for (const { stock_ledger, amount } of await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', standing.keys(), ['stock_ledger', 'amount'], { value_date: { $lte: on.day } })) standing.get(stock_ledger)!.amount += inCoins(amount, on.currency);
  const delivered = grouped([...standing.values()], ({ goods }) => goods);
  const cost = (goods: string, quantity: number) => ({ goods, quantity, amount: costOf(BigInt(quantity), delivered.get(goods) ?? []) });
  return [
    ...[...ordered].map(([goods, open]) => ({ object: 'erp_sales_order_line' as const, ...cost(goods, open) })), ...plain.map(({ line, open }) => ({ object: 'erp_stock_movement_line' as const, ...cost(line.id, open) })),
  ];
};
const priceOf = async (ctx: Ctx, on: OnDay, { ordered, plain }: Open) => {
  const open = [...ordered].filter(([, quantity]) => quantity > 0);
  const lines = await byId(ctx, 'erp_sales_order_line', open.map(([line]) => line), OF_ORDER);
  return atPrice(ctx, on, open.map(([line, quantity]) => ({ line: lastConfirmed(lines.get(line) as Row), open: quantity })), plain.filter((some) => some.open > 0));
};

/** An amount in another currency, in coins of the company's. */
export const converted = (amount: number, currency: string, rate: unknown, company: string) =>
  divided(inCoins(amount, currency) * 10n ** BigInt(decimalsOf(company) + 12), scaled(rate, 12) * 10n ** BigInt(decimalsOf(currency)));

const atPrice = async (ctx: Ctx, on: OnDay, ordered: { line: Row & { holds: number | null }; open: number }[], plain: { line: Row; movement: Movement; open: number }[]) => {
  const items = await byId(ctx, 'erp_item', [...ordered, ...plain].map(({ line }) => line.item), ['code', 'base_unit', 'decimals']);
  const units = await unitsOf(ctx, [...items.keys()]);
  const orders = await byId(ctx, 'erp_sales_order', ordered.map(({ line }) => line.sales_order), ['currency']);
  const customers = await byId(ctx, 'erp_customer', plain.map(({ movement }) => movement.customer), ['currency']);

  const amounts = ordered.flatMap(({ line, open }) => {
    if (line.price == null || line.holds == null) return [];
    const said = inUnitOf(line, open, items.get(line.item)!, units, line.holds);
    const currency = orders.get(line.sales_order)!.currency || on.currency;
    return [{ currency, amount: amountOnBill({ quantity: said.quantity, price: priceInUnit(Number(line.price), line.holds, said.base_units_per_unit), discount: Number(line.discount ?? 0) }, currency) }];
  });
  // Rule 28 for goods without an order, with the date of their movement: one search for each customer.
  for (const [customer, some] of grouped(plain, ({ movement }) => movement.customer!)) {
    const currency = customers.get(customer)?.currency || on.currency;
    const said = some.map(({ line, movement, open }) => ({ on: dayText(movement.movement_date), item: line.item as string, base_unit: items.get(line.item)!.base_unit!, ...inUnitOf(line, open, items.get(line.item)!, units, line.base_units_per_unit) }));
    const prices = await findPrices(ctx, 'erp_sales_order', { customer, currency, order_date: on.day }, said);
    amounts.push(...said.map(({ quantity }, i) => ({ currency, amount: amountOnBill({ quantity, price: prices[i] }, currency) })));
  }

  const rates = new Map<string, unknown>([[on.currency, 1]]);
  for (const currency of new Set(amounts.flatMap(({ currency, amount }) => (amount ? [currency] : [])))) {
    if (rates.has(currency)) continue;
    const rate = await rateOn(ctx, currency, on.day, on.organization);
    if (rate == null) throw { code: 'EXCHANGE_RATE_MISSING', params: { currency, date: on.day } };
    rates.set(currency, rate);
  }
  return sum(amounts.map(({ currency, amount }) => (amount ? converted(amount, currency, rates.get(currency), on.currency) : 0n)));
};
