import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PayableEntry } from '../../objects/payable-entry.object.js';
import { Payable } from '../../objects/payable.object.js';
import { PurchaseBillLine } from '../../objects/purchase-bill-line.object.js';
import { PurchaseBillTax } from '../../objects/purchase-bill-tax.object.js';
import { PurchaseBill } from '../../objects/purchase-bill.object.js';
import { counted } from '../posted-stock.js';
import saved from './posted-money.json' with { type: 'json' };

// What suppliers billed Maple Lane Furniture for the orders of posted-stock.ts, one in euros and one ahead of its goods among them, and what it owed one supplier on the day of the change-over.
// One receipt is still to bill. The real actions wrote it when test/mixed/demo.test.ts played the story. ⛔ posted-money.json is never edited by hand. The head of that test says how to save it anew.
const env: Seed['env'] = ['dev'];

export const purchaseBills: Seed[] = [
  defineSeed(PurchaseBill, { env, externalId: 'id', records: counted(saved.purchaseBills) }),
  defineSeed(PurchaseBillLine, { env, externalId: 'id', records: counted(saved.purchaseBillLines) }),
  defineSeed(PurchaseBillTax, { env, externalId: 'id', records: counted(saved.purchaseBillTaxes) }),
  // As in sales-bills.ts: the loader does not see by itself that the document comes first.
  defineSeed(Payable, { env, externalId: 'id', dependsOn: ['erp_purchase_bill'], records: counted(saved.payables) }),
  defineSeed(PayableEntry, { env, externalId: 'id', dependsOn: ['erp_purchase_bill'], records: counted(saved.payableEntries) }),
];
