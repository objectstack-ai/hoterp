import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING } from './costs.js';

/** Which matches and write-offs are in which export (rule 90 of docs/stages/03/design.md): one row for each entry of a receivable or a payable. The documents name their export themselves. */
export const ExportMatch = ObjectSchema.create({
  name: 'erp_export_match',
  label: 'Exported Match',
  pluralLabel: 'Exported Matches',
  description: 'Which matches and write-offs are in which export.',
  icon: 'link',
  color: 'purple',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'match_number',
  highlightFields: ['match_number', 'accounting_export', 'receivable_entry', 'payable_entry'],
  fields: {
    accounting_export: { type: 'lookup', label: 'Export', reference: 'erp_accounting_export', required: true, deleteBehavior: 'cascade' },
    match_number: { type: 'text', label: 'Match', maxLength: 100 },
    receivable_entry: { type: 'lookup', label: 'Receivable Entry', reference: 'erp_receivable_entry', deleteBehavior: 'restrict' },
    payable_entry: { type: 'lookup', label: 'Payable Entry', reference: 'erp_payable_entry', deleteBehavior: 'restrict' },
  },
  // Each goes into one export only.
  indexes: [{ fields: ['accounting_export'] }, { fields: ['receivable_entry'], unique: 'organization' }, { fields: ['payable_entry'], unique: 'organization' }],
});
