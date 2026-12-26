import { definePage } from '@objectstack/spec/ui';
import { MaintenanceJob } from '../objects/maintenance-job.object.js';
import { linesToRead } from './lines.js';
import { OWN_FIELDS, ownFieldsOf } from './own-fields.js';

/** The titles of the two lists of lines, here and on the job sheet. */
export const STEPS = { en: 'Steps', 'zh-Hans': '步骤' };
export const PARTS = { en: 'Parts', 'zh-Hans': '备件' };

const details = (...sections: { group: string }[]) => ({ type: 'record:details' as const, properties: { sections } });

const linesOf = (record: 'job' | 'plan', lines: 'step' | 'part', columns: string[]) =>
  linesToRead({
    objectName: `erp_maintenance_${record}_${lines}`,
    relationshipField: `maintenance_${record}`,
    columns,
    title: lines === 'step' ? STEPS : PARTS,
    sortBy: 'position', // the number of the line is a formula
  });

/** What is to be done now, above everything else: the tab *Maintenance Jobs* has the done ones too. */
const unfinishedJobs = (relationshipField: 'equipment' | 'plan', title: { en: string; 'zh-Hans': string }, columns: string[]) => ({
  type: 'page:section' as const,
  properties: {
    children: [
      {
        type: 'record:related_list' as const,
        properties: {
          objectName: 'erp_maintenance_job',
          relationshipField,
          columns,
          filter: [{ field: 'status', operator: 'in' as const, value: ['open', 'in_progress'] }],
          sort: [{ field: 'planned_for', order: 'asc' as const }],
          limit: 10,
          title,
        },
      },
    ],
  },
});

type Block = ReturnType<typeof details> | ReturnType<typeof ownFieldsOf> | ReturnType<typeof unfinishedJobs>;

/**
 * The page of a job or a plan is the platform's, except that Edit opens a form over it: see `linesToRead`. So nobody presses Finish while a result, or Make Job Now
 * while a step, is on the screen and not saved.
 */
const maintenancePage = (record: 'job' | 'plan', label: string, around: { first: Block[]; last: Block[] }, columns: { step: string[]; part: string[] }) =>
  definePage({
    name: `erp_maintenance_${record}`,
    label,
    type: 'record',
    object: `erp_maintenance_${record}`,
    kind: 'slotted',
    isDefault: true,
    slots: { details: [...around.first, linesOf(record, 'step', columns.step), linesOf(record, 'part', columns.part), ...around.last] },
  });

// A phone shows the first four. Where a part was asked for matters more there than the number of its line.
export const MaintenanceJobPage = maintenancePage(
  'job', 'Maintenance Job', { first: [details({ group: 'job' })], last: [details({ group: 'work' }), details({ group: 'origin' }), ownFieldsOf(MaintenanceJob)] },
  { step: ['line_number', 'what', 'result', 'note', 'repair'], part: ['item', 'quantity', 'unit', 'asked_document', 'line_number'] },
);
/** Rule 161: the page of a plan shows its unfinished job, because *next due* moves only when that one is done. A plan has one at most. */
export const MaintenancePlanPage = maintenancePage(
  'plan', 'Maintenance Plan',
  { first: [unfinishedJobs('plan', { en: 'Unfinished Job', 'zh-Hans': '未完成的工单' }, ['job_number', 'status', 'due_on', 'due_run', 'planned_for', 'assigned_to']), details({ group: 'plan' }, { group: 'due' }, OWN_FIELDS)], last: [] },
  { step: ['line_number', 'what'], part: ['line_number', 'item', 'quantity', 'unit'] },
);

/** Whoever stands before a machine with a phone sees first whether it runs, and what is known already. The other lists are in the tabs. */
export const MachinePage = definePage({
  name: 'erp_equipment',
  label: 'Machine',
  type: 'record',
  object: 'erp_equipment',
  kind: 'slotted',
  isDefault: true,
  slots: {
    alerts: [
      {
        type: 'record:alert',
        properties: { severity: 'error', title: { en: 'This machine stands still', 'zh-Hans': '设备停机中' }, visible: 'record.standing_still_since != null' },
      },
      {
        type: 'record:alert',
        properties: { severity: 'success', title: { en: 'This machine runs', 'zh-Hans': '设备运行中' }, visible: 'record.active == true && record.standing_still_since == null' },
      },
      {
        type: 'record:alert',
        properties: {
          severity: 'info',
          title: { en: 'This machine is not active', 'zh-Hans': '设备未启用' },
          body: { en: 'Its plans make no jobs, and nobody can report a fault.', 'zh-Hans': '它的维护计划不生成工单，也不能报障。' },
          visible: 'record.active == false && record.standing_still_since == null',
        },
      },
    ],
    highlights: [{ type: 'record:highlights', properties: { fields: ['standing_still_since', 'meter_value', 'warranty_until', 'supplier', 'place'] } }],
    details: [
      unfinishedJobs('equipment', { en: 'Unfinished Jobs', 'zh-Hans': '未完成的工单' }, ['subject', 'kind', 'status', 'planned_for', 'overdue', 'assigned_to']),
      details({ group: 'machine' }, { group: 'meter' }, { group: 'origin' }, OWN_FIELDS),
    ],
  },
});
