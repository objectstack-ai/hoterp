import { ObjectSchema } from '@objectstack/spec/data';
import { openItems } from './money.js';

export const Customer = ObjectSchema.create({
  name: 'erp_customer',
  label: 'Customer',
  pluralLabel: 'Customers',
  description: 'A company or person that goods are sold to.',
  icon: 'handshake',
  color: 'green',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'contact_person', 'phone', 'active'],
  searchableFields: ['code', 'name', 'tax_number'],
  // What is owed and billed stands before the other addresses: on a narrow screen only the first four fit, and the rest is under *More*.
  relatedLists: [
    'erp_sales_order', 'erp_delivery', openItems('sales'), 'erp_sales_bill', 'erp_customer_payment',
    { list: 'erp_customer_address', columns: ['name', 'address', 'contact_person', 'phone', 'active'], label: 'Other Addresses' },
    { list: 'erp_sales_price', columns: ['item', 'unit', 'price', 'currency', 'valid_from'] },
    { list: 'erp_statement', columns: ['from_date', 'to_date', 'balance_after', 'overdue', 'currency', 'created_at'], label: 'My Statements' },
  ],
  fieldGroups: [
    { key: 'company', label: 'Company', fields: ['code', 'name', 'tax_number', 'currency', 'active'] },
    { key: 'money', label: 'Bills and Payments', fields: ['payment_terms', 'tax_rate', 'credit_limit', 'on_hold'] },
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
    // Rule 85. Only the accounts manager writes them. Every set of ours that reads customers sees *On Hold*, so that nobody packs what will not be posted. It asks for a
    // capability all the same: without one, whoever administers the installation and every set that names no field could take a hold off.
    credit_limit: {
      type: 'currency', label: 'Credit Limit', min: 0, requiredPermissions: ['erp_see_credit'],
      inlineHelpText: "In the company's own currency. An order that goes above it is not confirmed. Leave it empty for no limit; zero means no credit.",
    },
    on_hold: {
      type: 'boolean', label: 'On Hold', defaultValue: false, requiredPermissions: ['erp_see_customer_hold'],
      inlineHelpText: 'No order is confirmed and nothing is delivered, unless the accounts manager approves the order.',
    },
    active: { type: 'boolean', label: 'Active', defaultValue: true },
  },
});
