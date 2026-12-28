import { ObjectSchema } from '@objectstack/spec/data';
import { blanketOrder, WITH_CUSTOMER } from './blanket.js';

export const BlanketSalesOrder = ObjectSchema.create({
  name: 'erp_blanket_sales_order',
  label: 'Blanket Sales Order',
  pluralLabel: 'Blanket Sales Orders',
  description: 'Quantities and prices agreed with a customer for a period, and what has been taken of them.',
  icon: 'file-signature',
  color: 'purple',
  ...blanketOrder(WITH_CUSTOMER),
});
