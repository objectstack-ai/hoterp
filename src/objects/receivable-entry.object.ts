import { ObjectSchema } from '@objectstack/spec/data';
import { entryFields } from './money.js';

/** The ledger of receivables. ⛔ Append-only: what is open on an item is the sum of its entries, on any day (rule 83). */
export const ReceivableEntry = ObjectSchema.create({
  name: 'erp_receivable_entry',
  label: 'Receivable Entry',
  pluralLabel: 'Receivable Entries',
  description: 'Every change of what customers owe, in the order it was posted.',
  icon: 'scroll-text',
  color: 'purple',
  managedBy: 'append-only',
  sharingModel: 'public_read',
  ownership: 'none',
  enable: { activities: false, feeds: false },
  nameField: 'source_document_number',
  highlightFields: ['entry_date', 'receivable', 'kind', 'amount', 'source_document_number'],
  searchableFields: ['source_document_number', 'match_number'],
  relatedLists: [{ list: 'erp_receivable_entry', label: 'Undone By' }],
  fields: entryFields('sales'),
  indexes: [{ fields: ['receivable', 'entry_date'] }, { fields: ['source_object', 'source_record'] }, { fields: ['match_number'] }, { fields: ['entry_date'] }],
});
