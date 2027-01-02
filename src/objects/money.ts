import { F, P, cel } from '@objectstack/spec';
import { CURRENCY_STAYS, POSTED_CLOSED_STATES, forBodies, ofDocument, orderOfLine, postedAt, postedStatus } from './order-lines.js';
import { PRICE, QUANTITY, atMostFiveDecimals } from './quantity.js';
import { WRITE_OFF_REASONS } from './write-off-reasons.js';
import { corrections, replaces } from './corrects.js';

/**
 * Bills, payments and what is owed, which customers and suppliers have in common. The words are those of docs/stages/03/design.md, *Words used here*, and a
 * field has the same name on both sides, so that one source text can work with either.
 */
export type Side = 'sales' | 'purchase';
export const SIDES = {
  sales: {
    party: 'customer', Party: 'Customer', bill: 'erp_sales_bill', order: 'erp_sales_order', orders: 'Sales Order', payment: 'erp_customer_payment', item: 'receivable', entry: 'erp_receivable_entry',
  },
  purchase: {
    party: 'supplier', Party: 'Supplier', bill: 'erp_purchase_bill', order: 'erp_purchase_order', orders: 'Purchase Order', payment: 'erp_supplier_payment', item: 'payable', entry: 'erp_payable_entry',
  },
} as const;
/** The name of a field as the platform joins it: `sales_bill`. */
const own = (object: string) => object.slice('erp_'.length);

const ACTIVE = [{ field: 'active', operator: 'eq' as const, value: true }];
const lookup = (label: string, reference: string) => ({ type: 'lookup' as const, label, reference, deleteBehavior: 'restrict' as const });
const reversal = (object: string) => ({
  ...lookup('Reverses', object), readonly: true, visibleWhen: P`has(record.reverses) && record.reverses != null`,
});
/** Of a document that was posted. Exporting writes it, and taking the export back empties it (rule 90). */
const accountingExport = {
  accounting_export: { ...lookup('Export', 'erp_accounting_export'), readonly: true, requiredPermissions: ['erp_enter_money'], visibleWhen: P`has(record.accounting_export) && record.accounting_export != null` },
};
const NOT_LATER = 'It may be earlier than today, not later.';

/** An amount in the currency that `currencyField` of the same record names. */
export const amountIn = (currencyField: string, label: string, more: Record<string, unknown> = {}) =>
  ({ type: 'currency' as const, label, currencyConfig: { currencyMode: 'record' as const, currencyField }, ...more });
/**
 * An amount as it stands on the customer's paper: the reversal of a bill prints as a credit and that of a credit as a bill (rule 59), and on either the amounts are written
 * above zero (rule 56). So a print turns the sign of a reversal, and every other document has the stored amount. Only prints name these fields; records and screens
 * keep the stored ones.
 */
export const onPaperOf = (amount: string, label: string, document?: string) => {
  const its = document ? `record.${document}` : 'record';
  return {
    type: 'formula' as const, label, returnType: 'currency' as const, hidden: true,
    currencyConfig: { currencyMode: 'record' as const, currencyField: document ? `${document}.currency` : 'currency' },
    expression: { dialect: 'cel' as const, source: `record.${amount} == null ? null : (${its}.status == 'reversal' ? 0.0 - record.${amount} : record.${amount})` },
  };
};
export const currencyOf = (inlineHelpText?: string) => ({ type: 'text' as const, label: 'Currency', valueDomain: 'iso_4217_currency' as const, inlineHelpText });

/**
 * Rule 55: the platform works out the company amount with the rate that was in force on `rate_date`, each time an amount, the currency or that date is written, also with the value it has. ⛔ So nobody
 * writes one of them to a posted document. A reversal takes the rate that its original keeps, whatever is in the list of rates by now (rule 59), and from then on the platform refuses another date or currency on the original.
 */
const homeAmount = (original: string) => ({ field: 'company_amount', rateDate: 'rate_date', rateField: 'exchange_rate', rateFrom: original });
/** Not the bill date: a reversal shows that of its original. The hook of the bill writes it to the bill and its lines; an action that writes a reversal does so itself. */
const rateDate = { type: 'date' as const, label: 'Date of the Exchange Rate', readonly: true, hidden: true };
const companyAmount = (inlineHelpText: string) => ({
  company_amount: { type: 'currency' as const, label: 'Company Amount', readonly: true, inlineHelpText },
  exchange_rate: {
    type: 'number' as const, label: 'Exchange Rate', precision: 24, scale: 12, readonly: true, inlineHelpText: "How much of this currency one unit of the company's currency bought on that day.",
  },
});

/**
 * Rule 95: what the draft says of an approval, as of the last save of it or of its lines, and what an approval was given for. All empty while Settings asks for none, so nothing of it is shown then. Only the
 * hooks of src/hooks/money-approval.hook.ts, Post and the two buttons write these.
 */
