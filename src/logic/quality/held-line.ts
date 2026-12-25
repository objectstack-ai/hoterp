import type { AppRecord } from '@objectstack/spec/data';
import { isByPerson, rowsOf, type Ctx, type LineHook } from '../context.js';
import { baseQuantity, inDecimals, whole } from '../quantities.js';

/**
 * What a person may not change of a line that names a hold, and of its document: rule 214 of docs/stages/06-quality/design.md. For the hooks of stock movements and
 * receipts. Post checks what two people at once could get past them (`takeHeldLines` in held.ts).
 */

type Line = Pick<AppRecord<'erp_stock_movement_line'>, 'line_number' | 'item' | 'batch' | 'quantity' | 'unit'> &
  { hold?: string | null; order_line?: string | null; stock_movement?: string | null; base_quantity?: number | null };

/** Call it with the line as it was, as it will be, and its item. Lowering is fine: the rest is still held. */
export const heldLineStays = async (ctx: Ctx, was: Line | null | undefined, will: Line, item: AppRecord<'erp_item'>) => {
  if (!was?.hold) return;
  const { hold_number: hold } = (await ctx.api.object('erp_hold').findOne({ where: { id: was.hold } }))!;
  const params = { line: String(was.line_number), hold };
  if ((['item', 'batch', 'order_line', 'stock_movement'] as const).some((field) => (was[field] || null) !== (will[field] || null))) throw { code: 'HELD_LINE_STAYS', params };
  const inBaseUnits = async (line: Line) => {
    const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
    return whole(baseQuantity(line, item, unit).base_quantity || 0);
  };
  const most = was.base_quantity == null ? await inBaseUnits(was) : whole(was.base_quantity);
  if ((await inBaseUnits(will)) > most) throw { code: 'HELD_LINE_STAYS', reason: 'raised', params: { ...params, quantity: inDecimals(most, Number(item.decimals)), item: item.code } };
};

/** What the lines of a document with goods off a hold are, and the fields of the document that the decision gave it. */
interface HeldDocument {
  object: 'erp_purchase_receipt_line' | 'erp_stock_movement_line';
  field: string;
  stays: string[];
}

/** For the hook of the document, before update. An issue may name another supplier, and not none. */
export const heldDocumentStays = async (ctx: LineHook, { object, field, stays }: HeldDocument) => {
  const changed = (name: string) => name in ctx.input && (ctx.input[name] || null) !== (ctx.previous?.[name] || null);
  const reason = stays.some(changed) ? 'document' : changed('supplier') && !ctx.input.supplier ? 'supplier' : undefined;
  if (!reason || ctx.event !== 'beforeUpdate' || !isByPerson(ctx)) return;
  const [line] = await rowsOf(ctx, object).find({ where: { [field]: ctx.previous.id, hold: { $ne: null } }, limit: 1 });
  if (!line) return;
  const { hold_number: hold } = (await ctx.api.object('erp_hold').findOne({ where: { id: line.hold } }))!;
  throw { code: 'HELD_LINE_STAYS', reason, params: { line: String(line.line_number), hold } };
};
