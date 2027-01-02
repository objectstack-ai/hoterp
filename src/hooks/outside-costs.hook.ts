import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { outsideBillPosted, outsideBillReversed } from '../logic/costs/bills.js';
import { outsideCancelled, outsideConfirmed, outsideDecided, outsideLineDeleted, outsideReceived } from '../logic/costs/outside-posting.js';

/**
 * What outside work costs follows from what is posted: rules 291 and 292 of docs/stages/05/design.md, in the transaction of the posting, as for goods in costs.hook.ts. Hooks of their own, because few documents need
 * them and those for goods have nearly the size that a hook may have. After those, which keep what a line of a purchase order costs.
 */
const follows = {
  events: ['afterUpdate' as const], priority: 200, onError: 'abort' as const, runAs: 'system' as const, capabilities: ['api.read' as const, 'api.write' as const], timeoutMs: 30_000,
};
/** The last write of Post, and of Reverse on the reversal. */
const JUST_POSTED = P`has(record.posted_at) && record.posted_at != null && (!has(previous.posted_at) || previous.posted_at == null)`;

export const ValueReceivedOutsideWork = defineHook({
  ...follows, name: 'erp_outside_work_received', label: 'Outside work that was received has a cost', object: 'erp_purchase_receipt', condition: JUST_POSTED, handler: outsideReceived,
});
export const ValueConfirmedOutsideWork = defineHook({
  ...follows, name: 'erp_outside_work_confirmed', label: 'Outside work costs what its order says', object: 'erp_purchase_order',
  condition: P`has(record.revision) && record.revision != null && (!has(previous.revision) || previous.revision != record.revision)`, handler: outsideConfirmed,
});
export const ExpectWithoutCancelledOrder = defineHook({
  ...follows, name: 'erp_outside_work_cancelled', label: 'A cancelled order says nothing about what outside work costs', object: 'erp_purchase_order',
  condition: P`record.status == 'cancelled' && previous.status != 'cancelled'`, handler: outsideCancelled,
});
export const ExpectWithoutDeletedLine = defineHook({
  ...follows, events: ['beforeDelete'], name: 'erp_outside_work_line_deleted', label: 'A deleted line says nothing about what outside work costs', object: 'erp_purchase_order_line',
  condition: P`has(previous.confirmed) && previous.confirmed == true && has(previous.work_order_operation) && previous.work_order_operation != null`, handler: outsideLineDeleted,
});
export const ValueBilledOutsideWork = defineHook({
  ...follows, name: 'erp_outside_work_billed', label: 'What a supplier billed is what outside work costs', object: 'erp_purchase_bill', condition: JUST_POSTED, handler: outsideBillPosted,
});
export const ValueOutsideWorkOfReversedBill = defineHook({
  ...follows, events: ['afterInsert'], name: 'erp_outside_work_bill_reversed', label: 'A reversed bill is no longer what outside work costs', object: 'erp_purchase_bill',
  condition: P`has(record.reverses) && record.reverses != null`, handler: outsideBillReversed,
});
/** Rule 213 of docs/stages/06-quality/design.md. Scrap of goods in stock posts an issue, and is no outside work. */
export const ValueScrappedOutsideWork = defineHook({
  ...follows, events: ['afterInsert', 'afterUpdate'], name: 'erp_outside_work_scrapped', label: 'Pieces that a decision scrapped are not paid', object: 'erp_hold_decision',
  condition: P`record.decision == 'scrap' && (!has(record.document_record) || record.document_record == null) && (previous == null || record.taken_back != previous.taken_back)`, handler: outsideDecided,
});
