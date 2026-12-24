import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { SALES_ORDER } from '../posting/drafts.js';
import { ORDER_BUTTON_REFUSALS, orderButtonBody } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';
import { TICKED, TICKED_ROWS } from './ticked.js';

/**
 * Rule 41: the lines give back what they hold, and their orders reserve by hand from then on, or the job of rule 43 would take it again. What is given
 * back is free for others as soon as this is done. It needs no lock on the stock: whoever reads in between still counts it as reserved.
 */
const RELEASE = `
const release = async (lines, orders) => {
  for (const { id, first_confirmed_at, order_number, reserve_stock } of orders) {
    if (!first_confirmed_at) refuseState({ order_number, status: 'draft' });
    if (reserve_stock !== 'by_hand') await Order.update({ id, reserve_stock: 'by_hand' });
  }
  for (const { id, reserved_quantity } of lines) if (whole(reserved_quantity)) await Line.update({ id, reserved_quantity: 0 });
};
`;

/** Sales and the stock manager. */
export const ReleaseStock = defineAction({
  name: 'erp_release_stock',
  label: 'Release',
  objectName: 'erp_sales_order',
  icon: 'lock-open',
  type: 'script',
  order: 8,
  locations: ['record'],
  requiredPermissions: ['erp_reserve_stock'],
  visible: P`record.status == 'confirmed' || (record.status == 'draft' && record.first_confirmed_at != null)`,
  confirmText: 'Give back everything that is reserved for {{ record.order_number }}? It takes nothing by itself any more.',
  successMessage: 'Nothing is reserved for {{ record.order_number }} any more.',
  refreshAfter: true,
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  body: orderButtonBody(SALES_ORDER, `${RELEASE}
const id = pressedOn('erp_reserve_stock');
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['confirmed', 'confirmed'], ['draft', 'draft']]);
  await release(await Line.find({ where: { sales_order: id, reserved_quantity: { $gt: 0 } }, limit: 1000 }), [order]);
}, { require: true });
`),
});

export const ReleaseLines = defineAction({
  name: 'erp_release_lines',
  label: 'Release',
  objectName: 'erp_sales_order_line',
  icon: 'lock-open',
  type: 'script',
  ...TICKED_ROWS,
  requiredPermissions: ['erp_reserve_stock'],
  visible: P`record.reserved_quantity > 0`,
  description: 'Gives back what is reserved for the ticked lines.',
  successMessage: 'What was reserved for these lines is free.',
  refreshAfter: true,
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  body: orderButtonBody(SALES_ORDER, `${TICKED}${RELEASE}
mayPressOn(ticked, 'erp_reserve_stock');
return ctx.api.transaction(async () => {
  const lines = await takeTicked(ticked, ['confirmed', 'draft']);
  await release(lines, new Map(lines.map(({ order }) => [order.id, order])).values());
}, { require: true });
`),
});
