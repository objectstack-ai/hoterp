import { ObjectSchema } from '@objectstack/spec/data';
import { openItemFields, openItemLists, openItemValidations } from './money.js';

/**
 * One amount that a customer owes, or that we owe a customer, and what is left of it. It is above zero when the customer owes us. ⛔ Written by posting only.
 */
export const Receivable = ObjectSchema.create({
  name: 'erp_receivable',
  label: 'Receivable',
  pluralLabel: 'Receivables',
  description: 'What each customer owes, or is owed, bill by bill.',
  icon: 'wallet',
  color: 'blue',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  // Posting writes these, and the entries are themselves the history: no activity stream and no comments.
  enable: { activities: false, feeds: false },
  nameField: 'source_document_number',
  highlightFields: ['source_document_number', 'customer', 'open_amount', 'due_date', 'amount', 'kind', 'item_date'],
  searchableFields: ['source_document_number', 'reference'],
  relatedLists: openItemLists('sales'),
  fields: openItemFields('sales'),
  validations: openItemValidations,
  indexes: [{ fields: ['customer', 'currency', 'due_date'] }, { fields: ['source_object', 'source_record'] }, { fields: ['order'] }, { fields: ['open_amount', 'due_date'] }],
});
