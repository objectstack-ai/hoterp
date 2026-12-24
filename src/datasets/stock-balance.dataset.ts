import { defineDataset } from '@objectstack/spec/ui';

export const StockBalanceDataset = defineDataset({
  name: 'erp_stock_balance',
  label: 'On Hand',
  object: 'erp_stock_balance',
  include: ['batch'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item on hand.', synonyms: ['product', 'article'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is.', synonyms: ['location', 'store'] },
    { name: 'batch', field: 'batch', type: 'lookup', label: 'Batch', description: 'The batch, for an item that is kept in batches.', synonyms: ['lot'] },
    // Not named `expires_on`: the balance has a formula of that name, a filter names a field of the object first, and one on a formula
    // fails or finds nothing (objectstack#44367).
    { name: 'batch_expires_on', field: 'batch.expires_on', type: 'date', label: 'Expires On', description: 'The last day the batch can be used.', synonyms: ['expiry'] },
    // Quantities are added per unit only, so whatever shows a quantity shows this too.
    { name: 'unit', field: 'unit', type: 'string', label: 'Unit', description: "The item's base unit.", synonyms: ['unit of measure'] },
  ],
  measures: [
    { name: 'batches', aggregate: 'count_distinct', field: 'batch', label: 'Batches', description: 'Batches in stock. A batch in two warehouses counts once.', synonyms: ['lots'] },
    {
      name: 'on_hand',
      aggregate: 'sum',
      field: 'on_hand',
      // Without it a sum is cut to two decimals, on the screen and in the CSV. A quantity has up to five.
      format: '0,0.[00000]',
      label: 'On Hand',
      description: "What is in stock now, in each item's base unit.",
      synonyms: ['stock', 'quantity'],
    },
  ],
});
