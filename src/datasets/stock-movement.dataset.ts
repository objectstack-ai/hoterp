import { defineDataset } from '@objectstack/spec/ui';

export const StockMovementDataset = defineDataset({
  name: 'erp_stock_movement',
  label: 'Stock Movements',
  object: 'erp_stock_movement',
  dimensions: [
    { name: 'movement_type', field: 'movement_type', type: 'string', label: 'Type', description: 'Receipt, issue or transfer.', synonyms: ['kind'] },
    { name: 'status', field: 'status', type: 'string', label: 'Status', description: 'Draft, posted, reversed, or reversal: the movement that takes a reversed one back. Only posted movements count as goods that moved.', synonyms: ['state'] },
  ],
  measures: [
    { name: 'movements', aggregate: 'count', label: 'Movements', description: 'Receipts, issues and transfers.', synonyms: ['stock movements'] },
  ],
});
