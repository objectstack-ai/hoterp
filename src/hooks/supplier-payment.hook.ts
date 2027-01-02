import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { supplierPaymentLineSaved, supplierPaymentSaved } from '../logic/money/payments-as-saved.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for payments of suppliers, and what is written as they are saved. ⛔ Cards write in src/logic/money/ and not here. A new refusal is the one thing to add to this file. */
export const KeepSupplierPaymentWithDraft = defineHook({
  name: 'erp_supplier_payment_of_draft',
  label: 'A payment changes only while it is a draft',
  object: 'erp_supplier_payment',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || (record.last_line_number == previous.last_line_number && record.accounting_export == previous.accounting_export && record.corrected_by == previous.corrected_by)`,
  refusals: refusals('JUST_POSTED', 'COMPANY_CURRENCY_MISSING', 'AMOUNT_DECIMALS'),
  runAs: 'system', // the status is read-only for a person
  handler: supplierPaymentSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 5_000,
});

export const KeepSupplierPaymentLineWithDraft = defineHook({
  name: 'erp_supplier_payment_line_of_draft',
  label: 'A line changes only while its payment is a draft',
  object: 'erp_supplier_payment_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  // A button numbers its lines, and gives them their supplier afterwards. Neither needs this hook.
  condition: P`previous == null ? record.line_number == null : record.supplier == previous.supplier`,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'AMOUNT_DECIMALS'),
  runAs: 'system',
  handler: supplierPaymentLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same payment, for which this one waits.
  timeoutMs: 30_000,
});
