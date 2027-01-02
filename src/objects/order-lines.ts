import { F, P } from '@objectstack/spec';
import { LONGEST_DESCRIPTION } from './longest-description.js';
import { atMostFiveDecimals, PRICE, QUANTITY } from './quantity.js';

/**
 * What the lines of both orders have in common, and those of receipts and deliveries. The words are those of docs/stages/02/design.md,
 * *Words used here*. "Delivered" reads "received" on a purchase order; the name of the field is the same on both, so that one source
 * text can work with either.
 */
const quantity = (label: string, inlineHelpText?: string) => ({
  ...QUANTITY,
  label,
  readonly: true,
  defaultValue: 0,
  unitConfig: { unitMode: 'record' as const, unitField: 'base_unit' },
  inlineHelpText,
});

/**
 * What *Bill* and *Credit* would take, for the lists *To Bill* and *To Credit*, and on the purchase side what was billed ahead of its goods (rule 70): a list compares no two columns. Whatever writes
 * one of the quantities behind them writes these too, with `toBillOn` of src/logic/money/to-bill.ts.
 */
export const toBill = {
  to_bill_quantity: { ...quantity('To Bill', 'What has moved, less what came back, and is not billed yet.'), defaultValue: undefined },
  to_credit_quantity: { ...quantity('To Credit', 'What is billed, but came back or is no longer to come.'), defaultValue: undefined },
};
export const notHere = { ...quantity('Billed, Not Here', 'What the supplier billed and has not come, or was sent back.'), defaultValue: undefined };
/** The quantities of an order line, in the item's base unit. Only actions write them, never a person. */
export const orderQuantities = (delivered: 'Delivered' | 'Received') => ({
  ordered_quantity: quantity('Ordered', 'What the line asked for when the order was last confirmed.'),
  delivered_quantity: quantity(delivered, `What has ${delivered === 'Received' ? 'come' : 'gone out'} so far. Returns are not taken off. Another price or discount also holds for it, as far as it is not billed yet.`),
  returned_quantity: quantity('Returned', 'What was sent back.'),
  to_replace_quantity: quantity('To Be Replaced', 'The part of what was returned for which a replacement was asked.'),
  open_quantity: quantity('Open', `What is still to be ${delivered.toLowerCase()}. Zero while the order is closed or cancelled.`),
  billed_quantity: quantity('Billed', `The part that is on posted bills, less what was credited. Those bills keep their price.${delivered === 'Received' ? ' A supplier may bill ahead, so it can be more than what came.' : ''}`),
  ...toBill,
  ...(delivered === 'Received' ? { not_here_quantity: notHere } : {}),
});
/** Those of a request line. Submit writes them, and whatever changes what a purchase order line orders for it: rule 46. They are empty before, and while the
 * line has no item, because it has no base unit then. */
export const requestQuantities = {
  ordered_quantity: {
    ...quantity('Ordered', 'What purchase orders have ordered for it. Of an order that was closed, only what came.'), defaultValue: undefined,
  },
  open_quantity: { ...quantity('Open', 'What is still to be ordered. Nothing is unless the request is submitted.'), defaultValue: undefined },
};
export const reservedQuantity = quantity('Reserved', 'The part of what is open for which stock is held in the warehouse of the line.');

/** For the lines of all documents here, in the words of a movement's line. */
export const lineValidations = [atMostFiveDecimals('quantity', 'Line {{ record.line_number }}: the quantity')];
export const pricedLineValidations = [...lineValidations, atMostFiveDecimals('price', 'Line {{ record.line_number }}: the price')];

/** What a line is found by where somebody picks it: src/logic/orders/search-text.ts. */
export const searchText = { type: 'text' as const, label: 'Search Text', maxLength: 300, readonly: true, hidden: true };

