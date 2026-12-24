import { defineHook } from '@objectstack/spec/data';
import { refusals } from '../posting/refusals.js';

/** A barcode has one answer, across items and their other units. And an item's other unit is not its base unit. */
export const KeepItemUnit = defineHook({
  name: 'erp_item_unit',
  label: 'A unit differs from the base unit, and its barcode belongs to nothing else',
  object: 'erp_item_unit',
  events: ['beforeInsert', 'beforeUpdate'],
  refusals: refusals('BARCODE_TAKEN', 'UNIT_IS_BASE_UNIT'),
  body: {
    language: 'js',
    source: `
      const Item = ctx.api.object('erp_item');
      if (typeof ctx.input.barcode === 'string') ctx.input.barcode = ctx.input.barcode.trim() || null;
      const { item: id, unit, barcode } = { ...ctx.previous, ...ctx.input };
      if (!ctx.previous && typeof id === 'string') { // without an item the platform asks for one
        const item = await Item.findOne({ where: { id } });
        if (item && item.base_unit === unit) throw { code: 'UNIT_IS_BASE_UNIT', params: { item: item.code } };
      }
      if (typeof barcode !== 'string' || barcode === ctx.previous?.barcode) return;
      let owner = await Item.findOne({ where: { barcode } });
      if (!owner) {
        const other = await ctx.api.object('erp_item_unit').findOne({ where: { barcode } });
        owner = other && (await Item.findOne({ where: { id: other.item } }));
      }
      if (owner) throw { code: 'BARCODE_TAKEN', params: { barcode, item: owner.code } };
    `,
    capabilities: ['api.read'],
    timeoutMs: 5_000,
  },
});
