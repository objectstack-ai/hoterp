import { ObjectSchema } from '@objectstack/spec/data';

/** What a bill line without goods is for. */
export const BillCategory = ObjectSchema.create({
  name: 'erp_bill_category',
  label: 'Category',
  pluralLabel: 'Categories',
  description: 'What a line without goods is for, such as freight, rent or repairs.',
  icon: 'tags',
  color: 'orange',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'account', 'active'],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 100 },
    account: { type: 'text', label: 'Account in the Accounting Software', maxLength: 50 },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
});
