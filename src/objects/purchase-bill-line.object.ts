import { ObjectSchema } from '@objectstack/spec/data';
import { billLineFields, billLineGroups, billLineValidations, billedBy } from './money.js';

export const PurchaseBillLine = ObjectSchema.create({
  name: 'erp_purchase_bill_line',
  label: "Line of a Supplier's Bill",
  pluralLabel: "Lines of Suppliers' Bills",
  description: 'One item or charge on a bill or a credit.',
  icon: 'list',
  color: 'orange',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'category', 'quantity', 'price', 'amount'],
  relatedLists: [billedBy('purchase', 'Credits')],
  fieldGroups: billLineGroups('purchase', ['for_goods_sent_back']),
  fields: {
    ...billLineFields('purchase'),
    for_goods_sent_back: {
      type: 'boolean', label: 'For Goods Sent Back', defaultValue: false,
      inlineHelpText: 'On a credit for goods that a stock movement sent back, and not a return of their receipt. Such a credit changes no cost.',
    },
    // Rule 69: the amount was typed over to match the paper, and stays.
    amount_typed: { type: 'boolean', label: 'Amount Typed Over', defaultValue: false, readonly: true },
  },
  validations: billLineValidations,
  indexes: [{ fields: ['purchase_bill', 'line_number'] }, { fields: ['order_line'] }, { fields: ['purchase_order'] }, { fields: ['movement_line'] }, { fields: ['credited_line'] }, { fields: ['tax_rate'] }],
});
