import type { AppRecord, HookContext } from '@objectstack/spec/data';
import { noteChangedBy, refuseWaiting } from '../approvals/waiting.js';
import { isByPerson, type Saves } from '../context.js';
import { partsOfDeletedLine } from '../maintenance/parts.js';
import { heldLineStays } from '../quality/held-line.js';
import { shelfSavedOnLine } from '../shelves/shelf-on-line.js';
import { baseQuantity } from '../quantities.js';
import { refuseUnitEntered } from '../units-entered.js';

type Line = AppRecord<'erp_stock_movement_line'>;
/**
 * Rule 8: a line's change writes to its movement, on condition that the movement is still a draft, in one transaction with
 * the line. So the movement and the ledger never differ when a line is changed while someone posts.
 * It also numbers the line and fills it in. Nobody else sets a number, so none is there twice, however many people add or import lines
 * at once: a line that joins a movement gets the number after the movement's `last_line_number`, and keeps it. The number of a deleted
 * line is not used again. A barcode is looked up, without spaces around it, among the items and then their other units, sets item and unit, and is emptied. On a
 * line that is new, or whose item or unit changes in the same save, it is refused when it belongs to another item or unit than is named there: in a file nobody
 * would see which of the two was taken. A barcode alone on a saved line is a scan over it, and replaces what the line had. A line
 * without a unit is in the item's base unit. A line without a movement, which has no number, or with neither item nor barcode is refused here, because the platform would complain
 * about the missing unit first, in words for a developer. So is a unit that someone enters and the item does not have: the
 * picker in the grid offers every unit there is, so the message says which the item has.
 * A service is refused, because it is never in stock (rule 50).
 * A unit that the item had and lost stays on the line, and posting refuses it. Only a receipt has a unit cost.
 * Base units per unit and base quantity are computed here as the line is saved, so that posting writes only the lines where they
 * have changed since. They stay empty on a line that posting will refuse. How this was measured: docs/stages/01/trials.md.
 *
 * Two people may change one line at once. What the platform read of it before the wait is then out of date, so the line is read again.
 */
