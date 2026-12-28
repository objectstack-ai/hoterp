import { ObjectSchema } from '@objectstack/spec/data';
import { blanketOrderLine, WITH_SUPPLIER } from './blanket.js';

export const BlanketPurchaseOrderLine = ObjectSchema.create({
  name: 'erp_blanket_purchase_order_line',
  label: 'Blanket Purchase Order Line',
  pluralLabel: 'Blanket Purchase Order Lines',
  description: 'One item of a blanket purchase order, with what is agreed, taken and left.',
  icon: 'list',
  color: 'purple',
  ...blanketOrderLine(WITH_SUPPLIER),
});
