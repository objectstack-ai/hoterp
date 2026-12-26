import type { AppRecord } from '@objectstack/spec/data';
import { isByPerson, rowsOf, type Ctx, type LineHook } from '../context.js';
import { baseQuantity, inDecimals, whole } from '../quantities.js';
import type { LinesOfHolds } from './held.js';

/**
 * What a person may not change of a line that names a hold, and of its document: rule 214 of docs/stages/06-quality/design.md. For the hooks of stock movements,
 * receipts and issues of materials. Post checks what two people at once could get past them (`takeHeldLines` in held.ts).
 */

type Line = Pick<AppRecord<'erp_stock_movement_line'>, 'line_number' | 'item' | 'batch' | 'quantity' | 'unit'> &
  { hold?: string | null; taken_off?: unknown; order_line?: string | null; stock_movement?: string | null; material_issue?: string | null; base_quantity?: number | null };

/** Call it with the line as it was, as it will be, and its item. Lowering is fine: the rest is still held. */
export const heldLineStays = async (ctx: Ctx, was: Line | null | undefined, will: Line, item: AppRecord<'erp_item'>) => {
  if (!was?.hold) return;
  const { hold_number: hold } = (await ctx.api.object('erp_hold').findOne({ where: { id: was.hold } }))!;
  const params = { line: String(was.line_number), hold };
  if ((['item', 'batch', 'order_line', 'stock_movement'] as const).some((field) => (was[field] || null) !== (will[field] || null))) throw { code: 'HELD_LINE_STAYS', ...(was.taken_off ? { reason: 'back' } : {}), params };
  const inBaseUnits = async (line: Line) => {
    const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: item.id, unit: line.unit } });
    return whole(baseQuantity(line, item, unit).base_quantity || 0);
  };
  const most = was.base_quantity == null ? await inBaseUnits(was) : whole(was.base_quantity);
  if ((await inBaseUnits(will)) > most) throw { code: 'HELD_LINE_STAYS', reason: was.taken_off ? 'raised_return' : was.material_issue ? 'raised_rework' : 'raised', params: { ...params, quantity: inDecimals(most, Number(item.decimals)), item: item.code } };
};

/** What the lines of a document with goods off a hold are, the fields of the document that the decision gave it, and the reason that names them in a refusal. */
interface HeldDocument {
  object: LinesOfHolds;
  field: string;
  stays: string[];
  reason?: string;
}

/** For the hook of the document, before update. An issue may name another supplier, and not none. */
export const heldDocumentStays = async (ctx: LineHook, { object, field, stays, reason: says = 'document' }: HeldDocument) => {
  const changed = (name: string) => name in ctx.input && (ctx.input[name] || null) !== (ctx.previous?.[name] || null);
  const reason = stays.some(changed) ? says : changed('supplier') && !ctx.input.supplier ? 'supplier' : undefined;
  if (!reason || ctx.event !== 'beforeUpdate' || !isByPerson(ctx)) return;
  const [line] = await rowsOf(ctx, object).find({ where: { [field]: ctx.previous.id, hold: { $ne: null } }, limit: 1 });
  if (!line) return;
  const { hold_number: hold } = (await ctx.api.object('erp_hold').findOne({ where: { id: line.hold } }))!;
  throw { code: 'HELD_LINE_STAYS', reason: line.taken_off ? 'back_document' : reason, params: { line: String(line.line_number), hold } };
};

/** For Post of an issue or a return: a line that takes goods from a hold is on an issue, and one that *Return* made to bring them back is on a return. */
export const refuseOtherKind = async (ctx: Ctx, lines: { line: Line }[], kind: string | null) => {
  const line = lines.map((one) => one.line).find(({ hold, taken_off }) => hold && Boolean(taken_off) !== (kind === 'return'));
  if (!line) return;
  const { hold_number: hold } = (await ctx.api.object('erp_hold').findOne({ where: { id: line.hold! } }))!;
  throw { code: 'HELD_LINE_STAYS', reason: line.taken_off ? 'back_document' : 'issue', params: { line: String(line.line_number), hold } };
};
