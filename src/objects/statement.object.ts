import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { amountIn, currencyOf } from './money.js';

/**
 * A statement as it was worked out when somebody pressed the button: rule 84 of docs/stages/03/design.md. ⛔ Written by that button only, and nothing is read from it but its page and its print.
 *
 * PLATFORM-GAP objectstack-ai/objectstack#44151: no page can show a list that is worked out as it opens, and a print takes its lines from records. So the figures are kept in records of whoever asked for
 * them, whom nobody else can see, and the platform deletes them after a month.
 */
export const KEPT = { class: 'transient' as const, ttl: { field: 'created_at', expireAfter: '30d' } };

export const Statement = ObjectSchema.create({
  name: 'erp_statement',
  label: 'Statement',
  pluralLabel: 'Statements',
  description: 'What was billed, credited and paid in a period, and what is open. Press the button again for a new one: this one stays as it was, and goes after a month.',
  icon: 'file-text',
  color: 'green',
  managedBy: 'engine-owned',
  sharingModel: 'private',
  ownership: 'user',
  lifecycle: KEPT,
  enable: { activities: false, feeds: false },
  nameField: 'party',
  highlightFields: ['party', 'balance_after', 'overdue', 'from_date', 'to_date', 'currency'],
  relatedLists: [],
  fields: {
    party: { type: 'text', label: 'For', required: true, maxLength: 200 },
    customer: { type: 'lookup', label: 'Customer', reference: 'erp_customer', deleteBehavior: 'cascade', relatedList: false, visibleWhen: P`has(record.customer) && record.customer != null` },
    supplier: { type: 'lookup', label: 'Supplier', reference: 'erp_supplier', deleteBehavior: 'cascade', relatedList: false, visibleWhen: P`has(record.supplier) && record.supplier != null` },
    currency: { ...currencyOf(), required: true },
    from_date: { type: 'date', label: 'From', required: true },
    to_date: { type: 'date', label: 'Through', required: true },
    balance_before: amountIn('currency', 'Balance Before', { required: true }),
    balance_after: amountIn('currency', 'Balance at the End', { required: true }),
    overdue: amountIn('currency', 'Overdue', { required: true }),
    other_currencies: {
      type: 'text', label: 'Also Open In', maxLength: 500, visibleWhen: P`has(record.other_currencies) && !isBlank(record.other_currencies)`,
      inlineHelpText: 'There is a statement for each currency, because currencies are never added up.',
    },
    billing_address: { type: 'textarea', label: 'Billing Address' },
    worked_out_at: { type: 'datetime', label: 'Worked Out', required: true, inlineHelpText: 'What was posted later is not on it.' },
    owner_id: { type: 'lookup', label: 'Asked For By', reference: 'sys_user', readonlyWhen: P`true` },
  },
  indexes: [{ fields: ['owner_id', 'created_at'] }, { fields: ['created_at'] }],
});
