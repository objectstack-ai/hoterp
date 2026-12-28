import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

const count = (label: string) => ({ type: 'number' as const, label, scale: 0, readonly: true });

/** Rule 262 of docs/stages/05/design.md: one calculation of the plan, from the wish to the end. How it is worked: src/planning/run/protocol.ts. */
export const PlanningRun = ObjectSchema.create({
  name: 'erp_planning_run',
  label: 'Planning Run',
  pluralLabel: 'Planning Runs',
  description: 'One calculation of the plan: who asked for it, how it went, and how much it found.',
  icon: 'calculator',
  color: 'purple',
  managedBy: 'engine-owned',
  sharingModel: 'public_read_write',
  ownership: 'none',
  stageField: false,
  enable: { activities: false, feeds: false, clone: false, searchable: false },
  nameField: 'run_number',
  highlightFields: ['status', 'asked_at', 'ended_at', 'suggestions', 'messages', 'why_it_failed'],
  fieldGroups: [
    { key: 'run', label: 'Run', fields: ['run_number', 'status', 'asked_by', 'asked_at', 'why_it_failed'] },
    { key: 'progress', label: 'Progress', fields: ['started_at', 'tries', 'sign_of_life', 'ended_at'] },
    { key: 'found', label: 'Found', fields: ['items', 'suggestions', 'messages', 'not_planned'] },
  ],
  fields: {
    run_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'PLAN-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      required: true,
      readonly: true,
      defaultValue: 'waiting',
      options: [
        { value: 'waiting', label: 'Waiting', color: 'gray' },
        { value: 'running', label: 'Running', color: 'blue' },
        { value: 'done', label: 'Done', color: 'green' },
        { value: 'failed', label: 'Failed', color: 'red' },
      ],
    },
    asked_by: { type: 'user', label: 'Asked For By', readonly: true, deleteBehavior: 'set_null', inlineHelpText: 'Empty for the run of every night.' },
    asked_at: { type: 'datetime', label: 'Asked For', required: true, readonly: true },
    started_at: { type: 'datetime', label: 'Started', readonly: true },
    tries: { ...count('Times Started'), defaultValue: 0, inlineHelpText: 'More than once when the server stopped or an error came up. After the third time the run has failed.' },
    sign_of_life: { type: 'datetime', label: 'Last Sign of Life', readonly: true, inlineHelpText: 'After ten minutes without one the run starts again from the beginning.' },
    ended_at: { type: 'datetime', label: 'Ended', readonly: true },
    items: count('Planned Items'),
    suggestions: count('Suggestions'),
    messages: count('Messages'),
    not_planned: count('Could Not Be Planned'),
    why_it_failed: { type: 'textarea', label: 'Why It Failed', readonly: true, visibleWhen: P`has(record.why_it_failed) && record.why_it_failed != null` },
    // Raised whenever somebody takes the run, takes it over or gives it up. Whoever works with an older number can write nothing any more.
    attempt: { type: 'number', label: 'Attempt', scale: 0, readonly: true, hidden: true, defaultValue: 0 },
    // 'waiting' or 'running', and empty once it has ended. The index lets only one run wait and only one run.
    slot: { type: 'text', label: 'Slot', maxLength: 20, readonly: true, hidden: true },
    // The sentences of the plan in the language of the company, which src/hooks/planning-run.hook.ts writes when an attempt starts.
    words: { type: 'json', label: 'Words', readonly: true, hidden: true },
  },
  indexes: [{ fields: ['slot'], unique: 'organization' }, { fields: ['asked_at'] }, { fields: ['status'] }],
});
