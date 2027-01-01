import { ObjectSchema } from '@objectstack/spec/data';
import { blanketOrder, WITH_SUPPLIER } from './blanket.js';

export const BlanketPurchaseOrder = ObjectSchema.create({
  name: 'erp_blanket_purchase_order',
  label: 'Blanket Purchase Order',
  pluralLabel: 'Blanket Purchase Orders',
  description: 'Quantities and prices agreed with a supplier for a period, and what has been taken of them.',
  icon: 'file-signature',
  color: 'purple',
  ...blanketOrder(WITH_SUPPLIER),
});
