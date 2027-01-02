import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { PASSED_OVER } from './passed-over.js';

/**
 * Through which day stock is closed. The newest row is the one in force, whatever its date: a manager adds a later date
 * to close more, or an earlier one to reopen.
 */
export const StockClosing = ObjectSchema.create({
  name: 'erp_stock_closing',
  label: 'Closing',
  pluralLabel: 'Closings',
  description: 'Through which day nothing more is posted. The newest entry is in force.',
  icon: 'lock',
  color: 'pink',
  managedBy: 'append-only',
  userActions: { create: true },
  sharingModel: 'public_read',
  ownership: 'none',
  nameField: 'closed_through',
  highlightFields: ['closed_through', 'note', 'created_by', 'created_at'],
  fields: {
    closed_through: {
      type: 'date',
      label: 'Closed Through',
      required: true,
      inlineHelpText: 'Documents dated on or before this day are refused. To reopen, add an entry with an earlier day.',
    },
    ...PASSED_OVER,
    // Counted for each company: the highest is in force (src/logic/newest-closing.ts).
    turn: { type: 'number', label: 'Turn', scale: 0, readonly: true, hidden: true },
    note: { type: 'text', label: 'Note', maxLength: 500 },
  },
  validations: [
    {
      name: 'erp_closing_until_today',
      type: 'script',
      condition: P`record.closed_through != null && record.closed_through > today()`,
      message: 'Stock can be closed through today at the latest.',
    },
  ],
  indexes: [{ fields: ['created_at'] }, { fields: ['turn'] }],
});
