import { defineDataset } from '@objectstack/spec/ui';

/** Rule 73 of docs/stages/03/design.md: the amounts dated through a day add up to what the stock was worth on that day. */
export const ValueLedgerDataset = defineDataset({
  name: 'erp_value_ledger',
  label: 'Value Ledger',
  object: 'erp_value_ledger',
  include: ['item'],
  dimensions: [
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that the value is of.', synonyms: ['product', 'article'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the item.', synonyms: ['article number'] },
    { name: 'value_date', field: 'value_date', type: 'date', label: 'Date', description: 'The day from which the amount counts.', synonyms: ['day'] },
    { name: 'kind', field: 'kind', type: 'string', label: 'Kind', description: 'Price, added cost or average.', synonyms: ['type'] },
  ],
  measures: [
    { name: 'value', aggregate: 'sum', field: 'amount', format: '0,0.00', label: 'Value', description: 'What came in less what went out, at cost. Up to a day, it is what the stock was worth at the end of that day.', synonyms: ['stock value', 'inventory value'] },
  ],
});
