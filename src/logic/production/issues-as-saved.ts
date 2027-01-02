import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { asEntered, isByPerson } from '../context.js';
import { draftOnly, lineOfDraft, MATERIAL_ISSUE } from '../drafts.js';
import { outsideOnIssue } from '../outside/sending.js';
import { heldDocumentStays, heldLineStays } from '../quality/held-line.js';
import { baseQuantity } from '../quantities.js';
import { shelfSavedOnLine, warehouseOfLinesSaved } from '../shelves/shelf-on-line.js';
import { refuseUnitEntered } from '../units-entered.js';

/**
 * An issue or a return changes only while it is a draft. When a person saves one: rule 110 of docs/stages/04/design.md. Only for an order that was released at
 * least once and is not cancelled, so an order that can still be deleted has none.
 */
export const issueSaved = async (ctx: HookContext<'erp_material_issue', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const { before } = await draftOnly(ctx, MATERIAL_ISSUE);
  if (ctx.event === 'beforeDelete' || !isByPerson(ctx)) return;
  await heldDocumentStays(ctx, { object: 'erp_material_issue_line', field: 'material_issue', stays: ['kind', 'work_order', 'warehouse'], reason: 'issue' });
  await warehouseOfLinesSaved(ctx, before, 'erp_material_issue_line', 'material_issue');
  const { work_order } = { ...before, ...ctx.input };
  const order = work_order && (await ctx.api.object('erp_work_order').findOne({ where: { id: work_order } }));
  if (!order) return;
  const reason = order.status === 'cancelled' ? 'cancelled' : order.status === 'draft' && !order.first_released_at ? 'never' : undefined;
  if (reason) throw { code: 'WORK_ORDER_NOT_RELEASED', reason, params: { order: order.order_number } };
  ctx.input.base_unit = order.base_unit; // of the pieces that go along
  await outsideOnIssue(ctx, before, order);
};

/** Rule 25a of docs/stages/01/design.md for a draft that comes back from the recycle bin: its order may have been cancelled meanwhile. */
export const issueRestored = (ctx: HookContext<'erp_material_issue', 'beforeRestore'>) => issueSaved(asEntered(ctx));

/**
 * What the hook of an issue's line does besides rule 8.
 *
 * - A barcode is looked up as on the line of a stock movement: it fills in item and unit and is emptied, and whatever else is entered in the same save must agree
 *   with it. On a saved line it is a scan over it, and a material with another item goes from the line. Which material of the order the item is for, posting decides.
 * - A material that is chosen gives the line its item. One of another order or with another item is refused, and by posting too: the order can change it later.
 * - The base quantity is worked out as the line is saved, so that posting writes only the lines for which it has changed since. It stays empty on a line that
 *   posting will refuse.
 */
export const issueLineSaved = async (ctx: HookContext<'erp_material_issue_line', 'beforeInsert' | 'beforeUpdate' | 'beforeDelete'>) => {
  const taken = await lineOfDraft(ctx, MATERIAL_ISSUE);
  if (!taken || ctx.event === 'beforeDelete') return;
  const { line, id, before } = taken;
  const params = { line: String(line.line_number) };
  const entered = (field: 'item' | 'unit' | 'material') => line[field] && line[field] !== before?.[field];
  const material = line.material && (await ctx.api.object('erp_work_order_material').findOne({ where: { id: line.material } }));
  if (line.material && !material) return;
  // Only the material was chosen: item and unit follow it, unless they are entered as well.
  if (material && line.item !== material.item && !entered('item') && (entered('material') || !line.item)) {
    ctx.input.item = line.item = material.item;
    if (!entered('unit')) ctx.input.unit = line.unit = null;
  }
  const barcode = typeof line.scanned_barcode === 'string' && line.scanned_barcode.trim();
  if (barcode !== false) ctx.input.scanned_barcode = null;
  let item: AppRecord<'erp_item'> | null = null;
  if (barcode) {
    item = await ctx.api.object('erp_item').findOne({ where: { barcode } });
    const other = item ? null : await ctx.api.object('erp_item_unit').findOne({ where: { barcode } });
    if (!item && !other) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode } };
    item ??= (await ctx.api.object('erp_item').findOne({ where: { id: other!.item } }))!;
    const found = { item: item.id, unit: other ? other.unit : item.base_unit };
    if (entered('item') || entered('unit')) {
      // The grid sends what has changed only. When the old unit is the base unit of the new item too, the grid may have filled it in.
      const unit = entered('item') && !ctx.input.unit && line.unit === item.base_unit ? null : line.unit;
      const otherItem = line.item && line.item !== found.item;
      if (otherItem || (unit && unit !== found.unit)) {
        const named = line.item && (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }));
        if (line.item && !named) return; // the platform refuses a line of an item that does not exist
        const says: Record<string, unknown> = { ...params, barcode, item: item.code, unit: found.unit };
        if (named) says.named_item = named.code;
        if (unit) says.named_unit = String(unit);
        const reason = !named ? 'unit' : !unit ? 'item' : !otherItem && unit === item.base_unit ? 'base_unit' : undefined;
        throw { code: 'BARCODE_CONTRADICTS', ...(reason ? { reason } : {}), params: says };
      }
    }
    Object.assign(line, found);
    Object.assign(ctx.input, found);
    if (material && material.item !== found.item) ctx.input.material = line.material = null;
  }
  if (!line.item) throw { code: 'ITEM_MISSING', params };
  item ??= (await ctx.api.object('erp_item').findOne({ where: { id: line.item } }));
  if (!item) return;
  if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { ...params, item: item.code } };
  if (line.material && (entered('material') || entered('item'))) {
    const issue = await ctx.api.object('erp_material_issue').findOne({ where: { id } });
    const orders = ctx.api.object('erp_work_order');
    const order = issue && (await orders.findOne({ where: { id: issue.work_order } }));
    if (!order) return; // the platform refuses a line of a document that does not exist
    if (material!.work_order !== order.id) {
      const other = await orders.findOne({ where: { id: material!.work_order } });
      throw { code: 'MATERIAL_NOT_OF_ORDER', params: { ...params, document: issue.issue_number, order: order.order_number, other_order: other!.order_number } };
    }
    if (material!.item !== line.item) {
      const other = await ctx.api.object('erp_item').findOne({ where: { id: material!.item } });
      throw { code: 'NOT_THE_MATERIALS_ITEM', params: { ...params, order: order.order_number, item: item.code, other_item: other!.code } };
    }
  }
  if (!line.unit) line.unit = ctx.input.unit = item.base_unit;
  const unit = line.unit === item.base_unit ? undefined : await ctx.api.object('erp_item_unit').findOne({ where: { item: line.item, unit: line.unit } });
  if (!unit) await refuseUnitEntered(ctx, line, item);
  if (isByPerson(ctx)) await heldLineStays(ctx, before, line, item);
  if (!ctx.previous || 'shelf' in ctx.input) {
    const issue = await ctx.api.object('erp_material_issue').findOne({ where: { id }, fields: ['id', 'kind', 'warehouse'] });
    if (issue) await shelfSavedOnLine(ctx, line, { warehouse: issue.warehouse, comesIn: issue.kind === 'return' });
  }
  const { refusal, ...base } = baseQuantity(line, item, unit);
  Object.assign(ctx.input, { base_unit: item.base_unit, ...(refusal ? { base_units_per_unit: null, base_quantity: null } : base) });
};
