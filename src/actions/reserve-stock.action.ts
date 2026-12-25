import { P } from '@objectstack/spec';
import { defineAction } from '@objectstack/spec/ui';
import { SALES_ORDER } from '../posting/drafts.js';
import { ORDER_BUTTON_REFUSALS, orderButtonBody } from '../posting/order-buttons.js';
import { refusals } from '../posting/refusals.js';

/** Rule 41, whatever the day of a line (rule 266 of docs/stages/05/design.md). The order is taken by a write that changes how it reserves, so that a Reopen or a posting under way is over or waits. */
const RESERVE = `
const id = pressedOn('erp_reserve_stock');
const openLines = () => Line.find({ where: { sales_order: id, open_quantity: { $gt: 0 } }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 1000 });

if (ctx.record.status === 'confirmed') await createMissingBalances([], placesOf(await openLines()));
return ctx.api.transaction(async () => {
  const order = await takeOwn(id, [['confirmed', 'confirmed']]);
  const today = String(order.today).slice(0, 10);
  if (order.reserve_stock !== 'when_confirmed') await Order.update({ id, reserve_stock: 'when_confirmed', reserve_days_ahead: await daysAhead() });
  const lines = await openLines();
  await lockStock(placesOf(lines), today);
  for (const { line, reserved } of await shareFree(lines, today)) await Line.update({ id: line.id, reserved_quantity: fromWhole(reserved) });
}, { require: true });
`;

/** Sales and the stock manager. */
export const ReserveStock = defineAction({
  name: 'erp_reserve_stock',
  label: 'Reserve',
  objectName: 'erp_sales_order',
  icon: 'lock',
  type: 'script',
  order: 3,
  locations: ['record'],
  requiredPermissions: ['erp_reserve_stock'],
  visible: P`record.status == 'confirmed'`,
  description: 'Takes what is free for the open lines of this order, and from now on the rest when its turn comes.',
  successMessage: '{{ record.order_number }} has what was free.',
  refreshAfter: true,
  refusals: refusals(...ORDER_BUTTON_REFUSALS),
  body: orderButtonBody(SALES_ORDER, RESERVE),
});
