import { ObjectSchema } from '@objectstack/spec/data';

export const Warehouse = ObjectSchema.create({
  name: 'erp_warehouse',
  label: 'Warehouse',
  pluralLabel: 'Warehouses',
  description: 'A place where stock is kept and counted by itself.',
  icon: 'warehouse',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'keeper', 'active'],
  searchableFields: ['code', 'name'],
  relatedLists: [
    { list: 'erp_stock_balance', columns: ['item', 'item_code', 'batch', 'on_hand', 'waiting', 'held', 'expires_on'] },
    { list: 'erp_stock_ledger', columns: ['source_document_number', 'ledger_date', 'quantity', 'item', 'item_code', 'batch', 'reason'] },
    'erp_reorder_level',
    'erp_reserved_beyond_notice',
  ],
  fieldGroups: [{ key: 'warehouse', label: 'Warehouse', fields: ['code', 'name', 'keeper', 'active', 'address'] }],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    keeper: {
      type: 'user',
      label: 'Keeper',
      required: true,
      deleteBehavior: 'restrict',
      inlineHelpText: 'Is told when an item in this warehouse runs low.',
    },
    address: { type: 'address', label: 'Address' },
    active: {
      type: 'boolean',
      label: 'Active',
      defaultValue: true,
      inlineHelpText: 'An inactive warehouse takes part in nothing. One that holds stock stays active.',
    },
  },
});
