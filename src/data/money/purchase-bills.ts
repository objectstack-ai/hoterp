import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PayableEntry } from '../../objects/payable-entry.object.js';
import { Payable } from '../../objects/payable.object.js';
import { PurchaseBillLine } from '../../objects/purchase-bill-line.object.js';
import { PurchaseBillTax } from '../../objects/purchase-bill-tax.object.js';
import { PurchaseBill } from '../../objects/purchase-bill.object.js';
import { counted } from '../posted-stock.js';
import { linesOfPaymentsToSuppliers, paymentsToSuppliers } from './payments.js';
import saved from './posted-money.json' with { type: 'json' };

// What suppliers billed Maple Lane Furniture for the orders of posted-stock.ts, one in euros and one ahead of its goods among them, one for goods without an order, and what it owed one supplier on the day of the change-over.
// The paper for one receipt waits as a draft. What is paid of the bills is in payments.ts. The real actions wrote it when test/mixed/demo.test.ts played the story. ⛔ posted-money.json is never edited by hand. The head of that test says how to save it anew.
const env: Seed['env'] = ['dev'];
const dependsOn = ['erp_purchase_bill', 'erp_supplier_payment'];

export const purchaseBills: Seed[] = [
  defineSeed(PurchaseBill, { env, externalId: 'id', records: counted(saved.purchaseBills) }),
  defineSeed(PurchaseBillLine, { env, externalId: 'id', records: counted(saved.purchaseBillLines) }),
  defineSeed(PurchaseBillTax, { env, externalId: 'id', records: counted(saved.purchaseBillTaxes) }),
  ...paymentsToSuppliers,
  // As in payments.ts: the loader does not see by itself that the document comes first.
  defineSeed(Payable, { env, externalId: 'id', dependsOn: ['erp_supplier_payment'], records: counted(saved.payables) }),
  ...linesOfPaymentsToSuppliers,
  defineSeed(PayableEntry, { env, externalId: 'id', dependsOn, records: counted(saved.payableEntries) }),
];
