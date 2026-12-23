import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/**
 * A barcode has one answer, across items and their other units.
 *
 * Not built yet: it lets every unit through.
 */
export const KeepBarcodeUnique = defineHook({
  name: 'erp_item_unit_barcode',
  label: 'A barcode belongs to one item or unit',
  object: 'erp_item_unit',
  events: ['beforeInsert', 'beforeUpdate'],
  refusals: refusals('BARCODE_TAKEN'),
  body: { language: 'js', source: 'return;', capabilities: ['api.read'], timeoutMs: 5_000 },
});
