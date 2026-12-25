import { defineHook } from '@objectstack/spec/data';
import { draftOnly, PURCHASE_RECEIPT } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { heldDocumentStays } from '../quality/held-line.js';

/** Rule 8 for the receipt itself: a change saved while someone posts it is either posted or refused, and so is its deletion. Card 6 owns this file. */
export const KeepPurchaseReceiptWithDraft = defineHook({
  name: 'erp_purchase_receipt_of_draft',
  label: 'A receipt changes only while it is a draft',
  object: 'erp_purchase_receipt',
  events: ['beforeUpdate', 'beforeDelete'],
  refusals: refusals('JUST_POSTED', 'HELD_LINE_STAYS'),
  runAs: 'system', // the status is read-only for a person
  body: { language: 'js', source: draftOnly(PURCHASE_RECEIPT) + heldDocumentStays({ object: 'erp_purchase_receipt_line', field: 'purchase_receipt', stays: ['warehouse'] }), capabilities: ['api.read', 'api.write'], timeoutMs: 5_000 },
});
