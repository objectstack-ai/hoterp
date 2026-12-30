import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

/** Rule 405 of docs/stages/07/design.md: sends what the check has to tell (src/logic/checks/telling.ts), then marks it as sent, as the flow of rule 25 does. New differences open their list, and the others the check. */
export const CheckNotice = defineFlow({
  name: 'erp_check_notice',
  label: 'Notice of a Check',
  description: 'Tells who puts differences right, and the administrators, that a check found new ones, failed or does not end.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  nodes: [
    { id: 'start', type: 'start', label: 'There is something to tell', config: { objectName: 'erp_check_notice', triggerType: 'record-after-create' } },
    { id: 'which', type: 'decision', label: 'Did it find something?' },
    { id: 'tell_differences', type: 'notify', label: 'Tell of the differences', config: { recipients: P`[record.recipient]`, channels: ['inbox'], title: '{{ record.title }}', message: '{{ record.message }}', actionUrl: '/apps/erp_app/erp_difference' } },
    { id: 'tell_check', type: 'notify', label: 'Tell of the check', config: { recipients: P`[record.recipient]`, channels: ['inbox'], title: '{{ record.title }}', message: '{{ record.message }}', sourceObject: 'erp_check', sourceId: P`record.check` } },
    { id: 'mark_told', type: 'update_record', label: 'Mark it as sent', config: { objectName: 'erp_check_notice', filter: { id: P`record.id` }, fields: { told: true } } },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'start_which', source: 'start', target: 'which', type: 'default' },
    { id: 'which_tell_differences', source: 'which', target: 'tell_differences', type: 'conditional', label: 'New differences', condition: P`record.what == 'differences'` },
    { id: 'which_tell_check', source: 'which', target: 'tell_check', type: 'default', isDefault: true, label: 'It failed or does not end' },
    { id: 'tell_differences_mark_told', source: 'tell_differences', target: 'mark_told', type: 'default' },
    { id: 'tell_check_mark_told', source: 'tell_check', target: 'mark_told', type: 'default' },
    { id: 'mark_told_end', source: 'mark_told', target: 'end', type: 'default' },
  ],
});
