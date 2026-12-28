import { ObjectSchema } from '@objectstack/spec/data';
import { amountIn, currencyOf } from './money.js';
import { KEPT } from './statement.object.js';

/** One line of a statement: something that changed the balance, something that is open at the end, or both in one. The amounts of the two are fields of their own. */
export const StatementLine = ObjectSchema.create({
  name: 'erp_statement_line',
  label: 'Statement Line',
  pluralLabel: 'Statement Lines',
  description: 'A bill, a credit, a payment or a write-off on a statement, or what is open at its end.',
  icon: 'list',
  color: 'green',
  managedBy: 'engine-owned',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  lifecycle: KEPT,
  enable: { activities: false, feeds: false },
  nameField: 'document_number',
  highlightFields: ['document_number', 'line_date', 'kind', 'amount', 'balance'],
  fields: {
    statement: { type: 'master_detail', label: 'Statement', reference: 'erp_statement', relatedList: false, required: true, deleteBehavior: 'cascade' },
    line_number: { type: 'number', label: 'Line', scale: 0, required: true },
    part: { type: 'select', label: 'Part', required: true, options: [{ value: 'moved', label: 'In the Period' }, { value: 'open', label: 'Open at the End' }, { value: 'both', label: 'In the Period and Open at the End' }] },
    // A statement that was made before there was this number has none, and its lines stand in the order of `line_number`.
    open_number: { type: 'number', label: 'Line Among What Is Open', scale: 0, hidden: true },
    line_date: { type: 'date', label: 'Date', required: true },
    document_number: { type: 'text', label: 'Document', required: true, maxLength: 100 },
    reference: { type: 'text', label: 'Reference', maxLength: 100 },
    kind: {
      type: 'select', label: 'Kind', required: true,
      options: [
        { value: 'bill', label: 'Bill', color: 'blue' }, { value: 'credit', label: 'Credit', color: 'green' }, { value: 'opening', label: 'Opening', color: 'purple' },
        { value: 'payment', label: 'Payment', color: 'green' }, { value: 'reversal', label: 'Reversal', color: 'orange' }, { value: 'written_off', label: 'Written Off', color: 'orange' },
        { value: 'write_off_undone', label: 'Write-Off Undone', color: 'gray' },
      ],
    },
    currency: { ...currencyOf(), required: true },
    amount: amountIn('currency', 'Amount', { required: true }),
    balance: amountIn('currency', 'Balance'),
    due_date: { type: 'date', label: 'Due Date' },
    open_amount: amountIn('currency', 'Open'),
    days_overdue: { type: 'number', label: 'Days Overdue', scale: 0 },
  },
  indexes: [{ fields: ['statement', 'line_number'] }, { fields: ['created_at'] }],
});
