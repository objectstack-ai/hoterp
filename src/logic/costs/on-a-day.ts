import type { ActionContext } from '@objectstack/spec/ui';
import { counted, fromCounted, inCoins, sum } from '../amounts.js';
import { callerMay, mustSeeCosts, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency, type Organization } from '../exchange-rates.js';
import { inPages } from '../pages.js';
import { outsideLinesOf, receivedOutside } from './outside-costs.js';
import { billedLines, layBills, type BilledGoods } from './billed.js';
import { grouped, inParts, inWords, rowsBy, sortedBy } from './reading.js';
import { keeps, type CameIn } from './receipt-costs.js';
import { cameWith, inForce, receivedFor, todayOf } from './value-rows.js';
import { withoutCostOn } from './without-cost.js';

/**
 * What a day looked like at its end: *received, not billed* and *billed, not here*, as rule 89 of docs/stages/03/design.md works them out from the documents dated through that day. Amounts are in coins of the
 * company's currency, and quantities in hundred-thousandths of the base unit.
 */
/** Goods that are here and that no supplier has billed. */
export interface NotBilled {
  /** The row of the stock ledger with which the goods came in. */
  ledger: string;
  quantity: bigint;
  amount: bigint;
  /** Whether nobody knows a cost of its own of them: then it is the average at which they came in. */
  no_cost: boolean;
}
const OF_ORGANIZATION = (organization: Organization) => (organization ? { organization_id: organization } : {});
const EXPECTED = { kind: 'price', expected: true } as const;
type Sum = { stock_ledger: string; item: string; quantity: unknown; amount: unknown };

/** By row of the stock ledger, all that these value rows dated through the day add up to. Those that come to nothing are left out: what a company has sold so far is far too much to be read. */
const sumsOf = async (ctx: Ctx, day: string, where: object, having: object = { $or: [{ quantity: { $ne: 0 } }, { amount: { $ne: 0 } }] }) =>
  (await ctx.api.object('erp_value_ledger').aggregate({
    where: { value_date: { $lte: day }, ...where }, groupBy: ['stock_ledger', 'item', 'unit'],
    aggregations: [{ function: 'sum', field: 'quantity', alias: 'quantity' }, { function: 'sum', field: 'amount', alias: 'amount' }], having,
  })) as unknown as Sum[];

export const receivedNotBilled = async (ctx: Ctx, day: string, organization: Organization): Promise<NotBilled[]> => {
  const force = await inForce(ctx, organization);
  if (!force) return [];
  const expected = (await sumsOf(ctx, day, { ...EXPECTED, ...OF_ORGANIZATION(organization) })).map(({ stock_ledger, quantity, amount }) => ({
    ledger: stock_ledger, quantity: counted(quantity), amount: inCoins(amount, force.currency), no_cost: false,
  }));
  const without = (await boughtWithoutCost(ctx, day, organization)).filter(({ to_bill }) => to_bill);
  return [...expected.filter(({ quantity, amount }) => quantity !== 0n || amount !== 0n), ...without.map(({ ledger, quantity, amount }) => ({ ledger, quantity, amount, no_cost: true }))];
};
/** The same in all, for the month in figures. The database adds up what is expected: whoever is billed once a month has very many receipts. */
export const receivedNotBilledInAll = async (ctx: Ctx, day: string, organization: Organization): Promise<bigint> => {
  const force = await inForce(ctx, organization);
  if (!force) return 0n;
  const [expected] = await ctx.api.object('erp_value_ledger').aggregate({
    where: { value_date: { $lte: day }, ...EXPECTED, ...OF_ORGANIZATION(organization) }, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }],
  });
  const without = (await boughtWithoutCost(ctx, day, organization)).filter(({ to_bill }) => to_bill);
  return inCoins(expected?.total ?? 0, force.currency) + sum(without.map(({ amount }) => amount));
};

