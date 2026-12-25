import { defineAction } from '@objectstack/spec/ui';
import { orderTax } from '../money/tax-on-orders.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { PRICING } from '../posting/pricing.js';
import { ORDER_LINE_QUANTITY } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { SUPPLIER_CODES } from '../posting/supplier-codes.js';

/** What a copy takes over of the order itself. Its date is today by the default of the field. */
const HEADER = {
  erp_sales_order: ['customer', 'customer_order_number', 'customer_address', 'delivery_address', 'currency', 'payment_terms', 'deposit_percent', 'warehouse', 'reserve_stock', 'note'],
  erp_purchase_order: ['supplier', 'currency', 'payment_terms', 'warehouse', 'note'],
} as const;

/**
 * Rule 30: a new draft with the lines above zero and their prices, numbered from 1, without line dates, quantities moved or links to other
 * documents. A line without a price gets the one of today, if there is one (rule 28). It refuses nothing that Confirm would refuse, because a copy is
 * there to be corrected.
 *
 * It takes the payment terms, the tax rates and the deposit too, and an order that has none of them has none for a reason. Only that of an order from before orders had them gets what a new
 * order gets (*Upgrading* in docs/stages/03/design.md). The tax is worked out with the percentages of today.
 *
 * The lines come with their numbers, so the line hook passes them by. What it would write is written here: base unit, warehouse, amount and total, and
 * for a purchase order what the supplier calls the item today.
 */
const copy = (side: OrderSide, capability: string) => ({
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  body: orderButtonBody(side, `${ORDER_LINE_QUANTITY}${PRICING}${orderTax(side)}${side.object === 'erp_purchase_order' ? SUPPLIER_CODES : ''}
const id = pressedOn('${capability}');
return ctx.api.transaction(async () => {
  const original = await Order.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const lines = [];
  for (let after = 0; ; ) {
    const page = await Line.find({
      where: { ${side.field}: id, quantity: { $gt: 0 }, line_number: { $gt: after } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000,
    });
    lines.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].line_number;
  }
  const items = await byId('erp_item', lines.map((line) => line.item));
  const party = (await byId('erp_${HEADER[side.object][0]}', [original.${HEADER[side.object][0]}])).get(original.${HEADER[side.object][0]});
  const fromBefore = original.total_with_tax == null;
  const { ${HEADER[side.object].join(', ')} } = original;
  const made = await Order.insert({ ${HEADER[side.object].join(', ')}, last_line_number: lines.length });
  // The hook gives an order without terms those of the customer or supplier.
  if (!fromBefore && !original.payment_terms && made.payment_terms) await Order.update({ id: made.id, payment_terms: null });
  const copies = lines.map(({ item, description, quantity, unit, price, discount, tax_rate, warehouse }, i) => {
    const { base_unit, kind } = items.get(item);
    return {
      ${side.field}: made.id, line_number: i + 1, item, description, quantity, unit, base_unit, price, discount,
      tax_rate: tax_rate || (fromBefore ? rateOfNewLine(party, items.get(item)) : null),
      warehouse: warehouse || (kind === 'service' ? null : original.warehouse),
    };
  });
  const unpriced = copies.filter((line) => line.price == null);
  if (unpriced.length) {
    const units = new Map();
    for (const some of inChunks([...new Set(unpriced.map((line) => line.item))], 100))
      for (const unit of await ctx.api.object('erp_item_unit').find({ where: { item: { $in: some } }, limit: 5000 })) units.set(unit.item + '|' + unit.unit, unit);
    const toPrice = unpriced.map((line) => ({ ...line, base_units_per_unit: baseUnitsOf(line, items.get(line.item), units.get(line.item + '|' + line.unit)) }));
    const prices = await findPrices('${side.object}', { ${HEADER[side.object][0]}, currency: made.currency, order_date: original.today }, toPrice);
    for (const [i, line] of unpriced.entries()) line.price = prices[i];
  }
  for (const line of copies) line.amount = amountOf(line, made.currency);${
    side.object === 'erp_purchase_order' ? `
  const codes = await supplierCodes(made.supplier, copies.map((line) => line.item));
  for (const line of copies) line.supplier_code = codes.get(line.item) ?? null;` : ''
  }
  for (const some of inChunks(copies, 100)) await Line.insert(some);
  const total = totalOf(copies.map((line) => line.amount), made.currency);
  await Order.update({ id: made.id, total, ...(await taxOfOrder(taxedByRate(copies, made.currency), total, made)) });
  return { id: made.id, order_number: made.order_number };
}, { require: true });
`),
});

export const CopySalesOrder = defineAction({
  name: 'erp_copy_sales_order',
  label: 'Copy',
  objectName: 'erp_sales_order',
  icon: 'copy',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_keep_sales_orders'],
  description: 'Makes a new draft with the same lines and prices, dated today.',
  successMessage: '{{ result.order_number }} is a new draft with the same lines.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_sales_order/record/${result.id}' },
  ...copy(SALES_ORDER, 'erp_keep_sales_orders'),
});

export const CopyPurchaseOrder = defineAction({
  name: 'erp_copy_purchase_order',
  label: 'Copy',
  objectName: 'erp_purchase_order',
  icon: 'copy',
  type: 'script',
  order: 10,
  locations: ['record'],
  requiredPermissions: ['erp_keep_purchase_orders'],
  description: 'Makes a new draft with the same lines and prices, dated today.',
  successMessage: '{{ result.order_number }} is a new draft with the same lines.',
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_order/record/${result.id}' },
  ...copy(PURCHASE_ORDER, 'erp_keep_purchase_orders'),
});
