import { ObjectSchema } from '@objectstack/spec/data';
import { PASSED_OVER } from './passed-over.js';
import { WRITTEN_BY_POSTING } from './costs.js';

/**
 * Through which day the accounts are closed: rules 86 to 89 of docs/stages/03/design.md. The newest row is the one in force, whatever its date, as for stock. ⛔ Only *Close Accounts* adds one, because it is
 * refused while costs are worked out, and because it stores the month in figures.
 */
export const AccountsClosing = ObjectSchema.create({
  name: 'erp_accounts_closing',
  label: 'Closing of the Accounts',
  pluralLabel: 'Closings of the Accounts',
  description: 'Through which day no bill, payment or cost changes any more. The newest entry is in force.',
  icon: 'lock',
  color: 'blue',
  managedBy: 'append-only',
  ...WRITTEN_BY_POSTING,
  nameField: 'closed_through',
  highlightFields: ['closed_through', 'from_day', 'reopens', 'note', 'created_by', 'created_at'],
  fields: {
    closed_through: { type: 'date', label: 'Closed Through', required: true, inlineHelpText: 'Nothing dated on or before this day is posted.' },
    from_day: { type: 'date', label: 'Figures From', inlineHelpText: 'The first day of the figures. Empty when they begin with the first document, and for a reopening, which has none.' },
    reopens: { type: 'boolean', label: 'Reopening', required: true, defaultValue: false, inlineHelpText: 'It opened the days after it again. It has no figures.' },
    ...PASSED_OVER, closed_anyway: { ...PASSED_OVER.closed_anyway, readonly: true },
    // Counted for each company: the highest is in force (src/logic/newest-closing.ts).
    turn: { type: 'number', label: 'Turn', scale: 0, readonly: true, hidden: true },
    note: { type: 'text', label: 'Note', maxLength: 500 },
    // `MonthInFigures` of src/logic/accounts/month-in-figures.ts. A document and no columns, because it has a row for each tax rate, money account and currency.
    figures: { type: 'json', label: 'Month in Figures', hidden: true, requiredPermissions: ['erp_see_costs'] },
  },
  indexes: [{ fields: ['created_at'] }, { fields: ['turn'] }, { fields: ['closed_through'] }],
});