/** *Outside work received, not billed*: rule 293 of docs/stages/05/design.md. */
export const outsideWorkNotBilled = async (ctx: Ctx, day: string, organization: Organization): Promise<bigint> => {
  const force = await inForce(ctx, organization);
  if (!force) return 0n;
  const [expected] = await ctx.api.object('erp_outside_cost').aggregate({
    where: { value_date: { $lte: day }, expected: true, ...OF_ORGANIZATION(organization) }, aggregations: [{ function: 'sum', field: 'amount', alias: 'total' }],
  });
  return inCoins(expected?.total ?? 0, force.currency);
};

/** What receipts for orders and with the reason purchase keep of which nobody knows a cost, and the average at which it came in. */
export interface WithoutCost extends Pick<NotBilled, 'ledger' | 'quantity' | 'amount'> {
  /** Not for what a movement brought in that names no supplier: nobody will ever bill it. */
  to_bill: boolean;
}
export const boughtWithoutCost = async (ctx: Ctx, day: string, organization: Organization): Promise<WithoutCost[]> => {
  const force = await inForce(ctx, organization);
  if (!force) return [];
  // The average of what went back, or was reversed, is among them too.
  const averaged = new Map((await sumsOf(ctx, day, { kind: 'average', stock_ledger: { reason: 'purchase', reverses: null, quantity: { $gt: 0 } }, ...OF_ORGANIZATION(organization) }, { quantity: { $gt: 0 } })).map((some) => [some.stock_ledger, some]));
  if (!averaged.size) return [];
  const rows = await rowsBy(ctx, 'erp_stock_ledger', 'id', averaged.keys(), ['item', 'ledger_date', 'source_object', 'source_record', 'source_line']);
  const came = new Map<string, CameIn>();
  for (const [object, goods] of [['erp_purchase_receipt', 'erp_purchase_receipt_line'], ['erp_stock_movement', 'erp_stock_movement_line']] as const) {
    const lines = rows.filter((row) => row.source_object === object).map(({ source_line }) => source_line);
    for (const some of (await cameWith(ctx, goods, lines, force.currency)).values()) came.set(some.ledger, some);
  }
  const plain = rows.filter((row) => row.source_object === 'erp_stock_movement').map(({ source_record }) => source_record);
  const fromNobody = new Set((await rowsBy(ctx, 'erp_stock_movement', 'id', plain, ['supplier'])).filter(({ supplier }) => !supplier).map(({ id }) => id));
  const priced = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', came.keys(), ['stock_ledger', 'quantity'], { kind: 'price', value_date: { $lte: day } }), (row) => row.stock_ledger);

  const found: WithoutCost[] = [];
  const again: typeof rows = [];
  const add = (row: (typeof rows)[number], { quantity, amount }: Pick<WithoutCost, 'quantity' | 'amount'>) => found.push({ ledger: row.id, quantity, amount, to_bill: !fromNobody.has(row.source_record) });
  for (const row of rows) {
    const some = came.get(row.id);
    if (!some) continue;
    const kept = keeps(some, day);
    const open = kept - sum((priced.get(row.id) ?? []).map(({ quantity }) => counted(quantity)));
    if (open <= 0n) continue;
    const there = averaged.get(row.id)!;
    if (kept === some.quantity && counted(there.quantity) === open) add(row, { quantity: open, amount: inCoins(there.amount, force.currency) });
    // What it keeps and what went back came in at averages of their own (rule 78), and the ledger has both as one. Or the job has not been at it since its cost is known.
    else again.push(row);
  }
  for (const [item, some] of grouped(again, (row) => row.item)) {
    const without = await withoutCostOn(ctx, item, some.map(({ ledger_date }) => dayText(ledger_date)).sort()[0], day, force);
    for (const row of some) if (without.has(row.id)) add(row, without.get(row.id)!);
  }
  return found;
};

/** What is billed, but laid on no goods: *billed, not here* of rule 74. */
export interface NotHere {
  /** The line of the purchase order, or of the movement that was reversed. */
  goods: string;
  object: 'erp_purchase_order_line' | 'erp_stock_movement_line';
  quantity: bigint;
  amount: bigint;
}
/**
 * ⛔ Never all lines that were ever billed: that grows from year to year. More can have been away on that day than now only when it came since, or was credited or reversed since. So these lines are looked at, and those of
 * which something is not here now.
 */
