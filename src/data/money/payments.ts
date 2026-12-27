import { defineSeed, type Seed } from '@objectstack/spec/data';
import { CustomerPaymentLine } from '../../objects/customer-payment-line.object.js';
import { CustomerPayment } from '../../objects/customer-payment.object.js';
import { ReceivableEntry } from '../../objects/receivable-entry.object.js';
import { Receivable } from '../../objects/receivable.object.js';
import { SupplierPaymentLine } from '../../objects/supplier-payment-line.object.js';
import { SupplierPayment } from '../../objects/supplier-payment.object.js';
import { counted } from '../posted-stock.js';
import saved from './posted-money.json' with { type: 'json' };

// What the customers of Maple Lane Furniture paid, and what is open of it and of the bills in sales-bills.ts: bills paid in full, in part and less the charge of a bank, a payment that is too high,
// an order paid in advance whose two bills used the money, a deposit for an order that is still to bill, one of which a part is to be given back, and a cheque that was not honoured. And what its suppliers
// were paid: in full, in part, in euros and in advance. Some wait as drafts. Written as the bills are; the head of test/mixed/demo.test.ts says how.
const env: Seed['env'] = ['dev'];
// The document is named by an object and a record, which is not a lookup, so the loader does not see by itself that it comes first.
const dependsOn = ['erp_sales_bill', 'erp_customer_payment'];

export const payments: Seed[] = [
  defineSeed(CustomerPayment, { env, externalId: 'id', records: counted(saved.customerPayments) }),
  // Not on the bill, which names its open item and so comes after it: its id has a form that the loader takes as it is.
  defineSeed(Receivable, { env, externalId: 'id', dependsOn: ['erp_customer_payment'], records: counted(saved.receivables) }),
  defineSeed(CustomerPaymentLine, { env, externalId: 'id', records: counted(saved.customerPaymentLines) }),
  defineSeed(ReceivableEntry, { env, externalId: 'id', dependsOn, records: counted(saved.receivableEntries) }),
];

/** They stand after the bills of the suppliers, and before what is open of both: purchase-bills.ts. */
export const paymentsToSuppliers: Seed[] = [defineSeed(SupplierPayment, { env, externalId: 'id', records: counted(saved.supplierPayments) })];
/** Their lines name what is open. */
export const linesOfPaymentsToSuppliers: Seed[] = [defineSeed(SupplierPaymentLine, { env, externalId: 'id', records: counted(saved.supplierPaymentLines) })];
