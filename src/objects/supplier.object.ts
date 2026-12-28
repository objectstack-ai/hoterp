import { ObjectSchema } from '@objectstack/spec/data';
import { openItems } from './money.js';

export const Supplier = ObjectSchema.create({
  name: 'erp_supplier',
  label: 'Supplier',
  pluralLabel: 'Suppliers',
  description: 'A company or person that goods are bought from.',
  icon: 'factory',
  color: 'orange',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'contact_person', 'phone', 'active'],
  searchableFields: ['code', 'name', 'tax_number'],
  relatedLists: [{
    list: 'erp_supplier_item',
    columns: ['item', 'supplier_code', 'unit', 'price', 'currency'],
    label: 'Items',
  }, 'erp_purchase_order', 'erp_purchase_receipt', openItems('purchase'), 'erp_purchase_bill', 'erp_supplier_payment', { list: 'erp_statement', columns: ['from_date', 'to_date', 'balance_after', 'overdue', 'currency', 'created_at'], label: 'My Statements' }],
  fieldGroups: [
    { key: 'company', label: 'Company', fields: ['code', 'name', 'tax_number', 'currency', 'active'] },
    { key: 'money', label: 'Bills and Payments', fields: ['payment_terms', 'tax_rate'] },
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
    payment_terms: { type: 'lookup', label: 'Payment Terms', reference: 'erp_payment_terms', deleteBehavior: 'restrict', relatedList: false, inlineHelpText: 'When a bill is due. Without terms it is due on its date.' },
    tax_rate: {
      type: 'lookup', label: 'Tax Rate', reference: 'erp_tax_rate', deleteBehavior: 'restrict', relatedList: false, descriptionField: 'percentage', lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'For every line of theirs. Leave it empty to take the rate of the item.',
    },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
});
