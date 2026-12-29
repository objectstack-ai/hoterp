import { divided, inCoins, scaled, sum } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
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
 * What customers were delivered and is on no bill, at the end of a day: rule 89 of docs/stages/03/design.md, for the month in figures. What came from suppliers and is not billed, and the other way round, is in
 * ../costs/on-a-day.ts.
 *
 * A line of an order knows only how much of it is to bill now. So the lines to look at are those with something to bill now, and those that something happened to after the day. ⛔ Never all lines there are: that grows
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

/** What is delivered on a goods line and on no bill, in whole hundred-thousandths, by the key of `goodsKey`. */
const openOn = (days: Map<string, GoodsDay[]>, line: { order_line?: string; movement_line?: string }, day: string) => {
  const [{ moved, billed }] = daysFrom(days.get(goodsKey(line)!), day);
  return { moved, open: moved - billed };
};

/**
 * What was delivered and is on no bill, at cost and at price, in coins of the company's currency. At price without tax: each line as *Bill* would write it, at the price last confirmed, converted by itself at the rate in
 * force on the day.
 */
export const deliveredNotBilled = async (ctx: Ctx, on: OnDay) => {
  const own = ofCompany(on);
  const changed = await changedSince(ctx, on);
  const total = { at_cost: 0n, at_price: 0n };
  const add = async (lines: Partial<Lines>) => {
    const part = await deliveredOn(ctx, on, { orderLines: [], movementLines: [], ...lines });
    total.at_cost += part.at_cost;
    total.at_price += part.at_price;
  };
  // ⛔ A part at a time: whoever bills once a month has very many.
  const seen = new Set([...changed.orderLines, ...changed.movementLines]);
  // Those of a page as one text: as many in a Set take more than the memory of a function.
  const pages: string[] = [];
  const notSeen = (some: { id: string }[]) => {
    const ids = idsOf(some).filter((id) => !seen.has(id));
    pages.push(` ${ids.join(' ')} `);
    return ids;
  };
  for (const orderLines of inChunks(changed.orderLines, 2000)) await add({ orderLines });
  for (const movementLines of inChunks(changed.movementLines, 2000)) await add({ movementLines });
  for await (const some of pagesOf(ctx, 'erp_sales_order_line', { ...own, to_bill_quantity: { $gt: 0 } }, [])) await add({ orderLines: notSeen(some) });
  for await (const some of pagesOf(ctx, 'erp_stock_movement_line', { ...own, to_bill_quantity: { $gt: 0 }, customer: { $ne: null } }, [])) await add({ movementLines: notSeen(some) });
  // What was billed with a later day while this read is not to bill any more, and was not changed yet when it began. Whoever closes would not notice: only what is dated through the day counts there.
  const late = await changedSince(ctx, on);
  const missed = (ids: string[]) => ids.filter((id) => !seen.has(id) && !pages.some((page) => page.includes(` ${id} `)));
  await add({ orderLines: missed(late.orderLines), movementLines: missed(late.movementLines) });
  return total;
};
/** What `lastConfirmed` and `inUnitOf` ask of a line of an order. */
const OF_ORDER = [
  'sales_order', 'line_number', 'item', 'quantity', 'unit', 'base_unit', 'base_units_per_unit', 'unit_changed', 'price', 'discount', 'tax_rate',
  'confirmed', 'confirmed_quantity', 'confirmed_unit', 'confirmed_price', 'confirmed_discount', 'confirmed_tax_rate',
] as const;
const deliveredOn = async (ctx: Ctx, on: OnDay, lines: Lines) => {
  const days = await goodsByDay(ctx, 'sales', lines);
  const open = lines.orderLines.filter((line) => openOn(days, { order_line: line }, on.day).open > 0);
  const ordered = [...(await byId(ctx, 'erp_sales_order_line', open, OF_ORDER)).values()].map((line) => ({ line: lastConfirmed(line as Row), ...openOn(days, { order_line: line.id }, on.day) }));
  const moved = [...(await byId(ctx, 'erp_stock_movement_line', lines.movementLines, ['stock_movement', 'line_number', 'item', 'quantity', 'unit', 'base_units_per_unit'])).values()];
  const movements = await byId(ctx, 'erp_stock_movement', moved.map((line) => line.stock_movement), ['customer', 'reason', 'movement_date']);
  // What nobody is named for is never billed.
  const plain = moved
    .map((line) => ({ line: line as Row, movement: movements.get(line.stock_movement)!, ...openOn(days, { movement_line: line.id }, on.day) }))
    .filter(({ open, movement }) => open > 0 && movement.customer && movement.reason === 'sale');
  return {
    at_cost: await atCost(ctx, on, new Map(ordered.map(({ line, moved, open }) => [line.id, { moved, open }])), new Map(plain.map(({ line, moved, open }) => [line.id, { moved, open }]))),
    at_price: await atPrice(ctx, on, ordered, plain),
  };
};

type Open = Map<string, { moved: number; open: number }>;
/** The part of what the goods left at, less what came back, that is not billed: by goods line, each rounded by itself. */
const atCost = async (ctx: Ctx, on: OnDay, ordered: Open, plain: Open) => {
  const deliveries = await rowsBy(ctx, 'erp_delivery_line', 'order_line', ordered.keys(), ['order_line']);
  const goodsOf = new Map([...deliveries.map((line) => [line.id, line.order_line!] as const), ...[...plain.keys()].map((line) => [line, line] as const)]);
  const rows = (await rowsBy(ctx, 'erp_stock_ledger', 'source_line', goodsOf.keys(), ['source_line', 'reverses', 'ledger_date', 'reason'], { ledger_date: { $lte: on.day } })).filter(({ source_line }) => goodsOf.has(source_line));
  // Deliveries and returns that were reversed by then are left out, with their reversals.
  const reversals = await rowsBy(ctx, 'erp_stock_ledger', 'reverses', idsOf(rows.filter(({ reverses }) => !reverses)), ['reverses'], { ledger_date: { $lte: on.day } });
  const gone = new Set(reversals.map(({ reverses }) => reverses));
  const standing = new Map(rows.filter(({ id, reverses }) => !reverses && !gone.has(id)).map((row) => [row.id, goodsOf.get(row.source_line)!]));
  const worth = new Map<string, bigint>();
  for (const { stock_ledger, amount } of await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', standing.keys(), ['stock_ledger', 'amount'], { value_date: { $lte: on.day } })) {
    const goods = standing.get(stock_ledger)!;
    worth.set(goods, (worth.get(goods) ?? 0n) - inCoins(amount, on.currency));
  }
  return sum([...ordered, ...plain].map(([goods, { moved, open }]) => divided(BigInt(open) * (worth.get(goods) ?? 0n), BigInt(moved))));
};

/** An amount in another currency, in coins of the company's. */
export const converted = (amount: number, currency: string, rate: unknown, company: string) =>
  divided(inCoins(amount, currency) * 10n ** BigInt(decimalsOf(company) + 12), scaled(rate, 12) * 10n ** BigInt(decimalsOf(currency)));

const atPrice = async (ctx: Ctx, on: OnDay, ordered: { line: Row & { holds: number | null }; open: number }[], plain: { line: Row; movement: { customer?: string | null; movement_date?: unknown }; open: number }[]) => {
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
