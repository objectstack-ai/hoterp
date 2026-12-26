import { definePage } from '@objectstack/spec/ui';
import { Delivery } from '../objects/delivery.object.js';
import { PurchaseReceipt } from '../objects/purchase-receipt.object.js';
import { SalesOrder } from '../objects/sales-order.object.js';
import { linesToRead } from './lines.js';
import { fieldsBelow, OWN_FIELDS } from './own-fields.js';

/**
 * The page of an order, a receipt or a delivery is the platform's, except that Edit opens a form over it, so that nothing is confirmed or posted
 * while something is not saved: see `linesToRead`. `first` and `last` are the groups of its fields above and below the lines.
 * `ownFieldsOf` is the object, for a page that shows the customer's own fields too: after the last group.
 */
export const documentPage = ({ first, lines, last, ownFieldsOf, ...page }: {
  name: string; label: string; object: string; first: string; lines: Parameters<typeof linesToRead>[0]; last?: string[];
  ownFieldsOf?: Parameters<typeof fieldsBelow>[0];
}) => definePage({
  ...page,
  type: 'record',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: first }, ...(ownFieldsOf && !last ? [OWN_FIELDS] : [])] } },
      linesToRead(lines),
      ...(!last ? [] : ownFieldsOf
        ? [fieldsBelow(ownFieldsOf, { above: [first], below: last })]
        : [{ type: 'record:details' as const, properties: { sections: last.map((group) => ({ group })) } }]),
    ],
  },
});

export const SalesOrderPage = documentPage({
  name: 'erp_sales_order',
  label: 'Sales Order',
  object: 'erp_sales_order',
  first: 'order',
  lines: {
    objectName: 'erp_sales_order_line',
    relationshipField: 'sales_order',
    columns: ['line_number', 'item', 'quantity', 'open_quantity', 'reserved_quantity', 'promised_on', 'reserves_from', 'price', 'tax_rate', 'amount'],
  },
  last: ['credit', 'delivery'],
  ownFieldsOf: SalesOrder,
});

export const PurchaseOrderPage = documentPage({
  name: 'erp_purchase_order',
  label: 'Purchase Order',
  object: 'erp_purchase_order',
  first: 'order',
  lines: {
    objectName: 'erp_purchase_order_line',
    relationshipField: 'purchase_order',
    columns: ['line_number', 'item', 'quantity', 'open_quantity', 'expected_on', 'price', 'tax_rate', 'amount', 'sales_order_line', 'work_to_do'],
  },
  last: ['more'],
});

const movedColumns = ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'order_line'];

export const DeliveryPage = documentPage({
  name: 'erp_delivery',
  label: 'Delivery',
  object: 'erp_delivery',
  first: 'delivery',
  lines: { objectName: 'erp_delivery_line', relationshipField: 'delivery', columns: movedColumns },
  last: ['address'],
  ownFieldsOf: Delivery,
});

export const PurchaseReceiptPage = documentPage({
  name: 'erp_purchase_receipt',
  label: 'Purchase Receipt',
  object: 'erp_purchase_receipt',
  first: 'receipt',
  lines: { objectName: 'erp_purchase_receipt_line', relationshipField: 'purchase_receipt', columns: movedColumns },
  last: ['more'],
  ownFieldsOf: PurchaseReceipt,
});
