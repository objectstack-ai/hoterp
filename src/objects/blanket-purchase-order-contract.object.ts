import { ObjectSchema } from '@objectstack/spec/data';
import { blanketContract, WITH_SUPPLIER } from './blanket.js';

export const BlanketPurchaseOrderContract = ObjectSchema.create({
  name: 'erp_blanket_purchase_order_contract',
  label: 'Contract of a Blanket Purchase Order',
  pluralLabel: 'Contracts of Blanket Purchase Orders',
  description: 'A signed contract that is kept with a blanket order.',
  icon: 'paperclip',
  color: 'purple',
  ...blanketContract(WITH_SUPPLIER),
});