const seen = (field: string) => ({ dialect: 'cel' as const, source: `has(record.${field}) && record.${field} != null` });
export const approval = (inlineHelpText: string, more: Record<string, unknown> = {}) => ({
  approval: {
    type: 'select' as const, label: 'Approval', readonly: true, visibleWhen: seen('approval'), inlineHelpText,
    options: [{ value: 'not_needed', label: 'Not Needed', color: 'gray' }, { value: 'needed', label: 'Needed', color: 'orange' }, { value: 'given', label: 'Given', color: 'green' }],
  },
  approved_by: { type: 'user' as const, label: 'Approved By', readonly: true, visibleWhen: seen('approved_by') },
  approved_at: { type: 'datetime' as const, label: 'Approved At', readonly: true, visibleWhen: seen('approved_at') },
  approved_amount: amountIn('currency', 'Approved Amount', { readonly: true, visibleWhen: seen('approved_amount'), inlineHelpText: 'The approval holds up to this amount.' }),
  ...more,
});
export const APPROVAL = ['approval', 'approved_by', 'approved_at', 'approved_amount'];

/**
 * Rule 95: what a draft of a payment that takes money out asks to be approved for, worked out when its page is opened. Nothing is stored: a formula answers nothing by itself, and the hooks *Shows…* of
 * src/hooks/approval-in-advance.hook.ts fill it in where somebody reads it.
 */
const amountAsRead = (currencyField: string, label: string) => ({
  type: 'formula' as const, label, returnType: 'currency' as const, hidden: true, currencyConfig: { currencyMode: 'record' as const, currencyField }, expression: { dialect: 'cel' as const, source: 'null' },
});
/** How many lines of a payment its page reads for that. By this number the hook tells that read from those that have no use for it: the platform names no fields there. */
export const LINES_READ = 500;

const cond = (source: string) => ({ dialect: 'cel' as const, source });
/** What a line is called where another record names it. */
const numbered = (document: string, number: string) =>
  ({ type: 'formula' as const, label: 'Name', returnType: 'text' as const, expression: cond(`record.${document}.${number} + ' · ' + string(record.line_number)`) });

const KINDS = [
  { value: 'bill', label: 'Bill', color: 'blue' },
  { value: 'credit', label: 'Credit', color: 'green' },
  { value: 'opening', label: 'Opening', color: 'purple' },
  { value: 'settled_outside', label: 'Settled Outside', color: 'gray' },
];
/** An empty form has no kind yet. */
const isKind = (kind: string) => cond(`has(record.kind) && record.kind == '${kind}'`);

/**
 * Only the mappings of src/mappings/money.mapping.ts set these two, for the validation below and for the hook: a mapping by itself refuses no row, and an empty bill date is filled in before a
 * hook could see that.
 */
