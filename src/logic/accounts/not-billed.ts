import { divided, inCoins, scaled, sum } from '../amounts.js';
import type { Ctx, Row } from '../context.js';
import { keptWithoutCost } from '../costs/average.js';
import { billedLines, layBills } from '../costs/billed.js';
import { grouped, rowsBy } from '../costs/reading.js';
import { keeps } from '../costs/receipt-costs.js';
import { cameWith, receivedFor } from '../costs/value-rows.js';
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
 * What moved and is on no bill, and what is billed and did not come, at the end of a day: rules 74 and 89 of docs/stages/03/design.md, for the month in figures.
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
  if (!currency) throw { code: 'COMPANY_WITHOUT_CURRENCY' };
  return { day, today: dayOf(ctx, Date.now()), currency, organization };
};
const ofCompany = ({ organization }: OnDay) => (organization ? { organization_id: organization } : {});
type Lines = { orderLines: string[]; movementLines: string[] };

/** The goods lines that were billed after the day, or whose goods moved after it. */
const changedSince = async (ctx: Ctx, side: 'sales' | 'purchase', on: OnDay): Promise<Lines> => {
  const [orderLines, movementLines] = [new Set<string>(), new Set<string>()];
  if (on.day < on.today) {
    const [own, since] = [ofCompany(on), { $gt: on.day }];
    const { bill, goods, date } = SINCE[side];
    // Of the lines only the goods that they name are kept: after a long time without a closing there are many.
    const keep = async (document: string, dated: string, fields: string[]) => {
      for await (const some of pagesOf(ctx, document as 'erp_sales_bill', { ...own, status: { $ne: 'draft' }, [dated]: since } as never, []))
        for (const { order_line, movement_line } of await rowsNaming(ctx, `${document}_line`, document.slice('erp_'.length), idsOf(some), fields)) {
          if (order_line) orderLines.add(order_line);
          if (movement_line) movementLines.add(movement_line);
        }
    };
    await keep(bill, 'bill_date', ['order_line', 'movement_line']);
    await keep(goods, date, ['order_line']);
    const undone = await allOf(ctx, 'erp_stock_movement', { ...own, status: 'reversal', reason: side === 'sales' ? 'sale' : 'purchase', movement_date: since }, ['reverses']);
    for (const { id } of await rowsBy(ctx, 'erp_stock_movement_line', 'stock_movement', undone.map(({ reverses }) => reverses!), [])) movementLines.add(id);
  }
  return { orderLines: [...orderLines], movementLines: [...movementLines] };
};
const SINCE = {
  sales: { bill: 'erp_sales_bill', goods: 'erp_delivery', date: 'delivery_date' },
  purchase: { bill: 'erp_purchase_bill', goods: 'erp_purchase_receipt', date: 'receipt_date' },
} as const;
const together = (...some: Lines[]): Lines => ({
  orderLines: [...new Set(some.flatMap(({ orderLines }) => orderLines))].sort(), movementLines: [...new Set(some.flatMap(({ movementLines }) => movementLines))].sort(),
});
const idsOf = (rows: { id: string }[]) => rows.map(({ id }) => id);

