import { defineDataset } from '@objectstack/spec/ui';

export const DifferenceDataset = defineDataset({
  name: 'erp_difference',
  label: 'Differences',
  object: 'erp_difference',
  dimensions: [
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Open, gone or rebuilt.', synonyms: ['state'] },
    { name: 'whose', field: 'whose', type: 'string', label: 'Of', description: 'Stock or money.' },
    { name: 'kind', field: 'kind', type: 'string', label: 'Number', description: 'Which number is not what its source gives.' },
  ],
  measures: [{ name: 'differences', aggregate: 'count', label: 'Differences', description: 'Numbers that are kept and are not what the ledger or the documents give.' }],
});
