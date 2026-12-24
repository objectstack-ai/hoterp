import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/**
 * Rule 42: sends the notice that the hourly check has written (`src/jobs/check-reorder-levels.job.ts`), then marks it as sent, as the
 * flow of rule 25 does. Nothing starts it until card 10 makes the check write such rows.
 */
export const ReservedBeyondNotice = defineFlow({
  name: 'erp_reserved_beyond_notice',
  label: 'Reserved Beyond Stock Notice',
  description: 'Tells the keeper of a warehouse that more of an item is reserved than can be used.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'More is reserved than can be used',
      config: { objectName: 'erp_reserved_beyond_notice', triggerType: 'record-after-create' },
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
        sourceObject: 'erp_item',
        sourceId: P`record.item`,
      },
    },
    {
      id: 'mark_told',
      type: 'update_record',
      label: 'Mark it as sent',
      config: { objectName: 'erp_reserved_beyond_notice', filter: { id: P`record.id` }, fields: { told: true } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'start_tell_keeper', source: 'start', target: 'tell_keeper', type: 'default' },
    { id: 'tell_keeper_mark_told', source: 'tell_keeper', target: 'mark_told', type: 'default' },
    { id: 'mark_told_end', source: 'mark_told', target: 'end', type: 'default' },
  ],
});