// ---- Delivered, not billed ----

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
  const now = {
    orderLines: idsOf(await allOf(ctx, 'erp_sales_order_line', { ...own, to_bill_quantity: { $gt: 0 } }, [])),
    movementLines: idsOf(await allOf(ctx, 'erp_stock_movement_line', { ...own, to_bill_quantity: { $gt: 0 }, customer: { $ne: null } }, [])),
  };
  const { orderLines, movementLines } = together(now, await changedSince(ctx, 'sales', on));
  const total = { at_cost: 0n, at_price: 0n };
  // Lines of orders a part at a time, because after a long time without a closing they do not fit in memory at once. Those of movements together: their prices are searched for by customer and day.
  for (const some of [{ orderLines: [], movementLines }, ...inChunks(orderLines, 2000).map((part) => ({ orderLines: part, movementLines: [] }))]) {
    const part = await deliveredOn(ctx, on, some);
    total.at_cost += part.at_cost;
    total.at_price += part.at_price;
  }
  return total;
};
const deliveredOn = async (ctx: Ctx, on: OnDay, lines: Lines) => {
  const days = await goodsByDay(ctx, 'sales', lines);
  const open = lines.orderLines.filter((line) => openOn(days, { order_line: line }, on.day).open > 0);
  const ordered = [...(await byId(ctx, 'erp_sales_order_line', open)).values()].map((line) => ({ line: lastConfirmed(line as Row), ...openOn(days, { order_line: line.id }, on.day) }));
  const movements = await byId(ctx, 'erp_stock_movement', [...(await byId(ctx, 'erp_stock_movement_line', lines.movementLines, ['stock_movement'])).values()].map((line) => line.stock_movement), ['customer', 'reason', 'movement_date']);
  // What nobody is named for is never billed.
  const plain = [...(await byId(ctx, 'erp_stock_movement_line', lines.movementLines)).values()]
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
  const items = await byId(ctx, 'erp_item', [...ordered, ...plain].map(({ line }) => line.item));
  const units = await unitsOf(ctx, [...items.keys()]);
  const orders = await byId(ctx, 'erp_sales_order', ordered.map(({ line }) => line.sales_order), ['currency']);
  const customers = await byId(ctx, 'erp_customer', plain.map(({ movement }) => movement.customer), ['currency']);

  const amounts = ordered.flatMap(({ line, open }) => {
    if (line.price == null || line.holds == null) return [];
    const said = inUnitOf(line, open, items.get(line.item)!, units, line.holds);
    const currency = orders.get(line.sales_order)!.currency || on.currency;
    return [{ currency, amount: amountOnBill({ quantity: said.quantity, price: priceInUnit(Number(line.price), line.holds, said.base_units_per_unit), discount: Number(line.discount ?? 0) }, currency) }];
  });
  // Rule 28 for goods without an order, with the date of their movement: one search for each customer and day.
  for (const some of grouped(plain, ({ movement }) => `${movement.customer} ${dayText(movement.movement_date)}`).values()) {
    const { customer, movement_date } = some[0].movement;
    const currency = customers.get(customer!)?.currency || on.currency;
    const said = some.map(({ line, open }) => ({ item: line.item as string, base_unit: items.get(line.item)!.base_unit!, ...inUnitOf(line, open, items.get(line.item)!, units, line.base_units_per_unit) }));
    const prices = await findPrices(ctx, 'erp_sales_order', { customer, currency, order_date: dayText(movement_date) }, said);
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

// ---- Received, not billed, and billed, not here ----

/** What came in from suppliers and is on no bill, in coins. */
export const receivedNotBilled = async (ctx: Ctx, on: OnDay) => {
  const [expected] = await ctx.api.object('erp_value_ledger').aggregate({ where: { ...ofCompany(on), value_date: { $lte: on.day }, kind: 'price', expected: true }, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }] });
  return inCoins(expected?.total ?? 0, on.currency) + (await boughtAtAverage(ctx, on)).to_be_billed;
};
/** What receipts for orders and with the reason purchase keep without a cost of their own, at the average that it came in at: what a supplier will bill, and what names nobody who could. In coins. */
export const boughtAtAverage = async (ctx: Ctx, on: OnDay) => {
  const own = ofCompany(on);
  const through = { value_date: { $lte: on.day } };
  // Goods without a cost of their own came in at the average. Those that went back, or whose receipt was reversed, did so too: they are not kept.
  const averaged = await ctx.api.object('erp_value_ledger').aggregate({
    where: { ...own, ...through, kind: 'average', stock_ledger: { reason: 'purchase', reverses: null, quantity: { $gt: 0 } } }, groupBy: ['stock_ledger'], aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }],
  });
  const at = new Map(averaged.flatMap(({ stock_ledger, total }) => (inCoins(total ?? 0, on.currency) ? [[stock_ledger as string, inCoins(total, on.currency)] as const] : [])));
  const rows = await byId(ctx, 'erp_stock_ledger', [...at.keys()], ['item', 'ledger_date', 'quantity', 'source_object', 'source_line']);
  const linesOf = (object: string) => [...rows.values()].filter((row) => row.source_object === object).map((row) => row.source_line);
  const came = new Map([
    ...(await cameWith(ctx, 'erp_purchase_receipt_line', linesOf('erp_purchase_receipt'), on.currency)), ...(await cameWith(ctx, 'erp_stock_movement_line', linesOf('erp_stock_movement'), on.currency)),
  ].map(([, some]) => [some.ledger, some]));
  const fromNobody = await withoutSupplier(ctx, linesOf('erp_stock_movement'));
  const kept = { to_be_billed: 0n, from_nobody: 0n };
  const count = (ledger: string, amount: bigint) => {
    kept[fromNobody.has(rows.get(ledger)!.source_line) ? 'from_nobody' : 'to_be_billed'] += amount;
  };
  const partly = new Map<string, { item: string; from: string; ledgers: string[] }>();
  for (const [ledger, row] of rows) {
    const some = came.get(ledger);
    if (!some) continue;
    const left = keeps(some, on.day);
    if (left === 0n) continue;
    if (left === some.quantity) {
      count(ledger, at.get(ledger)!);
      continue;
    }
    // What it keeps and what went back came in at averages of their own (rule 78), and the ledger has both as one.
    const day = dayText(row.ledger_date);
    const of = partly.get(row.item);
    if (!of) partly.set(row.item, { item: row.item, from: day, ledgers: [ledger] });
    else Object.assign(of, { from: day < of.from ? day : of.from, ledgers: [...of.ledgers, ledger] });
  }
  for (const { item, from, ledgers } of partly.values()) {
    const amounts = await keptWithoutCost(ctx, item, from, on.day, on.currency);
    for (const ledger of ledgers) count(ledger, amounts.get(ledger) ?? 0n);
  }
  return kept;
};
/** Those of these lines that name no supplier: nobody will ever bill them. */
export const withoutSupplier = async (ctx: Ctx, movementLines: string[]) => {
  const lines = await byId(ctx, 'erp_stock_movement_line', movementLines, ['stock_movement']);
  const movements = await byId(ctx, 'erp_stock_movement', [...lines.values()].map((line) => line.stock_movement), ['supplier']);
  return new Set([...lines.values()].filter((line) => !movements.get(line.stock_movement)!.supplier).map(({ id }) => id));
};

