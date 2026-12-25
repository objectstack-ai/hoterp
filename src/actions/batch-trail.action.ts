import { defineAction } from '@objectstack/spec/ui';
import { OTHER_REASON, RECEIPT_REASONS } from '../objects/stock-reasons.js';
import { DAYS } from '../posting/days.js';
import { QUANTITIES } from '../posting/quantities.js';
import { refusals } from '../posting/refusals.js';
import { BATCH_TRAIL } from '../production/batch-trail.js';

/**
 * Rules 122 and 123, with the deliveries and receipts of stage 2. Both lists are worked out when the button is pressed, and shown as tables (`resultDialog`),
 * because no page can work out a list in 19.0.0. A reason is a table of its own: a cell shows what the body answers, and a body has no word for it in the language
 * of the reader.
 *
 * An action body has the system's rights. So it checks for the caller that they may see the batch, which the platform read as the caller for `ctx.record`, and
 * that they hold the capability.
 */
const tracing = (source: string) => ({
  refusals: refusals('DOCUMENT_NOT_FOUND', 'NOT_ALLOWED'),
  body: {
    language: 'js' as const,
    source: `${QUANTITIES}${DAYS}${BATCH_TRAIL}
if (!ctx.user || !ctx.record || ctx.recordLoadDenied) throw { code: 'DOCUMENT_NOT_FOUND' };
if (!(ctx.user.systemPermissions ?? []).includes('erp_trace_batches')) throw { code: 'NOT_ALLOWED' };
const batch = await ctx.api.object('erp_batch').findOne({ where: { id: ctx.recordId } });
if (!batch) throw { code: 'DOCUMENT_NOT_FOUND' };
${source}`,
    capabilities: ['api.read' as const],
    timeoutMs: 30_000,
  },
});

const table = (path: string, label: string, columns: Record<string, string>) => ({
  path, label, format: 'table' as const, columns: Object.entries(columns).map(([name, title]) => ({ path: name, label: title })),
});
const moved = (path: string, label: string, party: 'Customer' | 'Supplier') =>
  table(path, label, { date: 'Date', party, item: 'Item', batch: 'Batch', quantity: 'Quantity', document: 'Document' });
const orders = table('orders', 'Work Orders', { level: 'Level', order: 'Work Order', item: 'Item', batch: 'Batch', used: 'Used', made: 'Made' });
/** Rule 215 of docs/stages/06-quality/design.md. There only when one of the batches on the list is blocked. */
const blocked = table('blocked', 'These Are Blocked', { item: 'Item', batch: 'Batch', since: 'Blocked On', why: 'Why' });

export const WhereDidItGo = defineAction({
  name: 'erp_where_did_it_go',
  label: 'Where Did It Go',
  objectName: 'erp_batch',
  icon: 'move-right',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_trace_batches'],
  description: 'Lists the work orders that used this batch, what they made, and so on, and to whom it was sold.',
  ai: {
    exposed: true,
    requiresConfirmation: false,
    description:
      'Lists level by level which work orders used a batch and what they made of it, and every sale and sample of the batch and of the batches made from it, with customer, date and quantity. Under blocked are those of the batches that nobody may use, and why. Level 1 used the batch itself. Quantities are in the base unit of the item. Changes nothing.',
  },
  resultDialog: {
    title: 'Where Did It Go',
    description: 'Level 1 used this batch, level 2 used what level 1 made, and so on. Quantities are in the base unit of the item. What came back or was reversed is not counted.',
    acknowledge: 'Close',
    fields: [blocked, moved('sold', 'Sold', 'Customer'), moved('samples', 'Given as a Sample', 'Customer'), orders],
  },
  ...tracing(`
const trail = await follow(batch, 'where_it_went');
const out = await movedRows(trail, 'out', ['sale', 'sample'], { erp_stock_movement: 'customer', erp_delivery: 'customer' });
const because = (wanted) => out.filter(({ reason }) => reason === wanted).map(({ reason, ...row }) => row);
const samples = because('sample');
return { ...(await blockedOf(trail)), sold: because('sale'), ...(samples.length ? { samples } : {}), orders: await orderRows(trail) };
`),
});

/** One table for each reason of a receipt. Only *Bought* is there also when it is empty, as *Sold* is on the other list. */
const RECEIVED: Record<string, string> = {
  purchase: 'Bought',
  made: 'Made without a Work Order: Nobody Recorded from What',
  opening_stock: 'Opening Stock',
  found: 'Found',
  brought_back: 'Brought Back',
  returned_by_customer: 'Returned by a Customer',
  other: 'Received for Another Reason',
};
const REASONS = [...RECEIPT_REASONS, OTHER_REASON].map(({ value }) => value);

export const WhatIsInIt = defineAction({
  name: 'erp_what_is_in_it',
  label: 'What Is in It',
  objectName: 'erp_batch',
  icon: 'move-left',
  type: 'script',
  locations: ['record'],
  requiredPermissions: ['erp_trace_batches'],
  description: 'Lists the work orders that made this batch, what they used, and so on, and which supplier it came from.',
  ai: {
    exposed: true,
    requiresConfirmation: false,
    description:
      'Lists level by level which work orders made a batch and what they used, and every receipt of the batch and of the batches in it, by reason, with supplier, date and quantity. Under blocked are those of the batches that nobody may use, and why. Level 1 made the batch itself. Under made are receipts without a work order: nobody recorded what the goods were made from. Quantities are in the base unit of the item. Changes nothing.',
  },
  resultDialog: {
    title: 'What Is in It',
    description: 'Level 1 made this batch, level 2 made what level 1 used, and so on. Quantities are in the base unit of the item. What came back from production or was reversed is not counted.',
    acknowledge: 'Close',
    fields: [blocked, orders, ...Object.entries(RECEIVED).map(([reason, label]) => moved(`received.${reason}`, label, 'Supplier'))],
  },
  ...tracing(`
const trail = await follow(batch, 'what_is_in_it');
const received = { purchase: [] };
for (const { reason, ...row } of await movedRows(trail, 'in', ${JSON.stringify(REASONS)}, { erp_stock_movement: 'supplier', erp_purchase_receipt: 'supplier' })) (received[reason] ??= []).push(row);
return { ...(await blockedOf(trail)), orders: await orderRows(trail), received };
`),
});
