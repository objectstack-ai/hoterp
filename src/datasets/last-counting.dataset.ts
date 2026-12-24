import { defineDataset } from '@objectstack/spec/ui';

/**
 * When and on which count goods were last counted: rule 22a. Not part of the dataset On Hand: a dataset that reads a count's number is refused
 * whole to who may not see counts.
 */
export const LastCountingDataset = defineDataset({
  name: 'erp_last_counting',
  label: 'Last Counting',
  object: 'erp_stock_balance',
  include: ['last_stocktake'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that was counted.', synonyms: ['product', 'article'] },
    { name: 'batch', field: 'batch', type: 'lookup', label: 'Batch', description: 'The batch, for an item that is kept in batches.', synonyms: ['lot'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it was counted.', synonyms: ['location', 'store'] },
    { name: 'last_count', field: 'last_stocktake.count_number', type: 'string', label: 'Last Count', description: 'The number of the last posted count it was on.', synonyms: ['stocktake'] },
  ],
  measures: [
    { name: 'last_counted', aggregate: 'max', field: 'last_counted_at', label: 'Last Counted', description: 'When it was last counted, on a count that is posted.', synonyms: ['counted on'] },
  ],
});
