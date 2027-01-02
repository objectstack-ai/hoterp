import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { onShelf } from './shelf-fields.js';

/** What was found in a warehouse. Posting adds the difference to what is on hand then; it never overwrites it. */
export const StockCount = ObjectSchema.create({
  name: 'erp_stock_count',
  label: 'Stock Count',
  pluralLabel: 'Stock Counts',
  description: 'What was counted in a warehouse, and by how much it differs from the system.',
  icon: 'clipboard-check',
  color: 'green',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'count_number',
  stageField: false,
  pinOverview: false, // see src/pages/lines.ts
  closedStates: { status: ['posted'] },
  highlightFields: ['count_number', 'warehouse', 'item_group', 'counted_at', 'status'],
  searchableFields: ['count_number', 'note'],
  fieldGroups: [
    { key: 'count', label: 'Count', fields: ['count_number', 'status', 'warehouse', 'shelf', 'item_group', 'counted_at', 'note', 'on_shelves'] },
    {
      key: 'lines',
      label: 'Lines',
      relatedList: 'erp_stock_count_line',
      // Narrow enough that the item and the quantity are on a phone together.
      formColumns: [
        { name: 'scanned_barcode', width: 120 },
        { name: 'item', width: 140 },
        { name: 'counted_quantity', width: 90 },
        { name: 'batch', width: 140 },
        { name: 'shelf', width: 140 },
      ],
    },
  ],
  relatedLists: [
    {
      list: 'erp_stock_count_line',
      label: 'Lines',
      columns: ['item', 'batch', 'shelf', 'counted_quantity', 'difference', 'system_quantity', 'counted_on', 'line_number'],
    },
    '*',
  ],
  fields: {
    count_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'SC-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'draft',
      options: [
        { value: 'draft', label: 'Draft', color: 'gray' },
        { value: 'posted', label: 'Posted', color: 'green' },
      ],
    },
    warehouse: {
      type: 'lookup',
      label: 'Warehouse',
      reference: 'erp_warehouse',
      required: true,
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
    },
    // Rule 388 of docs/stages/07/design.md
    shelf: { ...onShelf('warehouse'), dependsOn: ['warehouse'], inlineHelpText: 'Only for a count of a part of the warehouse: this shelf with everything in it.' },
    item_group: {
      type: 'lookup',
      label: 'Item Group',
      reference: 'erp_item_group',
      deleteBehavior: 'restrict',
      inlineHelpText: 'Load only the items of this group and of the groups below it.',
    },
    counted_at: {
      type: 'datetime',
      label: 'Counted At',
      inlineHelpText: 'Only for a count that was written on paper and is entered later: the moment of the counting.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    // The highest number a line has had. The line hook and Load Stock give a new line the next one.
    last_line_number: { type: 'number', label: 'Last Line', scale: 0, defaultValue: 0, readonly: true, hidden: true },
    // Whether the counting sheet has the column *shelf*.
    on_shelves: { type: 'formula', label: 'Warehouse Has Shelves', returnType: 'boolean', hidden: true, expression: F`record.warehouse.?has_shelves.orValue(false)` },
    // For Post. A body is not told what day it is where the company is, but a formula knows.
    today: { type: 'formula', label: 'Today', returnType: 'date', expression: F`today()`, hidden: true },
  },
  indexes: [{ fields: ['warehouse', 'status'] }],
});
