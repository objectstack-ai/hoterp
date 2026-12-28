import { ObjectSchema } from '@objectstack/spec/data';
import { currencyOf } from './money.js';

/** Where money is kept. A payment names one. */
export const MoneyAccount = ObjectSchema.create({
  name: 'erp_money_account',
  label: 'Money Account',
  pluralLabel: 'Money Accounts',
  description: 'The bank accounts and cash boxes that money comes into and is paid from.',
  icon: 'landmark',
  color: 'teal',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'kind', 'currency', 'active'],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 100 },
    kind: {
      type: 'select', label: 'Kind', required: true, defaultValue: 'bank',
      options: [{ value: 'bank', label: 'Bank' }, { value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' }],
    },
    currency: { ...currencyOf('The three-letter code, such as USD.'), required: true },
    account: { type: 'text', label: 'Account in the Accounting Software', maxLength: 50 },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
});
