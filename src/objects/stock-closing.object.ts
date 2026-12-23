import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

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
    // For the hook that refuses such a day. `today()` in a formula is the day where the company is, as in the default date of a
    // movement; in a validation it would be the day in UTC.
    is_after_today: {
      type: 'formula',
      label: 'Is After Today',
      returnType: 'boolean',
      expression: F`record.closed_through != null && record.closed_through > today()`,
      hidden: true,
    },
    note: { type: 'text', label: 'Note', maxLength: 500 },
  },
  indexes: [{ fields: ['created_at'] }],
});
