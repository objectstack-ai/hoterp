import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { MADE_ON_ITS_DOCUMENT } from './lines.js';
import { billedBy } from './money.js';
import { notHere, toBill } from './order-lines.js';
import { holdOfLine } from './quality-fields.js';
import { atMostFiveDecimals, PRICE, QUANTITY } from './quantity.js';
import { onShelf, shelfPlace } from './shelf-fields.js';

export const StockMovementLine = ObjectSchema.create({
  name: 'erp_stock_movement_line',
  label: 'Movement Line',
  pluralLabel: 'Movement Lines',
  description: 'One item, and one batch of it, on a stock movement.',
  icon: 'list',
  color: 'amber',
  sharingModel: 'controlled_by_parent',
  ...MADE_ON_ITS_DOCUMENT,
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'batch', 'quantity', 'unit', 'base_quantity'],
  relatedLists: [billedBy('sales', 'Bills to Customers'), billedBy('purchase', "Suppliers' Bills"), '*'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.stock_movement.movement_number + ' · ' + string(record.line_number)` },
    stock_movement: {
      type: 'master_detail',
      label: 'Movement',
      reference: 'erp_stock_movement',
      required: true,
      deleteBehavior: 'cascade',
    },
    // The line hook writes it: nobody sets a number, so none is there twice.
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    // The line hook looks the barcode up, fills in the item and its unit, and empties this field.
    // Its name is not the item's `barcode`: a grid of lines copies what a chosen record has under the name of a column into that
    // column, and the barcode of a chosen item would then overrule the unit that is typed (test/movements/line-fields.test.ts).
    scanned_barcode: {
      type: 'text',
      label: 'Barcode',
      maxLength: 100,
      inlineHelpText: 'Scan or type a barcode. Saving fills in the item and its unit.',
    },
    item: {
      type: 'lookup',
      label: 'Item',
      reference: 'erp_item',
      requiredWhen: P`isBlank(record.scanned_barcode)`,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupAutofill: [{ target: 'unit', source: 'base_unit', overwrite: true }],
    },
    // An item is shown by its name with the code beside it.
    item_code: { type: 'formula', label: 'Item Code', returnType: 'text', expression: F`record.item.code` },
    batch: {
      type: 'lookup',
      label: 'Batch',
      reference: 'erp_batch',
      deleteBehavior: 'restrict',
      descriptionField: 'expires_on',
      dependsOn: ['item'],
    },
    shelf: { ...onShelf('stock_movement.goods_at'), inlineHelpText: 'Where it is taken from, on a receipt where it is put. Leave empty what is not on a shelf.' },
    to_shelf: { ...onShelf('stock_movement.to_warehouse', { active: true, label: 'To Shelf' }), inlineHelpText: 'Only on a transfer: where it is put.' },
    shelf_place: shelfPlace,
    quantity: {
      ...QUANTITY,
      label: 'Quantity',
      required: true,
      unitConfig: { unitMode: 'record', unitField: 'unit' },
    },
    unit: { type: 'text', label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
    base_units_per_unit: {
      ...QUANTITY,
      label: 'Base Units per Unit',
      readonly: true,
      inlineHelpText: 'What the unit held when the movement was posted.',
    },
    // Quantity times base units per unit, rounded half away from zero to the item's decimals, line by line. Written by posting.
    base_quantity: { ...QUANTITY, label: 'In Base Units', readonly: true },
    // The date of the movement, written by posting and only when the movement names a machine: the reports of parts read it, because the platform narrows a report to
    // a period only by a date of its own rows. ⛔ Empty on every other line, so nothing else can count by it.
    machine_date: { type: 'date', label: 'Date for a Machine', readonly: true, hidden: true },
    unit_cost: {
      ...PRICE,
      label: 'Unit Cost',
      requiredPermissions: ['erp_see_costs'],
      inlineHelpText: "What one unit of this line cost, in the company's own currency. For receipts only.",
    },
    // Goods sold or bought without an order (docs/stages/03/design.md). Posting a bill writes them, and Post and Reverse of the movement what is to bill.
    billed_quantity: { ...toBill.to_bill_quantity, label: 'Billed', defaultValue: 0, unitConfig: undefined, inlineHelpText: 'The part that is on posted bills, less what was credited.' },
    to_bill_quantity: { ...toBill.to_bill_quantity, unitConfig: undefined, inlineHelpText: 'Goods that were sold or bought without an order and are not billed yet.' },
    not_here_quantity: { ...notHere, unitConfig: undefined, inlineHelpText: 'What the supplier billed of a movement that has been reversed since.' },
    // Whose the goods are that are to bill, so that a list can say so. Written with what is to bill.
    customer: { type: 'lookup', label: 'Customer', reference: 'erp_customer', readonly: true, deleteBehavior: 'restrict', relatedList: false },
    supplier: { type: 'lookup', label: 'Supplier', reference: 'erp_supplier', readonly: true, deleteBehavior: 'restrict', relatedList: false },
    hold: holdOfLine,
  },
  validations: [atMostFiveDecimals('quantity', 'Line {{ record.line_number }}: the quantity'), atMostFiveDecimals('unit_cost', 'Line {{ record.line_number }}: the unit cost')],
  indexes: [{ fields: ['stock_movement', 'line_number'] }, { fields: ['to_bill_quantity'] }, { fields: ['not_here_quantity'] }, { fields: ['hold'] }],
});
