import type { AppRecord } from '@objectstack/spec/data';
import type { LineHook } from '../context.js';

/**
 * The barcode on the line of a stock movement or of a conversion, for its hook: looked up, without spaces around it, among the items and then their other units. It sets item and unit on `line` and in what is
 * saved, and is emptied. On a line that is new, or whose item or unit changes in the same save, it is refused when it belongs to another item or unit than is named there. A barcode alone on a saved line is a scan
 * over it, and replaces what the line had. `before` is the line as it is now, undefined for a new one.
 *
 * Answers the item of the barcode, null without one, and `no such item` when the line names an item that does not exist: that line the platform refuses. The hook declares BARCODE_UNKNOWN and BARCODE_CONTRADICTS.
 */
export const scannedOn = async (ctx: LineHook, line: any, before: any): Promise<AppRecord<'erp_item'> | null | 'no such item'> => {
  const barcode = typeof line.scanned_barcode === 'string' && line.scanned_barcode.trim(); // what is not a text the platform refuses
  if (barcode === false) return null;
  let item: AppRecord<'erp_item'> | null = null;
  if (barcode) {
    const Item = ctx.api.object('erp_item');
    const where = { barcode };
    item = await Item.findOne({ where });
    const other = item ? null : await ctx.api.object('erp_item_unit').findOne({ where });
    const params = { line: String(line.line_number), barcode };
    if (!item && !other) throw { code: 'BARCODE_UNKNOWN', params };
    item ??= (await Item.findOne({ where: { id: other!.item } }))!;
    const found = { item: item.id, unit: other ? other.unit : item.base_unit };
    const changes = (field: 'item' | 'unit') => line[field] && line[field] !== before?.[field];
    if (changes('item') || changes('unit')) {
      // The grid sends what has changed only. When the old unit is the base unit of the new item too, the grid may have filled it in.
      const unit = changes('item') && !ctx.input.unit && line.unit === item.base_unit ? null : line.unit;
      const otherItem = line.item && line.item !== found.item;
      if (otherItem || (unit && unit !== found.unit)) {
        const named = line.item && (await Item.findOne({ where: { id: line.item } }));
        if (line.item && !named) return 'no such item';
        const says: Record<string, string> = { ...params, item: item.code, unit: found.unit };
        if (named) says.named_item = named.code;
        if (unit) says.named_unit = String(unit);
        const reason = !named ? 'unit' : !unit ? 'item' : !otherItem && unit === item.base_unit ? 'base_unit' : undefined;
        throw { code: 'BARCODE_CONTRADICTS', ...(reason ? { reason } : {}), params: says };
      }
    }
    Object.assign(line, found);
    Object.assign(ctx.input, found);
  }
  ctx.input.scanned_barcode = null;
  return item;
};
