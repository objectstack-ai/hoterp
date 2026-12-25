import { defineAction } from '@objectstack/spec/ui';
import { COPIED_WITH_ORDER, TAX_ON_ORDERS, taxOnCopy } from '../money/tax-on-orders.js';
import { COPIED_LINES, COPIED_REFUSALS } from '../outside/ordering.js';
import { PURCHASE_ORDER, SALES_ORDER } from '../posting/drafts.js';
import { ORDER_BUTTON_REFUSALS, orderButtonBody, type OrderSide } from '../posting/order-buttons.js';
import { PRICING } from '../posting/pricing.js';
import { ORDER_LINE_QUANTITY } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { SUPPLIER_CODES } from '../posting/supplier-codes.js';

/** What a copy takes over of the order itself. Its date is today by the default of the field. */
const HEADER = {
  erp_sales_order: ['customer', 'customer_order_number', 'customer_address', 'delivery_address', 'currency', 'warehouse', 'reserve_stock', 'note', ...COPIED_WITH_ORDER.erp_sales_order],
  erp_purchase_order: ['supplier', 'currency', 'warehouse', 'note', ...COPIED_WITH_ORDER.erp_purchase_order],
} as const;

/**
 * Rule 30: a new draft with the lines above zero and their prices, numbered from 1, without line dates, quantities moved or links to other
 * documents. A line without a price gets the one of today, if there is one (rule 28). It refuses nothing that Confirm would refuse, because a copy is
 * there to be corrected. It takes the payment terms, the tax rates and the deposit too (`taxOnCopy`).
 *
 * The lines come with their numbers, so the line hook passes them by. What it would write is written here: base unit, warehouse, amount and total, and
 * for a purchase order what the supplier calls the item today.
 */
const copy = (side: OrderSide, capability: string) => ({
  refusals: refusals(...ORDER_BUTTON_REFUSALS, ...(side.object === 'erp_purchase_order' ? COPIED_REFUSALS : [])),
  body: orderButtonBody(side, `${ORDER_LINE_QUANTITY}${PRICING}${TAX_ON_ORDERS}${side.object === 'erp_purchase_order' ? SUPPLIER_CODES + COPIED_LINES : ''}
const id = pressedOn('${capability}');
return ctx.api.transaction(async () => {
  const original = await Order.findOne({ where: { id } });
  if (!original) throw { code: 'DOCUMENT_NOT_FOUND' };
  const found = [];
  for (let after = 0; ; ) {
    const page = await Line.find({
      where: { ${side.field}: id, quantity: { $gt: 0 }, line_number: { $gt: after } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000,
    });
    found.push(...page);
    if (page.length < 1000) break;
    after = page[page.length - 1].line_number;
  }
  const { kept: lines, answer } = ${side.object === 'erp_purchase_order' ? 'copiedLines(original, found)' : '{ kept: found, answer: {} }'};
  const items = await byId('erp_item', lines.map((line) => line.item));
  const { ${HEADER[side.object].join(', ')} } = original;
  const made = await Order.insert({ ${HEADER[side.object].join(', ')}, last_line_number: lines.length });
  const copies = lines.map(({ item, description, quantity, unit, price, discount, warehouse }, i) => {
    const { base_unit, kind } = items.get(item);
    return {
      ${side.field}: made.id, line_number: i + 1, item, description, quantity, unit, base_unit, price, discount,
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
  const total = totalOf(copies.map((line) => line.amount), made.currency);
  // What the text of src/money/ writes to the order as well.
  const onOrder = {};${taxOnCopy(side)}
  for (const some of inChunks(copies, 100)) await Line.insert(some);
  await Order.update({ id: made.id, total, ...onOrder });
  return { id: made.id, order_number: made.order_number, ...answer };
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
  outcomeMessages: {
    without_outside_work: '{{ result.order_number }} is a new draft without the lines for outside work: {{ result.left_out }}. Order Outside Work on the work orders orders that.',
  },
  onSuccess: { navigate: '/apps/app.objectstack.hoterp/erp_purchase_order/record/${result.id}' },
  ...copy(PURCHASE_ORDER, 'erp_keep_purchase_orders'),
});
