import { definePage } from '@objectstack/spec/ui';
import { Delivery } from '../objects/delivery.object.js';
import { PurchaseOrder } from '../objects/purchase-order.object.js';
import { PurchaseReceipt } from '../objects/purchase-receipt.object.js';
import { SalesOrder } from '../objects/sales-order.object.js';
import { APPROVAL, WAITS_FOR_APPROVAL } from './approval-on-page.js';
import { linesByState, linesWithShelves } from './lines.js';
import { OWN_FIELDS, ownFieldsOf } from './own-fields.js';

/** Fields of the row that another object, named by `object`, works out for this document as the page is read. `names` is the field by which it names the document. */
type WorkedOut = { object: string; names: string; fields: string[]; when: string; label: { en: string; 'zh-Hans': string } };
const workedOut = (block?: WorkedOut) => (block ? [{
  // Without the right to read the object the platform would write here that the record is missing.
  type: 'record:details' as const, visibleWhen: `${block.when} && current_user.can('${block.object}', 'read')`,
  dataSource: { object: block.object, filter: [{ field: block.names, operator: 'equals' as const, value: '{record_id}' }] },
  // It can be several lines, which the platform would write one behind the other.
  responsiveStyles: { large: { whiteSpace: 'pre-line' } },
  properties: { sections: [{ label: block.label, fields: block.fields, hideEmpty: true }] },
}] : []);

/**
 * The page of an order, a receipt or a delivery is the platform's, except that Edit opens a form over it, so that nothing is confirmed or posted
 * while something is not saved: see `linesToRead` in lines.ts. `first` and `last` are the groups of its fields above and below the lines.
 * `notice` says something only now and then, above the lines, and `worked` stands below them: see `WorkedOut`. The customer's own fields come after the last group. A document that `canWait` for
 * an approval says so at its top.
 */
export const documentPage = ({ object, first, notice, lines, worked, last, canWait = false, ...page }: {
  name: string; label: string; object: Parameters<typeof ownFieldsOf>[0] & { name: string }; first: string; notice?: WorkedOut; lines: ReturnType<typeof linesByState>; worked?: WorkedOut; last?: string[]; canWait?: boolean;
}) => definePage({
  ...page,
  object: object.name,
  type: 'record',
  kind: 'slotted',
  isDefault: true,
  slots: {
    ...(canWait && { alerts: [WAITS_FOR_APPROVAL] }),
    details: [
      ...(canWait ? [APPROVAL] : []),
      { type: 'record:details', properties: { sections: [{ group: first }, ...(last ? [] : [OWN_FIELDS])] } },
      ...workedOut(notice),
      ...lines,
      ...workedOut(worked),
      ...(last ? [{ type: 'record:details' as const, properties: { sections: last.map((group) => ({ group })) } }, ownFieldsOf(object)] : []),
    ],
  },
});

/** The three states of an order, for its columns: nothing is open or reserved yet, goods are on their way, and nothing is expected any more. */
const ENDED = "record.status in ['closed', 'cancelled']";
const NEVER_CONFIRMED = `!(${ENDED}) && record.first_confirmed_at == null`;
const CONFIRMED_BEFORE = `!(${ENDED}) && record.first_confirmed_at != null`;

export const SalesOrderPage = documentPage({
  name: 'erp_sales_order',
  label: 'Sales Order',
  object: SalesOrder,
  first: 'order',
  // Rule 85a of docs/stages/03/design.md: what Confirm says, before anybody presses it.
  notice: { object: 'erp_late_customer', names: 'sales_order', fields: ['customer', 'late'], when: "record.status == 'draft'", label: { en: 'Late in Paying', 'zh-Hans': '逾期款项' } },
  lines: linesByState({ objectName: 'erp_sales_order_line', relationshipField: 'sales_order' }, [
    { when: NEVER_CONFIRMED, columns: ['line_number', 'item', 'quantity', 'promised_on', 'price', 'discount', 'amount', 'tax_rate', 'reserves_from'] },
    { when: CONFIRMED_BEFORE, columns: ['line_number', 'item', 'quantity', 'open_quantity', 'reserved_quantity', 'promised_on', 'price', 'discount', 'amount', 'tax_rate', 'reserves_from'] },
    { when: ENDED, columns: ['line_number', 'item', 'quantity', 'open_quantity', 'price', 'discount', 'amount', 'tax_rate', 'promised_on', 'reserves_from'] },
  ]),
  // Rule 61a of docs/stages/03/design.md
  worked: { object: 'erp_order_deposit', names: 'sales_order', fields: ['missing'], when: 'record.first_confirmed_at != null && record.deposit_amount != null && record.deposit_amount > 0', label: { en: 'Deposit', 'zh-Hans': '定金' } },
  last: ['credit', 'delivery'],
  canWait: true,
});

export const PurchaseOrderPage = documentPage({
  name: 'erp_purchase_order',
  label: 'Purchase Order',
  object: PurchaseOrder,
  first: 'order',
  lines: linesByState({ objectName: 'erp_purchase_order_line', relationshipField: 'purchase_order' }, [
    // Only Confirm says on the order whether it has outside work, so a draft shows that column always.
    { when: NEVER_CONFIRMED, columns: ['line_number', 'item', 'work_to_do', 'quantity', 'expected_on', 'price', 'discount', 'amount', 'tax_rate', 'sales_order_line'] },
    { when: `${CONFIRMED_BEFORE} && (record.status == 'draft' || record.has_outside_work == true)`, columns: ['line_number', 'item', 'work_to_do', 'quantity', 'open_quantity', 'expected_on', 'price', 'discount', 'amount', 'tax_rate', 'sales_order_line'] },
    { when: `${CONFIRMED_BEFORE} && record.status != 'draft' && record.has_outside_work != true`, columns: ['line_number', 'item', 'quantity', 'open_quantity', 'expected_on', 'price', 'discount', 'amount', 'tax_rate', 'sales_order_line'] },
    { when: ENDED, columns: ['line_number', 'item', 'quantity', 'open_quantity', 'price', 'discount', 'amount', 'tax_rate', 'expected_on', 'work_to_do', 'sales_order_line'] },
  ]),
  last: ['more', 'anyway'],
  canWait: true,
});

const movedColumns = ['line_number', 'item', 'batch', 'shelf', 'quantity', 'base_quantity', 'order_line'];

export const DeliveryPage = documentPage({
  name: 'erp_delivery',
  label: 'Delivery',
  object: Delivery,
  first: 'delivery',
  lines: linesWithShelves({ objectName: 'erp_delivery_line', relationshipField: 'delivery', columns: movedColumns }),
  last: ['address'],
});

export const PurchaseReceiptPage = documentPage({
  name: 'erp_purchase_receipt',
  label: 'Purchase Receipt',
  object: PurchaseReceipt,
  first: 'receipt',
  // The last column is for outside work. Nothing on a receipt says whether it has any, so it stands on all of them.
  lines: linesWithShelves({ objectName: 'erp_purchase_receipt_line', relationshipField: 'purchase_receipt', columns: [...movedColumns, 'production_report'] }),
  last: ['more'],
});
