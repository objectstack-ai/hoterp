import { cel } from '@objectstack/spec';
import { defineSeed, type Seed } from '@objectstack/spec/data';
import { DeliveryLine } from '../../objects/delivery-line.object.js';
import { Delivery } from '../../objects/delivery.object.js';
import { PurchaseReceiptLine } from '../../objects/purchase-receipt-line.object.js';
import { PurchaseReceipt } from '../../objects/purchase-receipt.object.js';

// Two receipts and two deliveries of Maple Lane Furniture for the orders of orders.ts, to try Post on. Each posts by itself, in any order: the panels
// have come in full and the fittings in part, the library gets its tables and one shelf, and the hotel the chairs that are there.
//
// They are drafts like those of movements.ts: their numbers are given when they are saved, and the line hook numbers the lines and fills in the items.
const env: Seed['env'] = ['dev'];

const receipts = defineSeed(PurchaseReceipt, {
  env,
  externalId: 'id',
  records: [
    { id: 'maple_lane_pr_panels', supplier: 'S-1001', supplier_document_number: 'NW-20911', receipt_date: cel`daysAgo(1)`, warehouse: 'WORKSHOP' },
    {
      id: 'maple_lane_pr_fittings', supplier: 'S-1004', receipt_date: cel`today()`, warehouse: 'WORKSHOP',
      note: 'Two boxes of handles are still to come.',
    },
  ],
});
const receiptLines = defineSeed(PurchaseReceiptLine, {
  env,
  externalId: ['purchase_receipt', 'order_line'],
  records: [
    { purchase_receipt: 'maple_lane_pr_panels', order_line: 'maple_lane_po_panels_1', quantity: 1, unit: 'XPX' },
    { purchase_receipt: 'maple_lane_pr_panels', order_line: 'maple_lane_po_panels_2', quantity: 20, unit: 'H87' },
    { purchase_receipt: 'maple_lane_pr_fittings', order_line: 'maple_lane_po_fittings_1', quantity: 2, unit: 'XBX' },
    { purchase_receipt: 'maple_lane_pr_fittings', order_line: 'maple_lane_po_fittings_2', quantity: 3, unit: 'XCT' },
  ],
});

const deliveries = defineSeed(Delivery, {
  env,
  externalId: 'id',
  records: [
    { id: 'maple_lane_dl_library', customer: 'C-2003', delivery_date: cel`today()`, warehouse: 'WORKSHOP', note: 'The reading room is on the first floor.' },
    { id: 'maple_lane_dl_hotel', customer: 'C-2006', delivery_date: cel`today()`, warehouse: 'WORKSHOP', note: 'The other chairs follow.' },
  ],
});
const deliveryLines = defineSeed(DeliveryLine, {
  env,
  externalId: ['delivery', 'order_line'],
  records: [
    { delivery: 'maple_lane_dl_library', order_line: 'maple_lane_so_library_1', quantity: 1, unit: 'H87' },
    { delivery: 'maple_lane_dl_library', order_line: 'maple_lane_so_library_2', quantity: 2, unit: 'H87' },
    { delivery: 'maple_lane_dl_hotel', order_line: 'maple_lane_so_hotel_1', quantity: 4, unit: 'H87' },
    { delivery: 'maple_lane_dl_hotel', order_line: 'maple_lane_so_hotel_2', quantity: 1, unit: 'H87' },
  ],
});

/** Draft receipts and deliveries, to try posting on. */
export const goods: Seed[] = [receipts, receiptLines, deliveries, deliveryLines];
