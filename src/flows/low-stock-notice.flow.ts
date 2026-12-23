import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/**
 * Rule 25: the keeper of the warehouse gets one notice when a level becomes low, and no other until a check has found it at or
 * above its minimum again.
 *
 * Not built yet: it starts at the right moment and ends without a notice.
 */
export const LowStockNotice = defineFlow({
  name: 'erp_low_stock_notice',
  label: 'Low Stock Notice',
  description: 'Tells the keeper of a warehouse that an item runs low.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'A level becomes low',
      config: {
        objectName: 'erp_reorder_level',
        triggerType: 'record-after-update',
        condition: P`record.is_low == true && previous.is_low != true`,
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [{ id: 'start_end', source: 'start', target: 'end', type: 'default' }],
});
