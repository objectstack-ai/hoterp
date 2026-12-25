import { defineSeed, type Seed } from '@objectstack/spec/data';
import { CustomerPaymentLine } from '../../objects/customer-payment-line.object.js';
import { CustomerPayment } from '../../objects/customer-payment.object.js';
import { ReceivableEntry } from '../../objects/receivable-entry.object.js';
import { Receivable } from '../../objects/receivable.object.js';
import { counted } from '../posted-stock.js';
import saved from './posted-money.json' with { type: 'json' };

// What the customers of Maple Lane Furniture paid, and what is open of it and of the bills in sales-bills.ts: bills paid in full, in part and less the charge of a bank, a payment that is too high,
// an order paid in advance whose two bills used the money, and a deposit for an order that is still to bill. Written as the bills are; the head of test/mixed/demo.test.ts says how.
const env: Seed['env'] = ['dev'];
// The document is named by an object and a record, which is not a lookup, so the loader does not see by itself that it comes first.
const dependsOn = ['erp_sales_bill', 'erp_customer_payment'];

export const payments: Seed[] = [
  defineSeed(CustomerPayment, { env, externalId: 'id', records: counted((saved as any).customerPayments ?? []) }),
  defineSeed(Receivable, { env, externalId: 'id', dependsOn, records: counted((saved as any).receivables ?? []) }),
  defineSeed(CustomerPaymentLine, { env, externalId: 'id', records: counted((saved as any).customerPaymentLines ?? []) }),
  defineSeed(ReceivableEntry, { env, externalId: 'id', dependsOn, records: counted((saved as any).receivableEntries ?? []) }),
];
