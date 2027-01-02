import { cel, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { approvalFields, approvalGroup, askedAlthough, wentOnField } from './approval-fields.js';
import { documentsOfOrder, paidInAdvance } from './money.js';
import { CURRENCY_STAYS, ORDER_CLOSED_STATES, amountWhileEntering, forOrderBodies, orderHistory, orderProgress, orderTax, orderTotal, termsOfOrder } from './order-lines.js';

/** Rule 46 of docs/stages/02/design.md. Shown where the last Confirm was with *Confirm Anyway* and that was needed. */
const CONFIRMED_ANYWAY = P`has(record.confirmed_anyway_at) && record.confirmed_anyway_at != null`;

/** What the company has ordered from a supplier. Closed as a sales order is; receiving it is the business of `erp_purchase_receipt`. */
export const PurchaseOrder = ObjectSchema.create({
  name: 'erp_purchase_order',
  label: 'Purchase Order',
  pluralLabel: 'Purchase Orders',
  description: 'What was ordered from a supplier, and how much of it has come.',
  icon: 'clipboard-list',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'order_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: ORDER_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['order_number', 'supplier', 'status', 'order_date', 'total', 'revision'],
  searchableFields: ['order_number', 'note'],
  enable: { files: true, clone: false, approvalsVisibleToReaders: true }, // our own Copy brings the lines along
  relatedLists: [{ list: 'erp_purchase_order_line', label: 'Lines', columns: ['line_number', 'item', 'quantity', 'open_quantity', 'expected_on', 'price', 'discount', 'amount', 'tax_rate', 'sales_order_line'] }, ...documentsOfOrder('purchase'), ...paidInAdvance('purchase'), '*'],
  fieldGroups: [
    {
      key: 'order',
      label: 'Order',
      fields: ['order_number', 'revision', 'status', 'delivered', 'billed', 'supplier', 'order_date', 'currency', 'payment_terms', 'warehouse', 'total', 'tax', 'total_with_tax'],
    },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_purchase_order_line',
      amountField: 'amount_now',
      formColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'price', width: 100 },
        { name: 'discount', width: 90 },
        amountWhileEntering,
        { name: 'delivered_quantity', width: 110 },
        { name: 'expected_on', width: 130 },
        { name: 'warehouse', width: 140 },
        { name: 'sales_order_line', width: 160, autofill: false },
        { name: 'work_order_material', width: 160, autofill: false },
        { name: 'purchase_request_line', width: 160, autofill: false },
        { name: 'work_order_operation', width: 160, autofill: false },
        { name: 'scrapped_is_paid', width: 110 },
        { name: 'blanket_order_line', width: 160, autofill: false },
        { name: 'description', width: 200 },
        { name: 'supplier_code', width: 160 },
        { name: 'tax_rate', width: 120, autofill: false },
      ],
    },
    { ...approvalGroup, fields: [...approvalGroup.fields, 'asked_although', 'asked_although_drafts'] },
    { key: 'more', label: 'More', fields: ['note', 'deliver_to', 'has_outside_work', 'first_confirmed_at'] },
    { key: 'anyway', label: 'Confirmed Anyway', fields: ['confirmed_anyway_by', 'confirmed_anyway_at', 'ordered_already', 'drafts_asking_too'], visibleWhen: CONFIRMED_ANYWAY },
  ],
  fields: {
    order_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'PO-{000000}' },
    ...orderHistory,
    delivered: orderProgress('Received'),
    billed: orderProgress('Billed'),
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      lookupAutofill: [{ target: 'currency', source: 'currency', overwrite: true }], // rule 94. Once there was a line, `CURRENCY_STAYS`
      inlineHelpText: 'When you change the supplier of a draft, the prices on its lines stay as they are, except on lines that are or can be taken from a blanket order. The tax rates are chosen anew.',
    },
    order_date: { type: 'date', label: 'Order Date', required: true, defaultValue: cel`today()`, inlineHelpText: 'Not later than today.' },
    currency: {
      type: 'text',
      label: 'Currency',
      valueDomain: 'iso_4217_currency',
      uiReadonlyWhen: CURRENCY_STAYS,
      defaultValue: cel`null`, // as on a sales order
      inlineHelpText: "That of the supplier, and your company's when they have none. It cannot change once the order has lines.",
    },
    payment_terms: termsOfOrder('supplier'),
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'Where its lines are received, unless a line names another warehouse. Lines that are there already keep theirs.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    deliver_to: {
      type: 'textarea',
      label: 'Deliver To',
      readonly: true,
      inlineHelpText: 'The warehouses of the lines with their addresses, as they were when the order was confirmed.',
    },
    has_outside_work: {
      type: 'boolean',
      label: 'Outside Work',
      readonly: true,
      defaultValue: false,
      visibleWhen: P`has(record.has_outside_work) && record.has_outside_work == true`, // a draft does not know it yet
      inlineHelpText: 'When it was confirmed, it ordered work for a work order.',
    },
    confirmed_anyway_by: {
      type: 'user', label: 'Who Confirmed Anyway', reference: 'sys_user', readonly: true, deleteBehavior: 'set_null', visibleWhen: CONFIRMED_ANYWAY,
      inlineHelpText: 'Who confirmed it although other orders had ordered for the same purchase request. The next Confirm writes this anew.',
    },
    confirmed_anyway_at: { type: 'datetime', label: 'When Confirmed Anyway', readonly: true, visibleWhen: CONFIRMED_ANYWAY },
    ordered_already: {
      type: 'textarea', label: 'Ordered Already', readonly: true, visibleWhen: CONFIRMED_ANYWAY,
      inlineHelpText: 'By the lines of this order that are for the same request line, with their item: the other orders and what they had ordered for it at that moment, in the base unit of the item. For Request Line on the line says which request it is.',
    },
    drafts_asking_too: {
      type: 'textarea', label: 'Drafts That Asked Too', readonly: true, visibleWhen: P`has(record.drafts_asking_too) && !isBlank(record.drafts_asking_too)`,
      inlineHelpText: 'By the lines of this order that are for the same request line, with their item: the drafts and what they asked for it at that moment, in the base unit of the item. For Request Line on the line says which request it is.',
    },
    total: orderTotal('erp_see_costs'),
    ...orderTax('erp_see_costs'),
    ...forOrderBodies,
    ...approvalFields('erp_see_costs'),
    ...askedAlthough,
    ...wentOnField('erp_see_costs'),
  },
  indexes: [{ fields: ['status', 'order_date'] }, { fields: ['supplier', 'status'] }],
});
