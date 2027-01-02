import { defineDataset } from '@objectstack/spec/ui';

const openSince = (object: 'erp_stock_open' | 'erp_accounts_open', label: string) => defineDataset({
  name: object,
  label,
  object,
  dimensions: [
    { name: 'closed_through', field: 'closed_through', type: 'date', label: 'Closed Through', description: 'Empty when it was never closed.' },
    { name: 'remind_from', field: 'remind_from', type: 'date', label: 'Reminds From', description: 'From which day on the page reminds of closing.' },
  ],
  measures: [{ name: 'open_since', aggregate: 'min', field: 'open_since', label: 'Open Since', description: 'The day after the one it is closed through.', synonyms: ['not closed since'] }],
});
export const StockOpenDataset = openSince('erp_stock_open', 'Stock Open Since');
export const AccountsOpenDataset = openSince('erp_accounts_open', 'Accounts Open Since');