export const billedNotHere = (ctx: Ctx, day: string, organization: Organization) => billedAway(ctx, day, organization, false);
/** *Outside work billed, not received*: rule 293 of docs/stages/05/design.md. */
export const outsideWorkNotReceived = (ctx: Ctx, day: string, organization: Organization) => billedAway(ctx, day, organization, true);
const billedAway = async (ctx: Ctx, day: string, organization: Organization, outside: boolean): Promise<NotHere[]> => {
  const force = await inForce(ctx, organization);
  if (!force) return [];
  const own = OF_ORGANIZATION(organization);
  const [orderLines, movementLines] = [new Set<string>(), new Set<string>()];
  const mine = outside ? { work_order_operation: { $ne: null } } : {};
  await inPages(ctx, 'erp_purchase_order_line', { not_here_quantity: { $gt: 0 }, ...mine, ...own }, [], async (rows) => rows.forEach(({ id }) => orderLines.add(id)));
  if (!outside) await inPages(ctx, 'erp_stock_movement_line', { not_here_quantity: { $gt: 0 }, ...own }, [], async (rows) => rows.forEach(({ id }) => movementLines.add(id)));
  const later = { $gt: day };
  // What came later than its bill. ⛔ Only what was billed by then: nearly everything that came later was billed later too, and that is far too much to be worked out.
  const billedByThen = { credited_line: null, purchase_bill: { bill_date: { $lte: day }, status: { $in: ['posted' as const, 'reversed' as const] } } };
  await inPages(ctx, 'erp_purchase_receipt_line', { purchase_receipt: { receipt_date: later, status: { $ne: 'draft' } }, order_line: { billed_quantity: { $gt: 0 }, ...mine }, ...own }, ['order_line'], async (rows) => {
    for (const { order_line } of await rowsBy(ctx, 'erp_purchase_bill_line', 'order_line', rows.map((row) => row.order_line!), ['order_line'], billedByThen)) orderLines.add(order_line!);
  });
  // The same of goods without an order, found from the bill.
  if (!outside) await inPages(ctx, 'erp_purchase_bill_line', {
    ...billedByThen, movement_line: { stock_movement: { movement_date: later, reason: 'purchase', status: { $in: ['posted', 'reversed'] } } }, ...own,
  }, ['movement_line'], async (rows) => rows.forEach(({ movement_line }) => { if (movement_line) movementLines.add(movement_line); }));
  await inPages(ctx, 'erp_purchase_bill', { bill_date: later, $or: [{ kind: 'credit', status: { $ne: 'draft' } }, { status: 'reversal' }], ...own }, ['reverses'], async (rows) => {
    for (const line of await rowsBy(ctx, 'erp_purchase_bill_line', 'purchase_bill', rows.map(({ id, reverses }) => reverses ?? id), ['order_line', 'movement_line'])) {
      if (line.order_line) orderLines.add(line.order_line);
      if (line.movement_line) movementLines.add(line.movement_line);
    }
  });

  // Good pieces that a decision had scrapped by then, and that were taken back since.
  if (outside) await inPages(ctx, 'erp_hold_decision', { decision: 'scrap', taken_back: true, decided_on: { $lte: day }, ...own }, ['hold'], async (rows) => {
    const reports = (await rowsBy(ctx, 'erp_hold', 'id', rows.map(({ hold }) => hold), ['source_record'])).flatMap(({ source_record }) => source_record ?? []);
    for (const { order_line } of await rowsBy(ctx, 'erp_purchase_receipt_line', 'production_report', reports, ['order_line'])) orderLines.add(order_line!);
  });

  const found: NotHere[] = [];
  const add = (object: NotHere['object'], goods: string, bills: BilledGoods[], kept: bigint[]) => {
    const { away } = layBills(bills, kept, day);
    if (away.quantity !== 0n || away.amount !== 0n) found.push({ object, goods, ...away });
  };
  for (const some of inParts([...orderLines], 500)) {
    if (outside) {
      const lines = await outsideLinesOf(ctx, some);
      const bills = await billedLines(ctx, 'order_line', lines.keys(), force.currency);
      const received = grouped(await receivedOutside(ctx, new Map([...lines].filter(([id]) => bills.has(id)))), (receipt) => receipt.goods);
      for (const [line, billed] of bills) add('erp_purchase_order_line', line, billed, (received.get(line) ?? []).map((receipt) => keeps(receipt, day)));
      continue;
    }
    // Any other service is billed and never comes.
    const lines = await rowsBy(ctx, 'erp_purchase_order_line', 'id', some, ['item']);
    const services = new Set((await rowsBy(ctx, 'erp_item', 'id', lines.map(({ item }) => item), [], { kind: 'service' })).map(({ id }) => id));
    const goods = lines.filter(({ item }) => !services.has(item)).map(({ id }) => id);
    const bills = await billedLines(ctx, 'order_line', goods, force.currency);
    const received = grouped((await receivedFor(ctx, [...bills.keys()], force.currency)).receipts, (receipt) => receipt.goods);
    for (const [line, billed] of bills) add('erp_purchase_order_line', line, billed, (received.get(line) ?? []).map((receipt) => keeps(receipt, day)));
  }
  for (const some of inParts([...movementLines], 500)) {
    const bills = await billedLines(ctx, 'movement_line', some, force.currency);
    const came = await cameWith(ctx, 'erp_stock_movement_line', [...bills.keys()], force.currency);
    for (const [line, billed] of bills) add('erp_stock_movement_line', line, billed, came.has(line) ? [keeps(came.get(line)!, day)] : []);
  }
  return found;
};

