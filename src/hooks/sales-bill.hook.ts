import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { billAsSaved, billLineAmounts, billLineAsSaved } from '../money/as-saved.js';
import { GOODS_ON_SALES_LINE, SALES_BILL_SAVED } from '../money/sales-bills.js';
import { CREDITED_ON_SALES_LINE, TAX_OF_SALES_CREDIT } from '../money/sales-credits.js';
import { SALES_BILL, draftOnly, lineOfDraft } from '../posting/drafts.js';
import { refusals } from '../posting/refusals.js';

/** What a saved line writes to its bill needs none of the hook of the bill, and nor does an export, which writes thousands of bills. A person cannot pass it by: they cannot write these fields. */
export const BILL_WRITTEN_BY_HAND = P`previous == null || (record.net == previous.net && record.tax == previous.tax && record.last_line_number == previous.last_line_number && record.accounting_export == previous.accounting_export)`;
/** Post writes the lines of a bill, and the hook of the bill its date to each of them. Neither needs the hook of the line. */
export const BILL_LINE_WRITTEN_BY_HAND =
  'previous == null ? record.line_number == null : (record.rate_date == previous.rate_date && record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity)';

/** Rule 8 for bills and credits to customers, and what is written as they are saved. ⛔ Cards write in the shared texts of src/money/ and not here. A new refusal is the one thing to add to this file. */
export const KeepSalesBillWithDraft = defineHook({
  name: 'erp_sales_bill_of_draft',
  label: 'A bill changes only while it is a draft',
  object: 'erp_sales_bill',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'CURRENCY_MISSING', 'DUE_BEFORE_BILL', 'AMOUNT_DECIMALS', 'OPENING_DATE_MISSING'),
  runAs: 'system', // the status is read-only for a person
  // Another bill date goes to each of up to 500 lines.
  body: { language: 'js', source: draftOnly(SALES_BILL) + billAsSaved(SALES_BILL) + SALES_BILL_SAVED, capabilities: ['api.read', 'api.write'], timeoutMs: 30_000 },
});

export const KeepSalesBillLineWithDraft = defineHook({
  name: 'erp_sales_bill_line_of_draft',
  label: 'A line changes only while its bill is a draft',
  object: 'erp_sales_bill_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
    'TAX_RATE_INACTIVE',
  ),
  runAs: 'system',
  body: {
    language: 'js',
    // ⛔ In this order: the bill is taken first, and each text uses what the ones before it leave.
    source: lineOfDraft(SALES_BILL) + billLineAsSaved(SALES_BILL) + GOODS_ON_SALES_LINE + CREDITED_ON_SALES_LINE + billLineAmounts(SALES_BILL) + TAX_OF_SALES_CREDIT,
    capabilities: ['api.read', 'api.write'],
    // Somebody may be saving a hundred lines of the same bill, for which this one waits.
    timeoutMs: 30_000,
  },
});
