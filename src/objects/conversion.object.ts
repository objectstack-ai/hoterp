import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { QUANTITY } from './quantity.js';

/** Post writes these, by rule 362 of docs/stages/07/design.md, and a reversal has none of them. */
const compared = { ...QUANTITY, readonly: true, unitConfig: { unitMode: 'record' as const, unitField: 'compared_in' }, visibleWhen: P`has(record.compared_in) && record.compared_in != null` };
/** The codes of up to 499 items, none of them cut. Only Post writes them. */
const codes = { type: 'textarea' as const, readonly: true };
/** A column of the lists. The page of one conversion says the same in its tables. */
const IN_LISTS_ONLY = P`false`;

/**
 * Items that become others: rules 361 to 372 of docs/stages/07/design.md. Both sides are posted together or not at all, and what comes in is worth what went out. The status is written by the actions only, as that of a
 * stock movement.
 */
export const Conversion = ObjectSchema.create({
  name: 'erp_conversion',
  label: 'Conversion',
  pluralLabel: 'Conversions',
  description: 'Items that leave a warehouse, and those that they become.',
  icon: 'replace',
  color: 'purple',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'conversion_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: { status: ['posted', 'reversed', 'reversal'] },
  highlightFields: ['conversion_number', 'status', 'items_out', 'items_in', 'conversion_date', 'warehouse'],
  searchableFields: ['conversion_number', 'items_out', 'items_in', 'note'],
  enable: { files: true, clone: false }, // our own Copy brings the lines along
  fieldGroups: [
    { key: 'conversion', label: 'Conversion', fields: ['conversion_number', 'status', 'conversion_date', 'warehouse', 'share_by', 'compare_in', 'reverses'] },
    { key: 'loss', label: 'Loss', fields: ['out_quantity', 'in_quantity', 'loss_quantity', 'loss_percentage', 'compared_in', 'comparison', 'left_out'], visibleWhen: P`record.status in ['posted', 'reversed']` },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_conversion_line',
      formColumns: [
        { name: 'side', width: 80 },
        { name: 'scanned_barcode', width: 120 },
        { name: 'item', width: 140 },
        { name: 'quantity', width: 90 },
        { name: 'unit', width: 110 },
        { name: 'batch', width: 140, autofill: false },
        { name: 'shelf', width: 140 },
        { name: 'new_batch', width: 120 },
        { name: 'expires_on', width: 130 },
        { name: 'share', width: 90 },
      ],
    },
    { key: 'more', label: 'More', fields: ['note', 'items_out', 'items_in', 'listed_loss', 'on_shelves'] },
  ],
  relatedLists: [
    { list: 'erp_conversion_line', label: 'Lines', columns: ['line_number', 'side', 'item', 'batch', 'shelf', 'quantity', 'base_quantity', 'share', 'share_percentage'] },
    { list: 'erp_conversion', label: 'Reversed By' },
    '*',
  ],
  fields: {
    conversion_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'CV-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'posted', label: 'Posted', color: 'green' },
        { value: 'reversed', label: 'Reversed', color: 'orange' },
        { value: 'reversal', label: 'Reversal', color: 'yellow' },
      ],
    },
    conversion_date: {
      type: 'date',
      label: 'Date',
      required: true,
      defaultValue: cel`today()`,
      inlineHelpText: 'The day the goods were converted. It may be earlier than today, not later.',
    },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'The goods leave it, and what they become comes into it.',
    },
    // For the button Fill In and the printed sheet (rule 385 of docs/stages/07/design.md).
    on_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.warehouse.?has_shelves.orValue(false)` },
    share_by: {
      type: 'select',
      label: 'Share Cost By',
      options: [
        { value: 'quantity', label: 'Quantity' },
        { value: 'shares', label: 'Typed Shares' },
      ],
      inlineHelpText: 'Needed when more than one item comes in. By quantity only when all of them have the same base unit. With typed shares each line that comes in says its share, such as 3 and 1, and 0 for offcuts.',
    },
    compare_in: {
      type: 'text',
      label: 'Compare In',
      unitConfig: { unitMode: 'code' },
      inlineHelpText: 'The unit in which what went out and what came in are compared, such as kilogram. Empty takes the base unit, when all items have the same.',
    },
    out_quantity: { ...compared, label: 'Went Out' },
    in_quantity: { ...compared, label: 'Came In' },
    loss_quantity: { ...compared, label: 'Loss', inlineHelpText: 'What went out less what came in. Below zero when more came in. It refuses nothing.' },
    // Never above 100, because nothing comes in below zero. The platform needs that `max` to read 4 as 4 percent.
    loss_percentage: { type: 'percent', label: 'Loss in Percent', precision: 15, scale: 2, max: 100, readonly: true, percentDisplay: 'plain', visibleWhen: P`has(record.loss_percentage) && record.loss_percentage != null` },
    // Kept apart from what somebody chose, because without a choice it is the base unit of all items, and a copy has the choice only.
    compared_in: { type: 'text', label: 'Compared In', readonly: true, visibleWhen: compared.visibleWhen },
    comparison: {
      type: 'select',
      label: 'Comparison',
      readonly: true,
      options: [{ value: 'not_compared', label: 'Not Compared', color: 'orange' }],
      visibleWhen: P`has(record.comparison) && record.comparison != null && (!has(record.loss_quantity) || record.loss_quantity == null)`,
      inlineHelpText: 'No item has the unit, or some do not have it and are left out.',
    },
    left_out: { ...codes, label: 'Left Out', visibleWhen: P`has(record.left_out) && record.left_out != null`, inlineHelpText: 'Items that do not have the unit in which the others are compared.' },
    // The loss for the lists: only where nothing is left out. Beside it stands *Not Compared*.
    listed_loss: { ...compared, label: 'Loss of All Items', visibleWhen: IN_LISTS_ONLY },
    // What the typed shares add up to, for the percentage on each line.
    shares_together: { type: 'summary', label: 'Shares in All', hidden: true, summaryOperations: { object: 'erp_conversion_line', field: 'share', function: 'sum', filter: { side: 'in' } } },
    items_out: { ...codes, label: 'Items That Went Out', visibleWhen: IN_LISTS_ONLY },
    items_in: { ...codes, label: 'Items That Came In', visibleWhen: IN_LISTS_ONLY },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    // Written by Post as its last write, and by Reverse on the reversal: what is valued has its order from it.
    posted_at: { type: 'datetime', label: 'Posted At', readonly: true, hidden: true },
    // The highest number a line has had. The line hook gives a new line the next one.
    last_line_number: { type: 'number', label: 'Last Line', scale: 0, defaultValue: 0, readonly: true, hidden: true },
    // For the bodies that post. A body is not told what day it is where the company is, but a formula knows.
    today: { type: 'formula', label: 'Today', returnType: 'date', expression: F`today()`, hidden: true },
    reverses: {
      type: 'lookup',
      label: 'Reverses',
      reference: 'erp_conversion',
      readonly: true,
      deleteBehavior: 'restrict',
      visibleWhen: P`has(record.reverses) && record.reverses != null`,
    },
  },
  indexes: [{ fields: ['status', 'conversion_date'] }, { fields: ['reverses'] }],
});
