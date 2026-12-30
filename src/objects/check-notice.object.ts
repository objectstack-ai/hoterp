import { ObjectSchema } from '@objectstack/spec/data';

/**
 * Rule 405 of docs/stages/07/design.md: one row for each person who is told of new differences, or of a check that failed or does not end. The check writes it (src/logic/checks/telling.ts), its hook the words, and a
 * flow sends it when it is created, as it is with `erp_maintenance_notice`. No person reads or writes it: no permission set names it, and the API does not serve it.
 */
export const CheckNotice = ObjectSchema.create({
  name: 'erp_check_notice',
  label: 'Notice of a Check',
  pluralLabel: 'Notices of Checks',
  description: 'What somebody is told about a check.',
  icon: 'bell-ring',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { apiEnabled: false, activities: false, feeds: false },
  // ⛔ Not `telemetry` or `event`, as for the notices of maintenance.
  lifecycle: { class: 'transient', ttl: { field: 'created_at', expireAfter: '90d', onlyWhen: { told: true } } },
  nameField: 'title',
  fieldGroups: [{ key: 'notice', label: 'Notice', fields: ['recipient', 'what', 'title', 'message', 'check', 'count', 'told'] }],
  fields: {
    recipient: { type: 'user', label: 'Recipient', required: true, deleteBehavior: 'cascade' },
    what: { type: 'select', label: 'What Happened', required: true, options: [{ value: 'differences', label: 'New Differences' }, { value: 'failed', label: 'The Check Failed' }, { value: 'late', label: 'The Check Does Not End' }] },
    check: { type: 'lookup', label: 'Check', reference: 'erp_check', required: true, deleteBehavior: 'cascade', relatedList: false },
    count: { type: 'number', label: 'New Differences', scale: 0 },
    // The first three. Without the numbers where the recipient reads no amounts of money.
    lines: { type: 'json', label: 'First Differences', hidden: true },
    title: { type: 'text', label: 'Title', required: true, maxLength: 500 },
    message: { type: 'textarea', label: 'Message', required: true },
    told: { type: 'boolean', label: 'Told', defaultValue: false, inlineHelpText: 'The notice has been sent.' },
  },
  indexes: [{ fields: ['check'] }],
});
