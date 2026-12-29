import { ObjectSchema } from '@objectstack/spec/data';
import { JOURNAL_LINES, type JournalLine } from '../logic/accounts/journal-names.js';
import { LONGEST } from '../logic/accounts/sheet-names.js';
import { WRITTEN_BY_POSTING, companyAmount } from './costs.js';
import { amountIn } from './money.js';
import { PRICE, QUANTITY } from './quantity.js';
import { WRITE_OFF_REASONS } from './write-off-reasons.js';

/** What people read. ⛔ Not beside the names: whatever exports would carry them, and it may have 128 KB. */
const LABELS: Record<JournalLine, string> = {
  stock: 'Stock',
  received_not_billed: 'Received, Not Billed',
  billed_not_here: 'Billed, Not Here',
  delivered_not_billed: 'Delivered, Not Billed',
  own_use: 'Own Use',
  samples: 'Samples',
  scrap: 'Scrap',
  count_differences: 'Count Differences',
  brought_back: 'Brought Back',
  opening_stock: 'Opening Stock and Settled Outside',
  production: 'Production',
  added_cost: 'Added Cost',
  cost_of_goods: 'Cost of Goods',
  other: 'Reason Other, and Added Cost without a Bill',
  sent_back: 'Goods Sent Back: Difference from What They Cost',
  exchange_rates: "Exchange Rates of Suppliers' Credits",
  credited_short: 'Credited Short',
};

const text = (label: string, maxLength: number) => ({ type: 'text' as const, label, maxLength });
const long = (label: string, maxLength: number) => ({ type: 'textarea' as const, label, maxLength });

/** What a document in a row is. The kinds of open items (rules 60, 66 and 90 of docs/stages/03/design.md), and *settled outside*. */
const DOCUMENTS = [
  { value: 'bill', label: 'Bill' }, { value: 'credit', label: 'Credit' }, { value: 'opening', label: 'Opening' }, { value: 'settled_outside', label: 'Settled Outside' }, { value: 'payment', label: 'Payment' },
  { value: 'deposit', label: 'Deposit' }, { value: 'reversal', label: 'Reversal' },
];

/**
 * One row of a spreadsheet of an export: rule 91 of docs/stages/03/design.md. All spreadsheets have their rows here, each with columns of its own (`columnsOf` in src/logic/accounts/sheets.ts), so that a column
 * has the same heading in all of them. The platform writes the label of a field as its heading. The rows are written once and stay as they are, so an export can be downloaded again at any time.
 */
