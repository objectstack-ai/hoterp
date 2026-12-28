import { ObjectSchema } from '@objectstack/spec/data';

/**
 * The plan that stands, in one row. A run that writes and somebody who accepts a suggestion meet here (rules 262 and 264 of docs/stages/05/design.md): each of
 * them takes this row by a conditional write first. How: src/planning/run/protocol.ts.
 */
export const Plan = ObjectSchema.create({
  name: 'erp_plan',
  label: 'Plan',
  pluralLabel: 'Plan',
  description: 'When the plan that stands was calculated, and what it covers.',
  icon: 'calendar-range',
  color: 'blue',
  managedBy: 'engine-owned',
  sharingModel: 'public_read_write',
  ownership: 'none',
  enable: { activities: false, feeds: false, clone: false, searchable: false },
  nameField: 'key',
  highlightFields: ['calculated_at'],
  fieldGroups: [
    { key: 'plan', label: 'Plan', fields: ['key', 'calculated_at', 'calculated_by'] },
    { key: 'warehouses', label: 'Warehouses', fields: ['places', 'left_out', 'writing_run', 'writing_attempt', 'accepted_count'] }, // the last three are hidden
  ],
  fields: {
    // One option, so that the only row has a name that is translated.
    key: { type: 'select', label: 'Plan', required: true, readonly: true, defaultValue: 'plan', options: [{ value: 'plan', label: 'The Plan' }] },
    calculated_at: { type: 'datetime', label: 'Calculated', readonly: true, inlineHelpText: 'What was entered or posted since then is in the next one.' },
    calculated_by: { type: 'lookup', label: 'Calculated By Run', reference: 'erp_planning_run', readonly: true, deleteBehavior: 'set_null', relatedList: false },
    places: { type: 'textarea', label: 'Planned Together', readonly: true, inlineHelpText: 'Each planning place, with the warehouses whose stock, needs and orders are added up for it.' },
    left_out: { type: 'textarea', label: 'Left Out', readonly: true, inlineHelpText: 'Warehouses that are not planned, and those that belong to an inactive one.' },
    // Which attempt of which run is writing: nothing is accepted meanwhile.
    writing_run: { type: 'lookup', label: 'Run That Writes', reference: 'erp_planning_run', readonly: true, hidden: true, deleteBehavior: 'restrict', relatedList: false },
    writing_attempt: { type: 'number', label: 'Attempt That Writes', scale: 0, readonly: true, hidden: true },
    // How many times something was accepted. A run that finds another number than when it began to read reads again.
    accepted_count: { type: 'number', label: 'Times Accepted', scale: 0, readonly: true, hidden: true, defaultValue: 0 },
  },
  indexes: [{ fields: ['key'], unique: 'organization' }],
});
