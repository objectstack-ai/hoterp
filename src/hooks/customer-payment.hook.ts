import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { customerPaymentLineSaved, customerPaymentSaved } from '../logic/money/payments-as-saved.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for payments of customers, and what is written as they are saved. ⛔ Cards write in src/logic/money/ and not here. A new refusal is the one thing to add to this file. */
export const KeepCustomerPaymentWithDraft = defineHook({
  name: 'erp_customer_payment_of_draft',
  label: 'A payment changes only while it is a draft',
  object: 'erp_customer_payment',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || (record.last_line_number == previous.last_line_number && record.accounting_export == previous.accounting_export && record.corrected_by == previous.corrected_by)`,
  refusals: refusals('JUST_POSTED', 'COMPANY_CURRENCY_MISSING', 'AMOUNT_DECIMALS'),
  runAs: 'system', // the status is read-only for a person
  handler: customerPaymentSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});

export const KeepCustomerPaymentLineWithDraft = defineHook({
  name: 'erp_customer_payment_line_of_draft',
  label: 'A line changes only while its payment is a draft',
  object: 'erp_customer_payment_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // A button numbers its lines, and gives them their customer afterwards. Neither needs this hook.
  condition: P`previous == null ? record.line_number == null : record.customer == previous.customer`,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'AMOUNT_DECIMALS'),
  runAs: 'system',
  handler: customerPaymentLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same payment, for which this one waits.
  timeoutMs: 30_000,
});
