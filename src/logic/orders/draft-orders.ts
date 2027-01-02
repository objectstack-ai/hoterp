import type { AppRecord } from '@objectstack/spec/data';
import { blanketForLines, overBlanket, type OverBlanket } from '../blanket/on-order.js';
import type { Ctx, Row } from '../context.js';
import { taxOnMadeOrder, type OnOrder } from '../money/tax-on-orders.js';
import { fromWhole, whole } from '../quantities.js';
import { byId, compare, inChunks } from '../records.js';
import { unitsOf } from '../requests/requests.js';
import { openTheOnly } from '../only-draft.js';
import { amountOf, findPrices, totalOf } from './pricing.js';
import { supplierCodes } from './supplier-codes.js';

/**
 * What *Order* does on reorder levels and on request lines: rule 47 of docs/stages/02/design.md. *Order Outside Work* makes its drafts with it too.
 *
 * - `chosenSupplier(id, organization)`: the one named in the dialog, or null. Refuses an inactive one.
 * - `chosenWarehouse(id, organization)`: the same for the warehouse of the lines that have none.
 * - `isActive(supplier)`: whether an order can go to it.
 * - `makeOrders(bySupplier, suppliers, left)`: a draft for each supplier, and a further one after 500 lines. `bySupplier` has the lines by the id of the
 *   supplier: item, warehouse, quantity, unit, base unit, `base_units_per_unit` for the price, and the links. Answers order, supplier and lines, for people. With
 *   `by_the_box` a line in base units is ordered in the unit of the supplier's price: rule 263 of docs/stages/05/design.md.
 *
 * `draftOrders` is the same and gives their ids too, for whoever writes them on what was ordered.
 *
 * A line finds a blanket order as one that is typed, and `over` has those that ask for more than is left: rule 329 of docs/stages/07/design.md.
 *
 * The lines pass their hook by. So this gives them what the hook does: number, base unit, price, amount and what the supplier calls the item, and the order
 * its total and last line number. The order itself goes through its hook, which fills in the currency.
 */

type Supplier = AppRecord<'erp_supplier'>;
/** A line of a draft order, as whoever asks for it gives it. `base_units_per_unit` is for its price. */
export type LineToOrder = Pick<AppRecord<'erp_purchase_order_line'>, 'item' | 'quantity'> & { unit: string; base_unit: string; warehouse: string | null; base_units_per_unit: number } &
  Partial<Pick<AppRecord<'erp_purchase_order_line'>, 'purchase_request_line' | 'sales_order_line' | 'work_order_material' | 'work_order_operation' | 'outside_work' | 'work_to_do' | 'expected_on'>>;

export const chosenSupplier = async (ctx: Ctx, id: string | null | undefined, organization_id: string | null, refusal: 'NOTHING_TO_ORDER' | 'SUGGESTIONS_NOT_ACCEPTED' = 'NOTHING_TO_ORDER') => {
  if (!id) return null;
  const chosen = await ctx.api.object('erp_supplier').findOne({ where: { id } });
  if (!chosen || chosen.organization_id !== organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!isActive(chosen)) throw { code: refusal, reason: 'supplier_inactive', params: { supplier: chosen.code } };
  return chosen;
};

