import { cel, F } from '@objectstack/spec';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { LONGEST_DESCRIPTION } from './longest-description.js';
import { CURRENCY_STAYS, ORDER_CLOSED_STATES, amountWhileEntering, forOrderBodies, orderHistory, orderTotal, pricedLineValidations, searchText } from './order-lines.js';
import { PRICE, QUANTITY } from './quantity.js';

/**
 * Blanket orders (docs/stages/07/design.md, part 7B): what the one with a customer and the one with a supplier have in common. The names of the fields are the same on both sides, so that one source text
 * works with either.
 */
interface Side {
  party: 'customer' | 'supplier';
  /** Who reads the prices. */
  capability: 'erp_see_sales_prices' | 'erp_see_costs';
  /** The object of the blanket orders, which is also the name of the field of a line or a contract for its blanket order, without `erp_`. */
  object: 'erp_blanket_sales_order' | 'erp_blanket_purchase_order';
  /** The object of the order lines that are taken from it. */
  taken: 'erp_sales_order_line' | 'erp_purchase_order_line';
}
export const WITH_CUSTOMER: Side = { party: 'customer', capability: 'erp_see_sales_prices', object: 'erp_blanket_sales_order', taken: 'erp_sales_order_line' };
export const WITH_SUPPLIER: Side = { party: 'supplier', capability: 'erp_see_costs', object: 'erp_blanket_purchase_order', taken: 'erp_purchase_order_line' };
const NOUN = { customer: 'Customer', supplier: 'Supplier' } as const;

const active = [{ field: 'active', operator: 'eq' as const, value: true }];
const quantity = (label: string, inlineHelpText: string) => ({
  ...QUANTITY, label, readonly: true, defaultValue: 0, unitConfig: { unitMode: 'record' as const, unitField: 'base_unit' }, inlineHelpText,
});
const party = ({ party }: Side) => ({ type: 'lookup' as const, label: NOUN[party], reference: `erp_${party}`, deleteBehavior: 'restrict' as const, descriptionField: 'code' });
const currency = { type: 'text' as const, label: 'Currency', valueDomain: 'iso_4217_currency' as const };
const from = { type: 'date' as const, label: 'From' };
const through = { type: 'date' as const, label: 'Through' };

/** The table of lines on the page of a blanket order. */
export const BLANKET_COLUMNS = ['line_number', 'item', 'quantity', 'agreed_quantity', 'taken_quantity', 'left_quantity', 'price', 'discount', 'amount'];

/** What both kinds of blanket order say of themselves, beside their names. The status is written by the actions only. */
export const blanketOrder = (side: Side) => ({
  sharingModel: 'public_read_write' as const,
  ownership: 'none' as const,
  nameField: 'order_number',
  stageField: false as const,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: ORDER_CLOSED_STATES,
  highlightFields: ['order_number', side.party, 'status', 'valid_from', 'valid_through', 'total'],
  searchableFields: ['order_number', 'their_number', 'note'],
  // ⛔ No files: a contract has the prices in it, and a stock clerk reads this record. They are records of their own.
  enable: { files: false, clone: false },
  relatedLists: [
    { list: `${side.object}_line`, label: 'Lines', columns: BLANKET_COLUMNS },
    { list: side.taken, label: 'Taken from It', columns: [side.party === 'customer' ? 'sales_order' : 'purchase_order', 'line_number', 'item', 'quantity', 'takes_quantity', 'open_quantity', 'blanket_order_line'] },
    { list: `${side.object}_contract`, label: 'Contract', columns: ['file', 'note'] },
    '*',
  ],
  fieldGroups: [
    { key: 'order', label: 'Blanket Order', fields: ['order_number', 'revision', 'status', side.party, 'their_number', 'valid_from', 'valid_through', 'currency', 'warehouse', 'total'] },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: `${side.object}_line`,
      amountField: 'amount_now',
      formColumns: [
        { name: 'item', width: 140, autofill: false },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'price', width: 100 },
        { name: 'discount', width: 90 },
        amountWhileEntering,
        { name: 'taken_quantity', width: 110 },
        { name: 'description', width: 200 },
      ],
    },
    { key: 'more', label: 'More', fields: ['note', 'first_confirmed_at'] },
  ],
  fields: {
    order_number: { type: 'autonumber' as const, label: 'Number', autonumberFormat: side.party === 'customer' ? 'BS-{000000}' : 'BP-{000000}' },
    ...orderHistory,
    revision: { ...orderHistory.revision, inlineHelpText: 'How often it was confirmed.' },
    [side.party]: {
      ...party(side),
      required: true,
      lookupFilters: active,
      lookupAutofill: [{ target: 'currency', source: 'currency', overwrite: true }], // rule 94. Once there was a line, `CURRENCY_STAYS`
    },
    their_number: { type: 'text' as const, label: 'Their Number', maxLength: 100, inlineHelpText: `The number that the ${side.party} gave it.` },
    valid_from: { ...from, required: true, defaultValue: cel`today()`, inlineHelpText: 'The first order date it holds for. It can lie in the past.' },
    valid_through: { ...through, required: true, inlineHelpText: 'The last order date it holds for. When the goods are delivered does not matter.' },
    currency: {
      ...currency,
      uiReadonlyWhen: CURRENCY_STAYS,
      defaultValue: cel`null`, // as on an order
      inlineHelpText: `That of the ${side.party}, and your company's when they have none. It cannot change once there are lines.`,
    },
    warehouse: {
      type: 'lookup' as const, label: 'Warehouse', reference: 'erp_warehouse', deleteBehavior: 'restrict' as const, descriptionField: 'code', lookupFilters: active,
      inlineHelpText: 'For the orders that Call Off makes. It may be left empty.',
    },
    note: { type: 'textarea' as const, label: 'Note', maxLength: 2000 },
    total: orderTotal(side.capability),
    ...forOrderBodies,
  },
  validations: [
    {
      name: `${side.object}_period`,
      type: 'script' as const,
      condition: { dialect: 'cel' as const, source: 'has(record.valid_from) && has(record.valid_through) && record.valid_from != null && record.valid_through != null && record.valid_through < record.valid_from' },
      message: 'Through is before From. Enter a later day.',
    },
  ],
  indexes: [{ fields: ['status', 'valid_through'] }, { fields: [side.party, 'status'] }],
});


