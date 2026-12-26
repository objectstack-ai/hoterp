import { defineDataset } from '@objectstack/spec/ui';

/** Goods that were sold or bought without an order, for the overview of Accounts. ⛔ Without costs: a dataset is refused whole to whoever may not see one of its fields. */
export const GoodsWithoutOrderDataset = defineDataset({
  name: 'erp_goods_without_order',
  label: 'Goods Without an Order',
  object: 'erp_stock_movement_line',
  dimensions: [
    { name: 'customer', field: 'customer', type: 'lookup', label: 'Customer', description: 'Who got them. Empty when the movement names nobody.' },
    { name: 'supplier', field: 'supplier', type: 'lookup', label: 'Supplier', description: 'Who sent them. Empty when the movement names nobody.' },
    { name: 'item', field: 'item', type: 'lookup', label: 'Item', description: 'What moved.' },
  ],
  measures: [
    // Counted by a field that each of them has: the list that a number opens shows the counted field beside the name.
    { name: 'lines_without_order', aggregate: 'count', field: 'item', label: 'Lines', description: 'Lines of stock movements.' },
  ],
});
