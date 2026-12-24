import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/** Tells the writer of a purchase request that it is rejected, with the reason: docs/stages/02/design.md, *Who may do what*. */
export const RejectedRequestNotice = defineFlow({
  name: 'erp_rejected_request_notice',
  label: 'Rejected Request Notice',
  description: 'Tells whoever wrote a purchase request that it is rejected, and why.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'A request is rejected',
      // Reject writes the reason last, and nothing changes it afterwards.
      config: {
        objectName: 'erp_purchase_request',
        triggerType: 'record-after-update',
        condition: P`previous.rejection_reason == null && record.rejection_reason != null`,
      },
    },
    {
      id: 'tell_writer',
      type: 'notify',
      label: 'Tell the writer',
      config: {
        recipients: P`[record.owner_id]`,
        channels: ['inbox'],
        title: '{{ record.rejection_title }}',
        message: '{{ record.rejection_reason }}',
        sourceObject: 'erp_purchase_request',
        sourceId: P`record.id`,
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'start_tell_writer', source: 'start', target: 'tell_writer', type: 'default' },
    { id: 'tell_writer_end', source: 'tell_writer', target: 'end', type: 'default' },
  ],
});
