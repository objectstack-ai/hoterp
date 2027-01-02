import { ObjectSchema } from '@objectstack/spec/data';
import { blanketContract, WITH_CUSTOMER } from './blanket.js';

export const BlanketSalesOrderContract = ObjectSchema.create({
  name: 'erp_blanket_sales_order_contract',
  label: 'Contract of a Blanket Sales Order',
  pluralLabel: 'Contracts of Blanket Sales Orders',
  description: 'A signed contract that is kept with a blanket order.',
  icon: 'paperclip',
  color: 'purple',
  ...blanketContract(WITH_CUSTOMER),
});
