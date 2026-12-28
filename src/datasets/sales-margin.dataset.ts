import { defineDataset } from '@objectstack/spec/ui';

/** Rule 82 of docs/stages/03/design.md. A line without a margin yet is in no amount here, so that margin is always amount less cost, and it is counted by itself. */
const earned = { margin: { $ne: null } };
export const SalesMarginDataset = defineDataset({
  name: 'erp_sales_margin',
  label: 'Margins',
  object: 'erp_sales_margin',
  include: ['item'],
  dimensions: [
    { name: 'customer', field: 'customer', type: 'lookup', label: 'Customer', description: 'Who was billed.', synonyms: ['buyer'] },
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'The item that was billed. Empty for a charge without an item, such as freight.', synonyms: ['product', 'article'] },
    { name: 'item_code', field: 'item.code', type: 'string', label: 'Item Code', description: 'The code of the item that was billed.', synonyms: ['article number'] },
    { name: 'item_group', field: 'item_group', type: 'lookup', label: 'Group', description: 'The group that the item was in.', synonyms: ['category'] },
    { name: 'month', field: 'margin_date', type: 'date', dateGranularity: 'month', label: 'Month', description: 'The month of the date of the bill, credit or reversal.', synonyms: ['period'] },
    { name: 'margin_date', field: 'margin_date', type: 'date', label: 'Date', description: 'The date of the bill, credit or reversal.', synonyms: ['day'] },
  ],
  measures: [
    { name: 'amount', aggregate: 'sum', field: 'amount', filter: earned, format: '0,0.00', label: 'Amount', description: "What was billed less what was credited, without tax, in the company's own currency.", synonyms: ['sales', 'revenue'] },
    { name: 'cost', aggregate: 'sum', field: 'cost', filter: earned, format: '0,0.00', label: 'Cost', description: 'What the goods cost.', synonyms: ['cost of goods'] },
    { name: 'margin', aggregate: 'sum', field: 'margin', filter: earned, format: '0,0.00', label: 'Margin', description: 'The amount less the cost.', synonyms: ['profit', 'earned'] },
    { name: 'left_out', aggregate: 'count', filter: { margin: null }, label: 'Lines Left Out', description: 'Lines whose cost is missing. They are not in the amounts.', synonyms: ['cost missing'] },
  ],
});
