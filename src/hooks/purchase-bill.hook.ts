import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { billAsSaved, billLineAmounts, billLineAsSaved, taxTypedOver } from '../money/as-saved.js';
import { CREDITED_ON_PURCHASE_LINE, GOODS_ON_PURCHASE_LINE, SUPPLIER_BILL_SAVED, TAX_OF_PURCHASE_CREDIT } from '../money/supplier-bills.js';
import { PURCHASE_BILL, PURCHASE_BILL_TAXES, draftOnly, lineOfDraft } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';
import { BILL_LINE_WRITTEN_BY_HAND, BILL_WRITTEN_BY_HAND } from './sales-bill.hook.js';

/**
 * Rule 8 for suppliers' bills and credits, and what is written as they are saved. ⛔ Cards write in the shared texts of src/money/ and not here. A new refusal is the one thing to add to this
 * file.
 */
export const KeepPurchaseBillWithDraft = defineHook({
  name: 'erp_purchase_bill_of_draft',
  label: "A supplier's bill changes only while it is a draft",
  object: 'erp_purchase_bill',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'CURRENCY_MISSING', 'DUE_BEFORE_BILL', 'AMOUNT_DECIMALS', 'OPENING_DATE_MISSING', 'OPENING_NUMBER_ON_DRAFT'),
  runAs: 'system', // the status is read-only for a person
  // Another bill date goes to each of up to 500 lines.
  body: { language: 'js', source: draftOnly(PURCHASE_BILL) + billAsSaved(PURCHASE_BILL) + SUPPLIER_BILL_SAVED, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});

export const KeepPurchaseBillLineWithDraft = defineHook({
  name: 'erp_purchase_bill_line_of_draft',
  label: "A line changes only while its supplier's bill is a draft",
  object: 'erp_purchase_bill_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
    'TAX_RATE_INACTIVE', 'AMOUNT_DECIMALS',
  ),
  runAs: 'system',
  body: {
    language: 'js',
    // ⛔ In this order: the bill is taken first, and each text uses what the ones before it leave.
    source: lineOfDraft(PURCHASE_BILL) + billLineAsSaved(PURCHASE_BILL) + GOODS_ON_PURCHASE_LINE + CREDITED_ON_PURCHASE_LINE + billLineAmounts(PURCHASE_BILL) + TAX_OF_PURCHASE_CREDIT,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same bill, for which this one waits.
    timeoutMs: 30_000,
  },
});

/** The hook of the lines writes the rows, and a person only types a tax over. A row does not go to another bill. */
export const KeepPurchaseBillTaxWithDraft = defineHook({
  name: 'erp_purchase_bill_tax_of_draft',
  label: "The tax on a supplier's bill changes only while it is a draft",
  object: 'erp_purchase_bill_tax',
  events: ['beforeUpdate'],
  condition: P`record.purchase_bill != previous.purchase_bill || (record.tax != previous.tax && record.taxed_amount == previous.taxed_amount)`,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'AMOUNT_DECIMALS'),
  runAs: 'system',
  body: { language: 'js', source: lineOfDraft(PURCHASE_BILL_TAXES) + taxTypedOver(PURCHASE_BILL), capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});
