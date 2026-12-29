import { definePage } from '@objectstack/spec/ui';
import { Delivery } from '../objects/delivery.object.js';
import { PurchaseOrder } from '../objects/purchase-order.object.js';
import { PurchaseReceipt } from '../objects/purchase-receipt.object.js';
import { SalesOrder } from '../objects/sales-order.object.js';
import { linesToRead } from './lines.js';
import { OWN_FIELDS, ownFieldsOf } from './own-fields.js';

/**
 * The page of an order, a receipt or a delivery is the platform's, except that Edit opens a form over it, so that nothing is confirmed or posted
 * while something is not saved: see `linesToRead`. `first` and `last` are the groups of its fields above and below the lines.
 * `worked` is what another object works out for this document as the page is read. The customer's own fields come after the last group.
 */
export const documentPage = ({ object, first, lines, worked, last, ...page }: {
  name: string; label: string; object: Parameters<typeof ownFieldsOf>[0] & { name: string }; first: string; lines: Parameters<typeof linesToRead>[0]; worked?: { object: string; names: string; fields: string[]; when: string; label: { en: string; 'zh-Hans': string } }; last?: string[];
}) => definePage({
  ...page,
  object: object.name,
  type: 'record',
  kind: 'slotted',
  isDefault: true,
  slots: {
    details: [
      { type: 'record:details', properties: { sections: [{ group: first }, ...(last ? [] : [OWN_FIELDS])] } },
      linesToRead(lines),
      ...(worked ? [{
        // Without the right to read the object the platform would write here that the record is missing.
        type: 'record:details' as const, visibleWhen: `${worked.when} && current_user.can('${worked.object}', 'read')`,
        dataSource: { object: worked.object, filter: [{ field: worked.names, operator: 'equals' as const, value: '{record_id}' }] },
        properties: { sections: [{ label: worked.label, fields: worked.fields, hideEmpty: true }] },
      }] : []),
      ...(last ? [{ type: 'record:details' as const, properties: { sections: last.map((group) => ({ group })) } }, ownFieldsOf(object)] : []),
    ],
  },
});

export const SalesOrderPage = documentPage({
  name: 'erp_sales_order',
  label: 'Sales Order',
  object: SalesOrder,
  first: 'order',
  lines: {
    objectName: 'erp_sales_order_line',
    relationshipField: 'sales_order',
    columns: ['line_number', 'item', 'quantity', 'open_quantity', 'reserved_quantity', 'promised_on', 'reserves_from', 'price', 'discount', 'amount', 'tax_rate'],
  },
  // Rule 61a of docs/stages/03/design.md
  worked: { object: 'erp_order_deposit', names: 'sales_order', fields: ['missing'], when: 'record.first_confirmed_at != null && record.deposit_amount != null && record.deposit_amount > 0', label: { en: 'Deposit', 'zh-Hans': '定金' } },
  last: ['credit', 'delivery'],
});

export const PurchaseOrderPage = documentPage({
  name: 'erp_purchase_order',
  label: 'Purchase Order',
  object: PurchaseOrder,
  first: 'order',
  lines: {
    objectName: 'erp_purchase_order_line',
    relationshipField: 'purchase_order',
    columns: ['line_number', 'item', 'work_to_do', 'quantity', 'open_quantity', 'expected_on', 'price', 'discount', 'amount', 'tax_rate', 'sales_order_line'],
  },
  last: ['more'],
});

const movedColumns = ['line_number', 'item', 'batch', 'quantity', 'base_quantity', 'order_line'];

export const DeliveryPage = documentPage({
  name: 'erp_delivery',
  label: 'Delivery',
  object: Delivery,
  first: 'delivery',
  lines: { objectName: 'erp_delivery_line', relationshipField: 'delivery', columns: movedColumns },
  last: ['address'],
});

export const PurchaseReceiptPage = documentPage({
  name: 'erp_purchase_receipt',
  label: 'Purchase Receipt',
  object: PurchaseReceipt,
  first: 'receipt',
  // A column where every value is empty is not shown, so this one is there only for outside work.
  lines: { objectName: 'erp_purchase_receipt_line', relationshipField: 'purchase_receipt', columns: [...movedColumns, 'production_report'] },
  last: ['more'],
});