export const SHOWN = 200;
interface Asked { day?: string; supplier?: string }
/** A line of either list, with the names that people know. */
interface Shown { date: string; document: string; line: number; item: string; supplier: string | null | undefined; quantity: bigint; amount: bigint; no_cost?: boolean }

/** Who may ask what a day looked like, and of which day: these windows and *Delivered, Not Billed on a Day*. */
export const asked = (on: string | undefined, ctx: Pick<ActionContext<undefined>, 'user' | 'session'> & Ctx): { day: string; organization: Organization } => {
  if (!ctx.user || !callerMay(ctx, 'erp_enter_money')) throw { code: 'NOT_ALLOWED' };
  mustSeeCosts(ctx);
  const [day, today] = [dayText(on), todayOf(ctx)];
  if (day > today) throw { code: 'DATE_IN_FUTURE', params: { date: day, today } };
  return { day, organization: ctx.user.organizationId ?? ctx.session?.organizationId };
};
/** What these two menu entries do: how the answer is shown: with a supplier all lines of that one, and otherwise the oldest of all. */
const onADay = async (input: Asked, ctx: ActionContext<'erp_value_ledger', Asked>, find: (day: string, organization: Organization) => Promise<Shown[]>) => {
  const { day, organization } = asked(input.day, ctx);
  const currency = await companyCurrency(ctx, organization);
  const every = await find(day, organization);
  const all = input.supplier ? every.filter(({ supplier }) => supplier === input.supplier) : every;
  const shown = input.supplier ? all.length : SHOWN;
  const items = await codesOf(ctx, 'erp_item', all.map(({ item }) => item));
  const suppliers = await codesOf(ctx, 'erp_supplier', all.flatMap(({ supplier }) => (supplier ? [supplier] : [])));
  const lines = sortedBy(all.map((some) => ({ ...some, item: items.get(some.item)!, supplier: suppliers.get(some.supplier ?? '') ?? '' })), ({ date }) => date, ({ document }) => document, ({ line }) => line);
  const totalOf = (some: { amount: bigint }[]) => inWords(sum(some.map(({ amount }) => amount)), currency);
  return {
    day,
    total: `${totalOf(lines)} ${currency ?? ''}`.trim(),
    suppliers: sortedBy([...grouped(lines, ({ supplier }) => supplier)], ([supplier]) => supplier).map(([supplier, own]) => ({ supplier, amount: totalOf(own), lines: own.length })),
    goods: lines.slice(0, shown).map(({ date, document, line, item, supplier, quantity, amount, no_cost }) => ({ date, document, item, amount: inWords(amount, currency), quantity: fromCounted(quantity), supplier, line, ...(no_cost && { no_cost: '✓' }) })),
    ...(lines.length > shown && { not_shown: lines.length - shown }),
  };
};
export const codesOf = async (ctx: Ctx, object: 'erp_item' | 'erp_supplier' | 'erp_customer', ids: string[]) => new Map((await rowsBy(ctx, object, 'id', ids, ['code'])).map(({ id, code }) => [id, code]));