export const fromSpreadsheet = {
  from_spreadsheet: { type: 'boolean' as const, label: 'From a Spreadsheet', hidden: true },
  spreadsheet_date: { type: 'date' as const, label: 'Bill Date in the Spreadsheet', hidden: true },
};
export const billValidations = [{
  name: 'erp_only_openings_from_spreadsheet',
  type: 'script' as const,
  condition: P`record.from_spreadsheet == true && record.kind != 'opening'`,
  message: 'Only opening bills are imported. Write Opening as the Kind of every row.',
}];
/** How far a bill is paid. Posting works it out from what settled it: `stateOf` in src/logic/money/matching.ts. */
const PAYMENT_STATES = [
  { value: 'open', label: 'Open', color: 'orange' },
  { value: 'partly_paid', label: 'Partly Paid', color: 'yellow' },
  { value: 'paid', label: 'Paid', color: 'green' },
  { value: 'credited', label: 'Credited', color: 'blue' },
  { value: 'written_off', label: 'Written Off', color: 'gray' },
];
/** What the page of a bill says about its open item. They are read there and not kept twice. Empty on a draft, on what was settled outside and on a bill of zero: nobody owes those. */
const ofOpenItem = (side: Side) => {
  const { item } = SIDES[side];
  const open = `(record.status == 'posted' && has(record.${item}) && record.${item} != null)`;
  return {
    [item]: { ...lookup(side === 'sales' ? 'Receivable' : 'Payable', `erp_${item}`), readonly: true, hidden: true, relatedList: false as const },
    open_amount: {
      type: 'formula' as const, label: 'Open', returnType: 'currency' as const, inlineHelpText: 'What is left of it.', currencyConfig: { currencyMode: 'record' as const, currencyField: 'currency' },
      expression: cond(`record.status == 'posted' ? record.?${item}.?open_amount.orValue(null) : null`), visibleWhen: cond(open),
    },
  };
};
/** What a bill to a customer and one of a supplier have in common. */
export const billFields = (side: Side) => {
  const { bill, party, Party } = SIDES[side];
  return {
    status: postedStatus,
    posted_at: postedAt,
    kind: {
      type: 'select' as const,
      label: 'Kind',
      required: true,
      defaultValue: 'bill',
      options: KINDS,
      inlineHelpText: 'Opening is what was owed on the day of the change-over. Settled Outside is what was billed in the old system, or given away. Only the accounts manager posts these two.',
    },
    [party]: {
      ...lookup(Party, `erp_${party}`), required: true, descriptionField: 'code', lookupFilters: ACTIVE,
      // Rule 94: the form shows the currency before it is saved, also over another one. That of the company is not known to it, so it stays empty then, and is filled in as the bill is saved.
      // On a new bill it does so also when lines were typed already, and on a saved one never once it has had a line: `CURRENCY_STAYS`.
      lookupAutofill: [{ target: 'currency', source: 'currency', overwrite: true }],
    },
    bill_date: { type: 'date' as const, label: 'Bill Date', required: true, defaultValue: cel`today()`, inlineHelpText: NOT_LATER },
    payment_terms: {
      ...lookup('Payment Terms', 'erp_payment_terms'), relatedList: false as const, inlineHelpText: `Leave empty for those of the ${party}.`,
    },
    due_date: { type: 'date' as const, label: 'Due Date', inlineHelpText: 'Worked out from the bill date and the payment terms. It can be changed.' },
    // A new form would open with the currency of the company, and when it is opened from the page of a customer, theirs would not take its place. So the default says that there is none.
    currency: { ...currencyOf(`Filled in when you choose the ${party}. Left empty, it is that of the ${party}, or else the company's. It cannot change once the bill has lines.`), defaultValue: cel`null`, uiReadonlyWhen: CURRENCY_STAYS },
    rate_date: rateDate,
    use_deposits: {
      type: 'boolean' as const, label: 'Use Deposits', defaultValue: true, visibleWhen: isKind('bill'), inlineHelpText: 'Posting takes what was paid in advance for the orders on this bill.',
    },
    note: { type: 'textarea' as const, label: 'Note', maxLength: 2000 },
    // Rule 60: an opening document has no lines, and is above zero or below.
    opening_amount: amountIn('currency', 'Opening Amount', {
      visibleWhen: isKind('opening'), requiredWhen: isKind('opening'),
      inlineHelpText: side === 'sales' ? 'Above zero when the customer owes us, below zero when we owe the customer.' : 'Above zero when we owe the supplier, below zero when the supplier owes us.',
    }),
    net: amountIn('currency', 'Without Tax', { readonly: true }),
    tax: amountIn('currency', 'Tax', { readonly: true }),
    total: {
      type: 'currency' as const, label: 'Total', readonly: true, inlineHelpText: 'With tax.', currencyConfig: { currencyMode: 'record' as const, currencyField: 'currency', homeAmount: homeAmount('reverses.total') },
    },
    ...companyAmount("The total in the company's own currency, at the exchange rate of the bill date."),
    ...ofOpenItem(side),
    reverses: reversal(bill),
    ...corrections(bill),
    ...(side === 'sales' ? replaces('bill_number', ['customer']) : {}),
    ...accountingExport,
    ...forBodies,
  };
};
/** The tabs of a bill: its lines, its tax, and what the platform finds itself. */
export const billLists = (side: Side) => {
  const { bill } = SIDES[side];
  return [
    { list: `${bill}_line`, label: 'Lines', columns: ['line_number', 'item', 'category', 'description', 'quantity', 'unit', 'price', 'amount', 'tax_rate'] },
    { list: `${bill}_tax`, label: 'Tax by Rate', columns: ['tax_rate', 'percentage', 'taxed_amount', 'tax'] },
    { list: bill, label: 'Reversed By' },
    '*',
  ];
};
export const billGroups = (side: Side, more: string[], paper: string[] = []) => {
  const { bill, party } = SIDES[side];
  return [
    { key: 'bill', label: side === 'sales' ? 'Bill' : "Supplier's Bill", fields: ['bill_number', 'status', 'kind', party, ...more, 'bill_date', 'payment_terms', 'due_date', 'open_amount', 'currency', 'use_deposits', 'opening_amount', 'reverses', 'corrects', 'corrected_by'] },
    {
      key: 'lines', label: 'Lines', relatedList: `${bill}_line.${own(bill)}`,
      // What a line without goods needs comes first: goods are put on the bill by the button. Narrow enough for a phone.
      formColumns: [
        { name: 'category', width: 130, autofill: false },
        { name: 'description', width: 170 },
        { name: 'quantity', width: 90 },
        { name: 'price', width: 100 },
        { name: 'discount', width: 90 },
        { name: 'tax_rate', width: 120, autofill: false },
        { name: 'amount', width: 110 },
        { name: 'order_line', width: 160, autofill: false },
        { name: 'movement_line', width: 160, autofill: false },
        { name: 'unit', width: 110 },
        { name: 'credited_line', width: 160, autofill: false },
      ],
    },
    { key: 'totals', label: 'Totals', fields: ['net', 'tax', 'total', ...paper, 'company_amount', 'exchange_rate'] },
    { key: 'more', label: 'More', fields: [...(side === 'sales' ? ['billing_address'] : []), 'note', 'posted_at', 'accounting_export'] },
  ];
};
export const billObject = {
  sharingModel: 'public_read_write' as const,
  ownership: 'none' as const,
  nameField: 'bill_number',
  stageField: false as const,
  pinOverview: false as const, // see src/pages/lines.ts
  closedStates: POSTED_CLOSED_STATES,
  enable: { files: true, clone: false },
};

