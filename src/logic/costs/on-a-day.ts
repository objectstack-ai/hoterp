import type { AppRecord } from '@objectstack/spec/data';
import type { ActionContext } from '@objectstack/spec/ui';
import { counted, fromCoins, fromCounted, inCoins, sum } from '../amounts.js';
import { callerMay, type Ctx } from '../context.js';
import { decimalsOf } from '../currencies.js';
import { dayText } from '../days.js';
import type { Organization } from '../exchange-rates.js';
import { withoutCostOn } from './average.js';
import { grouped, rowsBy, sortedBy } from './reading.js';
import { keeps } from './receipt-costs.js';
import { cameWith, inForce, todayOf } from './value-rows.js';

/**
 * *Received, not billed* on a day, as rule 89 of docs/stages/03/design.md works it out from the documents dated through that day. Everything is in coins of the company's currency and in hundred-thousandths of
 * the base unit.
 */
export interface NotBilled {
  /** The row of the stock ledger with which the goods came in. */
  ledger: string;
  quantity: bigint;
  amount: bigint;
  /** Whether nobody knows a cost of its own of them: then it is the average at which they came in. */
  no_cost: boolean;
}
const OF_ORGANIZATION = (organization: Organization) => (organization ? { organization_id: organization } : {});
type Sum = { stock_ledger: string; item: string; quantity: unknown; amount: unknown };

/** By row of the stock ledger, all that these value rows dated through the day add up to. Those that come to nothing are left out. */
const sumsOf = async (ctx: Ctx, day: string, where: object) =>
  (await ctx.api.object('erp_value_ledger').aggregate({
    where: { value_date: { $lte: day }, ...where }, groupBy: ['stock_ledger', 'item', 'unit'],
    aggregations: [{ function: 'sum', field: 'quantity', alias: 'quantity' }, { function: 'sum', field: 'amount', alias: 'amount' }], having: { $or: [{ quantity: { $ne: 0 } }, { amount: { $ne: 0 } }] },
  })) as unknown as Sum[];

export const receivedNotBilled = async (ctx: Ctx, day: string, organization: Organization): Promise<NotBilled[]> => {
  const force = await inForce(ctx, organization);
  if (!force) return [];
  const own = OF_ORGANIZATION(organization);
  const expected = (await sumsOf(ctx, day, { kind: 'price', expected: true, ...own })).map(({ stock_ledger, quantity, amount }) => ({
    ledger: stock_ledger, quantity: counted(quantity), amount: inCoins(amount, force.currency), no_cost: false,
  }));
  return [...expected.filter(({ quantity, amount }) => quantity !== 0n || amount !== 0n), ...(await withoutOwnCost(ctx, day, own, force))];
};

/** Receipts for orders and with the reason purchase of which nobody knows a cost. What came at the average and went back, or was reversed, is none of them, and what nobody will bill neither. */
const withoutOwnCost = async (ctx: Ctx, day: string, own: object, force: { currency: string; open: string }): Promise<NotBilled[]> => {
  // The rows of the average name the movement itself.
  const candidates = (await sumsOf(ctx, day, { kind: 'average', source_object: { $in: ['erp_purchase_receipt', 'erp_stock_movement'] }, ...own })).filter(({ quantity }) => counted(quantity) > 0n);
  if (!candidates.length) return [];
  const rows = new Map((await rowsBy(ctx, 'erp_stock_ledger', 'id', candidates.map(({ stock_ledger }) => stock_ledger), ['item', 'ledger_date', 'reason', 'reverses', 'source_object', 'source_record', 'source_line', 'quantity'])).map((row) => [row.id, row]));
  const bought = [...rows.values()].filter((row) => row.reason === 'purchase' && !row.reverses && Number(row.quantity) > 0);
  const billable = await toBeBilled(ctx, bought);
  const came = new Map<string, bigint>();
  for (const [object, goods] of [['erp_purchase_receipt', 'erp_purchase_receipt_line'], ['erp_stock_movement', 'erp_stock_movement_line']] as const) {
    const lines = billable.filter((row) => row.source_object === object).map(({ source_line }) => source_line);
    for (const some of (await cameWith(ctx, goods, lines, force.currency)).values()) came.set(some.ledger, keeps(some, day));
  }
  // What went back had an average too: only what is kept without a cost counts.
  const priced = grouped(await rowsBy(ctx, 'erp_value_ledger', 'stock_ledger', came.keys(), ['stock_ledger', 'quantity'], { kind: 'price', value_date: { $lte: day } }), (row) => row.stock_ledger);
  const open = billable.filter(({ id }) => (came.get(id) ?? 0n) > sum((priced.get(id) ?? []).map(({ quantity }) => counted(quantity))));
  const found: NotBilled[] = [];
  for (const [item, some] of grouped(open, (row) => row.item)) {
    const from = some.map(({ ledger_date }) => dayText(ledger_date)).sort()[0];
    const without = await withoutCostOn(ctx, item, from, day, force);
    for (const { id } of some) {
      const there = without.get(id);
      if (there) found.push({ ledger: id, quantity: there.quantity, amount: there.amount, no_cost: true });
    }
  }
  return found;
};
/** All but what a movement brought in that names no supplier: it is never *to bill*. */
const toBeBilled = async <R extends Pick<AppRecord<'erp_stock_ledger'>, 'source_object' | 'source_record'>>(ctx: Ctx, rows: R[]) => {
  const plain = rows.filter((row) => row.source_object === 'erp_stock_movement');
  const suppliers = new Map((await rowsBy(ctx, 'erp_stock_movement', 'id', plain.map(({ source_record }) => source_record), ['supplier'])).map(({ id, supplier }) => [id, supplier]));
  return rows.filter((row) => row.source_object !== 'erp_stock_movement' || suppliers.get(row.source_record));
};

