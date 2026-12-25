import type { AppRecord } from '@objectstack/spec/data';
import { rowsOf, type Ctx, type Row } from '../context.js';
import { ordersOf, readGoodsFor, type NamedLine, type Naming } from '../goods/goods-for.js';
import { takeOrders, type TakenOrder } from '../goods/orders.js';
import { materialsOf, operationsOf, refuseNotReleased, type Material, type Operation, type WorkOrder } from './work-orders.js';

/**
 * What a work order is made for: rule 126 of docs/stages/04/design.md, and step 2 of its *Order of writes* where several documents are taken that are only known once
 * they were looked at.
 */

/** The line or material that it names, when that is of another item than the order makes: its order and line, and the code of what it asks for. */
export const forAnotherItem = async (ctx: Ctx, order: { product: string } & Naming): Promise<{ order_number: string; line: string; item: string } | undefined> => {
  for (const [field, object, of] of [['sales_order_line', 'erp_sales_order_line', 'sales_order'], ['work_order_material', 'erp_work_order_material', 'work_order']] as const) {
    const named = order[field] && (await rowsOf(ctx, object).findOne({ where: { id: order[field] } }));
    if (!named || named.item === order.product) continue; // the platform refuses one that does not exist
    const { order_number } = (await rowsOf(ctx, 'erp_' + of).findOne({ where: { id: named[of] } }))!;
    return { order_number, line: String(named.line_number), item: (await ctx.api.object('erp_item').findOne({ where: { id: named.item } }))!.code };
  }
  return undefined;
};

/**
 * The work orders between an order and itself, by their numbers and beginning with its own, when it would be made for a material that it makes itself, directly
 * or over others. Undefined when there is no such ring. One number: the material is its own.
 */
export const ringOf = async (ctx: Ctx, { id, order_number, work_order_material }: { id?: string; order_number: string; work_order_material?: string | null }): Promise<string[] | undefined> => {
  if (!id) return undefined; // nobody can name a material of an order that is not there yet
  const numbers = [order_number];
  const seen = new Set<string>();
  for (let link = work_order_material; link; ) {
    const material: { work_order: string } | null = await ctx.api.object('erp_work_order_material').findOne({ where: { id: link }, fields: ['id', 'work_order'] });
    const above: AppRecord<'erp_work_order'> | null = material && (await ctx.api.object('erp_work_order').findOne({ where: { id: material.work_order }, fields: ['id', 'order_number', 'work_order_material'] }));
    if (!above) return undefined;
    if (above.id === id) return numbers;
    if (seen.has(above.id)) return undefined; // a ring of others, which their own Release refuses
    seen.add(above.id);
    numbers.push(above.order_number!);
    link = above.work_order_material;
  }
  return undefined;
};

/**
 * Runs `run` in a transaction. It calls `again` when what it takes is not what it had looked at: everything is rolled back then, so nothing is held any more, and
 * it starts from the beginning, at most three times. After that DOCUMENT_BUSY asks the user to try again, and names the `document`.
 */
export const untilHeld = async <Answer>(ctx: Ctx, run: (again: (document: string) => never) => Promise<Answer>): Promise<Answer> => {
  for (let tries = 0; ; tries++) {
    let changed = false;
    const again = (document: string): never => {
      changed = true;
      throw { code: 'DOCUMENT_BUSY', params: { document } };
    };
    try {
      return await ctx.api.transaction(() => run(again), { require: true });
    } catch (refusal) {
      if (!changed || tries === 3) throw refusal;
    }
  }
};

/**
 * Step 2 for whatever brings goods of a work order: takes the sales order of the line that it is made for, then its own order, which has to be released, and the
 * order of the material that it is made for, in whatever state that is and the lower id first. Answers the order as `takeWorkOrder` does, and in `goodsFor` the
 * line or material that it names, for `meantFor`.
 */