/** One line of a bill or a credit. It bills goods of an order, goods that moved without one, or a category such as freight. */
export const billLineFields = (side: Side) => {
  const { bill, order } = SIDES[side];
  const document = own(bill);
  return {
    name: numbered(document, 'bill_number'),
    [document]: {
      type: 'master_detail' as const,
      label: side === 'sales' ? 'Bill' : "Supplier's Bill",
      reference: bill,
      required: true,
      deleteBehavior: 'cascade' as const,
    },
    // The line hook writes it: nobody sets a number, so none is there twice.
    line_number: { type: 'number' as const, label: 'Line', scale: 0, readonly: true },
    order_line: { ...lookup('Order Line', `${order}_line`), descriptionField: 'description' },
    [own(order)]: orderOfLine(order),
    ...ofDocument(document, 'bill_date'),
    // A *plain line*: goods that moved without an order.
    movement_line: { ...lookup('Movement Line', 'erp_stock_movement_line'), inlineHelpText: 'Goods that moved without an order.' },
    credited_line: {
      ...lookup('Credited Line', `${bill}_line`), visibleWhen: P`has(record.credited_line) && record.credited_line != null`,
      inlineHelpText: 'On a credit: the line of the posted bill that it corrects.',
    },
    price_only: {
      type: 'boolean' as const, label: 'Price Only', defaultValue: false, visibleWhen: P`has(record.credited_line) && record.credited_line != null`,
      inlineHelpText: 'Gives back money and no goods: what was billed stays billed.',
    },
    category: {
      ...lookup('Category', 'erp_bill_category'), relatedList: false as const, lookupFilters: ACTIVE, inlineHelpText: 'What a line without goods is for, such as freight.',
    },
    // Of a reversal: the bill that it takes back, for the exchange rate. ⛔ Not its line: a line that others take a rate from makes the platform look into the
    // recycle bin for every line of a draft whose rate changes. Older reversals name none.
    reversed_bill: { ...lookup('Reversed Bill', bill), relatedList: false as const, readonly: true, visibleWhen: P`has(record.reversed_bill) && record.reversed_bill != null` },
    // From the order line or the movement line. The line hook writes it.
    item: { ...lookup('Item', 'erp_item'), readonly: true, descriptionField: 'code' },
    item_code: { type: 'formula' as const, label: 'Item Code', returnType: 'text' as const, expression: F`record.item.?code.orValue('')` },
    description: { type: 'textarea' as const, label: 'Description', maxLength: 4000, inlineHelpText: 'Printed on the line.' },
    // A line without goods may go below zero (rule 51), so there is no lowest quantity here.
    // And its unit is not declared here: with one, the platform refuses a quantity without a unit, and freight has none.
    quantity: { ...QUANTITY, label: 'Quantity', required: true, defaultValue: 1 },
    unit: { type: 'text' as const, label: 'Unit', unitConfig: { unitMode: 'code' as const }, inlineHelpText: "The item's base unit or one of its other units." },
    base_units_per_unit: { ...QUANTITY, label: 'Base Units per Unit', readonly: true, inlineHelpText: 'What the unit held when the order line was confirmed.' },
    base_quantity: { ...QUANTITY, label: 'In Base Units', readonly: true, unitConfig: { unitMode: 'record' as const, unitField: 'base_unit' } },
    base_unit: { type: 'text' as const, label: 'Base Unit', readonly: true, hidden: true },
    price: { ...PRICE, label: 'Price', inlineHelpText: 'For one of the unit of this line, without tax.' },
    discount: { type: 'percent' as const, label: 'Discount', precision: 5, scale: 2, min: 0, max: 100, defaultValue: 0, percentDisplay: 'plain' as const },
    amount: {
      type: 'currency' as const, label: 'Amount', readonly: side === 'sales', inlineHelpText: side === 'sales' ? 'Without tax.' : 'Without tax. It can be typed over by a few cents to match the paper.',
      currencyConfig: { currencyMode: 'record' as const, currencyField: `${document}.currency`, homeAmount: homeAmount('reversed_bill.total') },
    },
    tax_rate: { ...lookup('Tax Rate', 'erp_tax_rate'), relatedList: false as const, descriptionField: 'percentage', lookupFilters: ACTIVE },
    // Rule 57: what a credit has left of the tax of a line cannot be told from the tax by rate of the credits.
    tax: {
      type: 'currency' as const, label: 'Tax', readonly: true, visibleWhen: P`has(record.tax) && record.tax != null`,
      inlineHelpText: 'On a credit: its share of the tax of the line that it corrects.', currencyConfig: { currencyMode: 'record' as const, currencyField: `${document}.currency` },
    },
    // The bill's, once more: the platform converts with a date on the same record.
    rate_date: rateDate,
    ...companyAmount("The amount in the company's own currency, at the exchange rate of the bill."),
  };
};
export const billLineGroups = (side: Side, more: string[] = []) => [
  {
    key: 'line', label: 'Line',
    fields: [
      own(SIDES[side].bill), 'line_number', 'order_line', own(SIDES[side].order), 'movement_line', 'credited_line', 'reversed_bill', 'price_only', ...more, 'category', 'item', 'item_code', 'description',
      'quantity', 'unit', 'base_quantity', 'base_units_per_unit',
    ],
  },
  { key: 'price', label: 'Price', fields: ['price', 'discount', 'amount', 'tax_rate', 'tax', 'company_amount', 'exchange_rate'] },
];
export const billLineValidations = [
  atMostFiveDecimals('quantity', 'Line {{ record.line_number }}: the quantity'),
  atMostFiveDecimals('price', 'Line {{ record.line_number }}: the price'),
  {
    name: 'erp_goods_line_above_zero', type: 'script' as const, 
    condition: cond(`record.quantity != null && record.quantity < 0 && (${['order_line', 'movement_line', 'credited_line'].map((goods) => `(has(record.${goods}) && record.${goods} != null)`).join(' || ')})`),
    message: 'Line {{ record.line_number }}: the quantity of goods must be above zero. Only a line with a category may be below.',
  },
];

