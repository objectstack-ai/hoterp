import { P } from '@objectstack/spec';
import type { AppObjectName } from '@objectstack/spec/data';
import { defineAction } from '@objectstack/spec/ui';
import { correctPurchaseBill, correctSalesBill } from '../logic/correct/bills.js';
import { correctDelivery, correctReceipt } from '../logic/correct/goods.js';
import { correctIssue } from '../logic/correct/issue.js';
import { correctMovement } from '../logic/correct/movement.js';
import { correctCustomerPayment, correctSupplierPayment } from '../logic/correct/payments.js';
import type { RefusalCode } from '../posting/refusals.js';
import { refusals } from '../posting/refusals.js';
import { ReverseMaterialIssue } from './material-issues.action.js';
import { ReverseCustomerPayment, ReverseSupplierPayment } from './payments.action.js';
import { ReverseDelivery, ReverseReceipt } from './reverse-goods.action.js';
import { ReverseMovement } from './reverse-movement.action.js';
import { ReverseSalesBill } from './sales-bills.action.js';
import { ReversePurchaseBill } from './supplier-bills.action.js';

/**
 * **Correct**: rules 408 to 410 of docs/stages/07/design.md, on every document that can be reversed and that a person enters. It takes the document back and makes a draft with the same content. A document
 * that is posted is never changed.
 */
const said = {
  dated_today: { path: 'dated_today', label: 'Dated Today, Because It Cannot Be Reversed as of Its Own Day', format: 'text' as const },
  other_prices: { path: 'other_prices', label: 'These Lines Differ From Before, in Price, Discount or Tax Rate', format: 'text' as const },
  other_units: { path: 'other_units', label: 'The Unit of These Lines Holds Another Number Now, so Check Their Quantity', format: 'text' as const },
  to_match: { path: 'to_match', label: 'Open Again: Match Them With the New Document Once It Is Posted', format: 'text' as const },
  written_off: { path: 'written_off', label: 'Something Was Written Off: Write It Off Again if It Still Holds', format: 'text' as const },
  cost_entries: { path: 'cost_entries', label: 'Cost Entries That Name It: Reverse Them and Enter Them Again', format: 'text' as const },
  left_since: { path: 'left_since', label: 'These Have Left Since, and Their Cost Changes. Set the Draft to the Right Date Before You Post It', format: 'text' as const },
  right_date: { path: 'right_date', label: 'Right Date', format: 'text' as const },
  count_again: { path: 'count_again', label: 'Count These Goods Again', format: 'text' as const },
};
type Says = keyof typeof said;

/** What is the same on all of them. `reverse` is the button beside it, whose refusals it has too. */
const correct = <O extends AppObjectName>(objectName: O, number: string, enter: string, reverse: { order?: number; requiredPermissions?: string[]; refusals?: object }, says: Says[], ...more: RefusalCode[]) => ({
  name: `erp_correct_${objectName.slice('erp_'.length)}`,
  label: 'Correct',
  objectName,
  icon: 'pencil-line',
  type: 'script' as const,
  order: (reverse.order ?? 8) - 1,
  locations: ['record' as const],
  requiredPermissions: [...reverse.requiredPermissions!, enter],
  visible: P`record.status == 'posted'`,
  description: `For a document that was right but for a mistake. It is reversed, and a draft with the same content is made: change what was wrong there and post it. Until then {{ record.${number} }} counts for nothing.`,
  submitText: 'Reverse and Make Draft',
  // Rule 409 and what a count has found already, before anybody presses.
  preflight: {
    read: { url: `/api/v1/data/erp_correction?document_object=${objectName}&document=\${ctx.recordId}&top=1` },
    path: 'records.0',
    fields: [
      { path: 'proposed_date', label: 'Proposed Date', format: 'text' as const },
      ...(says.includes('left_since') ? [{ path: 'left_since', label: 'Left Since Then: With This Date Their Cost Changes', format: 'text' as const }, { path: 'left_since_closed', label: 'Left Since Then, and That Day Is Closed, so This Cannot Be Corrected', format: 'text' as const }] : []),
      ...(says.includes('count_again') ? [{ path: 'counted', label: 'Counted Since Then, so the Count May Have Found the Mistake Already', format: 'text' as const }] : []),
    ],
  },
  params: [{ name: 'date', label: 'Date', type: 'date' as const, helpText: 'Of the reversal and of the draft. Leave empty for the proposed date.' }],
  resultDialog: {
    title: 'Reversed, With a New Draft', description: 'The draft is open behind this window. Change what was wrong, and post it.', acknowledge: 'Close',
    fields: [
      { path: 'drafts', format: 'table' as const, columns: [{ path: 'number', label: 'Draft' }, { path: 'date', label: 'Date' }, { path: 'reversal', label: 'Reversed By' }] },
      ...(['dated_today', ...says] as Says[]).map((one) => said[one]),
    ],
  },
  refreshAfter: true,
  refusals: refusals(...new Set([...(Object.keys(reverse.refusals!) as RefusalCode[]), 'NOT_ALLOWED', 'DOCUMENT_NOT_FOUND', 'NOT_CORRECTED', ...more] as RefusalCode[])),
  capabilities: ['api.read' as const, 'api.write' as const, 'api.transaction' as const],
  timeoutMs: 30_000,
});

export const CorrectMovement = defineAction({ ...correct('erp_stock_movement', 'movement_number', 'erp_enter_stock', ReverseMovement, ['left_since', 'right_date', 'cost_entries', 'count_again']), handler: correctMovement });
export const CorrectReceipt = defineAction({ ...correct('erp_purchase_receipt', 'receipt_number', 'erp_enter_receipts', ReverseReceipt, ['left_since', 'right_date', 'cost_entries', 'count_again']), handler: correctReceipt });
export const CorrectDelivery = defineAction({ ...correct('erp_delivery', 'delivery_number', 'erp_enter_deliveries', ReverseDelivery, ['count_again']), handler: correctDelivery });
export const CorrectMaterialIssue = defineAction({ ...correct('erp_material_issue', 'issue_number', 'erp_enter_issues', ReverseMaterialIssue, ['count_again']), handler: correctIssue });
export const CorrectSalesBill = defineAction({ ...correct('erp_sales_bill', 'bill_number', 'erp_enter_money', ReverseSalesBill, ['other_prices', 'other_units', 'to_match', 'written_off']), handler: correctSalesBill });
export const CorrectPurchaseBill = defineAction({ ...correct('erp_purchase_bill', 'bill_number', 'erp_enter_money', ReversePurchaseBill, ['other_prices', 'other_units', 'to_match', 'written_off'], 'BILL_NEEDS_COSTS', 'COMPANY_CURRENCY_MISSING'), handler: correctPurchaseBill });
export const CorrectCustomerPayment = defineAction({ ...correct('erp_customer_payment', 'payment_number', 'erp_enter_money', ReverseCustomerPayment, ['to_match', 'written_off'], 'COMPANY_CURRENCY_MISSING'), handler: correctCustomerPayment });
export const CorrectSupplierPayment = defineAction({ ...correct('erp_supplier_payment', 'payment_number', 'erp_enter_money', ReverseSupplierPayment, ['to_match', 'written_off'], 'COMPANY_CURRENCY_MISSING'), handler: correctSupplierPayment });
