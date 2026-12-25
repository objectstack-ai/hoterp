import { P } from '@objectstack/spec';
import { defineFlow } from '@objectstack/spec/automation';

type Value = ReturnType<typeof P>;
const get = (id: string, label: string, objectName: string, record: Value, outputVariable: string) => ({
  id,
  type: 'get_record' as const,
  label,
  config: { objectName, filter: { id: record }, outputVariable },
});
/** Stores words in the language of the company, and not in that of whoever reads them. Their Chinese is under `records` of this flow. */
const write = (id: string, label: string, words: { title?: string; message: string }) => ({
  id,
  type: 'update_record' as const,
  label,
  config: {
    objectName: 'erp_maintenance_notice',
    filter: { id: P`record.id` },
    fields: Object.fromEntries(Object.entries(words).map(([field, source]) => [field, { dialect: 'template' as const, source }])),
  },
});
const tell = (id: string, label: string, sourceObject: 'erp_maintenance_job' | 'erp_stock_movement', sourceId: Value) => ({
  id,
  type: 'notify' as const,
  label,
  config: {
    recipients: P`record.recipient != null ? [record.recipient] : ['role:owner', 'role:admin']`,
    channels: ['inbox'],
    title: '{{ notice.title }}',
    message: '{{ notice.message }}',
    sourceObject,
    sourceId,
  },
});
/** The wide space before the sentence that says why something comes to the administrators. A notice that is sent once more has that sentence already, and is known by it. */
const WHY = '\u2003';
const next = (source: string, target: string) => ({ id: `${source}_${target}`, source, target, type: 'default' as const });
const when = (source: string, target: string, label: string, condition: Value) => ({ ...next(source, target), type: 'conditional' as const, label, condition });
const otherwise = (source: string, target: string, label: string) => ({ ...next(source, target), isDefault: true, label });

/**
 * Rule 174: sends a notice when its row is created, then marks it as sent, as the flow of rule 25 does. It hangs on creating a row and not on a change of the job,
 * which would come more than once (docs/stages/06-equipment/trials.md).
 *
 * It starts when the row is committed. So it is here, and not in the hook or the check that wrote the row, that a notice whose key begins with `given|` or `overdue|` gets
 * its words (src/logic/maintenance/notices.ts). Here the administrators are also told why something comes to them.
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

    { id: 'words', type: 'decision', label: 'Does it need words?' },
    get('job', 'Read the job', 'erp_maintenance_job', P`record.maintenance_job`, 'the_job'),
    get('machine', 'Read the machine', 'erp_equipment', P`the_job.equipment`, 'the_machine'),
    { id: 'news', type: 'decision', label: 'What is new?' },
    write('say_given', 'Say that the job is theirs', {
      title: '{{ the_machine.name }}: {{ the_job.job_number }} is assigned to you',
      message: '{{ the_job.subject }}. Planned for {{ the_job.planned_for | date:iso }}.',
    }),
    write('say_overdue', 'Say that the job is overdue', {
      title: '{{ the_machine.name }}: {{ the_job.job_number }} is overdue',
      message: '{{ the_job.subject }}. It was due on {{ the_job.due_on | date:iso }}.',
    }),
    write('say_overdue_by_run', 'Say how much the machine has run', {
      title: '{{ the_machine.name }}: {{ the_job.job_number }} is overdue',
      message: '{{ the_job.subject }}. It was due at a run of {{ the_job.due_run }}, and the machine has run {{ the_machine.meter_run }}.',
    }),
    get('read', 'Read what it says', 'erp_maintenance_notice', P`record.id`, 'notice'),

    { id: 'whom', type: 'decision', label: 'Are the administrators to be told why?' },
    write('say_no_keeper', 'Say that the warehouse needs a keeper', {
      message: `{{ notice.message }}${WHY}This goes to the administrators because the warehouse has no keeper who can read it. Choose one.`,
    }),
    write('say_nobody', 'Say that they cannot read it', {
      message:
        `{{ notice.message }}${WHY}This goes to the administrators because the person it is meant for is banned or has left. If the job is not finished, see who it is assigned to and who maintains the machine.`,
    }),
    get('read_again', 'Read what it says now', 'erp_maintenance_notice', P`record.id`, 'notice'),

    { id: 'about', type: 'decision', label: 'What is it about?' },
    tell('tell_about_parts', 'Tell the keeper', 'erp_stock_movement', P`record.stock_movement`),
    tell('tell_about_job', 'Tell them', 'erp_maintenance_job', P`record.maintenance_job`),
    {
      id: 'mark_told',
      type: 'update_record',
      label: 'Mark it as sent',
      config: { objectName: 'erp_maintenance_notice', filter: { id: P`record.id` }, fields: { told: true, over_since: P`startsWith(record.key, 'overdue|') ? null : now()` } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    next('start', 'words'),
    when('words', 'job', 'Yes', P`startsWith(record.key, 'given|') || startsWith(record.key, 'overdue|')`),
    otherwise('words', 'read', 'No'),
    next('job', 'machine'),
    next('machine', 'news'),
    when('news', 'say_given', 'It is given to somebody', P`startsWith(record.key, 'given|')`),
    // Whichever of the two has passed. When both have, the day says more.
    when('news', 'say_overdue_by_run', 'It is overdue by its run', P`startsWith(record.key, 'overdue|') && (the_job.due_on == null || the_job.due_on >= today())`),
    otherwise('news', 'say_overdue', 'It is overdue'),
    next('say_given', 'read'),
    next('say_overdue', 'read'),
    next('say_overdue_by_run', 'read'),

    next('read', 'whom'),
    when('whom', 'say_no_keeper', 'Yes, about parts', P`record.recipient == null && !notice.message.contains(${WHY}) && record.stock_movement != null`),
    when('whom', 'say_nobody', 'Yes, about the job', P`record.recipient == null && !notice.message.contains(${WHY}) && record.stock_movement == null`),
    otherwise('whom', 'about', 'No'),
    next('say_no_keeper', 'read_again'),
    next('say_nobody', 'read_again'),
    next('read_again', 'about'),

    when('about', 'tell_about_parts', 'Parts', P`record.stock_movement != null`),
    otherwise('about', 'tell_about_job', 'The job'),
    next('tell_about_parts', 'mark_told'),
    next('tell_about_job', 'mark_told'),
    next('mark_told', 'end'),
  ],
});