export const chosenWarehouse = async (ctx: Ctx, id: string | null | undefined, organization_id: string | null) => {
  if (!id) return null;
  const chosen = await ctx.api.object('erp_warehouse').findOne({ where: { id } });
  if (!chosen || chosen.organization_id !== organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (chosen.active === false) throw { code: 'NOTHING_TO_ORDER', reason: 'warehouse_inactive', params: { warehouse: chosen.code } };
  return chosen;
};

export const isActive = (supplier?: Supplier | null) => Boolean(supplier) && supplier!.active !== false;

/**
 * "The quantity is in the unit of the supplier's price if it comes out exactly there with at most 5 decimals, and otherwise in base units, so that a box is ordered as a box and gets its price
 * (rule 28)." So only a price in the currency of the order counts, and only for a unit that the item still has.
 */
const byTheBox = async (ctx: Ctx, { supplier, currency }: Pick<AppRecord<'erp_purchase_order'>, 'supplier' | 'currency'>, lines: LineToOrder[]): Promise<LineToOrder[]> => {
  const items = [...new Set(lines.map(({ item }) => item))];
  const units = await unitsOf(ctx, items);
  const priced = new Map<string, string>();
  for (const some of inChunks(items, 100))
    for (const { item, unit, price } of await ctx.api.object('erp_supplier_item').find({ where: { supplier, currency, item: { $in: some } }, limit: 100 })) if (price != null) priced.set(item, unit!);
  return lines.map((line) => {
    const unit = units.get(line.item + '|' + priced.get(line.item));
    const count = unit && BigInt(whole(line.quantity)) * 100000n;
    const each = unit && BigInt(whole(unit.base_units_per_unit));
    return count && each && count % each === 0n ? { ...line, unit: unit.unit!, base_units_per_unit: Number(unit.base_units_per_unit), quantity: fromWhole(Number(count / each)) } : line;
  });
};

export const draftOrders = async (ctx: Ctx, bySupplier: Map<string, LineToOrder[]>, suppliers: Map<string, Supplier>, { by_the_box = false } = {}) => {
  const Order = ctx.api.object('erp_purchase_order');
  const Line = ctx.api.object('erp_purchase_order_line');
  const made: { id: string; order: string; supplier: string; lines: string; over: OverBlanket[] }[] = [];
  for (const [supplier, all] of [...bySupplier].sort(([a], [b]) => compare(suppliers.get(a)!.code, suppliers.get(b)!.code))) {
    for (const some of inChunks(all, 500)) {
      const { id } = await Order.insert({ supplier, last_line_number: some.length });
      const order = (await Order.findOne({ where: { id } }))!;
      const lines = by_the_box ? await byTheBox(ctx, order, some) : some;
      const items = await byId(ctx, 'erp_item', lines.map((line) => line.item));
      const [asked, named] = [new Map<string, bigint>(), new Map<string, Row>()];
      const blankets = await blanketForLines(ctx, 'erp_purchase_order', order, lines.map((line, i) => ({ ...line, line_number: i + 1 })), items, asked, named);
      const unpriced = lines.filter((_, i) => blankets[i].price == null);
      const found = new Map(unpriced.length ? (await findPrices(ctx, 'erp_purchase_order', order, unpriced)).map((price, i) => [unpriced[i], price]) : []);
      const codes = await supplierCodes(ctx, supplier, lines.map((line) => line.item));
      const priced = lines.map(({ base_units_per_unit, ...line }, i) => ({
        ...line, purchase_order: id, line_number: i + 1, supplier_code: codes.get(line.item) ?? null, ...blankets[i], price: blankets[i].price ?? found.get(lines[i]) ?? null,
      })).map((line) => ({ ...line, amount: amountOf(line, order.currency) }));
      const total = totalOf(priced.map(({ amount }) => amount), order.currency);
      // What the function of ../money/ writes to the order as well.
      const onOrder: OnOrder = {};
      await taxOnMadeOrder(ctx, { order, whose: suppliers.get(supplier), priced, total, onOrder });
      for (const page of inChunks(priced, 100)) await Line.insert(page);
      await Order.update({ id, total, ...onOrder });
      made.push({ id, order: order.order_number!, supplier: suppliers.get(supplier)!.name, lines: String(lines.length), over: await overBlanket(ctx, 'erp_purchase_order', order.order_number!, asked, named, items) });
    }
  }
  return made;
};

/** A table of the answer: `over` of all drafts, or undefined when there is nothing (rule 329). */
export const overOf = (orders: { over: OverBlanket[] }[]) => {
  const all = orders.flatMap(({ over }) => over);
  return all.length ? all : undefined;
};

/** What the button answers: the drafts, for people, and `left`, what it left out. A draft that is alone opens. */
export const makeOrders = async <Left extends object>(ctx: Ctx, bySupplier: Map<string, LineToOrder[]>, suppliers: Map<string, Supplier>, left: Left) => {
  const orders = await draftOrders(ctx, bySupplier, suppliers);
  return openTheOnly('erp_purchase_order', orders, { made: orders.map(({ over: _, ...order }) => order), over_blanket: overOf(orders), ...left }, 'made');
};
