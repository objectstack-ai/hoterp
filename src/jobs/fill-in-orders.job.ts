import { defineJob } from '@objectstack/spec';
import { fillInOrders } from '../logic/orders/fill-in-orders.js';

/** Receipts, deliveries and bills from before their lines named the order are on its page, with their status, like everything after them. From the second run on it finds nothing and only asks. */
export const FillInOrders = defineJob({
  name: 'erp_fill_in_orders',
  label: 'Fill In the Orders of Lines',
  description: 'After an upgrade: writes on the lines of older receipts, deliveries and bills which order they belong to, and the status of the document, and marks the lines of purchase orders and receipts that are for outside work.',
  schedule: { type: 'cron', expression: '*/10 * * * *' },
  timeoutMs: 600_000,
  handler: fillInOrders,
  capabilities: ['api.read', 'api.write'],
});
