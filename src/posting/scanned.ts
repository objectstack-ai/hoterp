import type { DELIVERY, PURCHASE_RECEIPT } from './drafts.js';

/**
 * A barcode on the line of a receipt or a delivery picks the order line. Source text for the hooks of the lines, after `lineOfDraft` and before
 * `itemOfOrderLine`, which then takes the item and the base unit from the order line. ⛔ Never copy it by hand.
 *
 * It is looked up as in stage 1: without spaces around it, among the items and then their other units. It gives the unit, and the field is emptied. Another
 * unit that is entered with it is refused, because nobody would see which of the two was taken. The grid fills in the unit of an order line that is
 * chosen, so that unit too. A barcode alone on a saved line is a scan over it, and its unit replaces what the line had. A line
 * that names an order line keeps it, and a barcode of another item is refused there: a box scanned over a saved line must not move that line to another
 * order. For a line that names none it is, of the order lines with that item:
 *
 * 1. that of the first line of the document;
 * 2. but for a return, the first that is open on a confirmed order of this customer or supplier, by order number and line number. Those for the
 *    warehouse of the document come before all others.
 */
export const orderLineOfBarcode = ({ object, field }: typeof DELIVERY | typeof PURCHASE_RECEIPT) => {
  const [order, party] = field === 'delivery' ? ['sales_order', 'customer'] : ['purchase_order', 'supplier'];
  return `
      const barcode = ctx.event !== 'beforeDelete' && typeof line.scanned_barcode === 'string' && line.scanned_barcode.trim(); // what is not a text the platform refuses
      if (barcode !== false) ctx.input.scanned_barcode = null;
      if (barcode) {
        const where = { barcode };
        const scannedItem = await ctx.api.object('erp_item').findOne({ where });
        const scannedUnit = scannedItem ? null : await ctx.api.object('erp_item_unit').findOne({ where });
        const params = { line: String(line.line_number), barcode };
        if (!scannedItem && !scannedUnit) throw { code: 'BARCODE_UNKNOWN', params };
        const item = scannedItem ? scannedItem.id : scannedUnit.item;
        const OrderLine = ctx.api.object('erp_${order}_line');
        const chosen = line.order_line && (await OrderLine.findOne({ where: { id: line.order_line } }));
        if (chosen && chosen.item !== item) {
          const codes = await ctx.api.object('erp_item').find({ where: { id: { $in: [item, chosen.item] } }, fields: ['id', 'code'], limit: 2 });
          const codeOf = (id) => codes.find((one) => one.id === id)?.code;
          throw { code: 'BARCODE_OF_ANOTHER_ITEM', params: { ...params, item: codeOf(item), named_item: codeOf(chosen.item) } };
        }
        const unit = scannedItem ? scannedItem.base_unit : scannedUnit.unit;
        if (line.unit && line.unit !== ctx.previous?.unit && line.unit !== unit) {
          const { code } = scannedItem || (await ctx.api.object('erp_item').findOne({ where: { id: item } }));
          throw { code: 'BARCODE_OF_ANOTHER_UNIT', params: { ...params, item: code, unit, named_unit: String(line.unit) } };
        }
        const pick = async () => {
          const others = await ctx.api.object('${object}_line').find({ where: { ${field}: id, item }, fields: ['id', 'order_line'], orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });
          const other = others.find((one) => one.order_line);
          if (other) return other.order_line;
          const document = await ctx.api.object('${object}').findOne({ where: { id } });
          if (!document) return line.order_line; // the platform refuses a line of a document that does not exist
          const open = [];
          const numbers = new Map();
          for (let page; document.kind !== 'return' && (!page || page.length === 1000); open.push(...page)) {
            page = await OrderLine.find({
              where: { ${party}: document.${party}, item, open_quantity: { $gt: 0 }, ...(page ? { id: { $gt: page[page.length - 1].id } } : {}) },
              fields: ['id', '${order}', 'warehouse', 'line_number'], orderBy: [{ field: 'id', order: 'asc' }], limit: 1000,
            });
            const theirs = { ${party}: document.${party}, status: 'confirmed', id: { $in: [...new Set(page.map((one) => one.${order}))] } };
            const orders = page.length ? await ctx.api.object('erp_${order}').find({ where: theirs, fields: ['id', 'order_number'], limit: 1000 }) : [];
            for (const { id, order_number } of orders) numbers.set(id, order_number);
          }
          const elsewhere = (one) => (one.warehouse === document.warehouse ? 0 : 1);
          const [first] = open.filter((one) => numbers.has(one.${order})).sort((a, b) => {
            const [one, other] = [numbers.get(a.${order}), numbers.get(b.${order})];
            return elsewhere(a) - elsewhere(b) || (one < other ? -1 : one > other ? 1 : a.line_number - b.line_number);
          });
          if (first) return first.id;
          const whose = await ctx.api.object('erp_${party}').findOne({ where: { id: document.${party} } });
          throw { code: 'BARCODE_NOT_ORDERED', params: { ...params, party: whose.code } };
        };
        if (!chosen) line.order_line = ctx.input.order_line = await pick();
        line.unit = ctx.input.unit = unit;
      }
`;
};
