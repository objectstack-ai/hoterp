import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { salesBillLineSaved, salesBillSaved } from '../logic/money/bills-as-saved.js';
import { salesCreditLineSaved } from '../logic/money/credits-as-saved.js';
import { refusals } from '../posting/refusals.js';

/** What a saved line writes to its bill needs none of the hook of the bill, and nor does an export, which writes thousands of bills. A person cannot pass it by: they cannot write these fields. */
export const BILL_WRITTEN_BY_HAND = P`previous == null || (record.net == previous.net && record.tax == previous.tax && record.last_line_number == previous.last_line_number && record.accounting_export == previous.accounting_export && record.corrected_by == previous.corrected_by)`;
/**
 * Post writes the lines of a bill, and the hook of the bill its date to each of them, without the exchange rate. Neither needs the hook of the line. With it, 500 lines take three times as long. The
 * command of the platform that works out company amounts again needs it, and always writes a rate. A person can write none of these fields.
 */
export const BILL_LINE_WRITTEN_BY_HAND =
  'previous == null ? record.line_number == null : (record.rate_date == previous.rate_date && (record.exchange_rate != null || previous.exchange_rate == null) && record.base_units_per_unit == previous.base_units_per_unit && record.base_quantity == previous.base_quantity && record.document_status == previous.document_status)';

/** As above, for the hook after that one, by which time a new line has its number. A new line of an ordinary bill has its `rate_date` too by then, so there is nothing left to do for it.
 * There is nothing to do either when the hook of the bill writes the date of a corrected rate to every line. */
export const CREDIT_LINE_WRITTEN_BY_HAND =
  P`previous == null ? record.rate_date == null : (record.rate_date == previous.rate_date && (record.exchange_rate != null || previous.exchange_rate == null) && record.tax == previous.tax && record.document_status == previous.document_status)`;

/** Rule 8 for bills and credits to customers, and what is written as they are saved. ⛔ Cards write in src/logic/money/ and not here. A new refusal is the one thing to add to this file. */
export const KeepSalesBillWithDraft = defineHook({
  name: 'erp_sales_bill_of_draft',
  label: 'A bill changes only while it is a draft',
  object: 'erp_sales_bill',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'COMPANY_CURRENCY_MISSING', 'DUE_BEFORE_BILL', 'AMOUNT_DECIMALS', 'EXCHANGE_RATE_MISSING', 'CURRENCY_STAYS', 'OPENING_DATE_MISSING', 'NOT_THE_OPENING_BILL'),
  runAs: 'system', // the status is read-only for a person
  handler: salesBillSaved,
  capabilities: ['api.read', 'api.write'],
  // Another bill date goes to each of up to 500 lines.
  timeoutMs: 30_000,
});

export const KeepSalesBillLineWithDraft = defineHook({
  name: 'erp_sales_bill_line_of_draft',
  label: 'A line changes only while its bill is a draft',
  object: 'erp_sales_bill_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
    'TAX_RATE_INACTIVE', 'ONLY_ON_A_CREDIT',
  ),
  runAs: 'system',
  handler: salesBillLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same bill, for which this one waits.
  timeoutMs: 30_000,
});

export const SumUpSalesCredit = defineHook({
  name: 'erp_sales_credit_line_amounts',
  label: 'A credit takes its amounts and its tax from what it credits',
  object: 'erp_sales_bill_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 200, // after the hook that holds the credit and fills in the line
  condition: CREDIT_LINE_WRITTEN_BY_HAND,
  runAs: 'system',
  handler: salesCreditLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});