/** The menu entry *Received, Not Billed on a Day*. */
export const receivedNotBilledOn = (input: Asked, ctx: ActionContext<'erp_value_ledger', Asked>) => onADay(input, ctx, async (day, organization) => {
  const goods = await receivedNotBilled(ctx, day, organization);
  const rows = new Map((await rowsBy(ctx, 'erp_stock_ledger', 'id', goods.map(({ ledger }) => ledger), ['item', 'ledger_date', 'source_object', 'source_record', 'source_document_number', 'source_line_number'])).map((row) => [row.id, row]));
  const from = (object: string) => [...rows.values()].filter((row) => row.source_object === object).map(({ source_record }) => source_record);
  const suppliers = new Map([
    ...(await rowsBy(ctx, 'erp_purchase_receipt', 'id', from('erp_purchase_receipt'), ['supplier'])), ...(await rowsBy(ctx, 'erp_stock_movement', 'id', from('erp_stock_movement'), ['supplier'])),
  ].map(({ id, supplier }) => [id, supplier]));
  return goods.map(({ ledger, ...some }) => {
    const row = rows.get(ledger)!;
    return { ...some, date: dayText(row.ledger_date), document: row.source_document_number, line: Number(row.source_line_number), item: row.item, supplier: suppliers.get(row.source_record) };
  });
});
/** The menu entry *Billed, Not Here on a Day*. A line is that of the purchase order, or of the movement. */
export const billedNotHereOn = (input: Asked, ctx: ActionContext<'erp_value_ledger', Asked>) => onADay(input, ctx, async (day, organization) => {
  const away = await billedNotHere(ctx, day, organization);
  const of = (object: NotHere['object']) => away.filter((some) => some.object === object).map(({ goods }) => goods);
  const ordered = await rowsBy(ctx, 'erp_purchase_order_line', 'id', of('erp_purchase_order_line'), ['item', 'line_number', 'purchase_order']);
  const orders = new Map((await rowsBy(ctx, 'erp_purchase_order', 'id', ordered.map((line) => line.purchase_order), ['order_number', 'order_date', 'supplier'])).map((order) => [order.id, order]));
  const moved = await rowsBy(ctx, 'erp_stock_movement_line', 'id', of('erp_stock_movement_line'), ['item', 'line_number', 'stock_movement']);
  const movements = new Map((await rowsBy(ctx, 'erp_stock_movement', 'id', moved.map((line) => line.stock_movement), ['movement_number', 'movement_date', 'supplier'])).map((movement) => [movement.id, movement]));
  const names = new Map([
    ...ordered.map(({ id, item, line_number, purchase_order }) => {
      const { order_number, order_date, supplier } = orders.get(purchase_order)!;
      return [id, { item: item!, line: Number(line_number), document: order_number ?? '', date: dayText(order_date), supplier }] as const;
    }),
    ...moved.map(({ id, item, line_number, stock_movement }) => {
      const { movement_number, movement_date, supplier } = movements.get(stock_movement)!;
      return [id, { item: item!, line: Number(line_number), document: movement_number ?? '', date: dayText(movement_date), supplier }] as const;
    }),
  ]);
  return away.map(({ goods, quantity, amount }) => ({ ...names.get(goods)!, quantity, amount }));
});
