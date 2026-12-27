import { defineSeed, type Seed } from '@objectstack/spec/data';
import { PurchaseReceiptLine } from '../../objects/purchase-receipt-line.object.js';
import { PurchaseReceipt } from '../../objects/purchase-receipt.object.js';
import { counted } from '../posted-stock.js';
import saved from './saved.json' with { type: 'json' };

const env: Seed['env'] = ['dev'];

/** The lot that came back with a scratched frame, as the real actions wrote it: ./company.ts. Its report is there too. */
export const receivedWork: Seed[] = [
  defineSeed(PurchaseReceipt, { env, externalId: 'id', records: counted(saved.erp_purchase_receipt) }),
  defineSeed(PurchaseReceiptLine, { env, externalId: 'id', records: counted(saved.erp_purchase_receipt_line) }),
];
