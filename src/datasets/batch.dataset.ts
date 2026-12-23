import { defineDataset } from '@objectstack/spec/ui';

export const BatchDataset = defineDataset({
  name: 'erp_batch',
  label: 'Batches',
  object: 'erp_batch',
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item of the batch.', synonyms: ['product', 'article'] },
    { name: 'expires_on', field: 'expires_on', type: 'date', label: 'Expires On', description: 'The last day the batch can be used.', synonyms: ['expiry'] },
  ],
  measures: [
    { name: 'batches', aggregate: 'count', label: 'Batches', description: 'Batches of any item.', synonyms: ['lots'] },
  ],
});
