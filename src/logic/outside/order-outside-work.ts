import type { ActionContext } from '@objectstack/spec/ui';
import type { Ctx } from '../context.js';
import { dayOf, dayText } from '../days.js';
import { takeOrders } from '../goods/orders.js';
import { makeOrders, type LineToOrder } from '../orders/draft-orders.js';
import { mayPressOn, tickedOf, type Ticked } from '../pressed.js';
import { titleOf, type Operation, type WorkOrder } from '../production/work-orders.js';
import { askedQuantity, fromWhole, upToDecimals, whole } from '../quantities.js';
import { allOf, byId, compare, inChunks } from '../records.js';
import { refuseAll, type Finding } from '../refusals.js';
import { unitsOf } from '../requests/requests.js';
import { withDrafts } from '../stock/low-levels.js';
import { workTitle } from './ordering.js';

/** What purchase orders hold for each of these operations: what lines that were never confirmed ask for, on drafts and reopened orders, the numbers of these, and the numbers of all that have some of it. */
const heldFor = async (ctx: Ctx, operations: string[]) => {
  const held = new Map<string, { drafted: number; drafts: Set<string>; numbers: Set<string> }>(operations.map((id) => [id, { drafted: 0, drafts: new Set(), numbers: new Set() }]));
  for (const some of inChunks(operations, 100)) {
    const lines = await allOf(ctx, 'erp_purchase_order_line', { work_order_operation: { $in: some } }, ['work_order_operation', 'purchase_order', 'line_number', 'item', 'unit', 'quantity', 'open_quantity', 'confirmed']);
    const items = await byId(ctx, 'erp_item', lines.map(({ item }) => item), ['code', 'base_unit', 'decimals']);
    const units = await unitsOf(ctx, lines.filter(({ item, unit }) => unit !== items.get(item)!.base_unit).map(({ item }) => item));
    const orders = await byId(ctx, 'erp_purchase_order', lines.map(({ purchase_order }) => purchase_order), ['order_number', 'status']);
    for (const line of lines) {
      const order = orders.get(line.purchase_order)!;
      const drafted = !line.confirmed && order.status === 'draft' ? askedQuantity(line, items.get(line.item)!, units.get(line.item + '|' + line.unit)) : 0;
      if (!drafted && !(whole(line.open_quantity ?? 0) > 0)) continue;
      const one = held.get(line.work_order_operation!)!;
      one.drafted += drafted;
      if (drafted) one.drafts.add(order.order_number!);
      one.numbers.add(order.order_number!);
    }
  }
  return held;
};

/**
 * *Order Outside Work* on ticked operations, rule 273 of docs/stages/05/design.md: draft purchase orders for what is left to do and neither on order nor on a draft,
 * one for each supplier. The work orders are held until the drafts are there, so of two people who press at once the second finds them. No purchase order that is
 * there is touched.
 */
