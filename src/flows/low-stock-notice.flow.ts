import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/**
 * Rule 25: the keeper of the warehouse gets one notice when a level becomes low, and no other until a check has found it not low.
 * The hourly check (`src/jobs/check-reorder-levels.job.ts`) writes `is_low`.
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
        expand: ['item', 'warehouse'],
      },
    },
    {
      id: 'tell_keeper',
      type: 'notify',
      label: 'Tell the keeper',
      config: {
        recipients: P`record.warehouse.keeper`,
        channels: ['inbox'],
        title: '{{ record.item.name }} runs low in {{ record.warehouse.name }}',
        message:
          '{{ record.usable_quantity }} can be used, and the minimum is {{ record.minimum }}. {{ record.suggested_quantity }} more would reach the target of {{ record.target }}.',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'start_tell_keeper', source: 'start', target: 'tell_keeper', type: 'default' },
    { id: 'tell_keeper_end', source: 'tell_keeper', target: 'end', type: 'default' },
  ],
});
