import { P } from '@objectstack/spec';
import { defineHook } from '@objectstack/spec/data';
import { LINES_READ } from '../objects/money.js';
import { showAboveOrders, showLeftOverOfCustomerPayment, showLeftOverOfSupplierPayment } from '../logic/money/approval-shown.js';

/**
 * Rule 95 of docs/stages/03/design.md: the page of a draft says what it asks to be approved for, as things are when it is opened. As the system, because whoever may read the payment need not read the orders
 * and the bills behind the numbers. When it cannot be worked out, the page is there without them. On a payment to a supplier also that payments to them are on hold, and why (rule 95a).
 *
 * ⛔ Entering a script takes 10 ms, so the conditions leave out every read that has no use for it: lists of payments, and what names the fields it wants without these.
 */
const shows = { events: ['afterFind' as const], runAs: 'system' as const, onError: 'log' as const, capabilities: ['api.read' as const], timeoutMs: 10_000 };

const alone = { ...shows, label: 'A payment shows what is left over before it is approved', condition: P`!has(record.ast.fields) && has(record.ast.limit) && record.ast.limit == 1` };

export const ShowLeftOverOfCustomerPayment = defineHook({ ...alone, name: 'erp_customer_payment_left_over_shown', object: 'erp_customer_payment', handler: showLeftOverOfCustomerPayment });
export const ShowLeftOverOfSupplierPayment = defineHook({ ...alone, name: 'erp_supplier_payment_left_over_shown', object: 'erp_supplier_payment', handler: showLeftOverOfSupplierPayment });
export const ShowSupplierPaymentLineAboveOrder = defineHook({
  ...shows, name: 'erp_supplier_payment_line_above_order_shown', label: 'A line shows by how much it is above its order before it is approved', object: 'erp_supplier_payment_line', handler: showAboveOrders,
  condition: { dialect: 'cel', source: `has(record.options) && has(record.options.fields) ? 'above_order_now' in record.options.fields : has(record.ast.limit) && record.ast.limit == ${LINES_READ}` },
});
