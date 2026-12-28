import { definePage } from '@objectstack/spec/ui';
import { CustomerPayment } from '../objects/customer-payment.object.js';
import { PurchaseBill } from '../objects/purchase-bill.object.js';
import { SalesBill } from '../objects/sales-bill.object.js';
import { SupplierPayment } from '../objects/supplier-payment.object.js';
import { LINES_READ } from '../objects/money.js';
import { linesToRead } from './lines.js';
import { ownFieldsOf } from './own-fields.js';

/** The pages of bills and payments are the platform's, except that Edit opens a form over them, so that nothing is posted while something is not saved: see `linesToRead`. */
const page = (object: Parameters<typeof ownFieldsOf>[0] & { name: string }, label: string, first: string, tables: Parameters<typeof linesToRead>[0][], last: string[], settled: (ReturnType<typeof linesToRead> | (typeof toApprove)[number])[] = []) => {
  const fields = (groups: string[]) => ({ type: 'record:details' as const, properties: { sections: groups.map((group) => ({ group })) } });
  return definePage({
    name: object.name, label, object: object.name, type: 'record', kind: 'slotted', isDefault: true,
    slots: { details: [fields([first]), ...settled, ...tables.map((table) => linesToRead(table)), fields(last), ownFieldsOf(object)] },
  });
};
/** Rule 95: what a payment that takes money out asks to be approved for, before it is. The numbers are there only when it needs an approval as things are when the page is opened: src/logic/money/approval-shown.ts. */
const TO_APPROVE = "record.status == 'draft' && has(record.left_over_now) && record.left_over_now != null";
const leftOver = {
  type: 'record:details' as const, visibleWhen: TO_APPROVE,
  properties: { sections: [{ label: { en: 'What Is to Be Approved', 'zh-Hans': '待批准的内容' }, fields: ['left_over_now'], hideEmpty: false }] },
};
const toApprove = [
  leftOver,
  // Not a list like the lines below it: that has New and Import, and nothing is entered here. In a section for the reason of `linesToRead`.
  {
    type: 'page:section' as const, visibleWhen: `${TO_APPROVE} && current_user.hasCapability('erp_see_costs')`,
    properties: {
      children: [{
        type: 'record:line_items' as const,
        properties: {
          childObject: 'erp_supplier_payment_line', relationshipField: 'supplier_payment', readonly: true, hideEmpty: true, limit: LINES_READ,
          title: { en: 'Paid in Advance', 'zh-Hans': '预付的订单' }, filter: [{ field: 'order', operator: 'is_not_null' as const }], sort: [{ field: 'line_number', order: 'asc' as const }],
          columns: ['line_number', 'order', 'amount', 'left_in_advance', 'above_order_now'].map((name) => ({ name })),
        },
      }],
    },
  },
];
const bill = (object: typeof SalesBill | typeof PurchaseBill, label: string) => {
  const { name } = object;
  const relationshipField = name.slice('erp_'.length);
  const item = object === SalesBill ? 'receivable' : 'payable';
  /** Whether it is paid, and with what: its open item, which names the bill by its id, and what changed that. */
  const isOwed = `record.status in ['posted', 'reversed'] && has(record.${item}) && record.${item} != null`;
  // The document comes first: a phone makes the first column the title of a card, and would write the status as its code there.
  const settled = [
    linesToRead({
      objectName: `erp_${item}`, relationshipField: 'source_record', columns: ['source_document_number', 'payment_state', 'open_amount', 'paid_amount', 'credited_amount', 'written_off_amount', 'due_date'],
      title: { en: 'What Is Open', 'zh-Hans': '未结情况' }, sortBy: 'item_date',
    }, isOwed),
    linesToRead({
      objectName: `erp_${item}_entry`, relationshipField: item, relationshipValueField: item, columns: ['entry_date', 'settled_with', 'kind', 'amount', 'reason'],
      filter: [{ field: 'kind', operator: 'not_equals', value: 'posted' }], title: { en: 'Payments, Credits and Deposits', 'zh-Hans': '付款、贷项单和定金' }, sortBy: 'posted_at',
    }, isOwed),
  ];
  return page(object, label, 'bill', [
    { objectName: `${name}_line`, relationshipField, columns: ['line_number', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'amount', 'tax_rate'] },
    {
      objectName: `${name}_tax`, relationshipField, columns: ['tax_rate', 'percentage', 'taxed_amount', 'tax'], title: { en: 'Tax by Rate', 'zh-Hans': '各税率的税额' }, sortBy: 'percentage',
    },
  ], ['totals', 'more'], settled);
};
const payment = (object: typeof CustomerPayment | typeof SupplierPayment, label: string, item: string, asks: (typeof toApprove)[number][]) => page(object, label, 'payment', [
  { objectName: `${object.name}_line`, relationshipField: object.name.slice('erp_'.length), columns: ['line_number', item, 'order', 'amount', 'written_off', 'write_off_reason'] },
], ['more'], asks);

export const SalesBillPage = bill(SalesBill, 'Bill to Customer');
export const PurchaseBillPage = bill(PurchaseBill, "Supplier's Bill");
export const CustomerPaymentPage = payment(CustomerPayment, 'Payment Received', 'receivable', [leftOver]);
export const SupplierPaymentPage = payment(SupplierPayment, 'Payment Made', 'payable', toApprove);
