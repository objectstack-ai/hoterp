import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';

/**
 * The page of an order, a receipt or a delivery is the platform's, except that Edit opens a form over it, so that nothing is confirmed or posted
 * while something is not saved: see `linesToRead`. `first` and `last` are the groups of its fields above and below the lines.
 */
export const documentPage = ({ first, lines, last, ...page }: {
  name: string; label: string; object: string; first: string; lines: Parameters<typeof linesToRead>[0]; last?: string[];
}) => definePage({
  ...page,
  type: 'record',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: first }] } },
      linesToRead(lines),
      ...(last ? [{ type: 'record:details' as const, properties: { sections: last.map((group) => ({ group })) } }] : []),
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
});

export const PurchaseReceiptPage = documentPage({
  name: 'erp_purchase_receipt',
  label: 'Purchase Receipt',
  object: 'erp_purchase_receipt',
  first: 'receipt',
  // A column where every value is empty is not shown, so this one is there only for outside work.
  lines: { objectName: 'erp_purchase_receipt_line', relationshipField: 'purchase_receipt', columns: [...movedColumns, 'production_report'] },
  last: ['more'],
});
