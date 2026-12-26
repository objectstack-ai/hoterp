import { defineSeed, type Seed } from '@objectstack/spec/data';
import { ReceivableEntry } from '../../objects/receivable-entry.object.js';
import { Receivable } from '../../objects/receivable.object.js';
import { SalesBillLine } from '../../objects/sales-bill-line.object.js';
import { SalesBillTax } from '../../objects/sales-bill-tax.object.js';
import { SalesBill } from '../../objects/sales-bill.object.js';
import { counted } from '../posted-stock.js';
import saved from './posted-money.json' with { type: 'json' };

// What Maple Lane Furniture billed its customers for the orders of posted-stock.ts, one bill for two deliveries among them, the credit for a chair that came back, and what one customer owed on the day of the change-over. The last two
// orders are still to bill. The real actions wrote it when test/mixed/demo.test.ts played the story. ⛔ posted-money.json is never edited by hand. The head of that test says how to save it anew.
const env: Seed['env'] = ['dev'];

export const salesBills: Seed[] = [
  defineSeed(SalesBill, { env, externalId: 'id', records: counted(saved.salesBills) }),
  defineSeed(SalesBillLine, { env, externalId: 'id', records: counted(saved.salesBillLines) }),
  defineSeed(SalesBillTax, { env, externalId: 'id', records: counted(saved.salesBillTaxes) }),
  // The document is named by an object and a record, which is not a lookup, so the loader does not see by itself that it comes first.
  defineSeed(Receivable, { env, externalId: 'id', dependsOn: ['erp_sales_bill'], records: counted(saved.receivables) }),
  defineSeed(ReceivableEntry, { env, externalId: 'id', dependsOn: ['erp_sales_bill'], records: counted(saved.receivableEntries) }),
];