export const orderOutsideWork = async (input: Ticked, ctx: ActionContext<'erp_work_order_operation', unknown>) => {
  const ticked = tickedOf(input, ctx);
  mayPressOn(ctx, ticked, 'erp_keep_purchase_orders');
  const today = dayOf(ctx, new Date());
  return ctx.api.transaction(async () => {
    const seen = await byId(ctx, 'erp_work_order_operation', ticked, ['work_order']);
    if (!seen.size) throw { code: 'DOCUMENT_NOT_FOUND' }; // somebody has just deleted them
    const works = (await takeOrders(ctx, [{ object: 'erp_work_order', ids: [...seen.values()].map(({ work_order }) => work_order), states: ['released'] }])) as unknown as Map<string, WorkOrder & { ready: boolean }>;
    // Read once the orders are held: a report or a Confirm may have changed them while this one waited.
    const operations: Operation[] = [];
    for (const some of inChunks([...works.keys()], 100)) operations.push(...((await allOf(ctx, 'erp_work_order_operation', { work_order: { $in: some } })) as Operation[]));
    const last = new Map<string, number>();
    for (const { work_order, operation_number } of operations) last.set(work_order, Math.max(last.get(work_order) ?? 0, operation_number));
    const chosen = operations.filter(({ id }) => seen.has(id)).map((operation) => ({ operation, work: works.get(operation.work_order)! }));
    chosen.sort((a, b) => compare(a.work.order_number!, b.work.order_number!) || a.operation.operation_number - b.operation.operation_number);
    const held = await heldFor(ctx, chosen.map(({ operation }) => operation.id));
    const products = await byId(ctx, 'erp_item', chosen.map(({ work }) => work.product), ['code', 'name', 'decimals']);
    const suppliers = await byId(ctx, 'erp_supplier', chosen.map(({ operation }) => operation.supplier));

    const [inTheHouse, notReleased, nothingLeft]: string[][] = [[], [], []];
    const ordered: { operation: string; purchase_orders: string[] }[] = [];
    const partly: { operation: string; drafts: string[] }[] = [];
    const bySupplier = new Map<string, LineToOrder[]>();
    for (const { operation, work } of chosen) {
      const title = `${work.order_number} · ${titleOf(operation)}`;
      const { drafted, drafts, numbers } = held.get(operation.id)!;
      const left = whole(operation.left_to_do_quantity ?? 0);
      // By the decimals of the product, whose pieces go to the supplier: a service can have more.
      const quantity = upToDecimals(left - whole(operation.on_order_quantity ?? 0) - drafted, products.get(work.product)!);
      // First, because only Release asks for a supplier: an operation of a reopened order can be outside work and have none.
      if (!work.ready) notReleased.push(title);
      else if (!operation.service || !operation.supplier) inTheHouse.push(title);
      else if (left <= 0) nothingLeft.push(title);
      else if (quantity <= 0) ordered.push({ operation: title, purchase_orders: [...numbers].sort(compare) });
      else {
        if (drafts.size) partly.push({ operation: title, drafts: [...drafts].sort(compare) });
        // Only the last operation has a day of its own: the day on which the order is due.
        const due = work.due_on && operation.operation_number === last.get(work.id) ? dayText(work.due_on) : null;
        bySupplier.set(operation.supplier, [...(bySupplier.get(operation.supplier) ?? []), {
          work_order_operation: operation.id, item: operation.service, quantity: fromWhole(quantity), unit: work.base_unit!, base_unit: work.base_unit!, base_units_per_unit: 1,
          warehouse: work.product_warehouse ?? null, work_to_do: workTitle(work, operation, products.get(work.product)!), expected_on: due && due < today ? today : due,
        }]);
      }
    }

    if (!bySupplier.size) {
      const found: Finding[] = [];
      const listed = (names: string[]) => names.slice(0, 20).join(', ') + (names.length > 20 ? ` (+${names.length - 20})` : '');
      if (inTheHouse.length) found.push({ reason: 'in_the_house', params: { operations: listed(inTheHouse) } });
      if (notReleased.length) found.push({ reason: 'not_released', params: { operations: listed(notReleased) } });
      if (nothingLeft.length) found.push({ reason: 'nothing_left', params: { operations: listed(nothingLeft) } });
      if (ordered.length)
        found.push({ reason: 'ordered', params: {
          operations: listed(ordered.map(({ operation }) => operation)), purchase_orders: listed([...new Set(ordered.flatMap(({ purchase_orders }) => purchase_orders))].sort(compare)),
        } });
      refuseAll('NO_OUTSIDE_WORK_TO_ORDER', found);
    }
    const named = (names: string[]) => (names.length ? names.join(', ') : undefined);
    return {
      made: await makeOrders(ctx, bySupplier, suppliers),
      ordered: ordered.length ? ordered.map((one) => ({ ...one, purchase_orders: one.purchase_orders.join(', ') })) : undefined,
      partly: withDrafts(partly),
      nothing_left: named(nothingLeft),
      not_released: named(notReleased),
      in_the_house: named(inTheHouse),
    };
  }, { require: true });
};