/** Tax by rate: one row for each rate on the bill. The hooks write them; on a supplier's bill the tax can be typed over. */
export const billTaxFields = (side: Side) => {
  const { bill } = SIDES[side];
  const document = own(bill);
  const inDocument = (label: string, more: Record<string, unknown> = {}) => amountIn(`${document}.currency`, label, { readonly: true, ...more });
  return {
    name: { type: 'formula' as const, label: 'Name', returnType: 'text' as const, expression: cond('record.tax_rate.name') },
    [document]: {
      type: 'master_detail' as const, label: side === 'sales' ? 'Bill' : "Supplier's Bill", reference: bill, required: true, deleteBehavior: 'cascade' as const,
    },
    tax_rate: { ...lookup('Tax Rate', 'erp_tax_rate'), required: true, readonly: true, relatedList: false as const },
    percentage: { type: 'number' as const, label: 'Percentage', precision: 6, scale: 3, readonly: true, inlineHelpText: 'As it was on this bill.' },
    taxed_amount: inDocument('Amount Taxed'),
    tax: inDocument('Tax', side === 'sales' ? {} : { readonly: false, inlineHelpText: 'It can be typed over to match the paper.' }),
  };
};

const METHODS = [
  { value: 'transfer', label: 'Transfer' }, { value: 'cash', label: 'Cash' }, { value: 'cheque', label: 'Cheque' }, { value: 'card', label: 'Card' }, { value: 'other', label: 'Other' },
];
/** Money that a customer or a supplier pays or gets. */
export const paymentFields = (side: Side) => {
  const { party, Party, payment } = SIDES[side];
  return {
    status: postedStatus,
    posted_at: postedAt,
    kind: {
      type: 'select' as const,
      label: 'Kind',
      required: true,
      defaultValue: side === 'sales' ? 'received' : 'paid',
      options: side === 'sales'
        ? [{ value: 'received', label: 'Received', color: 'green' }, { value: 'paid_back', label: 'Paid Back', color: 'orange' }]
        : [{ value: 'paid', label: 'Paid', color: 'blue' }, { value: 'received_back', label: 'Received Back', color: 'orange' }],
    },
    // Rule 94: chosen on the form, they bring their currency, also over what stood there.
    [party]: { ...lookup(Party, `erp_${party}`), required: true, descriptionField: 'code', lookupAutofill: [{ target: 'currency', source: 'currency', overwrite: true }] },
    payment_date: { type: 'date' as const, label: 'Date', required: true, defaultValue: cel`today()`, inlineHelpText: `The day the money moved. ${NOT_LATER}` },
    money_account: { ...lookup('Money Account', 'erp_money_account'), required: true, descriptionField: 'currency', lookupFilters: ACTIVE },
    method: { type: 'select' as const, label: 'Method', required: true, defaultValue: 'transfer', options: METHODS },
    reference: { type: 'text' as const, label: 'Reference', maxLength: 100, inlineHelpText: 'What the bank statement or the cheque says.' },
    // Without a default the form begins with the company's currency, and New on the page of a customer keeps that. The hook fills in what stays empty.
    currency: { ...currencyOf(`Leave empty for the ${party}'s currency. It cannot change once the payment has lines.`), defaultValue: cel`null`, uiReadonlyWhen: CURRENCY_STAYS },
    amount: amountIn('currency', 'Amount', { required: true, min: 0 }),
    // Rule 63: when the account is in another currency than the payment.
    account_currency: { type: 'text' as const, label: 'Currency of the Account', valueDomain: 'iso_4217_currency' as const, readonly: true, hidden: true },
    account_amount: amountIn('account_currency', 'Amount on the Account', {
      min: 0, visibleWhen: P`has(record.account_currency) && record.account_currency != null && record.account_currency != record.currency`,
      inlineHelpText: 'As the bank shows it, in the currency of the money account.',
    }),
    note: { type: 'textarea' as const, label: 'Note', maxLength: 2000 },
    ...approval('Whether the accounts manager has to approve it before it is posted.', {
      approved_left_over: amountIn('currency', 'Left Over When Approved', { readonly: true, visibleWhen: P`has(record.approved_left_over) && record.approved_left_over != null && record.approved_left_over > 0`, inlineHelpText: 'What its lines left over then, for no bill and no order.' }),
    }),
    // Rule 95a. The approval keeps under which hold it was given. The hold and its reason, as they are when the page of a draft is read, are filled in as `left_over_now` is: no formula
    // reads them from the supplier, because the platform would take it, and with it every button that names it, from whoever lacks `erp_see_supplier_hold`.
    ...(side === 'purchase' && {
      approved_hold_at: { type: 'datetime' as const, label: 'Approved Under the Hold Of', readonly: true, visibleWhen: seen('approved_hold_at'), inlineHelpText: 'Payments to the supplier were on hold when it was approved, since then.' },
      payments_held_because: {
        type: 'formula' as const, label: 'Payments on Hold', returnType: 'text' as const, expression: cond('null'), visibleWhen: seen('payments_held_because'),
        inlineHelpText: 'Payments to the supplier are on hold for this reason. The accounts manager takes the hold off, or approves the payment.',
      },
    }),
    left_over_now: { ...amountAsRead('currency', 'Left Over'), inlineHelpText: 'What its lines leave over, for no bill and no order.' },
    reverses: reversal(payment),
    ...corrections(payment),
    ...(side === 'sales' ? replaces('payment_number', ['customer']) : {}),
    ...accountingExport,
    ...forBodies,
  };
};
export const paymentLists = (side: Side) => {
  const { payment, item } = SIDES[side];
  return [
    { list: `${payment}_line`, label: 'Lines', columns: ['line_number', item, 'order', 'amount', 'written_off', 'write_off_reason'] },
    { list: payment, label: 'Reversed By' },
    '*',
  ];
};
export const paymentGroups = (side: Side) => [
  { key: 'payment', label: 'Payment', fields: ['payment_number', 'status', 'kind', SIDES[side].party, 'payment_date', 'money_account', 'method', 'reference', 'currency', 'amount', 'account_amount', ...(side === 'purchase' ? ['payments_held_because'] : []), ...APPROVAL, 'approved_left_over', ...(side === 'purchase' ? ['approved_hold_at'] : []), 'reverses', 'corrects', 'corrected_by'] },
  {
    key: 'lines', label: 'Lines', relatedList: `${SIDES[side].payment}_line`,
    formColumns: [
      { name: SIDES[side].item, width: 170, autofill: false },
      { name: 'amount', width: 110 },
      { name: 'written_off', width: 110 },
      { name: 'write_off_reason', width: 160 },
      { name: 'order', width: 160, autofill: false },
    ],
  },
  { key: 'more', label: 'More', fields: ['note', 'posted_at', 'accounting_export'] },
];

