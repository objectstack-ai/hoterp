import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * A barcode has one answer, across items and their other units. And an item's other unit is not its base unit.
 *
 * Not built yet: it lets every unit through.
 */
export const KeepItemUnit = defineHook({
  name: 'erp_item_unit',
  label: 'A unit differs from the base unit, and its barcode belongs to nothing else',
  object: 'erp_item_unit',
  events: ['beforeInsert', 'beforeUpdate'],
  refusals: refusals('BARCODE_TAKEN', 'UNIT_IS_BASE_UNIT'),
  body: { language: 'js', source: 'return;', capabilities: ['api.read'], timeoutMs: 5_000 },
});
