import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

const count = (label: string, more = {}) => ({ type: 'number' as const, label, scale: 0, readonly: true, ...more });

/** Rule 402 of docs/stages/07/design.md: one run of the check, from the wish to the end. How it is worked: src/logic/checks/working.ts. */
export const Check = ObjectSchema.create({
  name: 'erp_check',
  label: 'Check',
  pluralLabel: 'Checks',
  description: 'One time that everything the app keeps was worked out again and compared: who asked for it, how it went, and what it found.',
  icon: 'list-checks',
  color: 'teal',
  managedBy: 'engine-owned',
  sharingModel: 'public_read',
  ownership: 'none',
  stageField: false,
  enable: { activities: false, feeds: false, clone: false, searchable: false },
  nameField: 'check_number',
  highlightFields: ['status', 'asked_at', 'ended_at', 'found', 'looked', 'all_lines', 'why'],
  relatedLists: [{ list: 'erp_difference', label: 'Found First', columns: ['record_name', 'kind', 'kept', 'worked_out', 'status'] }],
  fieldGroups: [
    { key: 'check', label: 'Check', fields: ['check_number', 'status', 'why', 'asked_by', 'asked_at', 'all_lines', 'app_version', 'failed_because', 'error'] },
    { key: 'progress', label: 'Progress', fields: ['began_at', 'tries', 'sign_of_life', 'ended_at'] },
    { key: 'found', label: 'Found', fields: ['looked', 'found'] },
  ],
  fields: {
    check_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'CHECK-{000000}' },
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
    why: {
      type: 'select',
      label: 'Asked For By What',
      required: true,
      readonly: true,
      options: [{ value: 'night', label: 'Every Night', color: 'blue' }, { value: 'closing', label: 'A Closing', color: 'purple' }, { value: 'button', label: 'Check Now', color: 'gray' }],
    },
    asked_by: { type: 'user', label: 'Asked For By', readonly: true, deleteBehavior: 'set_null', inlineHelpText: 'Empty for the check of every night.' },
    asked_at: { type: 'datetime', label: 'Asked For', required: true, readonly: true },
    app_version: { type: 'text', label: 'Version of HotERP', maxLength: 50, readonly: true },
    all_lines: {
      type: 'boolean', label: 'All Lines of Documents', readonly: true, defaultValue: false,
      inlineHelpText: 'It compared the lines of all documents with the ledger, and not only of those that are new since the check before. One does so every week, and whenever Check Now is pressed.',
    },
    began_at: { type: 'datetime', label: 'Began', readonly: true },
    tries: count('Times Begun', { defaultValue: 0, inlineHelpText: 'More than once when the server stopped or an error came up. After the third time the check has failed.' }),
    sign_of_life: { type: 'datetime', label: 'Last Sign of Life', readonly: true, inlineHelpText: 'After ten minutes without one the check begins again from the start.' },
    ended_at: { type: 'datetime', label: 'Ended', readonly: true },
    looked: count('Numbers Looked At'),
    found: count('Differences Found', { inlineHelpText: 'Those that were known before count too.' }),
    failed_because: {
      type: 'select', label: 'Why It Failed', readonly: true, visibleWhen: P`has(record.failed_because) && record.failed_because != null`,
      options: [{ value: 'stopped', label: 'Begun three times, and the last time without a sign of life for ten minutes: the server stopped, or was too busy' }, { value: 'error', label: 'Begun three times, and the last time ended with an error' }],
    },
    error: { type: 'textarea', label: 'Error', readonly: true, visibleWhen: P`has(record.error) && record.error != null` },
    // Raised whenever somebody takes the check, takes it over or gives it up. Whoever works with an older number can write nothing any more.
    attempt: count('Attempt', { hidden: true, defaultValue: 0 }),
    // 'now' until it has ended, and then empty. The index lets only one check be there.
    slot: { type: 'text', label: 'Slot', maxLength: 20, readonly: true, hidden: true },
    // *Check Now* was pressed while this one, which does not look at all lines, waited or ran.
    followed: { type: 'boolean', label: 'Followed by Another', readonly: true, hidden: true, defaultValue: false },
    followed_for: { type: 'user', label: 'Followed for', readonly: true, hidden: true, deleteBehavior: 'set_null' },
    // Somebody was told that it failed or does not end.
    told: { type: 'boolean', label: 'Told', readonly: true, hidden: true, defaultValue: false },
  },
  indexes: [{ fields: ['slot'], unique: 'organization' }, { fields: ['asked_at'] }, { fields: ['status', 'ended_at'] }],
});
