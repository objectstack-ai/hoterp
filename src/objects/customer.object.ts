import { ObjectSchema } from '@objectstack/spec/data';

export const Customer = ObjectSchema.create({
  name: 'erp_customer',
  label: 'Customer',
  pluralLabel: 'Customers',
  description: 'A company or person that goods are sold to.',
  icon: 'handshake',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'contact_person', 'phone', 'active'],
  searchableFields: ['code', 'name', 'tax_number'],
  relatedLists: [{
    list: 'erp_customer_address',
    columns: ['name', 'address', 'contact_person', 'phone', 'active'],
    label: 'Other Addresses',
  }, 'erp_sales_order', 'erp_delivery', { list: 'erp_sales_price', columns: ['item', 'unit', 'price', 'currency', 'valid_from'] }],
  fieldGroups: [
    { key: 'company', label: 'Company', fields: ['code', 'name', 'tax_number', 'currency', 'active'] },
    { key: 'contact', label: 'Contact', fields: ['contact_person', 'phone', 'email'] },
    { key: 'addresses', label: 'Addresses', fields: ['billing_address', 'delivery_address'] },
  ],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    tax_number: { type: 'text', label: 'Tax Number', maxLength: 50 },
    contact_person: { type: 'text', label: 'Contact Person', maxLength: 100 },
    phone: { type: 'phone', label: 'Phone' },
    email: { type: 'email', label: 'Email' },
    billing_address: { type: 'address', label: 'Billing Address' },
    delivery_address: { type: 'address', label: 'Delivery Address' },
    currency: {
      type: 'text',
      label: 'Currency',
      valueDomain: 'iso_4217_currency',
      inlineHelpText: 'The three-letter code, such as USD.',
    },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
});
