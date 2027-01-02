import { ObjectSchema } from '@objectstack/spec/data';

const account = (label: string, inlineHelpText?: string) => ({ type: 'text' as const, label, maxLength: 50, ...(inlineHelpText && { inlineHelpText }) });

/** docs/stages/03/design.md, rule 91: what the cost journal books to. The export of part 3D reads them. */
const ACCOUNTS = {
  stock_account: account('Account for Stock', 'In the accounting software, as all accounts here.'),
  received_not_billed_account: account('Account for Received, Not Billed', 'What came in from suppliers and is not on a bill yet.'),
  billed_not_here_account: account('Account for Billed, Not Here', 'What suppliers billed and has not come in yet.'),
  delivered_not_billed_account: account('Account for Delivered, Not Billed', 'What goods cost that customers have and that are not on a bill yet. With the account for cost of goods here, they are a cost from the day they leave.'),
  cost_of_goods_account: account('Account for Cost of Goods', 'What goods cost that customers were billed for. Bills of suppliers book goods for stock to it as well.'),
  own_use_account: account('Account for Own Use'),
  samples_account: account('Account for Samples'),
  scrap_account: account('Account for Scrap'),
  count_differences_account: account('Account for Count Differences'),
  brought_back_account: account('Account for Brought Back', 'Goods that came back from own use. Left empty, the account for own use.'),
  opening_stock_account: account('Account for Opening Stock'),
  production_account: account('Account for Production', 'What was used in making and what was made.'),
};

/**
 * Rule 95 of docs/stages/03/design.md: above these the accounts manager approves. Nothing is said of the smallest amount but that it is not below zero: with zero, everything of the kind needs it. The right is
 * held by every set of ours that reads Settings, so whoever administers the installation neither reads nor writes them.
 */
const approvedAbove = (label: string, inlineHelpText: string) => ({ type: 'currency' as const, label, min: 0, requiredPermissions: ['erp_see_approval_limits'], inlineHelpText });
const APPROVALS = {
  approve_payments_above: approvedAbove(
    'Approve Payments Above', "In the company's own currency. A payment that takes out more is posted only when the accounts manager has approved it, and so is one in advance for more than an order has left, or for nothing named. Empty: only payments to a supplier whose payments are on hold are approved.",
  ),
  approve_bills_above: approvedAbove(
    'Approve Bills Without Goods Above', "In the company's own currency. What the lines without goods of a supplier's bill come to with tax, such as rent or freight. Above this it is posted only when the accounts manager has approved it. Empty: nobody approves bills.",
  ),
};

/** Rule 61a of docs/stages/03/design.md. The accounts manager alone writes it, as the amounts above. */
const DEPOSITS = {
  deliver_after_deposit: {
    type: 'boolean' as const, label: 'Deliver Only After the Deposit', defaultValue: false, requiredPermissions: ['erp_see_approval_limits'],
    inlineHelpText: 'A delivery is posted only when the deposit that its order asks for is in, or the accounts manager lets the order through.',
  },
};

/** Rule 345 of docs/stages/07/design.md, for all kinds of *Approvals* alike. The accounts manager alone writes it, as the switch above. */
const OWN_DOCUMENTS = {
  own_documents_too: {
    type: 'boolean' as const, label: 'Their Own Documents Too', defaultValue: false, requiredPermissions: ['erp_see_approval_limits'],
    inlineHelpText: 'Approvers may then approve orders, purchase requests, issues and transfers that they wrote or asked about themselves. Otherwise somebody else has to.',
  },
};
/** Rule 411 of docs/stages/07/design.md. Those of an installation from before are filled by src/logic/accounts/open-since.ts. */
const remindAfter = (label: string, what: string) => ({
  type: 'number' as const, label, scale: 0, min: 1, max: 999, defaultValue: 45,
  inlineHelpText: `${what} when the day it is closed through is more days back than this. Empty: never.`,
});
const REMINDERS = {
  remind_stock_after: remindAfter('Remind to Close Stock After (Days)', 'Home reminds the stock manager'),
  remind_accounts_after: remindAfter('Remind to Close Accounts After (Days)', 'The Accounts Overview reminds the accounts manager'),
};

/**
 * What a company decides once for HotERP, in one row. Every stage that has something to ask adds a field group of its own here. A row that is missing means that
 * nothing is set, so whoever reads it goes on without. The seed in src/data/settings.ts makes the row on every installation, and `key` keeps it the only one.
 */
export const Settings = ObjectSchema.create({
  name: 'erp_settings',
  label: 'HotERP Settings',
  pluralLabel: 'HotERP Settings',
  description: 'What the company decides once for HotERP. Its language, time zone and currency are in the settings of the platform.',
  icon: 'settings',
  color: 'gray',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'key',
  enable: { clone: false, apiMethods: ['get', 'list', 'update'] }, // the one row is there from the start
  highlightFields: ['main_warehouse', 'reserve_days_ahead'],
  fieldGroups: [
    { key: 'planning', label: 'Planning', fields: ['main_warehouse', 'too_early_days', 'less_needed_percent', 'reserve_days_ahead'] },
    { key: 'approvals', label: 'Approvals', fields: [...Object.keys(APPROVALS), ...Object.keys(DEPOSITS), ...Object.keys(OWN_DOCUMENTS)] },
    { key: 'closing', label: 'Closing', fields: Object.keys(REMINDERS) },
    { key: 'accounts', label: 'Accounts in the Accounting Software', fields: Object.keys(ACCOUNTS) },
  ],
  fields: {
    // One option, so that the only row has a name that is translated.
    key: {
      type: 'select',
      label: 'Settings',
      required: true,
      readonly: true,
      defaultValue: 'settings',
      options: [{ value: 'settings', label: 'Settings of the Company' }],
    },
    // docs/stages/05/design.md, *Master data* and rules 252, 261 and 266
    main_warehouse: {
      type: 'lookup',
      label: 'Main Warehouse for Planning',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'What planning suggests comes into this warehouse. Unless a warehouse says otherwise, it is planned together with this one. Nothing is planned while this is empty.',
    },
    too_early_days: {
      type: 'number',
      label: 'Too Early by More Than (Days)',
      scale: 0,
      min: 0,
      max: 999,
      defaultValue: 7,
      inlineHelpText: 'A message says when something on order comes so many days before it is needed. Empty: never.',
    },
    less_needed_percent: {
      type: 'percent',
      label: 'Less Needed by More Than',
      precision: 5,
      scale: 2,
      min: 0,
      max: 100,
      defaultValue: 5,
      required: true,
      percentDisplay: 'plain',
      inlineHelpText: 'A message says when so much less is needed than is on order, in percent of what is on order.',
    },
    reserve_days_ahead: {
      type: 'number',
      label: 'Reserve at Most Ahead (Days)',
      scale: 0,
      min: 1,
      max: 999,
      inlineHelpText: 'Stock is held only for orders that are due within so many days, and for later ones when their day has come near. Reserve on an order takes stock whatever its day. Orders follow a change here within ten minutes. Empty: for all orders.',
    },
    ...REMINDERS,
    ...APPROVALS,
    ...DEPOSITS,
    ...OWN_DOCUMENTS,
    ...ACCOUNTS,
  },
  indexes: [{ fields: ['key'], unique: 'organization' }],
});
