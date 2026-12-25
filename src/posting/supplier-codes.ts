import type { PURCHASE_ORDER } from './drafts.js';
export const SUPPLIER_CODES = `
const supplierCodes = async (supplier, items) => {
  const codes = new Map();
  const wanted = supplier ? [...new Set(items)] : [];
  for (let i = 0; i < wanted.length; i += 100)
    for (const { item, supplier_code } of await ctx.api.object('erp_supplier_item').find({ where: { supplier, item: { $in: wanted.slice(i, i + 100) } }, limit: 100 }))
      codes.set(item, supplier_code || null);
  return codes;
};
`;

/** For the line hook, after `itemOfLine`: a new line, and one that gets another item, takes the code of today. Confirm takes it again for all lines. */
export const supplierCodeOnLine = ({ object, field }: typeof PURCHASE_ORDER) => `
      if (item && (!before || line.item !== before.item)) {
        const order = await ctx.api.object('${object}').findOne({ where: { id: line.${field} } });
        ctx.input.supplier_code = (await supplierCodes(order?.supplier, [item.id])).get(item.id) ?? null;
      }
`;
