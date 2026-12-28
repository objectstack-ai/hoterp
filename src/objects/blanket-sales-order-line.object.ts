import { ObjectSchema } from '@objectstack/spec/data';
import { blanketOrderLine, WITH_CUSTOMER } from './blanket.js';

export const BlanketSalesOrderLine = ObjectSchema.create({
  name: 'erp_blanket_sales_order_line',
  label: 'Blanket Sales Order Line',
  pluralLabel: 'Blanket Sales Order Lines',
  description: 'One item of a blanket sales order, with what is agreed, taken and left.',
  icon: 'list',
  color: 'purple',
  ...blanketOrderLine(WITH_CUSTOMER),
});