/** The tab of an order line or a movement line with what billed it, and that of a bill's line with what credits it. */
export const billedBy = (side: Side, label: string) => ({ list: `${SIDES[side].bill}_line`, label });
/** The tab of an order with the money that was paid before its bill. A payment that is not posted is not there yet. */
export const paidInAdvance = (side: Side) => [
  { list: `erp_${SIDES[side].item}`, label: 'Deposits', columns: ['source_document_number', 'deposit_paid', 'deposit_used', 'deposit_left', 'item_date', 'kind'] },
];
/** The tabs of an order with what moved the goods of its lines, and with what billed or credited them: src/objects/order-lines.ts, `orderOfLine`. A phone shows the first three columns after the number. */
export const documentsOfOrder = (side: Side) => {
  const goods = side === 'sales' ? 'delivery' : 'purchase_receipt';
  const bill = own(SIDES[side].bill);
  return [
    { list: `erp_${goods}_line`, label: side === 'sales' ? 'Deliveries and Returns' : 'Receipts and Returns', columns: [goods, 'document_date', 'document_status', 'quantity', 'item', 'returned_line'] },
    { list: `erp_${bill}_line`, label: 'Bills and Credits', columns: [bill, 'document_date', 'document_status', 'amount', 'item', 'quantity', 'credited_line'] },
  ];
};
/** On a customer or a supplier: what is still open. */
export const openItems = (side: Side) => ({ list: `erp_${SIDES[side].item}`, columns: ['source_document_number', 'kind', 'item_date', 'due_date', 'amount', 'open_amount'] });
export const openItemLists = (side: Side) => [
  { list: SIDES[side].entry, label: 'Entries', columns: ['entry_date', 'kind', 'amount', 'settled_with', 'reason', 'source_document_number'] },
  { list: `${SIDES[side].payment}_line`, label: 'Payments' },
];

