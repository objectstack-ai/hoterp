import { ObjectSchema } from '@objectstack/spec/data';

/** Further places to deliver to. The delivery address on the customer stays the one that is used when nothing else is said. */
export const CustomerAddress = ObjectSchema.create({
  name: 'erp_customer_address',
  label: 'Customer Address',
  pluralLabel: 'Customer Addresses',
  description: 'Another place where a customer wants goods delivered.',
  icon: 'map-pin',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'customer', 'contact_person', 'phone', 'active'],
  searchableFields: ['name'],
  fields: {
    customer: {
      type: 'lookup',
      label: 'Customer',
      reference: 'erp_customer',
      required: true,
      deleteBehavior: 'cascade',
      descriptionField: 'code',
      relatedListTitle: 'Other Addresses',
      relatedListColumns: ['name', 'address', 'contact_person', 'phone', 'active'],
    },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200, inlineHelpText: 'Such as Shop Downtown, or Building Site 4.' },
    address: { type: 'address', label: 'Address', required: true },
    contact_person: { type: 'text', label: 'Contact Person', maxLength: 100 },
    phone: { type: 'phone', label: 'Phone' },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
  indexes: [{ fields: ['customer', 'name'], unique: 'organization' }],
});
