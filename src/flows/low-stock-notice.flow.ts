import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/**
 * Rule 25: sends the notice that the hourly check has written (`src/jobs/check-reorder-levels.job.ts`), then marks it as sent. A server
 * that stops between the two makes a later check send it again.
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
      label: 'A level has become low',
      config: { objectName: 'erp_low_stock_notice', triggerType: 'record-after-create' },
    },
    {
      id: 'tell_keeper',
      type: 'notify',
      label: 'Tell the keeper',
      config: {
        recipients: P`record.keeper != null ? [record.keeper] : ['role:owner', 'role:admin']`,
        channels: ['inbox'],
        title: '{{ record.title }}',
        message: '{{ record.message }}',
        sourceObject: 'erp_reorder_level',
        sourceId: P`record.level`,
      },
    },
    {
      id: 'mark_told',
      type: 'update_record',
      label: 'Mark it as sent',
      config: { objectName: 'erp_low_stock_notice', filter: { id: P`record.id` }, fields: { told: true } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'start_tell_keeper', source: 'start', target: 'tell_keeper', type: 'default' },
    { id: 'tell_keeper_mark_told', source: 'tell_keeper', target: 'mark_told', type: 'default' },
    { id: 'mark_told_end', source: 'mark_told', target: 'end', type: 'default' },
  ],
});