/** What a payment is for: an open item, or an order that is paid in advance. */
export const paymentLineFields = (side: Side) => {
  const { payment, item, order, orders, party } = SIDES[side];
  const document = own(payment);
  const Item = side === 'sales' ? 'Receivable' : 'Payable';
  return {
    name: numbered(document, 'payment_number'),
    [document]: {
      type: 'master_detail' as const,
      label: 'Payment',
      reference: payment,
      required: true,
      deleteBehavior: 'cascade' as const,
    },
    line_number: { type: 'number' as const, label: 'Line', scale: 0, readonly: true },
    [item]: {
      ...lookup(Item, `erp_${item}`), descriptionField: 'open_amount', lookupFilters: [{ field: 'open_amount', operator: 'ne' as const, value: 0 }],
      inlineHelpText: 'The bill that is paid, or a credit or earlier payment that is used. Leave it empty for money paid in advance.',
    },
    // No tab: *Deposits* of the order has what was paid, used and is left.
    order: { ...lookup(orders, order), relatedList: false as const, inlineHelpText: `The order this ${side === 'sales' ? 'customer' : 'company'} pays for before its bill.` },
    amount: amountIn(`${document}.currency`, 'Amount', { required: true, min: 0 }),
    written_off: amountIn(`${document}.currency`, 'Written Off', { min: 0, inlineHelpText: 'What of the rest will not be paid.' }),
    write_off_reason: {
      type: 'select' as const, label: 'Why', options: WRITE_OFF_REASONS, requiredWhen: P`has(record.written_off) && record.written_off != null && record.written_off > 0`,
    },
    // For the lookups: only what this customer or supplier owes, or ordered.
    [party]: { ...lookup(SIDES[side].Party, `erp_${party}`), readonly: true, hidden: true, relatedList: false as const },
    // Rule 95: written by Approve.
    ...(side === 'sales' ? {} : {
      // From each of these three, with the amount of the line, somebody could tell what the order costs.
      approved_above_order: amountIn(`${document}.currency`, 'Above the Order When Approved', {
        readonly: true, requiredPermissions: ['erp_see_costs'], visibleWhen: P`has(record.order) && record.order != null && has(record.approved_above_order) && record.approved_above_order != null && record.approved_above_order > 0`,
        inlineHelpText: 'By how much the line was more than was left to pay in advance on its order then.',
      }),
      left_in_advance: { ...amountAsRead(`${document}.currency`, 'Left to Pay in Advance'), requiredPermissions: ['erp_see_costs'] },
      above_order_now: { ...amountAsRead(`${document}.currency`, 'Above It By'), requiredPermissions: ['erp_see_costs'] },
    }),
  };
};

const ofDeposit = (label: string, source: string) => ({
  type: 'formula' as const, label, returnType: 'currency' as const, hidden: true,
  currencyConfig: { currencyMode: 'record' as const, currencyField: 'currency' },
  expression: { dialect: 'cel' as const, source: `0.0 - ${source}` },
});

