import { ObjectSchema } from '@objectstack/spec/data';

export const itemStock = ObjectSchema.create({
  name: 'fix_item_stock',
  label: 'Item Stock',
  pluralLabel: 'Item Stock',
  sharingModel: 'public_read',
  fields: {
    name: { type: 'text', label: 'Item', required: true },
    on_hand: { type: 'number', label: 'On Hand', precision: 18, scale: 4, required: true },
  },
});

export const stockLedger = ObjectSchema.create({
  name: 'fix_stock_ledger',
  label: 'Stock Ledger Entry',
  pluralLabel: 'Stock Ledger',
  sharingModel: 'public_read',
  fields: {
    name: { type: 'text', label: 'Description', required: true },
    item_stock: { type: 'lookup', label: 'Item', reference: 'fix_item_stock', required: true, deleteBehavior: 'restrict' },
    quantity: { type: 'number', label: 'Quantity', precision: 18, scale: 4, required: true },
  },
});
