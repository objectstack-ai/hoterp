import { definePage } from '@objectstack/spec/ui';
import { CustomerPayment } from '../objects/customer-payment.object.js';
import { PurchaseBill } from '../objects/purchase-bill.object.js';
import { SalesBill } from '../objects/sales-bill.object.js';
import { SupplierPayment } from '../objects/supplier-payment.object.js';
import { linesToRead } from './lines.js';
import { ownFieldsOf } from './own-fields.js';

/** The pages of bills and payments are the platform's, except that Edit opens a form over them, so that nothing is posted while something is not saved: see `linesToRead`. */
const page = (object: Parameters<typeof ownFieldsOf>[0] & { name: string }, label: string, first: string, tables: Parameters<typeof linesToRead>[0][], last: string[]) => {
  const fields = (groups: string[]) => ({ type: 'record:details' as const, properties: { sections: groups.map((group) => ({ group })) } });
  return definePage({
    name: object.name, label, object: object.name, type: 'record', kind: 'slotted', isDefault: true,
    slots: { details: [fields([first]), ...tables.map((table) => linesToRead(table)), fields(last), ownFieldsOf(object)] },
  });
};
const bill = (object: typeof SalesBill | typeof PurchaseBill, label: string) => {
  const { name } = object;
  const relationshipField = name.slice('erp_'.length);
  return page(object, label, 'bill', [
    { objectName: `${name}_line`, relationshipField, columns: ['line_number', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'amount', 'tax_rate'] },
    {
      objectName: `${name}_tax`, relationshipField, columns: ['tax_rate', 'percentage', 'taxed_amount', 'tax'], title: { en: 'Tax by Rate', 'zh-Hans': '各税率的税额' }, sortBy: 'percentage',
    },
  ], ['totals', 'more']);
};
const payment = (object: typeof CustomerPayment | typeof SupplierPayment, label: string, item: string) => page(object, label, 'payment', [
  { objectName: `${object.name}_line`, relationshipField: object.name.slice('erp_'.length), columns: ['line_number', item, 'order', 'amount', 'written_off', 'write_off_reason'] },
], ['more']);

export const SalesBillPage = bill(SalesBill, 'Bill to Customer');
export const PurchaseBillPage = bill(PurchaseBill, "Supplier's Bill");
export const CustomerPaymentPage = payment(CustomerPayment, 'Payment Received', 'receivable');
export const SupplierPaymentPage = payment(SupplierPayment, 'Payment Made', 'payable');
