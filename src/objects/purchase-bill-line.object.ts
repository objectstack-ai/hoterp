import { P } from '@objectstack/spec';
import { CURRENCY_FRACTION_DIGITS, ObjectSchema } from '@objectstack/spec/data';
import { companyAmount } from './costs.js';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { billLineFields, billLineGroups, billLineValidations, billedBy } from './money.js';

/** An amount as text with the decimals of the currency: "45.50 USD", "46 JPY", "0.300 KWD". A number written as text has no zeros at its end. */
const withDecimals = (amount: string, currency: string) => {
  const of = (digits: number) => `${currency} in [${Object.entries(CURRENCY_FRACTION_DIGITS).filter(([, one]) => one === digits).map(([code]) => `'${code}'`).join(', ')}]`;
  const text = `string(${amount})`;
  const twoAtLeast = `(${text}.matches('[.][0-9]$') ? '0' : ${text}.contains('.') ? '' : '.00')`;
  const third = `(${of(3)} && !${text}.matches('[.][0-9][0-9][0-9]$') ? '0' : '')`;
  return `${text} + (${of(0)} ? '' : ${twoAtLeast} + ${third}) + ' ' + ${currency}`;
};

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
  fieldGroups: billLineGroups('purchase', ['for_goods_sent_back', 'credited_short', 'amount_and_what_for']),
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
    /**
     * Under the name in the list of a cost entry: "45.00 USD · Freight". An amount alone would stand there without its currency. It is no column of the whole table (*Browse all records*), which offers to sort by
     * every column and gets an error for a formula. In a group only because `pnpm lint` does not see that the list reads it: a page leaves out what is hidden.
     */
    amount_and_what_for: {
      type: 'formula', label: 'Amount and What For', returnType: 'text', hidden: true,
      expression: {
        dialect: 'cel',
        source: `(record.amount == null ? '' : ${withDecimals('record.amount', "record.purchase_bill.?currency.orValue('')")} + ' · ') + record.category.?name.orValue(record.item.?name.orValue(''))`,
      },
    },
    // Rule 69: the amount was typed over to match the paper, and stays.
    amount_typed: { type: 'boolean', label: 'Amount Typed Over', defaultValue: false, readonly: true },
  },
  validations: billLineValidations,
  indexes: [{ fields: ['purchase_bill', 'line_number'] }, { fields: ['order_line'] }, { fields: ['purchase_order'] }, { fields: ['movement_line'] }, { fields: ['credited_line'] }, { fields: ['tax_rate'] }, { fields: ['credited_short'] }],
});
