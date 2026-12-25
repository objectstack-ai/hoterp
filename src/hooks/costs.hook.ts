import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { costEntryLineSaved, costEntrySaved } from '../logic/costs/entry-drafts.js';
import { movementPosted, orderConfirmed, orderLineDeleted, receiptPosted } from '../logic/costs/posting.js';
import { refusals } from '../posting/refusals.js';

/**
 * What goods cost follows from what is posted: rules 73 to 75 of docs/stages/03/design.md, in the transaction of the posting. A failure undoes the posting, so a receipt never stays without its value rows.
 * They run as the system: whoever posts reads no cost.
 */
const follows = { events: ['afterUpdate' as const], onError: 'abort' as const, runAs: 'system' as const, capabilities: ['api.read' as const, 'api.write' as const], timeoutMs: 30_000 };
/** The last write of Post, and of Reverse on the reversal. */
const JUST_POSTED = "has(record.posted_at) && record.posted_at != null && (!has(previous.posted_at) || previous.posted_at == null)";

export const ValuePostedReceipt = defineHook({
  ...follows, name: 'erp_receipt_valued', label: 'What was received has a cost', object: 'erp_purchase_receipt', condition: { dialect: 'cel', source: JUST_POSTED }, handler: receiptPosted,
});
export const ValuePostedMovement = defineHook({
  ...follows, name: 'erp_movement_valued', label: 'What came in without an order has a cost', object: 'erp_stock_movement',
  condition: { dialect: 'cel', source: `record.movement_type == 'receipt' && ${JUST_POSTED}` }, handler: movementPosted,
});
export const KeepCostOfConfirmedOrder = defineHook({
  ...follows, name: 'erp_order_cost_kept', label: 'A confirmed purchase order keeps its cost and exchange rate', object: 'erp_purchase_order',
  condition: P`has(record.revision) && record.revision != null && (!has(previous.revision) || previous.revision != record.revision)`, handler: orderConfirmed,
  refusals: refusals('EXCHANGE_RATE_MISSING'),
});
export const DeleteCostOfOrderLine = defineHook({
  ...follows, events: ['beforeDelete'], name: 'erp_order_cost_deleted', label: 'The cost of an order line goes with it', object: 'erp_purchase_order_line',
  condition: P`has(previous.confirmed) && previous.confirmed == true`, handler: orderLineDeleted,
});

/** Rule 8 for cost entries. The status is read-only for a person, so these run as the system. */
const draft = { runAs: 'system' as const, events: ['beforeInsert' as const, 'beforeUpdate' as const, 'beforeDelete' as const], capabilities: ['api.read' as const, 'api.write' as const] };
export const KeepCostEntryWithDraft = defineHook({
  ...draft, name: 'erp_cost_entry_of_draft', label: 'A cost entry changes only while it is a draft', object: 'erp_cost_entry', events: ['beforeUpdate', 'beforeDelete'],
  condition: P`record.last_line_number == previous.last_line_number`, handler: costEntrySaved, timeoutMs: 5_000, refusals: refusals('JUST_POSTED'),
});
export const KeepCostEntryLineWithDraft = defineHook({
  ...draft, name: 'erp_cost_entry_line_of_draft', label: 'A line changes only while its cost entry is a draft', object: 'erp_cost_entry_line',
  condition: P`previous != null || record.line_number == null`, handler: costEntryLineSaved, timeoutMs: 30_000, refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY'),
});
