import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { billLineSaved, billOperationSaved, billSaved } from '../logic/production/bills.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 8 for a bill of materials, its lines and its operations: what is saved while someone activates it is either part of that or refused.
 *
 * ⛔ Card 4 writes in the shared texts and not here. A new refusal is the one thing to add to this file. What changes the code of the product passes the first
 * hook by (stored-item-code.hook.ts), and so does an action that writes the status.
 */
export const KeepBillWithDraft = defineHook({
  name: 'erp_bill_of_draft',
  label: 'A bill of materials changes only while it is a draft',
  object: 'erp_bill_of_materials',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || (record.item_code == previous.item_code && record.status == previous.status)`,
  refusals: refusals('BILL_JUST_ACTIVATED', 'DOCUMENT_BUSY', 'SERVICE_NOT_IN_STOCK', 'MADE_QUANTITY_NOT_POSSIBLE', 'MATERIAL_IS_PRODUCT'),
  runAs: 'system', // the status is read-only for a person
  handler: billSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});

export const KeepBillLineWithDraft = defineHook({
  name: 'erp_bill_line_of_draft',
  label: 'A line changes only while its bill of materials is a draft',
  object: 'erp_bill_of_materials_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: 'previous == null ? record.line_number == null : record.base_quantity == previous.base_quantity',
  refusals: refusals(
    'BILL_JUST_ACTIVATED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'UNIT_NOT_OF_ITEM', 'SERVICE_NOT_IN_STOCK', 'MATERIAL_IS_PRODUCT', 'QUANTITY_NOT_ABOVE_ZERO',
    'TOO_MANY_DECIMALS', 'MATERIAL_NOT_WHOLE', 'ROUNDS_TO_ZERO',
  ),
  runAs: 'system',
  handler: billLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

export const KeepBillOperationWithDraft = defineHook({
  name: 'erp_bill_operation_of_draft',
  label: 'An operation changes only while its bill of materials is a draft',
  object: 'erp_bill_of_materials_operation',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  refusals: refusals('BILL_JUST_ACTIVATED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'INSPECTION_PLAN_INACTIVE'),
  runAs: 'system',
  handler: billOperationSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
