import { defineDataset } from '@objectstack/spec/ui';

export const ReorderLevelDataset = defineDataset({
  name: 'erp_reorder_level',
  label: 'Reorder Levels',
  object: 'erp_reorder_level',
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that is watched.', synonyms: ['product', 'article'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is kept.', synonyms: ['location', 'store'] },
  ],
  measures: [
    { name: 'levels', aggregate: 'count', label: 'Levels', description: 'Items watched in a warehouse.', synonyms: ['reorder levels'] },
  ],
});
