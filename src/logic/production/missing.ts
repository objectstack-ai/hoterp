import type { AppObjectName } from '@objectstack/spec/data';
import type { Ctx, Row } from '../context.js';
import { dayText } from '../days.js';
import { waitingFor } from '../quality/waiting-for-orders.js';
import { askedQuantity, baseQuantity, leftBeside, whole } from '../quantities.js';
import { allOf, byId, inChunks, rowsById } from '../records.js';
import { placeOf, reservedIn, usableIn, type Place } from '../stock/reserved.js';
import { bookOf, draftsOf, itemsOf, type Units } from './issuing.js';
import { materialsOf, operationsOf, takeOwn, type Item } from './work-orders.js';

/**
 * What an order lacks: *Request What Is Missing* and *Make What Is Missing* on a sales order and on a live work order. Rules 36 and 49 of docs/stages/02/design.md,
 * 112 and 128 of docs/stages/04/design.md, and 218 of docs/stages/06-quality/design.md.
 *
 * **One function answers what is missing**, so nothing is both made and bought. Quantities are whole numbers, see `quantities.ts`.
 *
 * The order is held while this runs. So its lines stay as they are read, and of two who press the second finds the draft of the first. Reports and receipts for
 * its lines wait too. What is on its way is read before the stock, as in `projected.ts`.
 */
/** The field by which others name the lines that wait. */
type Link = 'sales_order_line' | 'work_order_material';
/** What a draft that asks for goods is. */
type Asking = 'erp_purchase_request' | 'erp_purchase_order' | 'erp_work_order';

/** A line of a sales order or a material of a work order. `waits` is what is open or still needed and not reserved, as a whole number. */
export interface Need extends Place {
  id: string;
  waits: number;
}

/**
 * Of each of these lines, in the order in which they share what is free: what it waits for, less its part of what is free, less what is on its way for it or waits for inspection.
 * `missing` has those of which something is left, `quantity` whole and rounded up to the decimals of the item. `covered` has the numbers of the drafts that make up for all that a line would lack,
 * `toPutRight` those of them that ask for more decimals than the item has, which nobody can release, submit or confirm like that, and `draftsBeside(some)` answers those that ask for a part of what these missing ones wait for.
 *
 * A line whose item is planned by need is left out: the plan asks for it, and would not know of a draft made here (rule 251 of docs/stages/05/design.md).
 * `planned` has the codes of these items.
 *
 * `link` is the field by which others name these lines. `held` is what the drafts of issues of the order itself hold (`draftsOf` of issuing.ts),
 * when it is a work order, `order`.
 */
