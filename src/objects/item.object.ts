import { ObjectSchema } from '@objectstack/spec/data';

/** Something that is kept in stock. Services come with the first document that needs them, in stage 2. */
export const Item = ObjectSchema.create({
  name: 'erp_item',
  label: 'Item',
  pluralLabel: 'Items',
  description: 'What the company buys, makes, keeps and sells.',
  icon: 'package',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  imageField: 'picture',
  highlightFields: ['code', 'name', 'item_group', 'base_unit', 'active'],
  searchableFields: ['code', 'name', 'barcode'],
  relatedLists: ['erp_stock_balance', 'erp_stock_ledger', 'erp_batch', 'erp_reorder_level'],
  fieldGroups: [
    { key: 'item', label: 'Item', fields: ['code', 'name', 'item_group', 'barcode', 'active', 'picture', 'description'] },
    { key: 'stock', label: 'How It Is Kept', fields: ['base_unit', 'decimals', 'batch_tracked'] },
    { key: 'units', label: 'Other Units', relatedList: 'erp_item_unit' },
  ],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    item_group: { type: 'lookup', label: 'Group', reference: 'erp_item_group', deleteBehavior: 'restrict' },
    base_unit: {
      type: 'text',
      label: 'Base Unit',
      required: true,
      unitConfig: { unitMode: 'code' },
      inlineHelpText: 'Stock is kept in this unit. It cannot change once the item has moved.',
    },
    decimals: {
      type: 'number',
      label: 'Decimals',
      required: true,
      defaultValue: 0,
      scale: 0,
      min: 0,
      max: 5,
      inlineHelpText: 'How many decimals a quantity in the base unit may have: 0 for pieces, 3 for kilograms kept to the gram.',
    },
    batch_tracked: {
      type: 'boolean',
      label: 'Kept in Batches',
      defaultValue: false,
      inlineHelpText: 'Every receipt, issue and count then names the batch.',
    },
    barcode: { type: 'text', label: 'Barcode', unique: 'organization', maxLength: 100 },
    picture: { type: 'image', label: 'Picture' },
    description: { type: 'textarea', label: 'Description', maxLength: 4000 },
    active: {
      type: 'boolean',
      label: 'Active',
      defaultValue: true,
      inlineHelpText: 'An inactive item can still be issued, moved and counted, but no longer received.',
    },
  },
});
