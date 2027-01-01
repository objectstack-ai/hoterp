import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { takenFromBlanket, WITH_SUPPLIER } from './blanket.js';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { forMaterial, namesOneOfThem } from './making.js';
import { billedBy } from './money.js';
import { lastConfirmedOnLine, pricedLineValidations, orderLineGroups, orderLinesToPick, orderQuantities, orderedItem, partyOfLine, priceOfLine, taxRateOfLine } from './order-lines.js';

/** ⛔ Not by the operation: a rule that names a field which the reader may not see is dropped, and then the field shows on every line. Accounts does not see the operation. */
const FOR_OUTSIDE_WORK = P`has(record.outside_work) && record.outside_work == true`;

export const PurchaseOrderLine = ObjectSchema.create({
  name: 'erp_purchase_order_line',
  label: 'Purchase Order Line',
  pluralLabel: 'Purchase Order Lines',
  description: 'One item on a purchase order, with what has come and what is still open.',
  icon: 'list',
  color: 'teal',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  // A picker shows the first two after the name, as far as they fit beside it.
  highlightFields: ['item', 'supplier', 'open_quantity', 'expected_on', 'warehouse', 'sales_order_line'],
  searchableFields: ['search_text'],
  relatedLists: [billedBy('purchase', 'Bills'), { list: 'erp_purchase_order_cost', label: 'Expected Costs' }, '*'],
  fieldGroups: orderLineGroups('purchase_order', 'supplier', ['supplier_code', 'expected_on', 'purchase_request_line', 'asks_request_anew', 'sales_order_line', 'work_order_material', 'work_order_operation', 'scrapped_is_paid', 'work_to_do']),
  fields: {
    // A receipt picks its lines by this. A picker is narrow and keeps only the name whole, so the item is in it.
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.purchase_order.order_number + ' · ' + string(record.line_number) + ' · ' + record.item.code` },
    purchase_order: {
      type: 'master_detail',
      label: 'Order',
      reference: 'erp_purchase_order',
      required: true,
      deleteBehavior: 'cascade',
      // Narrow enough that item, quantity and unit are on a phone together.
      // `autofill: false`: the grid would copy the fields that both records have. The sales price would become the purchase price, and what the
      // company notes about an item for itself would be printed for the supplier.
    },
    supplier: partyOfLine('Supplier'),
    ...orderedItem(),
    // *Their Code* of the supplier item, under a name that the supplier too understands on the paper. The line hook and Confirm write it.
    supplier_code: {
      type: 'text',
      label: "Supplier's Code",
      maxLength: 100,
      readonly: true,
      inlineHelpText: 'What the supplier calls the item: Their Code of the supplier item. Confirm takes the one of that moment.',
    },
    ...priceOfLine('purchase_order', 'Received', 'erp_see_costs'),
    ...taxRateOfLine('erp_see_costs'),
    ...lastConfirmedOnLine('erp_see_costs'),
    expected_on: { type: 'date', label: 'Expected On', inlineHelpText: 'When the supplier says it comes.' },
    // Rule 46: what it orders counts for that line.
    purchase_request_line: {
      type: 'lookup',
      label: 'For Request Line',
      reference: 'erp_purchase_request_line',
      deleteBehavior: 'set_null',
      fieldHistory: false,
      // Only a line with an item on a submitted request has something open. ⛔ No `descriptionField`: see `orderLinesToPick`.
      lookupFilters: [{ field: 'open_quantity', operator: 'gt', value: 0 }],
      inlineHelpText: 'The purchase request this is ordered for.',
    },
    // Rule 46: a line that was confirmed was last confirmed for the request line that it names, unless this is set: it was saved with another one since or with none, its closed order was reopened, or it
    // was deleted. The next Confirm then asks for all of it as for a new line, and sets this back. Empty on lines from before an update.
    asks_request_anew: { type: 'boolean', label: 'Asks for the Request Anew', readonly: true, hidden: true, defaultValue: false },
    // Rule 45: what is received for it is reserved for that line at once.
    sales_order_line: {
      type: 'lookup',
      label: 'For Sales Order Line',
      reference: 'erp_sales_order_line',
      deleteBehavior: 'set_null',
      lookupFilters: [...orderLinesToPick, { field: 'item', operator: 'eq', value: { $record: 'item' } }],
      inlineHelpText: 'The order this is bought for. What comes in is reserved for it.',
    },
    // Rule 128: the same for a material of a work order.
    work_order_material: forMaterial('The material this is bought for. What comes in is reserved for it.'),
    // Stage 5B, rule 272 of docs/stages/05/design.md: the outside operation of a work order that this line buys.
    work_order_operation: {
      type: 'lookup',
      label: 'For Operation',
      reference: 'erp_work_order_operation',
      deleteBehavior: 'set_null', // only of a cancelled order: rule 279
      descriptionField: 'work_order',
      lookupFilters: [{ field: 'service', operator: 'ne', value: null }],
      inlineHelpText: 'The operation of a work order that the supplier does.',
    },
    // Whether the line names an operation, for everybody who reads the line. Written with the operation: `outsideOnOrderLine` in src/logic/outside/ordering.ts. It stays when the operation of a cancelled order is
    // deleted. Empty or no on lines of goods. ⛔ No default: a line from before an update is empty until the job of src/logic/orders/fill-in-orders.ts has marked it.
    outside_work: { type: 'boolean', label: 'Outside Work', readonly: true, hidden: true, fieldHistory: false },
    scrapped_is_paid: {
      type: 'boolean',
      label: 'Scrapped Pieces Are Paid',
      defaultValue: false,
      visibleWhen: FOR_OUTSIDE_WORK,
      inlineHelpText: 'Agreed with the supplier: pieces that come back scrapped count as received.',
    },
    work_to_do: {
      type: 'textarea',
      label: 'Work to Do',
      readonly: true,
      maxLength: 12000, // the instructions of an operation have 10000
      visibleWhen: FOR_OUTSIDE_WORK,
      inlineHelpText: 'The work order, the operation, the product and the instructions. Confirm takes them as they are then. Printed for the supplier.',
    },
    ...takenFromBlanket(WITH_SUPPLIER),
    ...orderQuantities('Received'),
  },
  validations: [...pricedLineValidations, namesOneOfThem('Line {{ record.line_number }}: it is bought')],
  indexes: [
    { fields: ['purchase_order', 'line_number'] },
    { fields: ['item', 'warehouse'] }, // what is on order of an item
    { fields: ['sales_order_line'] },
    { fields: ['work_order_material'] },
    { fields: ['purchase_request_line'] },
    { fields: ['open_quantity', 'expected_on'] }, // To Receive
    { fields: ['to_bill_quantity'] },
    { fields: ['to_credit_quantity'] },
    { fields: ['work_order_operation'] }, // what is on order for an outside operation
    { fields: ['not_here_quantity'] },
    { fields: ['blanket_order_line'] }, // what is taken of a blanket order
    { fields: ['blanket_order'] },
  ],
});