const missingOf = async <Line extends Need>(ctx: Ctx, all: Line[], { link, items, today, order, held = [] }: { link: Link; items: Map<string, Item>; today: string; order?: string; held?: (Place & { quantity: number; material?: string })[] }): Promise<{
  missing: (Line & { quantity: number })[]; covered: string[]; toPutRight: string[]; draftsBeside: (some: Need[]) => Promise<string[]>; planned: string[];
}> => {
  const byNeed = ({ item }: Need) => items.get(item)!.planned_by === 'need';
  const planned = [...new Set(all.filter((need) => need.waits > 0 && byNeed(need)).map(({ item }) => items.get(item)!.code))].sort();
  const needs = all.filter((need) => !byNeed(need));
  const units: Units = new Map();
  for (const some of inChunks([...items.keys()], 100))
    for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
  const add = (sums: Map<string, number>, key: string, quantity: number) => sums.set(key, (sums.get(key) || 0) + quantity);
  const inBase = (line: Row, item: Item) => [{ line_number: line.line_number, quantity: line.quantity, unit: line.unit }, item, units.get(line.item + '|' + line.unit)] as const;
  /** What a line of a draft asks for. */
  const askedFor = (line: Row) => {
    const item = items.get(line.item);
    return item ? askedQuantity(...inBase(line, item)) : 0n;
  };
  /** What Post would make of a line of a draft now, which is what it holds of the stock: nothing when that would refuse it. */
  const drafted = (line: Row) => {
    const item = items.get(line.item);
    return item ? whole(baseQuantity(...inBase(line, item)).base_quantity ?? 0) : 0;
  };

  const inTen = (quantity: unknown) => BigInt(whole(quantity)) * 100000n;
  const coming = new Map<string, bigint>(); // in ten decimals, because drafts can ask for as many
  const brings = (line: string, quantity: bigint) => coming.set(line, (coming.get(line) ?? 0n) + quantity);
  const askedOn = new Map<string, [object: Asking, id: string][]>(); // by line, the drafts that ask for something
  const refused = new Set<string>(); // the drafts among them whose quantity rule 2 of stage 1 refuses
  const lines = new Map(needs.map((need) => [need.id, need]));
  for (const some of inChunks([...lines.keys()], 100)) {
    const naming = { [link]: { $in: some } };
    /** What is for a line counts while that is of the item it brings: the line may have been given another one since (rule 126). */
    const comes = async (object: AppObjectName, where: Record<string, unknown>, fields: string[], itemField: string, quantityOf: (row: Row) => bigint, draftOf?: (row: Row) => [Asking, string]) => {
      for (const row of await allOf(ctx, object, { ...naming, ...where } as never, [link, itemField, 'quantity', 'open_quantity', ...fields] as never) as Row[]) {
        const quantity = quantityOf(row);
        if (row[itemField] !== lines.get(row[link])!.item || !(quantity > 0n)) continue;
        brings(row[link], quantity);
        if (!draftOf) continue;
        const draft = draftOf(row);
        askedOn.set(row[link], [...(askedOn.get(row[link]) || []), draft]);
        if (quantity % 10n ** BigInt(10 - Number(items.get(row[itemField])!.decimals)) !== 0n) refused.add(draft[1]);
      }
    };
    const open = (row: Row) => inTen(row.open_quantity);
    const ofLine = ['line_number', 'unit'];
    await comes('erp_purchase_request_line', { purchase_request: { status: 'draft' } }, [...ofLine, 'purchase_request'], 'item', askedFor, (line) => ['erp_purchase_request', line.purchase_request]);
    await comes('erp_purchase_request_line', { open_quantity: { $gt: 0 } }, [], 'item', open);
    // What a line for a request line asks for is open there until it is confirmed.
    await comes(
      'erp_purchase_order_line', { purchase_order: { status: 'draft' }, confirmed: { $ne: true }, purchase_request_line: null }, [...ofLine, 'purchase_order'], 'item', askedFor,
      (line) => ['erp_purchase_order', line.purchase_order],
    );
    await comes('erp_purchase_order_line', { open_quantity: { $gt: 0 } }, [], 'item', open);
    await comes('erp_work_order', { status: 'draft', first_released_at: null }, [], 'product', (one) => inTen(one.quantity), (one) => ['erp_work_order', one.id]);
    await comes('erp_work_order', { open_quantity: { $gt: 0 } }, [], 'product', open);
  }

  // Bought for these lines, and it came, but waits for inspection.
  for (const [line, quantity] of await waitingFor(ctx, link, needs, today)) brings(line, BigInt(quantity) * 100000n);

  const usable = await usableIn(ctx, needs, today);
  const reserved = await reservedIn(ctx, needs);

  // Draft deliveries, and draft issues for live orders, hold what is free.
  const wanted = new Set(needs.map(placeOf));
  const warehouses = { $in: [...new Set(needs.map((need) => need.warehouse))] };
  const holding: (Place & { quantity: number; holder?: string | null })[] = held.map(({ material, ...goods }) => ({ ...goods, holder: material }));
  const linesOf = async (document: 'delivery' | 'material_issue', where: Record<string, unknown>, of: string[], holder: 'order_line' | 'material', whereLines: Record<string, unknown> = {}) => {
    const drafts = await allOf(ctx, `erp_${document}` as AppObjectName, { status: 'draft', warehouse: warehouses, ...where } as never, ['warehouse', ...of] as never) as Row[];
    const documents = new Map(drafts.filter((draft) => !order || draft.work_order !== order).map((one) => [one.id, one.warehouse]));
    for (const some of inChunks([...documents.keys()], 200))
      for (const line of await allOf(ctx, `erp_${document}_line` as AppObjectName, { [document]: { $in: some }, item: { $in: [...items.keys()] }, ...whereLines } as never, [document, holder, 'line_number', 'item', 'quantity', 'unit'] as never) as Row[])
        holding.push({ item: line.item, warehouse: documents.get(line[document]), quantity: drafted(line), holder: line[holder] });
  };
  await linesOf('delivery', { kind: 'delivery' }, [], 'order_line');
  await linesOf('material_issue', { kind: 'issue', work_order: { status: { $in: ['draft', 'released'] } } }, ['work_order'], 'material', { hold: null });
  const named = holding.filter((one) => wanted.has(placeOf(one)) && one.quantity > 0);
  const holders = new Map<string, Row>([
    ...(await rowsById(ctx, 'erp_sales_order_line', named.map(({ holder }) => holder))), ...(await rowsById(ctx, 'erp_work_order_material', named.map(({ holder }) => holder))),
  ]);
  const onDrafts = new Map(needs.map((need) => [placeOf(need), new Map<string, number>()]));
  // A line that is for no material, or for one of another item, holds all of it.
  for (const one of named) add(onDrafts.get(placeOf(one))!, holders.get(one.holder!)?.item === one.item ? one.holder! : '', one.quantity);
  /** By place and holder, what is gone from what is free there: first what drafts hold beyond what the holder has reserved there. */
  const gone = new Map([...onDrafts].map(([place, sums]) => [place, new Map([...sums].map(([id, quantity]) => {
    const holder = holders.get(id);
    return [id, Math.max(0, quantity - (holder && placeOf(holder as Row & Place) === place ? whole(holder.reserved_quantity || 0) : 0))];
  }))]));

  const missing: (Line & { quantity: number })[] = [];
  const enough: [object: Asking, id: string][] = [];
  for (const need of needs) {
    const place = placeOf(need);
    const taken = gone.get(place)!;
    const others = [...taken].reduce((sum, [holder, quantity]) => sum + (holder === need.id ? 0 : quantity), 0);
    const free = Math.max(0, Math.max(0, (usable.get(place) || 0) - (reserved.get(place) || 0)) - others);
    const takes = Math.min(need.waits, free);
    taken.set(need.id, Math.max(taken.get(need.id) || 0, takes));
    const quantity = leftBeside(need.waits - takes, coming.get(need.id) ?? 0n, items.get(need.item)!);
    if (quantity > 0) missing.push({ ...need, quantity });
    else if (need.waits > takes) enough.push(...(askedOn.get(need.id) || []));
  }
  const numbersOf = async (asking: [object: Asking, id: string][]) => {
    const numbers: string[] = [];
    for (const [object, field] of [['erp_work_order', 'order_number'], ['erp_purchase_request', 'request_number'], ['erp_purchase_order', 'order_number']] as const) {
      const drafts = await rowsById(ctx, object, asking.filter(([of]) => of === object).map(([, id]) => id));
      numbers.push(...[...drafts.values()].map((draft) => draft[field]).sort());
    }
    return numbers;
  };
  return {
    missing, covered: await numbersOf(enough), toPutRight: await numbersOf(enough.filter(([, id]) => refused.has(id))), draftsBeside: (some) => numbersOf(some.flatMap(({ id }) => askedOn.get(id) || [])), planned,
  };
};