/** What suppliers billed and did not come, or went back and is not credited, in coins (rule 74). Services are no goods. */
export const billedNotHere = async (ctx: Ctx, on: OnDay) => {
  const own = ofCompany(on);
  // More of the line is billed than came, or something went back: a condition compares two fields, and does not subtract one from another.
  const [ahead, wentBack] = [{ billed_quantity: { $gt: { $field: 'delivered_quantity' } } }, { billed_quantity: { $gt: 0 }, returned_quantity: { $gt: 0 } }];
  const now = {
    orderLines: idsOf([...(await allOf(ctx, 'erp_purchase_order_line', { ...own, ...ahead } as never, [])), ...(await allOf(ctx, 'erp_purchase_order_line', { ...own, ...wentBack }, []))]),
    movementLines: idsOf([
      ...(await allOf(ctx, 'erp_stock_movement_line', { ...own, billed_quantity: { $gt: { $field: 'base_quantity' } }, stock_movement: { reason: 'purchase' } } as never, [])),
      ...(await allOf(ctx, 'erp_stock_movement_line', { ...own, billed_quantity: { $gt: 0 }, stock_movement: { reason: 'purchase', status: 'reversed' } }, [])),
    ]),
  };
  const lines = together(now, await changedSince(ctx, 'purchase', on));
  let total = 0n;
  // A part at a time, like what was delivered.
  for (const some of [{ orderLines: [], movementLines: lines.movementLines }, ...inChunks(lines.orderLines, 2000).map((part) => ({ orderLines: part, movementLines: [] }))]) total += await awayOn(ctx, on, await withoutServices(ctx, some));
  return total;
};
const awayOn = async (ctx: Ctx, on: OnDay, goods: Lines) => {
  const away = (bills: Awaited<ReturnType<typeof billedLines>>, line: string, kept: bigint[]) => layBills(bills.get(line) ?? [], kept, on.day).away.amount;
  const received = grouped((await receivedFor(ctx, goods.orderLines, on.currency)).receipts, (some) => some.goods);
  const ofOrders = await billedLines(ctx, 'order_line', goods.orderLines, on.currency);
  const came = await cameWith(ctx, 'erp_stock_movement_line', goods.movementLines, on.currency);
  const ofMovements = await billedLines(ctx, 'movement_line', goods.movementLines, on.currency);
  return sum([
    ...goods.orderLines.map((line) => away(ofOrders, line, (received.get(line) ?? []).map((some) => keeps(some, on.day)))),
    ...goods.movementLines.map((line) => away(ofMovements, line, came.has(line) ? [keeps(came.get(line)!, on.day)] : [])),
  ]);
};
const withoutServices = async (ctx: Ctx, { orderLines, movementLines }: Lines): Promise<Lines> => {
  const [ordered, moved] = [await byId(ctx, 'erp_purchase_order_line', orderLines, ['item']), await byId(ctx, 'erp_stock_movement_line', movementLines, ['item'])];
  const items = await byId(ctx, 'erp_item', [...ordered.values(), ...moved.values()].map(({ item }) => item), ['kind']);
  const isGoods = ({ item }: { item?: string | null }) => items.get(item!)?.kind !== 'service';
  return { orderLines: idsOf([...ordered.values()].filter(isGoods)), movementLines: idsOf([...moved.values()].filter(isGoods)) };
};
