import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { purchaseBillLineSaved, purchaseBillSaved, purchaseBillTaxSaved } from '../logic/money/bills-as-saved.js';
import { purchaseCreditLineSaved } from '../logic/money/credits-as-saved.js';
import { seesCosts } from '../logic/money/sees-costs.js';
import { refusals } from '../posting/refusals.js';
import { BILL_LINE_WRITTEN_BY_HAND, BILL_WRITTEN_BY_HAND, CREDIT_LINE_WRITTEN_BY_HAND } from './sales-bill.hook.js';

/**
 * Rule 8 for suppliers' bills and credits, and what is written as they are saved. ⛔ Cards write in src/logic/money/ and not here. A new refusal is the one thing to add to this
 * file.
 */
export const KeepPurchaseBillWithDraft = defineHook({
  name: 'erp_purchase_bill_of_draft',
  label: "A supplier's bill changes only while it is a draft",
  object: 'erp_purchase_bill',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'COMPANY_CURRENCY_MISSING', 'DUE_BEFORE_BILL', 'AMOUNT_DECIMALS', 'EXCHANGE_RATE_MISSING', 'CURRENCY_STAYS', 'OPENING_DATE_MISSING', 'NOT_THE_OPENING_BILL', 'OPENING_NUMBER_ON_DRAFT'),
  runAs: 'system', // the status is read-only for a person
  handler: purchaseBillSaved,
  capabilities: ['api.read', 'api.write'],
  // Another bill date goes to each of up to 500 lines.
  timeoutMs: 30_000,
});

export const KeepPurchaseBillLineWithDraft = defineHook({
  name: 'erp_purchase_bill_line_of_draft',
  label: "A line changes only while its supplier's bill is a draft",
  object: 'erp_purchase_bill_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  condition: BILL_LINE_WRITTEN_BY_HAND,
  refusals: refusals(
    'JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'QUANTITY_NOT_ABOVE_ZERO', 'UNIT_NOT_OF_ITEM', 'TOO_MANY_DECIMALS', 'NOT_WHOLE', 'ROUNDS_TO_ZERO',
    'TAX_RATE_INACTIVE', 'AMOUNT_DECIMALS', 'ONLY_ON_A_CREDIT',
  ),
  runAs: 'system',
  handler: purchaseBillLineSaved,
  capabilities: ['api.read', 'api.write'],
  // Somebody may be saving a hundred lines of the same bill, for which this one waits.
  timeoutMs: 30_000,
});

export const SumUpPurchaseCredit = defineHook({
  name: 'erp_purchase_credit_line_amounts',
  label: 'A credit takes its amounts and its tax from what it credits',
  object: 'erp_purchase_bill_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 200, // after the hook that holds the credit and fills in the line
  condition: CREDIT_LINE_WRITTEN_BY_HAND,
  refusals: refusals('AMOUNT_DECIMALS', 'CREDITED_BELOW_ZERO'),
  runAs: 'system',
  handler: purchaseCreditLineSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

const TAX_WRITTEN_BY_HAND = P`record.purchase_bill != previous.purchase_bill || (record.tax != previous.tax && record.taxed_amount == previous.taxed_amount)`;
/** The hook of the lines writes the rows, and a person only types a tax over. A row does not go to another bill. */
export const KeepPurchaseBillTaxWithDraft = defineHook({
  name: 'erp_purchase_bill_tax_of_draft',
  label: "The tax on a supplier's bill changes only while it is a draft",
  object: 'erp_purchase_bill_tax',
  events: ['beforeUpdate'],
  condition: TAX_WRITTEN_BY_HAND,
  refusals: refusals('JUST_POSTED', 'LINE_STAYS', 'LINE_WITHOUT_DOCUMENT', 'DOCUMENT_BUSY', 'AMOUNT_DECIMALS'),
  runAs: 'system',
  handler: purchaseBillTaxSaved,
  capabilities: ['api.read', 'api.write'],
  timeoutMs: 30_000,
});

/**
 * *Who may do what*. ⛔ Not `runAs: 'system'`: it asks as the person who saves. It comes before the hooks above, and is skipped where they are: by what a button, a job or a hook writes.
 * A deletion and a restore ask for nothing.
 */
const asksForCosts = { label: "Whoever enters suppliers' bills sees costs", events: ['beforeInsert', 'beforeUpdate'] as ('beforeInsert' | 'beforeUpdate')[], priority: 50, refusals: refusals('BILL_NEEDS_COSTS'), handler: seesCosts, capabilities: ['api.read'] as 'api.read'[], timeoutMs: 30_000 };
export const PurchaseBillNeedsCosts = defineHook({ ...asksForCosts, name: 'erp_purchase_bill_needs_costs', object: 'erp_purchase_bill', condition: BILL_WRITTEN_BY_HAND });
export const PurchaseBillLineNeedsCosts = defineHook({ ...asksForCosts, name: 'erp_purchase_bill_line_needs_costs', object: 'erp_purchase_bill_line', condition: BILL_LINE_WRITTEN_BY_HAND });
export const PurchaseBillTaxNeedsCosts = defineHook({ ...asksForCosts, events: ['beforeUpdate'], name: 'erp_purchase_bill_tax_needs_costs', object: 'erp_purchase_bill_tax', condition: TAX_WRITTEN_BY_HAND });