export const ExportRow = ObjectSchema.create({
  name: 'erp_export_row',
  label: 'Row of an Export',
  pluralLabel: 'Rows of Exports',
  description: 'What the spreadsheets of an export say.',
  icon: 'table',
  color: 'purple',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  nameField: 'document',
  highlightFields: ['document', 'kind', 'date', 'party_name', 'amount', 'currency'],
  searchableFields: ['document', 'party_name'],
  fields: {
    export_file: { type: 'lookup', label: 'File of the Export', reference: 'erp_export_file', required: true, deleteBehavior: 'cascade' },
    row_number: { type: 'number', label: 'Row', scale: 0, required: true },

    document: text('Document', 100),
    kind: {
      type: 'select', label: 'Kind',
      options: [
        { value: 'bill', label: 'Bill' }, { value: 'credit', label: 'Credit' }, { value: 'received', label: 'Received' }, { value: 'paid_back', label: 'Paid Back' }, { value: 'paid', label: 'Paid' },
        { value: 'received_back', label: 'Received Back' }, { value: 'match', label: 'Match' }, { value: 'write_off', label: 'Write-Off' },
      ],
    },
    // On the opposite document, and on an Undo.
    reverses: text('Reverses', 100),
    undo: { type: 'boolean', label: 'Undo' },
    line_number: { type: 'number', label: 'Line', scale: 0 },
    date: { type: 'date', label: 'Date' },
    due_date: { type: 'date', label: 'Due Date' },
    terms: text('Payment Terms', 200),
    reference: text('Reference', 100),
    side: { type: 'select', label: 'Of a', options: [{ value: 'customer', label: 'Customer' }, { value: 'supplier', label: 'Supplier' }] },
    party_code: text('Code', 50),
    party_name: text('Name', 200),
    tax_number: text('Tax Number', 50),
    contact_person: text('Contact Person', 100),
    phone: text('Phone', LONGEST.phone),
    email: text('Email', LONGEST.email),
    address: long('Address', LONGEST.address),

    // What a credit corrects.
    credited_document: text('Credits', 100),
    credited_is: { type: 'select', label: 'What It Credits', options: DOCUMENTS },
    item: text('Item', 50),
    category: text('Category', 100),
    description: long('Description', 4000),
    quantity: { ...QUANTITY, label: 'Quantity' },
    unit: text('Unit', 50),
    price: { ...PRICE, label: 'Price' },
    discount: { type: 'number', label: 'Discount in Percent', precision: 5, scale: 2 },

    // Payments
    money_account: text('Money Account', 100),
    method: {
      type: 'select', label: 'Method',
      options: [{ value: 'transfer', label: 'Transfer' }, { value: 'cash', label: 'Cash' }, { value: 'cheque', label: 'Cheque' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' }],
    },

    // Matches and write-offs. What is above zero stands under *Document*, and what it is settled with beside it.
    document_is: { type: 'select', label: 'What It Is', options: DOCUMENTS },
    document_before: text('Its Earlier Number', 100),
    other_document: text('Settled With', 100),
    other_is: { type: 'select', label: 'What That Is', options: DOCUMENTS },
    other_before: text('Earlier Number of That', 100),
    reason: { type: 'select', label: 'Reason', options: WRITE_OFF_REASONS },

    // The cost journal. A closing through a day in between has two entries, the second one on a later day.
    closed_through: { type: 'date', label: 'Closed Through' },
    booked_for: { type: 'select', label: 'For', options: JOURNAL_LINES.map((value) => ({ value, label: LABELS[value] })) },
    // ⛔ No other spreadsheet has these two: they are what goods cost, and the amounts of bills are not.
    debit: companyAmount('Debit', { requiredPermissions: ['erp_see_costs'] }),
    credit: companyAmount('Credit', { requiredPermissions: ['erp_see_costs'] }),
    // Which category or service an added cost was billed as, by its id: src/logic/accounts/journal.ts.
    about: { ...text('About', 100), hidden: true },

    // The account of a line or of a money account, by the name it has in the accounting software.
    account: text('Account', 50),
    tax_rate: text('Tax Rate', 100),
    tax_code: text('Tax Code', 50),
    percentage: { type: 'number', label: 'Percentage', precision: 6, scale: 3 },
    currency: { type: 'text', label: 'Currency', valueDomain: 'iso_4217_currency' },
    amount: amountIn('currency', 'Amount'),
    tax: amountIn('currency', 'Tax'),
    total: amountIn('currency', 'Total'),
    company_amount: { type: 'currency', label: 'Company Amount' },
    exchange_rate: { type: 'number', label: 'Exchange Rate', precision: 24, scale: 12 },
    account_amount: amountIn('account_currency', 'Amount on the Account'),
    account_currency: { type: 'text', label: 'Currency of the Account', valueDomain: 'iso_4217_currency' },
    // What a payment settled: the numbers and the amounts, and apart from them the *opening* items, which the accounting software has from the change-over (rule 90).
    settled: long('Settled', 32000),
    settled_opening: long('Settled Opening Items', 32000),
  },
  // By its document: which account something was exported with (src/logic/accounts/exported-accounts.ts).
  indexes: [{ fields: ['export_file', 'row_number'], unique: 'organization' }, { fields: ['document'] }],
});
