import { WRITE_OFF_REASONS } from '../objects/write-off-reasons.js';

/** How the month in figures is shown: rule 89 of docs/stages/03/design.md. It is worked out in src/logic/accounts/. */

/** What the first column of a table says. `ctx.text` answers it in the language of the company, because a cell shows what it is given. */
export const MONTH_TEXTS = {
  period: { message: 'From {{ from }} through {{ through }}, in {{ currency }}', params: ['from', 'through', 'currency'] },
  from_the_beginning: { message: 'From the first document through {{ through }}, in {{ currency }}', params: ['through', 'currency'] },
  start_differs: { message: 'It was {{ ended_before }} at the end of the closing before, and is {{ start }} now.', params: ['start', 'ended_before'] },
  counts_no_more: { message: 'Accounts were opened again after this closing, to {{ opened }}. Its days are in the figures of a later closing, or will be in those of the next one.', params: ['opened'] },
  start: { message: 'Stock at the start' },
  bought: { message: 'Bought' },
  sent_back: { message: 'Sent back to suppliers' },
  sold: { message: 'Sold, less what came back' },
  own_use: { message: 'Own use' },
  samples: { message: 'Samples' },
  scrap: { message: 'Scrap' },
  opening_stock: { message: 'Opening stock' },
  brought_back: { message: 'Brought back' },
  counts: { message: 'Found and missing in counts' },
  production: { message: 'Made, less what was used in making' },
  conversions: { message: 'What came in from conversions, less what went out' },
  added_cost: { message: 'Freight, duty and other cost added' },
  other: { message: 'Other' },
  end: { message: 'Stock at the end' },
  received_not_billed: { message: 'Received, not billed' },
  billed_not_here: { message: 'Billed, not here' },
  outside_work_not_billed: { message: 'Outside work received, not billed' },
  outside_work_not_received: { message: 'Outside work billed, not received' },
  delivered_not_billed_at_cost: { message: 'Delivered, not billed, at cost' },
  came_back_still_billed: { message: 'Came back, still billed, at cost' },
  delivered_not_billed_at_price: { message: 'Delivered, not billed, at price' },
  billed: { message: 'Billed, less credits' },
  credited: { message: 'Credited' },
  credited_for_goods: { message: 'Credited for goods' },
  opening: { message: 'Open at the change to HotERP' },
  settled_outside: { message: 'Cost of goods and outside work settled outside' },
  ...(Object.fromEntries(WRITE_OFF_REASONS.map(({ value, label }) => [value, { message: label }])) as Record<'early_payment_discount' | 'bank_charge' | 'withheld_tax' | 'small_difference' | 'will_not_be_paid', { message: string }>),
};

const table = (path: string, label: string, columns: Record<string, string>) => ({
  path, label, format: 'table' as const, columns: Object.entries(columns).map(([name, title]) => ({ path: name, label: title })),
});
const SIDES = { customers: 'Customers', suppliers: 'Suppliers' };
export const MONTH_FIELDS = [
  { path: 'period', label: 'Period', format: 'text' as const },
  { path: 'counts_no_more', label: 'This Closing Counts No More', format: 'text' as const },
  { path: 'start_differs', label: 'The Start Has Changed', format: 'text' as const },
  table('stock', 'Stock Value', { what: 'What', amount: 'Amount' }),
  table('goods', 'Goods without a Bill, and Bills without Goods', { what: 'What', amount: 'Amount' }),
  table('billed', 'Billed, without Tax', { what: 'What', ...SIDES }),
  table('taxes', 'Tax', { tax: 'Tax Rate', ...SIDES }),
  table('money', 'Money', { account: 'Money Account', currency: 'Currency', received: 'Received', paid: 'Paid' }),
  table('written_off', 'Written Off', { reason: 'Why', currency: 'Currency', ...SIDES }),
  table('open', 'Open at the End', { currency: 'Currency', customers: 'Customers Owe', customers_deposits: "Customers' Deposits", suppliers: 'Owed to Suppliers', suppliers_deposits: 'Deposits Paid to Suppliers' }),
];

const drafts = (path: string, label: string, party: 'Customer' | 'Supplier') => table(path, label, { number: 'Number', party, date: 'Date', amount: 'Amount', currency: 'Currency' });
/** The dialog after *Close Accounts*. Only what is there is shown. */
export const CLOSED_FIELDS = [
  { path: 'closed', label: 'Accounts Are Closed Through', format: 'text' as const },
  { path: 'already', label: 'Nothing Has Changed. Accounts Were Closed Already Through', format: 'text' as const },
  { path: 'reopened', label: 'Accounts Were Opened Again. They Are Closed Only Through', format: 'text' as const },
  drafts('sales_bills', 'Still Drafts: Bills to Customers', 'Customer'),
  drafts('purchase_bills', 'Still Drafts: Bills of Suppliers', 'Supplier'),
  drafts('customer_payments', 'Still Drafts: Payments of Customers', 'Customer'),
  drafts('supplier_payments', 'Still Drafts: Payments to Suppliers', 'Supplier'),
];
