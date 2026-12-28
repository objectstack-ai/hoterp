import { defineDataset } from '@objectstack/spec/ui';

/** What needs a look about costs, for the overview of Accounts: docs/stages/03/design.md, *Screens*. They only count, by a field that each record has: the list that a number opens shows it beside the name. */
const item = { name: 'item', field: 'item', type: 'lookup' as const, label: 'Item' };

export const ItemCostDataset = defineDataset({
  name: 'erp_item_cost',
  label: 'Item Costs',
  object: 'erp_item_cost',
  dimensions: [{ ...item, description: 'What it is the cost of.' }],
  measures: [{ name: 'item_costs', aggregate: 'count', field: 'item', label: 'Items', description: 'Items that have moved.' }],
});
export const CostEntryLineDataset = defineDataset({
  name: 'erp_cost_entry_line',
  label: 'Lines of Cost Entries',
  object: 'erp_cost_entry_line',
  dimensions: [{ ...item, description: 'The goods that the cost was added to.' }],
  measures: [{ name: 'cost_lines', aggregate: 'count', field: 'cost_entry', label: 'Lines', description: 'Lines of cost entries, in every state.' }],
});
export const PurchaseBillLineDataset = defineDataset({
  name: 'erp_purchase_bill_line',
  label: "Lines of Suppliers' Bills",
  object: 'erp_purchase_bill_line',
  dimensions: [{ ...item, description: 'What was billed. Empty for a cost without an item, such as freight.' }],
  measures: [{ name: 'purchase_bill_lines', aggregate: 'count', field: 'purchase_bill', label: 'Lines', description: 'Lines of bills and credits, in every state.' }],
});
