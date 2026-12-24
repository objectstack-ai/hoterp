import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

const tell = (sourceObject: 'erp_maintenance_job' | 'erp_stock_movement', sourceId: ReturnType<typeof P>) => ({
  recipients: P`record.recipient != null ? [record.recipient] : ['role:owner', 'role:admin']`,
  channels: ['inbox'],
  title: '{{ record.title }}',
  message: '{{ record.message }}',
  sourceObject,
  sourceId,
});

/**
 * Rule 174: sends a notice when its row is created, then marks it as sent, as the flow of rule 25 does. It hangs on creating a row and not on a change of the job,
 * which would come more than once (docs/stages/06-equipment/trials.md). Nothing starts it until card 7 writes such rows.
 */
export const MaintenanceNotice = defineFlow({
  name: 'erp_maintenance_notice',
  label: 'Maintenance Notice',
  description: 'Tells somebody about a maintenance job, or the keeper of a warehouse about parts that are asked for.',
  type: 'record_change',
  status: 'active',
  runAs: 'system',
  nodes: [
    { id: 'start', type: 'start', label: 'There is something to tell', config: { objectName: 'erp_maintenance_notice', triggerType: 'record-after-create' } },
    { id: 'about', type: 'decision', label: 'What is it about?' },
    { id: 'tell_about_parts', type: 'notify', label: 'Tell the keeper', config: tell('erp_stock_movement', P`record.stock_movement`) },
    { id: 'tell_about_job', type: 'notify', label: 'Tell them', config: tell('erp_maintenance_job', P`record.maintenance_job`) },
    {
      id: 'mark_told',
      type: 'update_record',
      label: 'Mark it as sent',
      config: { objectName: 'erp_maintenance_notice', filter: { id: P`record.id` }, fields: { told: true } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'start_about', source: 'start', target: 'about', type: 'default' },
    { id: 'about_parts', source: 'about', target: 'tell_about_parts', type: 'conditional', label: 'Parts', condition: P`record.stock_movement != null` },
    { id: 'about_job', source: 'about', target: 'tell_about_job', type: 'default', isDefault: true, label: 'The job' },
    { id: 'tell_about_parts_mark_told', source: 'tell_about_parts', target: 'mark_told', type: 'default' },
    { id: 'tell_about_job_mark_told', source: 'tell_about_job', target: 'mark_told', type: 'default' },
    { id: 'mark_told_end', source: 'mark_told', target: 'end', type: 'default' },
  ],
});
