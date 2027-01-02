import type { ActionContext } from '@objectstack/spec/ui';
import type { Row } from '../context.js';
import { refusePiecesReturned } from '../outside/receiving.js';
import { pressedBy } from '../pressed.js';
import { fromWhole, whole } from '../quantities.js';
import { leftBehind, waitsOrHeld } from '../quality/left-behind.js';
import { byId, inChunks, rowsById } from '../records.js';
import { usualOnLines } from '../shelves/shelf-on-line.js';
import { blockersOf } from '../stock/blockers.js';
import { documentOf, postedReturnsOf, type GoodsContext, type GoodsKind, type GoodsLine } from './documents.js';
import { orderLines } from './orders.js';

/**
 * Makes the draft of a return: rule 38 of docs/stages/02/design.md. It has every line of a posted receipt or delivery of which something has not come
 * back yet, without the services. Of a receipt it leaves out what waits or is held: that goes back only from its hold (rule 213 of
 * docs/stages/06-quality/design.md). A person takes off what stays and lowers quantities. Whether a replacement is wanted is asked once for all lines, and
 * changed on the page of a single one. A line whose order is closed gets none, and the answer names it. Post checks all of it again, so this holds
 * nothing, and two people who press at once get two drafts.
 *
 * A quantity is written in the line's unit as rule 36 has it: when the unit still holds what it held, and the quantity comes out in it. The lines come
 * numbered and with their base quantity, so the line hook passes them by.
 */

interface Replaced {
  replacement_wanted?: boolean;
}
const makeReturn = async (input: Replaced | null | undefined, ctx: GoodsContext, kind: GoodsKind, capability: string, refusePieces?: typeof refusePiecesReturned) => {
  pressedBy(ctx, capability);
  const { DOC, id, Document, Line } = documentOf(ctx, kind);
  return ctx.api.transaction(async () => {
    const original = await Document.findOne({ where: { id } }) as Row | null;
    if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
    const document = original[DOC.number];
    if (original.status !== 'posted' || original.kind === 'return') throw { code: 'NOTHING_TO_RETURN', reason: 'not_posted', params: { document } };

    const lines = await Line.find({ where: { [DOC.field]: id }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 500 }) as GoodsLine[];
    const items = await byId(ctx, 'erp_item', lines.map((line) => line.item), ['code', 'kind']);
    const goods = lines.filter((line) => items.get(line.item)!.kind !== 'service');
    if (!goods.length) {
      if (refusePieces) {
        const named = await orderLines(ctx, 'erp_purchase_order_line', lines.map((line) => line.order_line));
        for (const line of lines) refusePieces(line, named.get(line.order_line), items.get(line.item)!);
      }
      throw { code: 'NOTHING_TO_RETURN', reason: 'services', params: { document } };
    }
    const back = new Map<string, number>();
    for (const { returned_line, base_quantity } of await postedReturnsOf(ctx, DOC, goods.map((line) => line.id)))
      back.set(returned_line, (back.get(returned_line) || 0) + whole(base_quantity));
    let left = goods.map((line) => ({ line, quantity: whole(line.base_quantity) - (back.get(line.id) || 0) })).filter(({ quantity }) => quantity > 0);
    if (!left.length) throw { code: 'NOTHING_TO_RETURN', params: { document } };
    const behind = kind === 'receipt' ? await leftBehind(ctx, left.map(({ line }) => ({ id: line.id, purchase_receipt: id }))) : new Map<string, never>();
    if (behind.size) {
      left = left.map(({ line, quantity }) => {
        const { waiting, held } = behind.get(line.id) || { waiting: 0, held: 0 };
        return { line, quantity: quantity - waiting - held };
      }).filter(({ quantity }) => quantity > 0);
      if (!left.length) {
        const { inspections, holds, ask } = await blockersOf(ctx, { warehouse: original.warehouse, source_record: id });
        throw { code: 'NOTHING_TO_RETURN', reason: waitsOrHeld({ waiting: inspections, held: holds }), params: { document, inspections, holds, ask } };
      }
    }

    const units = new Map<string, number>();
    const inOtherUnits = left.filter(({ line }) => line.unit !== line.base_unit).map(({ line }) => line.item);
    for (const some of inChunks([...new Set(inOtherUnits)], 100))
      for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 }))
        units.set(unit.item + '|' + unit.unit, whole(unit.base_units_per_unit));
    const written = ({ item, unit, base_unit, quantity, base_quantity, base_units_per_unit }: GoodsLine, count: number) => {
      const holds = whole(base_units_per_unit);
      if (unit !== base_unit && units.get(item + '|' + unit) === holds) {
        if (count === whole(base_quantity)) return { quantity, unit, base_units_per_unit };
        // More than a number holds exactly, so it is counted in a BigInt.
        const product = BigInt(count) * 100000n;
        if (product % BigInt(holds) === 0n) return { quantity: fromWhole(Number(product / BigInt(holds))), unit, base_units_per_unit };
      }
      return { quantity: fromWhole(count), unit: base_unit, base_units_per_unit: 1 };
    };

    const wanted = input?.replacement_wanted === true;
    const ordered = wanted ? await rowsById(ctx, DOC.order + '_line', left.map(({ line }) => line.order_line), [DOC.order_field]) : new Map<string, Row>();
    const orders = await rowsById(ctx, DOC.order, [...ordered.values()].map((line) => line[DOC.order_field]), ['status']);
    const mayReplace = ({ order_line }: GoodsLine) => wanted && orders.get(ordered.get(order_line)![DOC.order_field])!.status !== 'closed';

    const kept = Object.fromEntries([DOC.party, 'warehouse', ...(kind === 'delivery' ? ['delivery_address'] : [])].map((field) => [field, original[field]]));
    const made = await Document.insert({ ...kept, kind: 'return', last_line_number: left.length }) as Row;
    const drafts = left.map(({ line, quantity }, i) => ({
      [DOC.field]: made.id, line_number: i + 1, order_line: line.order_line, [DOC.order_field]: line[DOC.order_field] ?? null, item: line.item, batch: line.batch, base_unit: line.base_unit,
      ...written(line, quantity), base_quantity: fromWhole(quantity), returned_line: line.id, replacement_wanted: mayReplace(line),
    }));
    // What a customer brings back is put on its usual shelf (rule 386 of docs/stages/07/design.md). Where the goods of a supplier lie by now, somebody has to say.
    const placed = kind === 'delivery' ? await usualOnLines(ctx, drafts, original.warehouse) : [];
    for (const some of inChunks(drafts.map((line, i) => ({ ...line, ...placed[i] })), 100)) await Line.insert(some);
    const without = wanted ? drafts.filter((line) => !line.replacement_wanted).map((line) => line.line_number).join(', ') : '';
    return { id: made.id, [DOC.number]: made[DOC.number], ...(without ? { outcome: 'without_replacement', without } : {}) };
  }, { require: true });
};

/** The buttons *Return* of a delivery and of a receipt. */
export const returnDelivery = (input: Replaced | null, ctx: ActionContext<'erp_delivery', unknown>) => makeReturn(input, ctx, 'delivery', 'erp_enter_deliveries');
export const returnReceipt = (input: Replaced | null, ctx: ActionContext<'erp_purchase_receipt', unknown>) => makeReturn(input, ctx, 'receipt', 'erp_enter_receipts', refusePiecesReturned);
