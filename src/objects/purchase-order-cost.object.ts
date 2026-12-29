import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING, inBaseUnit } from './costs.js';
import { amountIn, currencyOf } from './money.js';

/**
 * What a line of a purchase order is expected to cost from a day on: what each Confirm made of its price, its tax and the exchange rate (rule 74 of docs/stages/03/design.md). The first row of a line holds for
 * every earlier day too. ⛔ A row is never changed.
 */
export const PurchaseOrderCost = ObjectSchema.create({
  name: 'erp_purchase_order_cost',
  label: 'Expected Cost',
  pluralLabel: 'Expected Costs',
  description: 'What each line of a purchase order is expected to cost, as it was confirmed.',
  icon: 'coins',
  color: 'blue',
  managedBy: 'engine-owned', // not append-only: with that, nobody could ever delete an order line again
  ...WRITTEN_BY_POSTING,
  nameField: 'valid_from',
  highlightFields: ['valid_from', 'amount', 'ordered_quantity', 'exchange_rate'],
  fields: {
    // A line that was never received can be deleted from an order that was reopened, and its costs go with it: a hook takes them away first, because nobody may delete them.
    purchase_order_line: { type: 'lookup', label: 'Order Line', reference: 'erp_purchase_order_line', required: true, deleteBehavior: 'cascade' },
    valid_from: { type: 'date', label: 'From', required: true, inlineHelpText: 'The first row of a line holds for earlier days too.' },
    amount: amountIn('currency', 'Amount', { requiredPermissions: ['erp_see_costs'], inlineHelpText: 'For the whole line, with the tax that counts as cost. Empty when the line had no price.' }),
    currency: currencyOf(),
    ordered_quantity: inBaseUnit('Ordered', { required: true }),
    unit: { type: 'text', label: 'Unit', required: true },
    exchange_rate: {
      type: 'number', label: 'Exchange Rate', precision: 24, scale: 12, required: true, inlineHelpText: "How much of this currency one unit of the company's currency bought on that day.",
    },
    // Two that one day brings are told apart by it.
    confirmed_at: { type: 'datetime', label: 'Confirmed At', required: true },
  },
  indexes: [{ fields: ['purchase_order_line', 'valid_from'] }],
});
