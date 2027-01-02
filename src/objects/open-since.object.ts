import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 411 of docs/stages/07/design.md: since which day stock and accounts are open, one row for each company, and from which day on the page reminds of it. A dashboard cannot ask for the closing that is in force, nor take
 * days from Settings off a date, so both are kept. Two objects and not one, because a tile is hidden from whoever may not read what it counts, and each of the two is one person's. src/logic/accounts/open-since.ts writes them.
 */
const openSince = (name: 'erp_stock_open' | 'erp_accounts_open', of: 'Stock' | 'Accounts') =>
  ObjectSchema.create({
    name,
    label: `${of} Open Since`,
    pluralLabel: `${of} Open Since`,
    description: `Since which day ${of.toLowerCase()} ${of === 'Stock' ? 'is' : 'are'} open, for the reminder to close.`,
    icon: 'calendar-clock',
    color: 'amber',
    managedBy: 'engine-owned',
    sharingModel: 'public_read',
    ownership: 'none',
    enable: { activities: false, feeds: false, clone: false },
    nameField: 'open_since',
    highlightFields: ['open_since', 'closed_through', 'remind_from'],
    fields: {
      // One option: so there is one row for each company.
      key: { type: 'select', label: 'Of', required: true, readonly: true, hidden: true, defaultValue: 'open', options: [{ value: 'open', label: of }] },
      open_since: { type: 'date', label: 'Open Since', readonly: true, inlineHelpText: 'The day after the one it is closed through. Never closed: the first day of the ledgers. Empty while nothing was posted.' },
      closed_through: { type: 'date', label: 'Closed Through', readonly: true, inlineHelpText: 'Empty when it was never closed.' },
      remind_from: { type: 'date', label: 'Reminds From', readonly: true, inlineHelpText: 'As many days later as Settings say. Empty: never.' },
    },
    indexes: [{ fields: ['key'], unique: 'organization' }],
  });
export const StockOpen = openSince('erp_stock_open', 'Stock');
export const AccountsOpen = openSince('erp_accounts_open', 'Accounts');
