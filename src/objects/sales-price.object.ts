import { F, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { storedItemCode } from './stored-item-code.js';

/** What an item costs a customer, or everybody. Rule 28 says which of them a line gets. */
export const SalesPrice = ObjectSchema.create({
  name: 'erp_sales_price',
  label: 'Sales Price',
  pluralLabel: 'Sales Prices',
  description: 'What an item is sold for, from a day on: to everybody, or to one customer.',
  icon: 'tag',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['item', 'unit', 'price', 'currency', 'customer', 'valid_from'],
  fields: {
    name: {
      type: 'formula',
      label: 'Name',
      returnType: 'text',
      expression: F`record.item.name + ' · ' + record.customer.?name.orValue('Everybody')`,
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      required: true,
      deleteBehavior: 'cascade',
      descriptionField: 'code',
      lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
      relatedListColumns: ['customer', 'unit', 'price', 'currency', 'valid_from'],
    },
    item_code: storedItemCode,
    unit: {
      type: 'text',
      label: 'Unit',
      required: true,
      unitConfig: { unitMode: 'code' },
      inlineHelpText: "The item's base unit or one of its other units. A price for the base unit also gives one for the others.",
    },
    currency: { type: 'text', label: 'Currency', required: true, valueDomain: 'iso_4217_currency', inlineHelpText: 'The three-letter code, such as USD.' },
    customer: {
      type: 'lookup',
      label: 'Customer',
      reference: 'erp_customer',
      deleteBehavior: 'cascade',
      descriptionField: 'code',
      inlineHelpText: 'Leave empty for a price for everybody.',
      relatedListColumns: ['item', 'unit', 'price', 'currency', 'valid_from'],
    },
    valid_from: {
      type: 'date',
      label: 'Valid From',
      required: true,
      defaultValue: cel`today()`,
      inlineHelpText: 'For orders dated that day or later, until a newer price begins.',
    },
    price: {
      type: 'number',
      label: 'Price',
      required: true,
      precision: 15,
      scale: 5,
      min: 0,
      requiredPermissions: ['erp_see_sales_prices'],
      inlineHelpText: 'For one of the unit, without tax.',
    },
    // An empty customer would not collide in a unique index, so the index is on this text.
    customer_key: {
      type: 'text',
      label: 'Customer Key',
      hidden: true,
      readonly: true,
      expression: F`has(record.customer) && record.customer != null ? record.customer : '-'`,
    },
  },
  indexes: [{ fields: ['item', 'unit', 'currency', 'customer_key', 'valid_from'], unique: 'organization' }, { fields: ['item_code'] }],
});
