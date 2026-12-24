import { defineDataset } from '@objectstack/spec/ui';

export const ReservedBeyondNoticeDataset = defineDataset({
  name: 'erp_reserved_beyond_notice',
  label: 'Reserved Beyond Stock',
  object: 'erp_reserved_beyond_notice',
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item of which more is reserved than can be used.', synonyms: ['product', 'article'] },
    { name: 'warehouse', field: 'warehouse', type: 'lookup', label: 'Warehouse', description: 'Where it is reserved.', synonyms: ['location', 'store'] },
  ],
  measures: [
    { name: 'found_at', aggregate: 'max', field: 'created_at', label: 'Found At', description: 'When the hourly check first found it.', synonyms: ['since'] },
  ],
});
