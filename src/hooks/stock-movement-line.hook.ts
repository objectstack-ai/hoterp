import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8: a line's change writes to its movement, on condition that the movement is still a draft, in one transaction with
 * the line. So the movement and the ledger never differ when a line is changed while someone posts.
 * It also fills the line in. The line grid gives each row a position, counted from 0, which is its number less one; a line with neither
 * becomes the last one. The grid saves its rows together, so that none of them sees the others here. A barcode is looked up among the
 * items and then their other units, sets item and unit, and is emptied. A line without a unit is in the item's base unit. A line with
 * neither item nor barcode is refused here, because the platform would complain about the missing unit first, in words for a
 * developer. Only a receipt has a unit cost.
 * Base units per unit and base quantity are computed here as the line is saved, so that posting writes only the lines where they
 * have changed since. They stay empty on a line that posting will refuse. How this was measured: docs/stages/01/trials.md.
 *
 * An action that writes lines with both already computed skips this hook by its `condition`, which saves a sandbox for each line.
 */
export const KeepMovementLineWithDraft = defineHook({
  name: 'erp_movement_line_of_draft',
  label: 'A line changes only while its movement is a draft',
  object: 'erp_stock_movement_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity)`,
  runAs: 'system', // the status of the movement is read-only for a person
  refusals: refusals('JUST_POSTED', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'COST_NOT_ON_RECEIPT'),
  body: {
    language: 'js',
    source: `${QUANTITIES}
      const Movement = ctx.api.object('erp_stock_movement');
      if (ctx.user && !ctx.session?.isSystem) {
        for (const id of new Set([ctx.input?.stock_movement, ctx.previous?.stock_movement].filter(Boolean))) {
          if ((await Movement.update({ status: 'draft' }, { multi: true, where: { id, status: 'draft' } })) === 1) continue;
          const movement = await Movement.findOne({ where: { id } });
          if (movement) throw { code: 'JUST_POSTED', params: { document: movement.movement_number } };
        }
      }
      if (ctx.event === 'beforeDelete') return;

      const line = { ...ctx.previous, ...ctx.input };
      const Item = ctx.api.object('erp_item');
      const Unit = ctx.api.object('erp_item_unit');
      const { position } = ctx.input;
      if (position != null && position !== ctx.previous?.position) line.line_number = position + 1;
      else if (!(line.line_number > 0) && line.stock_movement) {
        // One after another: the write above holds the movement.
        const [last] = await ctx.api.object('erp_stock_movement_line')
          .find({ where: { stock_movement: line.stock_movement }, orderBy: [{ field: 'line_number', order: 'desc' }], fields: ['line_number'], limit: 1 });
        line.line_number = (last ? last.line_number : 0) + 1;
      }
      ctx.input.line_number = line.line_number;
      ctx.input.position = line.line_number - 1;
      const params = { line: String(line.line_number) };
      let item;
      if (line.barcode) {
        const where = { barcode: line.barcode };
        item = await Item.findOne({ where });
        const unit = item ? null : await Unit.findOne({ where });
        if (!item && !unit) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode: line.barcode } };
        line.item = ctx.input.item = item ? item.id : unit.item;
        line.unit = ctx.input.unit = item ? item.base_unit : unit.unit;
        ctx.input.barcode = null;
      }
      if (!line.item) throw { code: 'ITEM_MISSING', params };
      if (ctx.input.unit_cost != null) {
        const movement = await Movement.findOne({ where: { id: line.stock_movement } });
        if (movement && movement.movement_type !== 'receipt') throw { code: 'COST_NOT_ON_RECEIPT', params };
      }
      item = item || (await Item.findOne({ where: { id: line.item } }));
      if (!item) return; // the platform refuses a line of an item that does not exist
      if (!line.unit) line.unit = ctx.input.unit = item.base_unit;
      const unit = line.unit === item.base_unit ? undefined : await Unit.findOne({ where: { item: line.item, unit: line.unit } });
      const base = baseQuantity(line, item, unit);
      ctx.input.base_units_per_unit = base.refusal ? null : base.base_units_per_unit;
      ctx.input.base_quantity = base.refusal ? null : base.base_quantity;
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