/** What both kinds of blanket order line say of themselves, beside their names. */
export const blanketOrderLine = (side: Side) => {
  const document = side.object.slice(4) as 'blanket_sales_order' | 'blanket_purchase_order';
  return {
    sharingModel: 'controlled_by_parent' as const,
    ...MADE_ON_ITS_DOCUMENT,
    ownership: 'none' as const,
    nameField: 'name',
    // A picker shows the first two after the name, as far as they fit beside it. No price: somebody who picks may not see it.
    highlightFields: ['item', 'left_quantity', side.party, 'valid_through'],
    searchableFields: ['search_text'],
    fieldGroups: [
      { key: 'line', label: 'Line', fields: [document, side.party, 'valid_from', 'valid_through', 'line_number', 'item', 'item_code', 'description', 'quantity', 'unit', 'base_quantity', 'base_units_per_unit'] },
      { key: 'price', label: 'Price', fields: ['price', 'discount', 'amount'] },
      { key: 'quantities', label: 'In Base Units', fields: ['agreed_quantity', 'taken_quantity', 'left_quantity'] },
    ],
    fields: {
      // An order line picks it by this. A picker is narrow and keeps only the name whole, so the item is in it.
      name: { type: 'formula' as const, label: 'Name', returnType: 'text' as const, expression: { dialect: 'cel' as const, source: `record.${document}.order_number + ' · ' + string(record.line_number) + ' · ' + record.item.code` } },
      [document]: { type: 'master_detail' as const, label: 'Blanket Order', reference: side.object, required: true, deleteBehavior: 'cascade' as const },
      // Copies from the blanket order, to find the line by. Whatever changes its status writes them.
      [side.party]: { ...party(side), readonly: true, relatedList: false as const, inlineHelpText: 'From the blanket order, when it is confirmed.' },
      currency: { ...currency, readonly: true, hidden: true },
      valid_from: { ...from, readonly: true },
      valid_through: { ...through, readonly: true },
      document_status: { ...orderHistory.status, hidden: true, fieldHistory: false as const },
      line_number: { type: 'number' as const, label: 'Line', scale: 0, readonly: true },
      item: {
        type: 'lookup' as const, label: 'Item', reference: 'erp_item', required: true, deleteBehavior: 'restrict' as const, descriptionField: 'code', lookupFilters: active,
        lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
      },
      item_code: { type: 'formula' as const, label: 'Item Code', returnType: 'text' as const, expression: F`record.item.code` },
      description: { type: 'textarea' as const, label: 'Description', maxLength: LONGEST_DESCRIPTION, inlineHelpText: 'Printed beside the item, and on the orders that Call Off makes.' },
      quantity: { ...QUANTITY, label: 'Quantity', required: true, min: 0, unitConfig: { unitMode: 'record' as const, unitField: 'unit' }, inlineHelpText: 'For the whole period.' },
      unit: { type: 'text' as const, label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
      base_units_per_unit: { ...QUANTITY, label: 'Base Units per Unit', readonly: true, inlineHelpText: 'What the unit held when the line was first confirmed.' },
      base_quantity: { ...quantity('In Base Units', 'The quantity of the line in the base unit of the item.'), defaultValue: undefined },
      base_unit: { type: 'text' as const, label: 'Base Unit', readonly: true, hidden: true },
      price: { ...PRICE, label: 'Price', requiredPermissions: [side.capability], inlineHelpText: 'For one of the unit of this line, without tax. Orders that are taken from it get it.' },
      discount: {
        type: 'percent' as const, label: 'Discount', precision: 5, scale: 2, min: 0, max: 100, defaultValue: 0, percentDisplay: 'plain' as const, requiredPermissions: [side.capability],
      },
      amount: {
        type: 'currency' as const, label: 'Amount', readonly: true, currencyConfig: { currencyMode: 'record' as const, currencyField: `${document}.currency` }, requiredPermissions: [side.capability],
      },
      // For the table of lines in the form alone: see the line of an order.
      amount_now: {
        type: 'formula' as const, label: 'Amount', returnType: 'currency' as const, hidden: true, currencyConfig: { currencyMode: 'record' as const, currencyField: `${document}.currency` },
        expression: F`record.amount`, requiredPermissions: [side.capability],
      },
      agreed_quantity: quantity('Agreed', 'The quantity when the blanket order was last confirmed.'),
      taken_quantity: quantity('Taken', 'What confirmed orders take of it. An order that is closed takes what was delivered and kept.'),
      left_quantity: quantity('Left', 'What orders can still take. Zero unless the blanket order is confirmed.'),
      confirmed: { type: 'boolean' as const, label: 'Confirmed', readonly: true, hidden: true, defaultValue: false },
      search_text: searchText,
    },
    validations: pricedLineValidations,
    indexes: [
      { fields: [document, 'line_number'] },
      { fields: ['item', side.party, 'document_status'] }, // which of them an order line is taken from
    ],
  };
};

/** A signed contract. Files can be added in every state of the blanket order, so it is no child of it. Whoever does not see prices does not read these records. */
export const blanketContract = (side: Side) => {
  const document = side.object.slice(4) as 'blanket_sales_order' | 'blanket_purchase_order';
  return {
    sharingModel: 'public_read_write' as const,
    ownership: 'none' as const,
    nameField: 'name',
    highlightFields: ['name', 'file', 'note'],
    searchableFields: ['note'],
    fields: {
      name: { type: 'formula' as const, label: 'Name', returnType: 'text' as const, expression: { dialect: 'cel' as const, source: `record.${document}.order_number` } },
      [document]: { type: 'lookup' as const, label: 'Blanket Order', reference: side.object, required: true, deleteBehavior: 'cascade' as const },
      file: { type: 'file' as const, label: 'File', required: true },
      note: { type: 'textarea' as const, label: 'Note', maxLength: 1000 },
    },
    indexes: [{ fields: [document] }],
  };
};

/** Which blanket order lines an order line may be taken from (rule 324), for the field *From Blanket Order*: `order` is the field of the line for its order. What is saved is still checked by itself. */
const linesToTakeFrom = (side: Side, order: 'sales_order' | 'purchase_order') => [
  { field: 'left_quantity', operator: 'gt' as const, value: 0 },
  { field: 'item', operator: 'eq' as const, value: { $record: 'item' } },
  { field: side.party, operator: 'eq' as const, value: { $record: `${order}.${side.party}` } },
  { field: 'currency', operator: 'eq' as const, value: { $record: `${order}.currency` } },
  { field: 'valid_from', operator: 'lte' as const, value: { $record: `${order}.order_date` } },
  { field: 'valid_through', operator: 'gte' as const, value: { $record: `${order}.order_date` } },
];
/** The fields of an order line for the blanket order that it is taken from. */
export const takenFromBlanket = (side: Side) => ({
  blanket_order_line: {
    type: 'lookup' as const,
    label: 'From Blanket Order',
    reference: `${side.object}_line`,
    deleteBehavior: 'restrict' as const,
    lookupFilters: linesToTakeFrom(side, side.party === 'customer' ? 'sales_order' : 'purchase_order'),
    inlineHelpText: 'Found when the line gets its item, and then the agreed price is set. A price that you enter stays. To take from none, empty the field once the line is saved.',
  },
  blanket_order: { type: 'lookup' as const, label: 'Blanket Order', reference: side.object, readonly: true, deleteBehavior: 'restrict' as const, fieldHistory: false as const, inlineHelpText: 'From the line of the blanket order.' },
  takes_quantity: { ...quantity('Takes', 'What the line uses up of the blanket order since the order was last confirmed.') },
  // Confirm keeps it, as it keeps the price: a link that was put in after that is a change that nobody confirmed (rule 325).
  confirmed_blanket_order_line: { type: 'lookup' as const, label: 'Confirmed Blanket Order Line', reference: `${side.object}_line`, readonly: true, hidden: true, fieldHistory: false as const, deleteBehavior: 'restrict' as const, relatedList: false as const },
});
