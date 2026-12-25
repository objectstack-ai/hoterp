import { definePage } from '@objectstack/spec/ui';
import { linesToRead } from './lines.js';

/** The pages of bills and payments are the platform's, except that Edit opens a form over them, so that nothing is posted while something is not saved: see `linesToRead`. */
const page = (name: string, label: string, first: string, tables: Parameters<typeof linesToRead>[0][], last: string[]) => {
  const fields = (groups: string[]) => ({ type: 'record:details' as const, properties: { sections: groups.map((group) => ({ group })) } });
  return definePage({
    name, label, object: name, type: 'record', kind: 'slotted', isDefault: true,
    slots: { details: [fields([first]), ...tables.map((table) => linesToRead(table)), fields(last)] },
  });
};
const bill = (name: 'erp_sales_bill' | 'erp_purchase_bill', label: string) => {
  const relationshipField = name.slice('erp_'.length);
  return page(name, label, 'bill', [
    { objectName: `${name}_line`, relationshipField, columns: ['line_number', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'amount', 'tax_rate'] },
    {
      objectName: `${name}_tax`, relationshipField, columns: ['tax_rate', 'percentage', 'taxed_amount', 'tax'], title: { en: 'Tax by Rate', 'zh-Hans': '各税率的税额' }, sortBy: 'percentage',
    },
  ], ['totals', 'more']);
};
const payment = (name: 'erp_customer_payment' | 'erp_supplier_payment', label: string, item: string) => page(name, label, 'payment', [
  { objectName: `${name}_line`, relationshipField: name.slice('erp_'.length), columns: ['line_number', item, 'order', 'amount', 'written_off', 'write_off_reason'] },
], ['more']);

export const SalesBillPage = bill('erp_sales_bill', 'Bill to Customer');
export const PurchaseBillPage = bill('erp_purchase_bill', "Supplier's Bill");
export const CustomerPaymentPage = payment('erp_customer_payment', 'Payment Received', 'receivable');
export const SupplierPaymentPage = payment('erp_supplier_payment', 'Payment Made', 'payable');
