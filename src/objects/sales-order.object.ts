import { cel, F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { documentsOfOrder, paidInAdvance } from './money.js';
import { CURRENCY_STAYS, ORDER_CLOSED_STATES, amountWhileEntering, forOrderBodies, orderHistory, orderProgress, orderTax, orderTotal, reserveDaysAhead, termsOfOrder } from './order-lines.js';

/**
 * What a customer wants. The status is written by the actions only, and `closedStates` closes an order that is not a draft together with
 * its lines. Confirming it reserves stock; delivering it is the business of `erp_delivery`.
 */
export const SalesOrder = ObjectSchema.create({
  name: 'erp_sales_order',
  label: 'Sales Order',
  pluralLabel: 'Sales Orders',
  description: 'What a customer has ordered, and how much of it has been delivered.',
  icon: 'shopping-cart',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'order_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: ORDER_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['order_number', 'customer', 'status', 'order_date', 'total', 'revision'],
  searchableFields: ['order_number', 'customer_order_number', 'note'],
  enable: { files: true, clone: false }, // our own Copy brings the lines along
  relatedLists: [{ list: 'erp_sales_order_line', label: 'Lines', columns: ['line_number', 'item', 'quantity', 'open_quantity', 'reserved_quantity', 'promised_on', 'reserves_from', 'price', 'discount', 'amount', 'tax_rate'] }, ...documentsOfOrder('sales'), ...paidInAdvance('sales'), '*'],
  fieldGroups: [
    {
      key: 'order',
      label: 'Order',
      fields: ['order_number', 'revision', 'status', 'delivered', 'billed', 'customer', 'customer_order_number', 'order_date', 'currency', 'payment_terms', 'warehouse', 'reserve_stock', 'total', 'tax', 'total_with_tax'],
    },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_sales_order_line',
      amountField: 'amount',
      formColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'price', width: 100 },
        { name: 'discount', width: 90 },
        amountWhileEntering,
        { name: 'delivered_quantity', width: 110 },
        { name: 'wanted_on', width: 130 },
        { name: 'promised_on', width: 130 },
        { name: 'warehouse', width: 140 },
        { name: 'description', width: 200 },
        { name: 'tax_rate', width: 120, autofill: false },
      ],
    },
    { key: 'credit', label: 'Deposit and Credit', fields: ['deposit_percent', 'deposit_amount', 'deposit_missing', 'deposit_waived_amount', 'deposit_waived_by', 'deposit_waived_at', 'credit_approved_total', 'credit_approved_by', 'credit_approved_at'] },
    { key: 'delivery', label: 'Delivery', fields: ['customer_address', 'delivery_address', 'note', 'first_confirmed_at'] },
  ],
  fields: {
    order_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'SO-{000000}' },
    ...orderHistory,
    delivered: orderProgress('Delivered'),
    billed: orderProgress('Billed'),
    customer: {
      type: 'lookup',
      label: 'Customer',
      reference: 'erp_customer',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      lookupAutofill: [{ target: 'currency', source: 'currency', overwrite: true }], // rule 94. Once there was a line, `CURRENCY_STAYS`
      inlineHelpText: 'When you change the customer of a draft, the prices on its lines stay as they are. The tax rates are chosen anew.',
    },
    customer_order_number: { type: 'text', label: 'Their Order Number', maxLength: 100, inlineHelpText: "The number on the customer's order." },
    order_date: { type: 'date', label: 'Order Date', required: true, defaultValue: cel`today()`, inlineHelpText: 'Not later than today.' },
    customer_address: {
      type: 'lookup',
      label: 'Deliver To',
      reference: 'erp_customer_address',
      deleteBehavior: 'restrict', // an address that an order names is made inactive
      dependsOn: ['customer'],
      relatedList: false,
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: "Another address of the customer. Leave empty for the customer's own delivery address.",
    },
    // A text and not a link: what was agreed stays as it was when the address of the customer changes.
    delivery_address: { type: 'textarea', label: 'Delivery Address', maxLength: 1000, inlineHelpText: 'Filled in when it is empty. It can be changed.' },
    currency: {
      type: 'text',
      label: 'Currency',
      valueDomain: 'iso_4217_currency',
      uiReadonlyWhen: CURRENCY_STAYS,
      defaultValue: cel`null`, // rule 94: else the form opens with the company's, and *New* on the page of a customer keeps it
      inlineHelpText: "That of the customer, and your company's when they have none. It cannot change once the order has lines.",
    },
    payment_terms: termsOfOrder('customer'),
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'From where its lines are delivered, unless a line names another warehouse. Lines that are there already keep theirs.',
    },
    reserve_stock: {
      type: 'select',
      label: 'Reserve Stock',
      required: true,
      defaultValue: 'when_confirmed',
      options: [
        { value: 'when_confirmed', label: 'When Confirmed' },
        { value: 'by_hand', label: 'By Hand' },
      ],
      inlineHelpText: 'When confirmed, the order takes what is free at once and the rest when its turn comes. By hand, it takes nothing until someone presses Reserve.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    total: orderTotal('erp_see_sales_prices'),
    reserve_days_ahead: reserveDaysAhead,
    ...orderTax('erp_see_sales_prices'),
    deposit_percent: {
      type: 'percent', label: 'Deposit', precision: 5, scale: 2, min: 0, max: 100, percentDisplay: 'plain', requiredPermissions: ['erp_see_sales_prices'],
      inlineHelpText: 'What the customer pays in advance, as a percentage of the total with tax.',
    },
    deposit_amount: { ...orderTotal('erp_see_sales_prices'), label: 'Deposit Amount', inlineHelpText: 'Of the total with tax. When the order was reopened, of the total that was confirmed last.' },
    // Rule 61a. What is missing is filled in when the page is read (`showDepositMissing`), and the rest says who let the order through without it, and up to what deposit.
    deposit_missing: {
      type: 'formula', label: 'Missing of the Deposit', returnType: 'currency', currencyConfig: { currencyMode: 'record', currencyField: 'currency' }, requiredPermissions: ['erp_see_credit'], expression: F`null`,
      visibleWhen: P`has(record.deposit_missing) && record.deposit_missing != null`, inlineHelpText: 'Of the deposit that the last Confirm asks for. Zero: the deposit is in. Only money that was paid for this order counts.',
    },
    deposit_waived_amount: {
      ...orderTotal('erp_see_credit'), label: 'Delivered without a Deposit Of', visibleWhen: P`has(record.deposit_waived_amount) && record.deposit_waived_amount != null`,
      inlineHelpText: 'The accounts manager lets the goods of this order leave although this deposit is not in. It holds until Confirm asks for a higher one.',
    },
    deposit_waived_by: { type: 'user', label: 'Let Through By', readonly: true, requiredPermissions: ['erp_see_credit'], visibleWhen: P`has(record.deposit_waived_by) && record.deposit_waived_by != null` },
    deposit_waived_at: { type: 'datetime', label: 'Let Through At', readonly: true, requiredPermissions: ['erp_see_credit'], visibleWhen: P`has(record.deposit_waived_at) && record.deposit_waived_at != null` },
    // The deposit is a part of this. For the bodies.
    confirmed_total_with_tax: { ...orderTotal('erp_see_sales_prices'), label: 'Confirmed Total with Tax', inlineHelpText: undefined, hidden: true },
    // Rule 85. The approval holds up to this total with tax.
    credit_approved_total: { ...orderTotal('erp_see_credit'), label: 'Credit Approved For', inlineHelpText: 'The accounts manager let this order be confirmed up to this total with tax, whatever the customer owes. Goods that are billed count at the price of their bill.' },
    credit_approved_by: { type: 'user', label: 'Credit Approved By', readonly: true, requiredPermissions: ['erp_see_credit'] },
    credit_approved_at: { type: 'datetime', label: 'Credit Approved At', readonly: true, requiredPermissions: ['erp_see_credit'] },
    ...forOrderBodies,
  },
  indexes: [{ fields: ['status', 'order_date'] }, { fields: ['customer', 'status'] }],
});
