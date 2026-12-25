import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { partsOfDeletedLine } from '../maintenance/parts.js';
import { UNIT_WORDS } from '../mappings/units.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { UNIT_ENTERED } from '../posting/units-entered.js';

/**
 * Rule 8: a line's change writes to its movement, on condition that the movement is still a draft, in one transaction with
 * the line. So the movement and the ledger never differ when a line is changed while someone posts.
 * It also numbers the line and fills it in. Nobody else sets a number, so none is there twice, however many people add or import lines
 * at once: a line that joins a movement gets the number after the movement's `last_line_number`, and keeps it. The number of a deleted
 * line is not used again. A barcode is looked up, without spaces around it, among the items and then their other units, sets item and unit, and is emptied. On a
 * line that is new, or whose item or unit changes in the same save, it is refused when it belongs to another item or unit than is named there: in a file nobody
 * would see which of the two was taken. A barcode alone on a saved line is a scan over it, and replaces what the line had. A line
 * without a unit is in the item's base unit. A line without a movement, which has no number, or with neither item nor barcode is refused here, because the platform would complain
 * about the missing unit first, in words for a developer. So is a unit that someone enters and the item does not have, such as the word
 * "box": the grid of 19.0.0 has no picker for it (objectstack-ai/objectstack#44333), so the message names the codes of the item's units.
 * A service is refused, because it is never in stock (rule 50).
 * A unit that the item had and lost stays on the line, and posting refuses it. Only a receipt has a unit cost.
 * Base units per unit and base quantity are computed here as the line is saved, so that posting writes only the lines where they
 * have changed since. They stay empty on a line that posting will refuse. How this was measured: docs/stages/01/trials.md.
 *
 * Two people may change one line at once. What the platform read of it before the wait is then out of date, so the line is read again.
 *
 * An action that inserts lines with a base quantity, or changes one or the date for a machine, skips this hook by its `condition`, which saves
 * a sandbox of 30 ms for each line. What it then writes itself: src/posting/posting.ts. A person cannot skip it: these fields are read-only,
 * and the platform takes them out of what a person writes before it evaluates the condition.
 */
export const KeepMovementLineWithDraft = defineHook({
  name: 'erp_movement_line_of_draft',
  label: 'A line changes only while its movement is a draft',
  object: 'erp_stock_movement_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null ? record.base_quantity == null : (record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity && record.machine_date == previous.machine_date && record.billed_quantity == previous.billed_quantity && record.to_bill_quantity == previous.to_bill_quantity)`,
  runAs: 'system', // the status of the movement is read-only for a person
  refusals: refusals('JUST_POSTED', 'DOCUMENT_BUSY', 'LINE_WITHOUT_DOCUMENT', 'ITEM_MISSING', 'BARCODE_UNKNOWN', 'BARCODE_CONTRADICTS', 'COST_NOT_ON_RECEIPT', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK'),
  body: {
    language: 'js',
    source: `${QUANTITIES}${UNIT_ENTERED}
      const Movement = ctx.api.object('erp_stock_movement');
      const line = { ...ctx.previous, ...ctx.input };
      const byPerson = ctx.user && !ctx.session?.isSystem;
      // In one order, or lines that move both ways between two drafts would block each other.
      for (const id of [...new Set([line.stock_movement, ctx.previous?.stock_movement].filter(Boolean))].sort()) {
        const joins = ctx.event !== 'beforeDelete' && id !== ctx.previous?.stock_movement;
        if (!joins && !byPerson) continue;
        for (let tries = 1; ; tries++) {
          const movement = await Movement.findOne({ where: { id } });
          if (!movement) break; // the platform refuses a line of a movement that does not exist
          const { status, last_line_number, movement_number: document } = movement;
          if (byPerson && status !== 'draft') throw { code: 'JUST_POSTED', params: { document } };
          const last = (last_line_number || 0) + (joins ? 1 : 0);
          if ((await Movement.update({ last_line_number: last }, { multi: true, where: { id, status, last_line_number } })) === 1) {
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
          const { movement_number: document } = await Movement.findOne({ where: { id: now.stock_movement } });
          throw { code: 'DOCUMENT_BUSY', params: { document } };
        }
        ctx.previous = now;
        Object.assign(line, now, ctx.input);
      }
      if (ctx.event === 'beforeDelete') {${partsOfDeletedLine}        return;
      }
      if (!line.stock_movement) throw { code: 'LINE_WITHOUT_DOCUMENT' };

      const Item = ctx.api.object('erp_item');
      const Unit = ctx.api.object('erp_item_unit');
      const params = { line: String(line.line_number) };
      let item;
      const barcode = typeof line.scanned_barcode === 'string' && line.scanned_barcode.trim(); // what is not a text the platform refuses
      if (barcode) {
        const where = { barcode };
        item = await Item.findOne({ where });
        const other = item ? null : await Unit.findOne({ where });
        if (!item && !other) throw { code: 'BARCODE_UNKNOWN', params: { ...params, barcode } };
        item = item || (await Item.findOne({ where: { id: other.item } }));
        const found = { item: item.id, unit: other ? other.unit : item.base_unit };
        const changes = (field) => line[field] && line[field] !== ctx.previous?.[field];
        if (changes('item') || changes('unit')) {
          // The grid sends what has changed only. When the old unit is the base unit of the new item too, the grid may have filled it in.
          const unit = changes('item') && !ctx.input.unit && line.unit === item.base_unit ? null : line.unit;
          // The word is as good as the code here: box, xbx.
          const words = ${JSON.stringify(UNIT_WORDS)};
          const means = (code) => [String(unit), String(unit).trim().toUpperCase(), words[String(unit).trim().toLowerCase()]].includes(code);
          const otherItem = line.item && line.item !== found.item;
          if (otherItem || (unit && !means(found.unit))) {
            const named = line.item && (await Item.findOne({ where: { id: line.item } }));
            if (line.item && !named) return; // the platform refuses a line of an item that does not exist
            const says = { ...params, barcode, item: item.code, unit: found.unit };
            if (named) says.named_item = named.code;
            if (unit) says.named_unit = String(unit);
            const reason = !named ? 'unit' : !unit ? 'item' : !otherItem && means(item.base_unit) ? 'base_unit' : undefined;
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
      if (!line.unit) line.unit = ctx.input.unit = item.base_unit;
      const unit = line.unit === item.base_unit ? undefined : await Unit.findOne({ where: { item: line.item, unit: line.unit } });
      if (!unit) await refuseUnitEntered(item);
      const base = baseQuantity(line, item, unit);
      ctx.input.base_units_per_unit = base.refusal ? null : base.base_units_per_unit;
      ctx.input.base_quantity = base.refusal ? null : base.base_quantity;
    `,
    capabilities: ['api.read', 'api.write'],
    timeoutMs: 5_000,
  },
});
