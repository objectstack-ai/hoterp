import { ObjectSchema } from '@objectstack/spec/data';
import { openItemFields, openItemLists, openItemValidations } from './money.js';

/**
 * One amount that we owe a supplier, or that a supplier owes us, and what is left of it. It is above zero when we owe the supplier. ⛔ Written by posting only.
 */
export const Payable = ObjectSchema.create({
  name: 'erp_payable',
  label: 'Payable',
  pluralLabel: 'Payables',
  description: 'What each supplier is owed, or owes, bill by bill.',
  icon: 'wallet-cards',
  color: 'purple',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  // Posting writes these, and the entries are themselves the history: no activity stream and no comments.
  enable: { activities: false, feeds: false },
  nameField: 'source_document_number',
  highlightFields: ['source_document_number', 'supplier', 'open_amount', 'due_date', 'amount', 'kind', 'item_date'],
  searchableFields: ['source_document_number', 'reference'],
  relatedLists: openItemLists('purchase'),
  fields: openItemFields('purchase'),
  validations: openItemValidations,
  indexes: [{ fields: ['supplier', 'currency', 'due_date'] }, { fields: ['source_object', 'source_record'] }, { fields: ['order'] }, { fields: ['open_amount', 'due_date'] }],
});