export const movementLineSaved = async (ctx: HookContext<'erp_stock_movement_line', Saves>) => {
  const Movement = ctx.api.object('erp_stock_movement');
  const line: Line = { ...ctx.previous, ...ctx.input } as Line;
  const byPerson = isByPerson(ctx);
  const notes: ((before: any) => Promise<void>)[] = [];
  // In one order, or lines that move both ways between two drafts would block each other.
  for (const id of [...new Set([line.stock_movement, ctx.previous?.stock_movement])].filter((id): id is string => Boolean(id)).sort()) {
    const joins = ctx.event !== 'beforeDelete' && id !== ctx.previous?.stock_movement;
    if (!joins && !byPerson) continue;
    for (let tries = 1; ; tries++) {
      const movement = await Movement.findOne({ where: { id } });
      // The platform refuses a new line of a movement that does not exist, and not one that comes back while somebody deletes it.
      if (!movement && (ctx as { restored?: boolean }).restored) throw { code: 'LINE_WITHOUT_DOCUMENT', reason: 'deleted' };
      if (!movement) break;
      const { status, last_line_number } = movement;
      // The lines of a draft go with it, whether it waits or not.
      const canWait = byPerson && !ctx.referentialCascadeDelete;
      if (canWait) await refuseWaiting(ctx, 'erp_stock_movement', movement, 'movement_number');
      const document = movement.movement_number!;
      if (byPerson && status !== 'draft') throw { code: 'JUST_POSTED', params: { document } };
      const last = (last_line_number || 0) + (joins ? 1 : 0);
      if ((await Movement.update({ last_line_number: last }, { multi: true, where: { id, status, last_line_number, ...(canWait ? { approval: movement.approval ?? null } : {}) } })) === 1) {
        if (canWait) notes.push((before) => noteChangedBy(ctx, 'erp_stock_movement', movement, before));
        if (joins) ctx.input.line_number = line.line_number = last;
        break;
      }
      // Someone else was faster: they posted the movement or added a line.
      if (tries === 100) throw { code: 'DOCUMENT_BUSY', params: { document } };
    }
  }
  if (ctx.previous) {
    // Somebody may have changed the line while this waited. From here on ctx.previous is the line as it is now.
    const now = (await ctx.api.object('erp_stock_movement_line').findOne({ where: { id: ctx.previous.id } })) || ctx.previous;
    if (now.stock_movement !== ctx.previous.stock_movement) {
      const { movement_number: document } = (await Movement.findOne({ where: { id: now.stock_movement } }))!;
      throw { code: 'DOCUMENT_BUSY', params: { document: document! } };
    }
    ctx.previous = now;
    Object.assign(line, now, ctx.input);
  }
  for (const note of notes) await note(ctx.previous); // whether it changes anything is seen on the line as it is now
  if (ctx.event === 'beforeDelete') return partsOfDeletedLine(ctx, ctx.previous!.id);
  if (!line.stock_movement) throw { code: 'LINE_WITHOUT_DOCUMENT' };

  const Item = ctx.api.object('erp_item');
  const Unit = ctx.api.object('erp_item_unit');
  const params = { line: String(line.line_number) };
  let item: AppRecord<'erp_item'> | null = null;
  const barcode = typeof line.scanned_barcode === 'string' && line.scanned_barcode.trim(); // what is not a text the platform refuses
  if (barcode) {
    const where = { barcode };
    item = await Item.findOne({ where });
    const other = item ? null : await Unit.findOne({ where });
    if (!item && !other) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode } };
    item = item || (await Item.findOne({ where: { id: other!.item } }))!;
    const found = { item: item.id, unit: other ? other.unit : item.base_unit };
    const changes = (field: 'item' | 'unit') => line[field] && line[field] !== ctx.previous?.[field];
    if (changes('item') || changes('unit')) {
      // The grid sends what has changed only. When the old unit is the base unit of the new item too, the grid may have filled it in.
      const unit = changes('item') && !ctx.input.unit && line.unit === item.base_unit ? null : line.unit;
      const otherItem = line.item && line.item !== found.item;
      if (otherItem || (unit && unit !== found.unit)) {
        const named = line.item && (await Item.findOne({ where: { id: line.item } }));
        if (line.item && !named) return; // the platform refuses a line of an item that does not exist
        const says: Record<string, string> = { ...params, barcode, item: item.code, unit: found.unit };
        if (named) says.named_item = named.code;
        if (unit) says.named_unit = String(unit);
        const reason = !named ? 'unit' : !unit ? 'item' : !otherItem && unit === item.base_unit ? 'base_unit' : undefined;
        throw { code: 'BARCODE_CONTRADICTS', ...(reason ? { reason } : {}), params: says };
      }
    }
    Object.assign(line, found);
    Object.assign(ctx.input, found);
  }
  if (barcode !== false) ctx.input.scanned_barcode = null;
  if (!line.item) throw { code: 'ITEM_MISSING', params };
  if (ctx.input.unit_cost != null && line.stock_movement) {
    const movement = await Movement.findOne({ where: { id: line.stock_movement } });
    if (movement && movement.movement_type !== 'receipt') throw { code: 'COST_NOT_ON_RECEIPT', params };
  }
  item = item || (await Item.findOne({ where: { id: line.item } }));
  if (!item) return; // the platform refuses a line of an item that does not exist
  if (item.kind === 'service') throw { code: 'SERVICE_NOT_IN_STOCK', reason: 'line', params: { ...params, item: item.code } };
  const joins = line.stock_movement !== ctx.previous?.stock_movement;
  if (joins || 'shelf' in ctx.input || 'to_shelf' in ctx.input) {
    const movement = await Movement.findOne({ where: { id: line.stock_movement } });
    if (!movement) return; // the platform refuses a line of a movement that does not exist
    const { movement_type, from_warehouse, to_warehouse } = movement;
    const comesIn = movement_type === 'receipt';
    await shelfSavedOnLine(ctx, line, { warehouse: comesIn ? to_warehouse : from_warehouse, comesIn, ...(movement_type === 'transfer' ? { to: to_warehouse } : {}) }, { joins });
  }
  if (!line.unit) line.unit = ctx.input.unit = item.base_unit;
  const unit = line.unit === item.base_unit ? undefined : await Unit.findOne({ where: { item: line.item, unit: line.unit } });
  if (!unit) await refuseUnitEntered(ctx, line, item);
  if (byPerson) await heldLineStays(ctx, ctx.previous, line, item);
  const base = baseQuantity(line as Line & { line_number: number }, item, unit);
  ctx.input.base_units_per_unit = base.refusal ? null : base.base_units_per_unit;
  ctx.input.base_quantity = base.refusal ? null : base.base_quantity;
};
