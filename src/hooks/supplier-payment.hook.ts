import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { paymentAsSaved, paymentLineAsSaved } from '../money/as-saved.js';
import { paymentLineSaved, paymentSaved } from '../old357/money/paying.js';
import { SUPPLIER_PAYMENT, draftOnly, lineOfDraft } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/** Rule 8 for payments of suppliers, and what is written as they are saved. ⛔ Cards write in the shared texts of src/money/ and not here. A new refusal is the one thing to add to this file. */
export const KeepSupplierPaymentWithDraft = defineHook({
  name: 'erp_supplier_payment_of_draft',
  label: 'A payment changes only while it is a draft',
  object: 'erp_supplier_payment',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous == null || (record.last_line_number == previous.last_line_number && record.accounting_export == previous.accounting_export)`,
  refusals: refusals('JUST_POSTED', 'CURRENCY_MISSING', 'AMOUNT_DECIMALS'),
  runAs: 'system', // the status is read-only for a person
  body: { language: 'js', source: draftOnly(SUPPLIER_PAYMENT) + paymentAsSaved(SUPPLIER_PAYMENT) + paymentSaved(SUPPLIER_PAYMENT), capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});

export const KeepSupplierPaymentLineWithDraft = defineHook({
  name: 'erp_supplier_payment_line_of_draft',
  label: 'A line changes only while its payment is a draft',
  object: 'erp_supplier_payment_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: P`previous != null || record.line_number == null`,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'AMOUNT_DECIMALS'),
  runAs: 'system',
  body: {
    language: 'js',
    source: lineOfDraft(SUPPLIER_PAYMENT) + paymentLineAsSaved(SUPPLIER_PAYMENT) + paymentLineSaved(SUPPLIER_PAYMENT),
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same payment, for which this one waits.
    timeoutMs: 30_000,
  },
});
