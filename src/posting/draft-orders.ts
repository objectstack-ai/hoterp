import { TAX_ON_MADE_ORDERS, TAX_ON_ORDERS } from '../money/tax-on-orders.js';
import { SUPPLIER_CODES } from './supplier-codes.js';

/**
 * What *Order* does on reorder levels and on request lines: rule 47 of docs/stages/02/design.md. The source text goes behind `QUANTITIES`, `READING` and
 * `PRICING`. ⛔ Never copy it by hand.
 *
 * - `chosenSupplier(id, organization)`: the one named in the dialog, or null. Refuses an inactive one.
 * - `isActive(supplier)`: whether an order can go to it.
 * - `makeOrders(bySupplier, suppliers)`: a draft for each supplier, and a further one after 500 lines. `bySupplier` has the lines by the id of the
 *   supplier: item, warehouse, quantity, unit, base unit, `base_units_per_unit` for the price, and the links. Answers order, supplier and lines, for people.
 *
 * The lines pass their hook by. So this gives them what the hook does: number, base unit, price, amount and what the supplier calls the item, and the order
 * its total and last line number. The order itself goes through its hook, which fills in the currency.
 */
export const DRAFT_ORDERS = `${SUPPLIER_CODES}${TAX_ON_ORDERS}
const chosenSupplier = async (id, organization_id) => {
  if (!id) return null;
  const chosen = await ctx.api.object('erp_supplier').findOne({ where: { id } });
  if (!chosen || chosen.organization_id !== organization_id) throw { code: 'DOCUMENT_NOT_FOUND' };
  if (!isActive(chosen)) throw { code: 'NOTHING_TO_ORDER', reason: 'supplier_inactive', params: { supplier: chosen.code } };
  return chosen;
};
const isActive = (supplier) => Boolean(supplier) && supplier.active !== false;
const makeOrders = async (bySupplier, suppliers) => {
  const Order = ctx.api.object('erp_purchase_order');
  const Line = ctx.api.object('erp_purchase_order_line');
  const made = [];
  for (const [supplier, all] of [...bySupplier].sort(([a], [b]) => compare(suppliers.get(a).code, suppliers.get(b).code))) {
    for (const lines of inChunks(all, 500)) {
      const { id } = await Order.insert({ supplier, last_line_number: lines.length });
      const order = await Order.findOne({ where: { id } });
      const prices = await findPrices('erp_purchase_order', order, lines);
      const codes = await supplierCodes(supplier, lines.map((line) => line.item));
      const priced = lines.map(({ base_units_per_unit, ...line }, i) => ({
        ...line, purchase_order: id, line_number: i + 1, supplier_code: codes.get(line.item) ?? null, discount: 0,
        price: prices[i], amount: amountOf({ ...line, price: prices[i] }, order.currency),
      }));
      const total = totalOf(priced.map(({ amount }) => amount), order.currency);
      // What the text of src/money/ writes to the order as well.
      const onOrder = {};${TAX_ON_MADE_ORDERS}
      for (const some of inChunks(priced, 100)) await Line.insert(some);
      await Order.update({ id, total, ...onOrder });
      made.push({ order: order.order_number, supplier: suppliers.get(supplier).name, lines: String(lines.length) });
    }
  }
  return made;
};
`;
