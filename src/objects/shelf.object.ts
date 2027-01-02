import { ObjectSchema } from '@objectstack/spec/data';

/** A place inside one warehouse, whatever the firm calls it: a room, a row, a shelf, a bin. Rules 381 and 382 of docs/stages/07/design.md. */
export const Shelf = ObjectSchema.create({
  name: 'erp_shelf',
  label: 'Shelf',
  pluralLabel: 'Shelves',
  description: 'A place inside one warehouse: a room, a row or a shelf. Only one without others in it holds stock.',
  icon: 'layers',
  color: 'amber',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'code',
  highlightFields: ['path', 'warehouse', 'name', 'walk_number', 'active'],
  searchableFields: ['code', 'name', 'path', 'full_code'],
  relatedLists: [
    { list: 'erp_stock_balance', label: 'What Lies Here', columns: ['item', 'item_code', 'batch', 'on_hand', 'waiting', 'held', 'last_counted_at', 'count_again_since'] },
    { list: 'erp_usual_shelf', label: 'Usually Here', columns: ['item'] },
  ],
  fieldGroups: [
    { key: 'shelf', label: 'Shelf', fields: ['warehouse', 'code', 'name', 'stands_in', 'walk_number', 'active'] },
    { key: 'place', label: 'Where It Is', fields: ['path', 'full_code', 'used'] },
  ],
  fields: {
    warehouse: {
      type: 'lookup', label: 'Warehouse', reference: 'erp_warehouse', required: true, deleteBehavior: 'restrict', descriptionField: 'code', inlineHelpText: 'A shelf stays in its warehouse for good.',
    },
    code: { type: 'text', label: 'Code', required: true, maxLength: 20, inlineHelpText: 'As it stands on the label, without spaces. Codes sort as text: write 01, 02 or give walk numbers.' },
    name: { type: 'text', label: 'Name', maxLength: 100 },
    stands_in: {
      type: 'tree', label: 'Stands In', reference: 'erp_shelf', deleteBehavior: 'restrict', dependsOn: ['warehouse'],
      inlineHelpText: 'The room or row that this one is in, up to five levels. One that has ever held goods gets no others in it.',
    },
    walk_number: { type: 'number', label: 'Walk Number', scale: 0, min: 0, max: 999_998, inlineHelpText: 'In which order somebody walks past those that stand in the same one. Those without a number come last, by code.' },
    active: { type: 'boolean', label: 'Active', defaultValue: true, inlineHelpText: 'Nothing can be put on an inactive shelf. One that holds stock stays active.' },
    path: { type: 'text', label: 'Path', readonly: true, maxLength: 120 },
    // By which an import names a shelf: the code alone may be in two warehouses.
    full_code: { type: 'text', label: 'Warehouse and Code', readonly: true, unique: 'organization', maxLength: 80, inlineHelpText: 'An import names the shelf by it.' },
    used: { type: 'boolean', label: 'Used', readonly: true, defaultValue: false, inlineHelpText: 'Goods have been on it. It is then never deleted, and gets no others in it.' },
    // Where it comes in the walking order, for sorting: src/logic/shelves/shelf-as-saved.ts.
    place: { type: 'text', label: 'Place', readonly: true, hidden: true, maxLength: 600 },
    // The code as a picture, for the label. The platform has no block for a barcode on a printed page.
    barcode: { type: 'textarea', label: 'Barcode', readonly: true, hidden: true, maxLength: 20_000 },
  },
  indexes: [{ fields: ['warehouse', 'code'], unique: 'organization' }, { fields: ['warehouse', 'place'] }, { fields: ['stands_in'] }],
});
