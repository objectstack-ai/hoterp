import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, PRICE, QUANTITY } from './quantity.js';
import { onShelf, shelfPlace } from './shelf-fields.js';

/** A field that only a line for goods that come in has. */
const COMES_IN = P`has(record.side) && record.side == 'in'`;

export const ConversionLine = ObjectSchema.create({
  name: 'erp_conversion_line',
  label: 'Conversion Line',
  pluralLabel: 'Conversion Lines',
  description: 'One item, and one batch of it, that leaves or comes in with a conversion.',
  icon: 'list',
  color: 'purple',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'side', 'item', 'batch', 'quantity', 'unit'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.conversion.conversion_number + ' · ' + string(record.line_number)` },
    conversion: { type: 'master_detail', label: 'Conversion', reference: 'erp_conversion', required: true, deleteBehavior: 'cascade' },
    // The line hook writes it: nobody sets a number, so none is there twice.
    line_number: { type: 'number', label: 'Line', scale: 0, readonly: true },
    side: {
      type: 'select',
      label: 'Side',
      required: true,
      defaultValue: 'out',
      options: [
        { value: 'out', label: 'Out', color: 'blue' },
        { value: 'in', label: 'In', color: 'green' },
      ],
    },
    // As on the line of a stock movement: the hook looks it up, fills in the item and its unit, and empties it. Why it is not called `barcode` stands there.
    scanned_barcode: { type: 'text', label: 'Barcode', maxLength: 100, inlineHelpText: 'Scan or type a barcode. Saving fills in the item and its unit.' },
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
      inlineHelpText: 'Of goods that come in: a batch that is there already. Leave it empty for a new one.',
    },
    shelf: { ...onShelf('conversion.warehouse'), inlineHelpText: 'Where it is taken from, or put when it comes in. Fill In fills in the lines that go out.' },
    shelf_place: shelfPlace,
    quantity: { ...QUANTITY, label: 'Quantity', required: true, unitConfig: { unitMode: 'record', unitField: 'unit' } },
    unit: { type: 'text', label: 'Unit', inlineHelpText: "The item's base unit or one of its other units." },
    base_units_per_unit: { ...QUANTITY, label: 'Base Units per Unit', readonly: true, inlineHelpText: 'What the unit held when the conversion was posted.' },
    // Quantity times base units per unit, rounded half away from zero to the item's decimals, line by line. Written by posting.
    base_quantity: { ...QUANTITY, label: 'In Base Units', readonly: true },
    new_batch: {
      type: 'text',
      label: 'New Batch',
      maxLength: 100,
      visibleWhen: COMES_IN,
      inlineHelpText: 'The number of the batch that these goods become. Empty takes the number of the conversion.',
    },
    expires_on: {
      type: 'date',
      label: 'Expires On',
      visibleWhen: COMES_IN,
      inlineHelpText: 'Only when the new batch expires earlier than what goes into it, such as a drum that was opened.',
    },
    share: { ...PRICE, label: 'Share', visibleWhen: COMES_IN, inlineHelpText: 'How much of the cost this line takes, beside the others that come in: 3 and 1 are three quarters and one quarter.' },
    // The printed sheet has a place to tick on each line. A print takes its columns from fields only.
    to_tick: { type: 'formula', label: 'Done', returnType: 'text', expression: F`'☐'`, hidden: true },
    share_percentage: {
      type: 'formula', label: 'Share in Percent', returnType: 'number', visibleWhen: COMES_IN,
      expression: F`has(record.share) && record.share != null && record.conversion.share_by == 'shares' && record.conversion.shares_together != null && double(record.conversion.shares_together) > 0.0 ? round(double(record.share) / double(record.conversion.shares_together) * 10000.0) / 100.0 : null`,
    },
  },
  validations: [atMostFiveDecimals('quantity', 'Line {{ record.line_number }}: the quantity'), atMostFiveDecimals('share', 'Line {{ record.line_number }}: the share')],
  indexes: [{ fields: ['conversion', 'line_number'] }],
});