const SHOWN = 200;
interface Asked { day?: string }
/** The menu entry *Received, Not Billed on a Day*. */
export const receivedNotBilledOn = async (input: Asked, ctx: ActionContext<'erp_value_ledger', Asked>) => {
  if (!ctx.user || !callerMay(ctx, 'erp_enter_money')) throw { code: 'NOT_ALLOWED' };
  const day = dayText(input.day);
  const today = todayOf(ctx);
  if (day > today) throw { code: 'DATE_IN_FUTURE', params: { date: day, today } };
  const organization = ctx.user.organizationId ?? ctx.session?.organizationId;
  const force = await inForce(ctx, organization);
  const inWords = (coins: bigint) => fromCoins(coins, force?.currency ?? null).toFixed(decimalsOf(force?.currency));
  const goods = await receivedNotBilled(ctx, day, organization);
  const rows = new Map((await rowsBy(ctx, 'erp_stock_ledger', 'id', goods.map(({ ledger }) => ledger), ['item', 'ledger_date', 'source_object', 'source_record', 'source_document_number', 'source_line_number'])).map((row) => [row.id, row]));
  const items = new Map((await rowsBy(ctx, 'erp_item', 'id', [...rows.values()].map(({ item }) => item), ['code'])).map(({ id, code }) => [id, code]));
  const from = (object: string) => [...rows.values()].filter((row) => row.source_object === object).map(({ source_record }) => source_record);
  const documents = new Map([
    ...(await rowsBy(ctx, 'erp_purchase_receipt', 'id', from('erp_purchase_receipt'), ['supplier'])), ...(await rowsBy(ctx, 'erp_stock_movement', 'id', from('erp_stock_movement'), ['supplier'])),
  ].map(({ id, supplier }) => [id, supplier]));
  const suppliers = new Map((await rowsBy(ctx, 'erp_supplier', 'id', [...documents.values()].flatMap((id) => (id ? [id] : [])), ['code'])).map(({ id, code }) => [id, code]));
  const lines = sortedBy(goods.map((some) => {
    const row = rows.get(some.ledger)!;
    return { ...some, date: dayText(row.ledger_date), document: row.source_document_number, line: Number(row.source_line_number), item: items.get(row.item)!, supplier: suppliers.get(documents.get(row.source_record) ?? '') ?? '' };
  }), ({ date }) => date, ({ document }) => document, ({ line }) => line);
  return {
    total: `${inWords(sum(lines.map(({ amount }) => amount)))} ${force?.currency ?? ''}`.trim(),
    suppliers: [...grouped(lines, ({ supplier }) => supplier)].sort(([a], [b]) => (a < b ? -1 : 1)).map(([supplier, own]) => ({ supplier, amount: inWords(sum(own.map(({ amount }) => amount))), lines: own.length })),
    goods: lines.slice(0, SHOWN).map(({ date, document, line, item, supplier, quantity, amount, no_cost }) => ({ date, document, item, amount: inWords(amount), quantity: fromCounted(quantity), supplier, line, ...(no_cost && { no_cost: '✓' }) })),
    ...(lines.length > SHOWN && { not_shown: lines.length - SHOWN }),
  };
};
