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
const document = { ...says, events: ['afterInsert' as const, 'afterUpdate' as const], condition: P`record.status == 'draft'` };
const line = { ...says, events: ['afterInsert' as const, 'afterUpdate' as const, 'afterDelete' as const] };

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
  ...line, name: 'erp_customer_payment_line_approval', label: 'A line changes whether its payment needs an approval', object: 'erp_customer_payment_line', handler: customerPaymentLineApproval,
});
export const SayApprovalWithSupplierPaymentLine = defineHook({
  ...line, name: 'erp_supplier_payment_line_approval', label: 'A line changes whether its payment needs an approval', object: 'erp_supplier_payment_line', handler: supplierPaymentLineApproval,
});
export const SayApprovalWithPurchaseBillLine = defineHook({
  ...line, name: 'erp_purchase_bill_line_approval', label: "A line changes whether its supplier's bill needs an approval", object: 'erp_purchase_bill_line', handler: purchaseBillLineApproval,
});
/** A tax that is typed over. The rows themselves are written with the lines. */
export const SayApprovalWithPurchaseBillTax = defineHook({
  ...says, events: ['afterUpdate'], condition: P`record.tax != previous.tax`, name: 'erp_purchase_bill_tax_approval', label: "A tax changes whether its supplier's bill needs an approval",
  object: 'erp_purchase_bill_tax', handler: purchaseBillLineApproval,
});
