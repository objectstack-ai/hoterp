import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import {
  customerPaymentApproval, customerPaymentLineApproval, purchaseBillApproval, purchaseBillLineApproval, supplierPaymentApproval, supplierPaymentLineApproval,
} from '../logic/money/approval-of-drafts.js';
import { refusals } from '../posting/refusals.js';

/**
 * Rule 95 of docs/stages/03/design.md: a draft says whether it needs an approval, as of the last save of it or of one of its lines. **After** the save, because of several new lines that come at once
 * none can be read before. They run as the system: a person cannot write what they write.
 */
const says = {
  onError: 'abort' as const, runAs: 'system' as const, capabilities: ['api.read' as const, 'api.write' as const], timeoutMs: 30_000, refusals: refusals('COMPANY_CURRENCY_MISSING'),
};
const document = { ...says, events: ['afterInsert' as const, 'afterUpdate' as const], condition: P`record.status == 'draft' && (previous == null || record.last_line_number == previous.last_line_number)` };
/**
 * ⛔ What a button writes to hundreds of lines has to pass by these conditions: entering the script of a hook takes 10 ms, also where it finds nothing to do, and 500 lines of a bill were posted in 13 seconds
 * instead of 4.
 *
 * A line of a payment that a button adds gets its customer or supplier after it is there, by which it is told from one that a person saves (`lineSaved` in src/logic/money/payments-as-saved.ts).
 */
const line = { ...says, events: ['afterInsert' as const, 'afterUpdate' as const] };
const deleted = { ...says, events: ['afterDelete' as const] };
const differs = (...fields: string[]) => fields.map((field) => `record.${field} != previous.${field}`).join(' || ');
const paymentLine = (party: string, item: string) => ({
  ...line, condition: { dialect: 'cel' as const, source: `previous == null ? record.${party} != null : (${differs('amount', item, 'order')})` },
});
/**
 * A line that bills goods is not in what is approved, but with the same tax rate as a line without goods it can move a cent of the tax between the two. So one that a person enters counts here too. The
 * buttons make such lines on new drafts only, up to 500 at once, and leave `amount_typed` empty, by which they are told from those. The reversal is posted at once.
 */
const billLine = {
  ...line,
  condition: {
    dialect: 'cel' as const,
    source: `previous == null ? (record.amount_typed != null && record.credited_line == null && record.document_status != 'reversal') : (record.document_status == previous.document_status && (${differs('amount', 'tax_rate', 'order_line', 'movement_line')}))`,
  },
};

export const SayApprovalOfCustomerPayment = defineHook({
  ...document, name: 'erp_customer_payment_approval', label: 'A payment says whether it needs an approval', object: 'erp_customer_payment', handler: customerPaymentApproval,
});
export const SayApprovalOfSupplierPayment = defineHook({
  ...document, name: 'erp_supplier_payment_approval', label: 'A payment says whether it needs an approval', object: 'erp_supplier_payment', handler: supplierPaymentApproval,
});
export const SayApprovalOfPurchaseBill = defineHook({
  ...document, name: 'erp_purchase_bill_approval', label: "A supplier's bill says whether it needs an approval", object: 'erp_purchase_bill', handler: purchaseBillApproval,
});
export const SayApprovalWithCustomerPaymentLine = defineHook({
  ...paymentLine('customer', 'receivable'), name: 'erp_customer_payment_line_approval', label: 'A line changes whether its payment needs an approval', object: 'erp_customer_payment_line', handler: customerPaymentLineApproval,
});
export const SayApprovalWithSupplierPaymentLine = defineHook({
  ...paymentLine('supplier', 'payable'), name: 'erp_supplier_payment_line_approval', label: 'A line changes whether its payment needs an approval', object: 'erp_supplier_payment_line', handler: supplierPaymentLineApproval,
});
export const SayApprovalWithPurchaseBillLine = defineHook({
  ...billLine, name: 'erp_purchase_bill_line_approval', label: "A line changes whether its supplier's bill needs an approval", object: 'erp_purchase_bill_line', handler: purchaseBillLineApproval,
});
export const SayApprovalWithoutCustomerPaymentLine = defineHook({
  ...deleted, name: 'erp_customer_payment_line_deleted_approval', label: 'A deleted line changes whether its payment needs an approval', object: 'erp_customer_payment_line', handler: customerPaymentLineApproval,
});
export const SayApprovalWithoutSupplierPaymentLine = defineHook({
  ...deleted, name: 'erp_supplier_payment_line_deleted_approval', label: 'A deleted line changes whether its payment needs an approval', object: 'erp_supplier_payment_line', handler: supplierPaymentLineApproval,
});
export const SayApprovalWithoutPurchaseBillLine = defineHook({
  ...deleted, name: 'erp_purchase_bill_line_deleted_approval', label: "A deleted line changes whether its supplier's bill needs an approval", object: 'erp_purchase_bill_line', handler: purchaseBillLineApproval,
});
/** A tax that is typed over. The rows themselves are written with the lines. */
export const SayApprovalWithPurchaseBillTax = defineHook({
  ...says, events: ['afterUpdate'], condition: P`record.tax != previous.tax`, name: 'erp_purchase_bill_tax_approval', label: "A tax changes whether its supplier's bill needs an approval",
  object: 'erp_purchase_bill_tax', handler: purchaseBillLineApproval,
});
