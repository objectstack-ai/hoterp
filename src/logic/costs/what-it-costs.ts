import type { ActionContext } from '@objectstack/spec/ui';
import { counted, fromCoins, fromCounted, inCoins, shared, sum } from '../amounts.js';
import { mustSeeCosts, type Ctx } from '../context.js';
import { dayText } from '../days.js';
import { companyCurrency } from '../exchange-rates.js';
import { NOT_MOVED_WITHIN } from '../only-moved.js';
import { inPages } from '../pages.js';
import { refuseUnseen } from '../pressed.js';
import { ordersBehind } from './order-making.js';
import { grouped, inWords, rowsBy } from './reading.js';

/**
 * The button *What It Costs* of an item cost: *Screens* of docs/stages/03/design.md. What the item is worth in each warehouse, what came in last at which cost, and whether the costing job runs.
 *
 * It is for who holds `erp_see_costs`, as the amounts of the record are.
 */
const HOUR = 3_600_000;
const SHOWN = 50;

/** When the costing job last finished, also with a failure: one item that cannot be valued keeps no other from it. Null when it never did. */
const lastRun = async (ctx: Ctx) => {
  const [last] = await ctx.api.object('sys_job_run').find({
    where: { job_name: 'erp_work_out_costs', completed_at: { $ne: null } }, orderBy: [{ field: 'completed_at', order: 'desc' }], fields: ['id', 'completed_at'], limit: 1,
  });
  return last ? new Date(last.completed_at as string).toISOString() : null;
};
/** *Scheduled work is off* when no run finished for an hour: since when, or a dash when none ever did. Nothing while it runs. */
export const scheduledWorkOff = async (ctx: Ctx) => {
  const last = await lastRun(ctx);
  if (last && Date.now() - Date.parse(last) <= HOUR) return {};
  return last ? { off_since: last } : { never_ran: '–' };
};

export const whatItCosts = async (_input: unknown, ctx: ActionContext<'erp_item_cost', unknown>) => {
  refuseUnseen(ctx);
  mustSeeCosts(ctx);
  const cost = await ctx.api.object('erp_item_cost').findOne({ where: { id: ctx.recordId! } });
  if (!cost) throw { code: 'DOCUMENT_NOT_FOUND' };
  const { item, organization_id } = cost;
  const currency = await companyCurrency(ctx, organization_id);
  const inWarehouses = new Map<string, bigint>();
  await inPages(ctx, 'erp_stock_balance', { item, on_hand: { $gt: 0 } }, ['warehouse', 'on_hand'], async (rows) => {
    for (const { warehouse, on_hand } of rows) inWarehouses.set(warehouse, (inWarehouses.get(warehouse) ?? 0n) + counted(on_hand));
  });
  const warehouses = (await rowsBy(ctx, 'erp_warehouse', 'id', inWarehouses.keys(), ['code'])).sort((a, b) => (a.code < b.code ? -1 : 1));
  const shares = shared(inCoins(cost.value ?? 0, currency), warehouses.map(({ id }) => inWarehouses.get(id)!));
  return {
    ...(await scheduledWorkOff(ctx)),
    warehouses: warehouses.map(({ id, code }, i) => ({ warehouse: code, quantity: fromCounted(inWarehouses.get(id)!), value: inWords(shares[i], currency) })),
    came_in: await cameInLast(ctx, item, currency),
  };
};

/** The newest receipts that were not reversed, with all value rows of each added up. What came by a transfer was here before. */
const cameInLast = async (ctx: Ctx, item: string, currency: string | null) => {
  const received = await ctx.api.object('erp_stock_ledger').find({
    where: { item, quantity: { $gt: 0 }, reverses: null, ...NOT_MOVED_WITHIN }, orderBy: [{ field: 'ledger_date', order: 'desc' }, { field: 'posted_at', order: 'desc' }],
    fields: ['id', 'ledger_date', 'quantity', 'source_object', 'source_record', 'source_document_number', 'source_line_number'], limit: SHOWN,
  });
  const ids = received.map(({ id }) => id);
  const reversed = new Set((await rowsBy(ctx, 'erp_stock_ledger', 'reverses', ids, ['reverses'])).map(({ reverses }) => reverses));
  const values = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', ids, ['stock_ledger', 'amount', 'expected']), (row) => row.stock_ledger);
  const unknown = new Set((await rowsBy(ctx, 'erp_goods_without_cost', 'stock_ledger', ids, ['stock_ledger'])).map(({ stock_ledger }) => stock_ledger));
  // Its first rows stay marked when a work order is finished, which only adds to them (rule 130 of stage 4).
  const orders = await ordersBehind(ctx, received);
  const finished = new Set((await rowsBy(ctx, 'erp_work_order', 'id', orders.values(), ['finished_on'], { finished_on: { $ne: null } })).map(({ id }) => id));
  return received.filter(({ id }) => !reversed.has(id)).map(({ id, ledger_date, quantity, source_record, source_document_number, source_line_number }) => {
    const rows = values.get(id) ?? [];
    const amount = sum(rows.map((row) => inCoins(row.amount, currency)));
    const known = rows.length > 0 && !unknown.has(id);
    return {
      date: dayText(ledger_date), document: source_document_number, line: source_line_number, quantity: Number(quantity),
      ...(known && { cost: inWords(amount, currency), each: Math.round((fromCoins(amount, currency) / Number(quantity)) * 1e5) / 1e5 }),
      ...(!finished.has(orders.get(source_record) ?? '') && sum(rows.filter(({ expected }) => expected).map((row) => inCoins(row.amount, currency))) !== 0n && { expected: '✓' }),
    };
  });
};