/**
 * Holds the sales order that the button is on, a live one, until the transaction ends, and answers it with what its lines wait for. A service lacks nothing.
 */
export const needsOfSalesOrder = async (ctx: Ctx, id: string) => {
  const order = await takeLiveOrder(ctx, id);
  const rows = await ctx.api.object('erp_sales_order_line').find({ where: { sales_order: id, open_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
  const items = await byId(ctx, 'erp_item', rows.map((line) => line.item));
  const needs = rows.filter((line) => line.warehouse && items.get(line.item)!.kind !== 'service').map(({ id, item, warehouse, open_quantity, reserved_quantity, promised_on }) => (
    { id, item, warehouse: warehouse!, waits: whole(open_quantity) - whole(reserved_quantity || 0), on: promised_on || null }));
  return { order, items, link: 'sales_order_line' as const, ...(await missingOf(ctx, needs, { link: 'sales_order_line', items, today: dayText(order.today) })) };
};

const takeLiveOrder = async (ctx: Ctx, id: string) => {
  const Order = ctx.api.object('erp_sales_order');
  for (let tries = 1; ; tries++) {
    const order = await Order.findOne({ where: { id } });
    if (!order) throw { code: 'DOCUMENT_NOT_FOUND' };
    const { status } = order;
    const document = order.order_number!;
    if (status === 'closed') throw { code: 'ORDER_IS_CLOSED', params: { document } };
    if (status === 'cancelled') throw { code: 'ORDER_IS_CANCELLED', params: { document } };
    if (status === 'draft' && !order.first_confirmed_at) throw { code: 'ORDER_IS_DRAFT', params: { document } };
    if ((await Order.update({ status }, { multi: true, where: { id, status } })) === 1) return (await Order.findOne({ where: { id } }))!;
    if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
  }
};

/** The same for the materials of a work order. */
export const needsOfWorkOrder = async (ctx: Ctx, id: string) => {
  const order = await takeOwn(ctx, id, [['released', 'released'], ['draft', 'draft']]);
  if (!order.first_released_at) throw { code: 'WORK_ORDER_IS_DRAFT', reason: 'missing', params: { document: order.order_number } };
  const materials = await materialsOf(ctx, id);
  const items = await itemsOf(ctx, materials);
  const known = new Map(items); // and more, those of the drafts
  // What *Rework* put on a draft comes from a hold and takes nothing that is free (rule 214 of docs/stages/06-quality/design.md).
  const held = (await draftsOf(ctx, id, 'issue', bookOf({ order, materials, operations: await operationsOf(ctx, id) }, known), known)).filter((line) => !line.hold);
  const needs = materials.filter(({ warehouse }) => warehouse).map(({ id, item, warehouse, still_needed_quantity, reserved_quantity }) => (
    { id, item, warehouse: warehouse!, waits: whole(still_needed_quantity || 0) - whole(reserved_quantity || 0), on: order.start_on || null }));
  return { order, items, link: 'work_order_material' as const, ...(await missingOf(ctx, needs, { link: 'work_order_material', items, today: dayText(order.today), order: id, held })) };
};
