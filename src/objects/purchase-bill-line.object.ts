import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { companyAmount } from './costs.js';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { billLineFields, billLineGroups, billLineValidations, billedBy } from './money.js';

export const PurchaseBillLine = ObjectSchema.create({
  name: 'erp_purchase_bill_line',
  label: "Line of a Supplier's Bill",
  pluralLabel: "Lines of Suppliers' Bills",
  description: 'One item or charge on a bill or a credit.',
  icon: 'list',
  color: 'orange',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'category', 'quantity', 'price', 'amount'],
  relatedLists: [billedBy('purchase', 'Credits')],
  fieldGroups: billLineGroups('purchase', ['for_goods_sent_back', 'credited_short', 'amount_with_currency']),
  fields: {
    ...billLineFields('purchase'),
    for_goods_sent_back: {
      type: 'boolean', label: 'For Goods Sent Back', defaultValue: false,
      inlineHelpText: 'On a credit for goods that a stock movement sent back, and not a return of their receipt. Such a credit changes no cost.',
    },
    // Rule 74. Whoever posts a credit of this line, or reverses it, writes it: 0 when nothing is left.
    credited_short: companyAmount('Credited Short', {
      readonly: true, visibleWhen: P`has(record.credited_short) && record.credited_short != null && double(record.credited_short) != 0.0`,
      inlineHelpText: 'All goods of this line were credited, and this part of what they cost was not. A credit of the price only takes it away.',
    }),
    /** For the picker of a cost entry, which shows an amount without its currency. In a group only because `pnpm lint` does not see that the picker reads it: a page leaves out what is hidden. */
    amount_with_currency: {
      type: 'formula', label: 'Amount', returnType: 'text', hidden: true,
      expression: { dialect: 'cel', source: "record.amount == null ? null : string(record.amount) + ' ' + record.purchase_bill.currency" },
    },
    // Rule 69: the amount was typed over to match the paper, and stays.
    amount_typed: { type: 'boolean', label: 'Amount Typed Over', defaultValue: false, readonly: true },
  },
  validations: billLineValidations,
  indexes: [{ fields: ['purchase_bill', 'line_number'] }, { fields: ['order_line'] }, { fields: ['purchase_order'] }, { fields: ['movement_line'] }, { fields: ['credited_line'] }, { fields: ['tax_rate'] }, { fields: ['credited_short'] }],
});