/** One amount that a customer owes or is owed, or a supplier: the sum of its entries, kept so that a check is one read, as on hand is. */
export const openItemFields = (side: Side) => {
  const { party, Party, order, orders } = SIDES[side];
  return {
    [party]: {
      ...lookup(Party, `erp_${party}`), required: true, relatedListFilter: { open_amount: { $ne: 0 } },
    },
    // Rule 95a: empty while payments to the supplier are not on hold. ⛔ No button names it, or it would be gone for whoever may not read this.
    ...(side === 'purchase' && {
      supplier_held_because: {
        type: 'formula' as const, label: 'Payments on Hold', returnType: 'text' as const, requiredPermissions: ['erp_see_supplier_hold'],
        expression: cond('record.supplier.payments_on_hold == true ? record.supplier.payments_held_because : null'), inlineHelpText: 'Payments to the supplier are on hold for this reason. Pay leaves it out.',
      },
    }),
    // The source is an object and a record instead of one lookup per document, as in the stock ledger.
    source_object: { type: 'text' as const, label: 'Source Object', required: true, maxLength: 100 },
    source_record: { type: 'text' as const, label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_document_number: { type: 'text' as const, label: 'Document', required: true, maxLength: 100 },
    reference: { type: 'text' as const, label: 'Reference', maxLength: 100, inlineHelpText: `The number that the ${party} knows it by, or what the bank says.` },
    // Of a payment, the line whose deposit it is. The deposits of one payment are used in this order (rule 65).
    source_line_number: { type: 'number' as const, label: 'Line', scale: 0 },
    kind: {
      type: 'select' as const,
      label: 'Kind',
      required: true,
      options: [
        { value: 'bill', label: 'Bill', color: 'blue' },
        { value: 'credit', label: 'Credit', color: 'green' },
        { value: 'opening', label: 'Opening', color: 'purple' },
        { value: 'payment', label: 'Payment', color: 'green' },
        { value: 'deposit', label: 'Deposit', color: 'yellow' },
        { value: 'reversal', label: 'Reversal', color: 'orange' },
      ],
    },
    item_date: { type: 'date' as const, label: 'Date', required: true },
    due_date: { type: 'date' as const, label: 'Due Date' },
    currency: { ...currencyOf(), required: true },
    amount: amountIn('currency', 'Amount', { required: true }),
    open_amount: amountIn('currency', 'Open', { required: true, inlineHelpText: 'What is left of it.' }),
    // What the rest was settled with. They and what is open come to the amount, but for a document that was reversed.
    paid_amount: amountIn('currency', 'Paid', { inlineHelpText: 'With payments and deposits.' }),
    credited_amount: amountIn('currency', 'Credited', { inlineHelpText: 'Set off between bills and credits.' }),
    written_off_amount: amountIn('currency', 'Written Off'),
    payment_state: { type: 'select' as const, label: 'Payment Status', options: PAYMENT_STATES },
    order: { ...lookup(orders, order), inlineHelpText: 'The order that was paid for in advance.' },
    // Only for *Deposits* of an order, above zero: a deposit itself is below zero, on both sides.
    deposit_paid: ofDeposit('Paid', 'record.amount'),
    deposit_used: ofDeposit('Used', '(record.amount - record.open_amount)'),
    deposit_left: ofDeposit('Left', 'record.open_amount'),
  };
};

/** Whoever takes from an open item reads it first; this is the last check, so that what is open is never below nothing or more than there was. */
export const openItemValidations = [
  {
    name: 'erp_open_within_amount', type: 'script' as const,
    condition: cond('record.amount > 0 ? (record.open_amount < 0 || record.open_amount > record.amount) : (record.open_amount > 0 || record.open_amount < record.amount)'),
    message: '{{ record.source_document_number }}: more would be taken than is open.',
  },
];

/** Every change of what is open. Rows are written by posting and never changed; a correction is a new row with the opposite amount. */
export const entryFields = (side: Side) => {
  const { item, entry } = SIDES[side];
  return {
    entry_date: { type: 'date' as const, label: 'Date', required: true },
    [item]: { ...lookup(side === 'sales' ? 'Receivable' : 'Payable', `erp_${item}`), required: true },
    amount: amountIn('currency', 'Amount', { required: true }),
    currency: { ...currencyOf(), required: true },
    kind: {
      type: 'select' as const,
      label: 'Kind',
      required: true,
      options: [
        { value: 'posted', label: 'Posted', color: 'blue' },
        { value: 'matched', label: 'Matched', color: 'green' },
        { value: 'written_off', label: 'Written Off', color: 'orange' },
      ],
    },
    // The same on both entries of a match, and on those that undo it.
    match_number: { type: 'text' as const, label: 'Match', maxLength: 100 },
    settled_with: { ...lookup('Settled With', `erp_${item}`), relatedList: false as const, inlineHelpText: 'The payment, deposit or credit that it was matched with, or the bill.' },
    reason: { type: 'select' as const, label: 'Reason', options: WRITE_OFF_REASONS },
    source_object: { type: 'text' as const, label: 'Source Object', required: true, maxLength: 100 },
    source_record: { type: 'text' as const, label: 'Source Record', required: true, maxLength: 100, referenceVia: 'source_object' },
    source_document_number: { type: 'text' as const, label: 'Document', required: true, maxLength: 100 },
    reverses: lookup('Undoes', entry),
    posted_by: { type: 'user' as const, label: 'Posted By', required: true },
    posted_at: { type: 'datetime' as const, label: 'Posted At', required: true },
  };
};