export const takeWorkOrderAndMadeFor = async (ctx: Ctx, id: string, again: (document: string) => never): Promise<{ order: WorkOrder & Naming; materials: Material[]; operations: Operation[]; goodsFor: Map<string, NamedLine> }> => {
  const linksOf = ({ sales_order_line, work_order_material }: Naming) => [sales_order_line || '', work_order_material || ''].join('|');
  const seen = await ctx.api.object('erp_work_order').findOne({ where: { id } });
  if (!seen) throw { code: 'DOCUMENT_NOT_FOUND' };
  let orders;
  try {
    orders = await takeOrders(ctx, [...ordersOf(await readGoodsFor(ctx, [seen])), { object: 'erp_work_order', ids: [id], states: ['released'] }]);
  } catch (refusal) {
    // Somebody has just deleted one of them.
    if ((refusal as { code?: string } | null)?.code === 'DOCUMENT_NOT_FOUND') again(seen.order_number!);
    throw refusal;
  }
  const order = orders.get(id) as TakenOrder & WorkOrder & Naming;
  if (!order.ready) refuseNotReleased(order);
  if (linksOf(order) !== linksOf(seen)) again(seen.order_number!);
  return { order, materials: await materialsOf(ctx, id), operations: await operationsOf(ctx, id), goodsFor: await readGoodsFor(ctx, [order], orders) };
};

/** What can name a material: the document, its lines, and the field with the document. */
const NAMING = [
  ['erp_purchase_order', 'erp_purchase_order_line', 'purchase_order'], ['erp_purchase_request', 'erp_purchase_request_line', 'purchase_request'],
  ['erp_work_order', 'erp_work_order', 'id'],
] as const;

const namingOf = async (ctx: Ctx, materials: string[]) => {
  const naming: { object: string; id: string; document: string; of: string }[] = [];
  for (const [document, object, field] of NAMING)
    for (let i = 0; i < materials.length; i += 100)
      for (let page: Row[] | undefined; !page || page.length === 500; ) {
        page = await rowsOf(ctx, object).find({
          where: { id: { $gt: page ? page[page.length - 1].id : '' }, work_order_material: { $in: materials.slice(i, i + 100) } },
          fields: [...new Set(['id', field])], orderBy: [{ field: 'id', order: 'asc' }], limit: 500,
        }) as Row[];
        naming.push(...page.map((line) => ({ object, id: line.id, document, of: line[field] })));
      }
  return naming;
};

/**
 * For whoever deletes materials: a person who deletes one, or a draft order, and Load Bill. What was for them stays without the link (rule 107): lines of purchase
 * orders and of requests, and work orders.
 *
 * Step 2: takes the documents of whatever names these materials, purchase orders, then requests, then work orders, each kind by id and `own` among the last, in
 * whatever state they are. ⛔ Before anything else has taken the materials' own order. Answers their ids, for `emptyNaming`.
 */
export const holdNaming = async (ctx: Ctx, materials: string[], own: string): Promise<Set<string>> => {
  const held = new Set<string>();
  const naming = await namingOf(ctx, materials);
  if (!naming.length) return held;
  for (const [document] of NAMING) {
    const ids = new Set(naming.filter((one) => one.document === document).map(({ of }) => of));
    if (document === 'erp_work_order') ids.add(own);
    for (const id of [...ids].sort())
      for (let tries = 1; ; tries++) {
        const row = await rowsOf(ctx, document).findOne({ where: { id } });
        // Without one that somebody has just deleted.
        if (!row || (await rowsOf(ctx, document).update({ status: row.status }, { multi: true, where: { id, status: row.status } })) === 1) break;
        if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document: row.order_number || row.request_number } };
      }
    for (const id of ids) held.add(id);
  }
  return held;
};

/**
 * Empties those links, when the materials' own order is held too, and before they are deleted. Answers false, and does nothing, when a document that `holdNaming`
 * has not taken names one of them by now: whoever took more here would wait for others the wrong way round.
 */
export const emptyNaming = async (ctx: Ctx, materials: string[], held: Set<string>): Promise<boolean> => {
  const naming = await namingOf(ctx, materials);
  if (naming.some(({ of }) => !held.has(of))) return false;
  const inOrder = (a: { id: string; of: string }, b: { id: string; of: string }) => (a.of === b.of ? (a.id < b.id ? -1 : 1) : a.of < b.of ? -1 : 1);
  for (const [document] of NAMING)
    for (const { object, id } of naming.filter((one) => one.document === document).sort(inOrder)) await rowsOf(ctx, object).update({ id, work_order_material: null });
  return true;
};
