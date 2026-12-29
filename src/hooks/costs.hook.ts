import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { billPosted, billReversed, plainBillPosted, plainBillReversed } from '../logic/costs/bills.js';
import { billOrCreditReversed, creditPosted } from '../logic/costs/credited-short.js';
import { creditChecked, reversalChecked } from '../logic/costs/entries-of-bills.js';
import { costEntryLineSaved, costEntrySaved } from '../logic/costs/entry-drafts.js';
import { conversionReversed, movementPosted, orderConfirmed, orderLineDeleted, receiptPosted } from '../logic/costs/posting.js';
import { refusals } from '../posting/refusals.js';

/**
 * What goods cost follows from what is posted: rules 73 to 76 of docs/stages/03/design.md, in the transaction of the posting. A failure undoes the posting, so a receipt never stays without its value rows.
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
export const ValueReversedConversion = defineHook({
  ...follows, name: 'erp_conversion_reversal_valued', label: 'What was added to a reversed conversion is taken off', object: 'erp_conversion',
  condition: { dialect: 'cel', source: `has(record.reverses) && record.reverses != null && ${JUST_POSTED}` }, handler: conversionReversed,
});
export const KeepCostOfConfirmedOrder = defineHook({
  ...follows, name: 'erp_order_cost_kept', label: 'A confirmed purchase order keeps its cost and exchange rate', object: 'erp_purchase_order',
  condition: P`has(record.revision) && record.revision != null && (!has(previous.revision) || previous.revision != record.revision)`, handler: orderConfirmed,
  refusals: refusals('EXCHANGE_RATE_MISSING'),
});
export const ValueBilledGoods = defineHook({
  ...follows, name: 'erp_bill_valued', label: 'What a supplier billed is what goods cost', object: 'erp_purchase_bill', condition: { dialect: 'cel', source: JUST_POSTED }, handler: billPosted,
});
export const ValuePlainBilledGoods = defineHook({
  ...follows, name: 'erp_plain_bill_valued', label: 'What a supplier billed without an order is what goods cost', object: 'erp_purchase_bill', condition: { dialect: 'cel', source: JUST_POSTED }, handler: plainBillPosted,
});
export const ValueReversedBill = defineHook({
  ...follows, events: ['afterInsert'], name: 'erp_bill_reversal_valued', label: 'A reversed bill is no longer what goods cost', object: 'erp_purchase_bill',
  condition: P`has(record.reverses) && record.reverses != null`, handler: billReversed,
});
export const ValueReversedPlainBill = defineHook({
  ...follows, events: ['afterInsert'], name: 'erp_plain_bill_reversal_valued', label: 'A reversed bill without an order is no longer what goods cost', object: 'erp_purchase_bill',
  condition: P`has(record.reverses) && record.reverses != null`, handler: plainBillReversed,
});
/** Hooks of their own: one may have 32 KB, and the four above have nearly as much. */
export const MarkCreditedShort = defineHook({
  ...follows, name: 'erp_credited_short', label: 'A line whose goods were all credited says what is left of its cost', object: 'erp_purchase_bill',
  condition: { dialect: 'cel', source: `record.kind == 'credit' && ${JUST_POSTED}` }, handler: creditPosted,
});
export const MarkCreditedShortAfterReversal = defineHook({
  ...follows, events: ['afterInsert'], name: 'erp_credited_short_after_reversal', label: 'A reversal changes what is left of the cost of a line', object: 'erp_purchase_bill',
  condition: P`has(record.reverses) && record.reverses != null`, handler: billOrCreditReversed,
});
/** Before the ones above: what is refused is not valued first. */
export const KeepCreditFromAddedCost = defineHook({
  ...follows, name: 'erp_credit_and_added_cost', label: 'What was added to goods is not credited', object: 'erp_purchase_bill', priority: 50,
  condition: { dialect: 'cel', source: `record.kind == 'credit' && ${JUST_POSTED}` }, handler: creditChecked, refusals: refusals('BILL_NOT_POSTED'),
});
export const KeepBillOfAddedCost = defineHook({
  ...follows, events: ['afterInsert'], name: 'erp_reversal_and_added_cost', label: 'What was added to goods is not reversed', object: 'erp_purchase_bill', priority: 50,
  condition: P`has(record.reverses) && record.reverses != null`, handler: reversalChecked, refusals: refusals('BILL_NOT_REVERSED'),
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
/** Post writes the share and the item of each line, and a return or a reversal whether its goods are gone. None of it needs this hook, and Post is much slower with it. A person can write none of them. */
export const KeepCostEntryLineWithDraft = defineHook({
  ...draft, name: 'erp_cost_entry_line_of_draft', label: 'A line changes only while its cost entry is a draft', object: 'erp_cost_entry_line',
  condition: P`previous == null ? record.line_number == null : (record.share == previous.share && record.item == previous.item && record.goods_gone == previous.goods_gone)`, handler: costEntryLineSaved, timeoutMs: 30_000, refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY'),
});