/** The item of an order line and how much of it. */
export const orderedItem = () => ({
  // The line hook writes it: nobody sets a number, so none is there twice.
  line_number: { type: 'number' as const, label: 'Line', scale: 0, readonly: true },
  item: {
    type: 'lookup' as const,
    label: 'Item',
    reference: 'erp_item',
    required: true,
    deleteBehavior: 'restrict' as const,
    descriptionField: 'code',
    lookupFilters: [{ field: 'active', operator: 'eq' as const, value: true }],
    lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
  },
  // An item is shown by its name with the code beside it.
  item_code: { type: 'formula' as const, label: 'Item Code', returnType: 'text' as const, expression: F`record.item.code` },
  description: { type: 'textarea' as const, label: 'Description', maxLength: LONGEST_DESCRIPTION, inlineHelpText: 'Printed beside the item.' },
  quantity: {
    ...QUANTITY,
    label: 'Quantity',
    required: true,
    min: 0,
    unitConfig: { unitMode: 'record' as const, unitField: 'unit' },
  },
  unit: { type: 'text' as const, label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
  base_units_per_unit: {
    ...QUANTITY,
    label: 'Base Units per Unit',
    readonly: true,
    inlineHelpText: 'What the unit held when the line was first confirmed.',
  },
  base_quantity: { ...quantity('In Base Units'), defaultValue: undefined },
  // The item's base unit, for the quantities kept in it. The platform shows the name of a stored unit, but only the code of one that a formula returns.
  base_unit: { type: 'text' as const, label: 'Base Unit', readonly: true, hidden: true },
  warehouse: {
    type: 'lookup' as const,
    label: 'Warehouse',
    reference: 'erp_warehouse',
    deleteBehavior: 'restrict' as const,
    descriptionField: 'code',
    lookupFilters: [{ field: 'active', operator: 'eq' as const, value: true }],
    inlineHelpText: "Left empty, it becomes the order's warehouse. A service has none.",
  },
  // Whether the line was part of an order when that was confirmed. Never read from the ordered quantity, which can be zero then too (rule 26).
  confirmed: { type: 'boolean' as const, label: 'Confirmed', readonly: true, defaultValue: false },
  // Whether the line was saved with another unit since the last Confirm. The next one then takes what its unit holds at that moment, also when it is
  // again the unit the line had, and sets this back (rule 26).
  unit_changed: { type: 'boolean' as const, label: 'Unit Changed', readonly: true, hidden: true, defaultValue: false },
  // For who picks the line somewhere else. Confirm writes both, and Reopen the second: what is open stays on the line then, although nothing can be delivered or received.
  search_text: searchText,
  reopened: { type: 'boolean' as const, label: 'Reopened', readonly: true, hidden: true, defaultValue: false },
});

/**
 * Which order lines a picker offers: those with something open whose order is confirmed. `searchableFields` and `highlightFields` of the order lines say what it finds them by
 * and what it shows beside the name: the item, and whose they are. ⛔ So the lookup names no `descriptionField`, which would take the place of both. What is saved is still
 * checked by itself, when it is posted or confirmed.
 */
export const orderLinesToPick = [
  { field: 'open_quantity', operator: 'gt' as const, value: 0 },
  { field: 'reopened', operator: 'eq' as const, value: false, orEmpty: true },
];

/**
 * Whose order the line is on, for the lists *To Deliver*, *To Receive* and *Reserved*: a list reaches no further than one record. Confirm writes it on every
 * line. A line that was never confirmed has nothing open and none, and on an order that was confirmed it stays (rule 31).
 */
export const partyOfLine = (label: 'Customer' | 'Supplier') => ({
  type: 'lookup' as const,
  label,
  reference: label === 'Customer' ? 'erp_customer' : 'erp_supplier',
  readonly: true,
  deleteBehavior: 'restrict' as const,
  relatedList: false as const,
  descriptionField: 'code',
  inlineHelpText: 'From the order, when it is confirmed.',
});

/** Price, discount and amount of an order line, for who holds the capability. `order` is the name of the line's order field. */
export const priceOfLine = (order: string, delivered: 'Delivered' | 'Received', capability: string) => ({
  price: {
    ...PRICE,
    label: 'Price',
    requiredPermissions: [capability],
    inlineHelpText: 'For one of the unit of this line, without tax, in the currency of the order.',
  },
  discount: {
    type: 'percent' as const,
    label: 'Discount',
    precision: 5,
    scale: 2,
    min: 0,
    max: 100,
    defaultValue: 0,
    percentDisplay: 'plain' as const,
    requiredPermissions: [capability],
  },
  // Rule 31: whoever changes the price of a reopened order is told what else it holds for. In the grid of the order `delivered_quantity` and its help say so.
  delivered_at_price: {
    type: 'formula' as const,
    label: `${delivered} at This Price`,
    returnType: 'text' as const,
    expression: F`record.delivered_quantity > 0 ? string(record.delivered_quantity) + ' ' + record.base_unit : ''`,
    visibleWhen: P`record.delivered_quantity > 0`,
    requiredPermissions: [capability],
    inlineHelpText: `Another price or discount also holds for what was ${delivered.toLowerCase()} and is not billed yet. Posted bills keep their price.`,
  },
  amount: {
    type: 'currency' as const,
    label: 'Amount',
    readonly: true,
    currencyConfig: { currencyMode: 'record' as const, currencyField: `${order}.currency` },
    requiredPermissions: [capability],
  },
  // For the table of lines in the form alone. It shows no change of a field that only the server writes, as `amount` is, until the order is saved (objectstack#46429).
  amount_now: {
    type: 'formula' as const,
    label: 'Amount',
    returnType: 'currency' as const,
    hidden: true,
    currencyConfig: { currencyMode: 'record' as const, currencyField: `${order}.currency` },
    expression: F`record.amount`,
    requiredPermissions: [capability],
  },
});

/**
 * *Amount* in the table of lines of an order's form, worked out while the order is entered. Saving works it out again, with the price of the price list where none was typed.
 * A browser calculates 4 × 19.99 less 12.5 % as 69.96499999999999 and would show 69.96, where 69.97 is saved. The last factor lifts such a half over the edge. ⛔ Not a larger one: it would lift what is really a little less, as 34.133 × 2,407.3873 less 36.7 %.
 */
export const amountWhileEntering = { name: 'amount_now', width: 110, computed: true, expr: 'quantity * price * (1 - discount / 100) * 1.000000000000001' };

/** Rule 53: the rate a line is taxed with. A new line takes that of the customer or supplier, else that of the item; one that a person empties stays empty. */
export const taxRateOfLine = (capability: string) => ({
  tax_rate: {
    type: 'lookup' as const,
    label: 'Tax Rate',
    reference: 'erp_tax_rate',
    deleteBehavior: 'restrict' as const,
    relatedList: false as const,
    descriptionField: 'percentage',
    lookupFilters: [{ field: 'active', operator: 'eq' as const, value: true }],
    requiredPermissions: [capability],
    inlineHelpText: 'Leave it empty for no tax.',
  },
  // Another text each time that a draft gets another customer or supplier and this line another rate with it. That is how all those lines, written in one statement, pass their hook by
  // (`orderLineWrittenByHand`, and `taxOnOrder` in src/logic/money/tax-on-orders.ts).
  rate_found: { type: 'text' as const, label: 'Tax Rate Found Anew', readonly: true, hidden: true, fieldHistory: false },
});
/**
 * What Confirm keeps of the line, because an order that is reopened and changed can be closed without another Confirm. Bills go by these and not by what the line says now:
 * `lastConfirmed` in src/logic/money/to-bill.ts. What the unit held is in `base_units_per_unit`. The lines of orders from before bills have none of them until they are confirmed again.
 */
export const lastConfirmedOnLine = (capability: string) => {
  const kept = { readonly: true, hidden: true, fieldHistory: false };
  return {
    confirmed_quantity: { ...QUANTITY, ...kept, label: 'Confirmed Quantity' },
    confirmed_unit: { type: 'text' as const, ...kept, label: 'Confirmed Unit' },
    confirmed_price: { ...PRICE, ...kept, label: 'Confirmed Price', requiredPermissions: [capability] },
    confirmed_discount: {
      type: 'percent' as const, ...kept, label: 'Confirmed Discount', precision: 5, scale: 2, percentDisplay: 'plain' as const, requiredPermissions: [capability],
    },
    confirmed_tax_rate: {
      type: 'lookup' as const, ...kept, label: 'Confirmed Tax Rate', reference: 'erp_tax_rate', deleteBehavior: 'restrict' as const, relatedList: false as const, requiredPermissions: [capability],
    },
  };
};
/**
 * Tax, and the total with it. The line hook writes them beside the total. An order from before orders had tax has none of them, not even zero, until it is confirmed again
 * (src/logic/money/tax-on-orders.ts).
 */
export const orderTax = (capability: string) => ({
  tax: { ...orderTotal(capability), label: 'Tax', inlineHelpText: undefined },
  total_with_tax: { ...orderTotal(capability), label: 'Total with Tax', inlineHelpText: undefined },
  // The sum of the amounts that each rate is on, by the id of the rate. For the bodies.
  taxed_by_rate: { type: 'json' as const, label: 'Taxed by Rate', readonly: true, hidden: true, requiredPermissions: [capability] },
});
/** Rule 54: when the bills of an order are due. A new order takes the terms of its customer or supplier. */
export const termsOfOrder = (party: 'customer' | 'supplier') => ({
  type: 'lookup' as const,
  label: 'Payment Terms',
  reference: 'erp_payment_terms',
  deleteBehavior: 'restrict' as const,
  relatedList: false as const,
  inlineHelpText: `Left empty, a bill takes those of the ${party}. Who pays at once gets terms of 0 days.`,
});

/** The total of an order. The line hook writes it: a summary field is worked out again on every write of a line (objectstack-ai/objectstack#44309). */
export const orderTotal = (capability: string) => ({
  type: 'currency' as const,
  label: 'Total',
  readonly: true,
  currencyConfig: { currencyMode: 'record' as const, currencyField: 'currency' },
  requiredPermissions: [capability],
  inlineHelpText: 'Without tax.',
});

/**
 * How far an order is delivered. Confirm, Post, Reverse and the hook of a deleted line write it with `progressOf` (src/logic/goods/orders.ts) and nothing else does: a summary field is worked
 * out again on every write of a line (objectstack-ai/objectstack#44309). It does not follow the status. That for what is billed is `billedOf` there: Close and Reopen write it too.
 */
export const orderProgress = (label: 'Delivered' | 'Received' | 'Billed') => ({
  type: 'select' as const,
  label,
  readonly: true,
  defaultValue: 'nothing',
  options: [
    { value: 'nothing', label: 'Nothing', color: 'gray' },
    { value: 'partly', label: 'Partly', color: 'yellow' },
    { value: 'all', label: 'All', color: 'green' },
  ],
  inlineHelpText: label === 'Billed' ? 'All once what was kept and what is still to come is on posted bills, less what was credited.' : 'What is still to be replaced does not count.',
});

/** What both orders keep about being confirmed, and what the bodies that work on any document read. */
export const orderHistory = {
  revision: { type: 'number' as const, label: 'Revision', scale: 0, readonly: true, defaultValue: 0, inlineHelpText: 'How often the order was confirmed.' },
  first_confirmed_at: { type: 'datetime' as const, label: 'First Confirmed', readonly: true },
  status: {
    type: 'select' as const,
    label: 'Status',
    readonly: true,
    defaultValue: 'draft',
    options: [
      { value: 'draft', label: 'Draft', color: 'gray' },
      { value: 'confirmed', label: 'Confirmed', color: 'green' },
      { value: 'closed', label: 'Closed', color: 'blue' },
      { value: 'cancelled', label: 'Cancelled', color: 'orange' },
    ],
  },
};
export const ORDER_CLOSED_STATES = { status: ['confirmed', 'closed', 'cancelled'] };

/** Status of a receipt, a delivery or a return, as on a stock movement. */
export const postedStatus = {
  type: 'select' as const,
  label: 'Status',
  readonly: true,
  defaultValue: 'draft',
  options: [
    { value: 'draft', label: 'Draft', color: 'gray' },
    { value: 'posted', label: 'Posted', color: 'green' },
    { value: 'reversed', label: 'Reversed', color: 'orange' },
    { value: 'reversal', label: 'Reversal', color: 'yellow' },
  ],
};
export const POSTED_CLOSED_STATES = { status: ['posted', 'reversed', 'reversal'] };

/** When a receipt, a delivery or a return was posted. Services have no ledger row that would say so. Post writes it, with the time that `postRows`
 * gives to its `atPosting`. */
export const postedAt = { type: 'datetime' as const, label: 'Posted At', readonly: true };

/**
 * Rule 94 of docs/stages/03/design.md, on the currency of an order, a bill and a payment: once the document has had a line, the form keeps the currency, also when another customer or supplier is chosen. For the
 * form alone: `readonlyWhen` would drop another currency that a program sends without a word, and it is to be refused.
 */
export const CURRENCY_STAYS = P`record.last_line_number != null && record.last_line_number > 0`;

/** The fields for the bodies, on every document. */
export const forBodies = {
  // The highest number a line has had. The line hook gives a new line the next one.
  last_line_number: { type: 'number' as const, label: 'Last Line', scale: 0, defaultValue: 0, readonly: true, hidden: true },
  // A body is not told what day it is where the company is, but a formula knows.
  today: { type: 'formula' as const, label: 'Today', returnType: 'date' as const, expression: F`today()`, hidden: true },
};

/** For the bodies as well, on the orders. */
export const forOrderBodies = {
  ...forBodies,
  // A line sends this with the write that holds its order, so that the hook of the order lets the write pass (`orderWrittenByHand`). It is never kept:
  // `readonly` takes it out of what a person sends before that hook, and `readonlyWhen` out of what anybody sends after it. So the write changes nothing and
  // leaves nothing in the history.
  held_by_line: { type: 'boolean' as const, label: 'Held by a Line', readonly: true, readonlyWhen: P`true`, hidden: true },
};

/**
 * Rule 266 of docs/stages/05/design.md, for `reserves_from` on a line and on a work order: *reserve at most n days ahead* as the order knows it, because a formula cannot read
 * the settings. Confirm, Release and Reserve write it, and the job that shares out follows the settings. ⛔ Only shown by: whoever reserves reads the settings.
 */
export const reserveDaysAhead = { type: 'number' as const, label: 'Reserve at Most Ahead (Days)', scale: 0, readonly: true, hidden: true };
/** The day from which something reserves by itself, as a formula: empty when it does so already. `day` is a CEL expression for the day it is for, `ahead` for how far ahead is reserved. */
export const reservesFrom = (label: string, { waits, day, ahead }: { waits: string; day: string; ahead: string }, inlineHelpText: string) => ({
  type: 'formula' as const,
  label,
  returnType: 'date' as const,
  expression: { dialect: 'cel' as const, source: `${waits} && ${ahead} != null && ${day} != null && daysBetween(today(), ${day}) > int(${ahead}) ? isoDate(addDays(${day}, -int(${ahead}))) : null` },
  inlineHelpText,
});

/**
 * The order of the order line that a line of a receipt, a delivery or a bill names, for the tabs of the order: a tab finds only what names the record itself. Whatever writes
 * `order_line` writes it too, and it never changes after that, because an order line stays on its order. A job fills it in on the lines from before there was one
 * (src/logic/orders/fill-in-orders.ts).
 */
export const orderOfLine = (order: 'erp_purchase_order' | 'erp_sales_order') => ({
  type: 'lookup' as const,
  label: 'Order',
  reference: order,
  readonly: true,
  deleteBehavior: 'restrict' as const,
  fieldHistory: false as const,
  inlineHelpText: 'From the order line.',
});

/**
 * What the tabs of the order say of the document that a line is on, beside its number: a tab reaches no further than the line. The date is read from the document. ⛔ The status is a copy, because a formula can
 * show the name of a choice only of its own record: Post and Reverse write it, with the document and in the same transaction. Nothing works by it.
 */
export const ofDocument = (document: string, date: string) => ({
  document_date: { type: 'formula' as const, label: 'Date', returnType: 'date' as const, hidden: true, expression: { dialect: 'cel' as const, source: `record.${document}.${date}` } },
  document_status: { ...postedStatus, hidden: true, fieldHistory: false as const },
});

/**
 * The lines of receipts and deliveries. `order_line` names the object of the order lines, `own` that of these lines, and `party` the customer or the supplier: as a field of
 * the order line, and where it is on the document.
 */
export const movedLine = (orderLine: string, own: string, party: { field: 'customer' | 'supplier'; from: string }) => ({
  line_number: { type: 'number' as const, label: 'Line', scale: 0, readonly: true },
  // The line hook looks the barcode up among the open order lines, and empties this field. Its name is
  // not that of the item's own barcode, which the grid would copy into the line.
  scanned_barcode: {
    type: 'text' as const,
    label: 'Barcode',
    maxLength: 100,
    inlineHelpText: 'Scan or type a barcode. Saving fills in the order line and the unit.',
  },
  order_line: {
    type: 'lookup' as const,
    label: 'Order Line',
    reference: orderLine,
    requiredWhen: P`isBlank(record.scanned_barcode)`,
    deleteBehavior: 'restrict' as const,
    lookupFilters: [...orderLinesToPick, { field: party.field, operator: 'eq' as const, value: { $record: party.from } }],
    lookupAutofill: [
      { target: 'unit', source: 'unit', overwrite: true },
      { target: 'item', source: 'item', overwrite: true },
    ],
  },
  // From the order line. The line hook writes it, whatever is sent. Neither `readonly` nor `uiReadonly`: the form then would not show it as soon as the order line is chosen, and there would be no batch
  // to choose before the line is saved. So on a new line it can be typed in too, and the order line still decides.
  item: { type: 'lookup' as const, label: 'Item', reference: 'erp_item', uiReadonlyWhen: P`true`, deleteBehavior: 'restrict' as const, descriptionField: 'code' },
  item_code: { type: 'formula' as const, label: 'Item Code', returnType: 'text' as const, expression: F`record.item.code` },
  batch: {
    type: 'lookup' as const,
    label: 'Batch',
    reference: 'erp_batch',
    deleteBehavior: 'restrict' as const,
    descriptionField: 'expires_on',
    dependsOn: ['item'],
  },
  quantity: {
    ...QUANTITY,
    label: 'Quantity',
    required: true,
    unitConfig: { unitMode: 'record' as const, unitField: 'unit' },
  },
  unit: { type: 'text' as const, label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
  base_units_per_unit: {
    ...QUANTITY,
    label: 'Base Units per Unit',
    readonly: true,
    inlineHelpText: 'What the unit held when this was posted.',
  },
  base_quantity: { ...quantity('In Base Units'), defaultValue: undefined },
  base_unit: { type: 'text' as const, label: 'Base Unit', readonly: true, hidden: true },
  returned_line: {
    type: 'lookup' as const,
    label: 'Sent Back',
    reference: own,
    readonly: true,
    deleteBehavior: 'restrict' as const,
    relatedList: false as const,
    visibleWhen: P`has(record.returned_line) && record.returned_line != null`,
    inlineHelpText: 'The line that these goods came with.',
  },
  replacement_wanted: {
    type: 'boolean' as const,
    label: 'Replacement Wanted',
    defaultValue: false,
    visibleWhen: P`has(record.returned_line) && record.returned_line != null`,
    inlineHelpText: 'The goods are open on the order again.',
  },
});

/** The groups on the page of an order line. `more` are the fields that only one side has, `quantities` those besides the common ones. */
export const orderLineGroups = (order: string, party: string, more: string[], quantities: string[] = []) => [
  {
    key: 'line',
    label: 'Line',
    fields: [order, party, 'line_number', 'item', 'item_code', 'description', 'quantity', 'unit', 'base_quantity', 'base_units_per_unit', 'warehouse', 'confirmed', ...more, 'blanket_order_line', 'blanket_order'],
  },
  { key: 'price', label: 'Price', fields: ['price', 'discount', 'delivered_at_price', 'amount', 'tax_rate'] },
  {
    key: 'quantities',
    label: 'In Base Units',
    fields: ['ordered_quantity', 'delivered_quantity', 'returned_quantity', 'to_replace_quantity', 'open_quantity', ...quantities, 'takes_quantity', 'billed_quantity', 'to_bill_quantity', 'to_credit_quantity', ...(party === 'supplier' ? ['not_here_quantity'] : [])],
  },
];
/** The group on the page of a receipt or delivery line. */
export const movedLineGroups = (document: string, more: string[] = []) => [
  {
    key: 'line',
    label: 'Line',
    fields: [
      document, 'line_number', 'scanned_barcode', 'order_line', document === 'purchase_receipt' ? 'purchase_order' : 'sales_order', 'item', 'item_code', 'batch', 'shelf', 'quantity', 'unit', 'base_quantity', 'base_units_per_unit',
      'returned_line', 'replacement_wanted', ...(document === 'purchase_receipt' ? ['hold'] : []), ...more,
    ],
  },
];
