import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { activeEquipment, lastPlaces, partColumns } from './maintenance-fields.js';

/** How many days an interval has at least, for rule 155: a month is taken as 28 days and a year as 365. */
const DAYS_OF = { days: 1, weeks: 7, months: 28, years: 365 };

/**
 * What is due on a machine, and when. The hook of the plan and the actions write *next due* and *last done*, never a person (rule 156). A plan by
 * run comes with part 6E-2.
 */
export const MaintenancePlan = ObjectSchema.create({
  name: 'erp_maintenance_plan',
  label: 'Maintenance Plan',
  pluralLabel: 'Maintenance Plans',
  description: 'Work on a machine that comes back after a time, with its steps and parts.',
  icon: 'calendar-sync',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'equipment', 'next_due_on', 'last_done_on', 'technician', 'active'],
  searchableFields: ['name'],
  relatedLists: ['erp_maintenance_job'],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true, clone: false }, // a plan is copied together with its steps and parts, in part 6E-2
  fieldGroups: [
    { key: 'plan', label: 'Plan', fields: ['name', 'equipment', 'active', 'next_due_on', 'last_done_on', 'technician', 'certificate_required', 'instructions'] },
    { key: 'due', label: 'When It Is Due', fields: ['every', 'every_unit', 'counted_from', 'first_due_on', 'days_before'] },
    { key: 'steps', label: 'Steps', relatedList: 'erp_maintenance_plan_step', tableColumns: ['line_number', 'what'], formColumns: [{ name: 'what', width: 320 }] },
    { key: 'parts', label: 'Parts', relatedList: 'erp_maintenance_plan_part', tableColumns: ['line_number', 'item', 'quantity', 'unit'], formColumns: partColumns },
  ],
  fields: {
    equipment: activeEquipment,
    name: { type: 'text', label: 'Name', required: true, maxLength: 200, inlineHelpText: 'What is to be done, such as Yearly Inspection. Its jobs have this name, and no other plan of the machine has it.' },
    instructions: { type: 'textarea', label: 'Instructions', maxLength: 5000, inlineHelpText: 'Copied into every job.' },
    every: { type: 'number', label: 'Every', required: true, scale: 0, min: 1, max: 999 },
    every_unit: {
      type: 'select',
      label: 'Unit of Time',
      required: true,
      defaultValue: 'months',
      options: [
        { value: 'days', label: 'Days' },
        { value: 'weeks', label: 'Weeks' },
        { value: 'months', label: 'Months' },
        { value: 'years', label: 'Years' },
      ],
    },
    counted_from: {
      type: 'select',
      label: 'Counted From',
      required: true,
      defaultValue: 'when_done',
      options: [
        { value: 'when_done', label: 'When It Was Done' },
        { value: 'fixed_dates', label: 'Fixed Dates' },
      ],
      inlineHelpText: 'Fixed dates stay as they are when a job is done late, as an inspection that the law asks for does.',
    },
    first_due_on: { type: 'date', label: 'First Due On', required: true },
    days_before: {
      type: 'number',
      label: 'Make the Job Days Before',
      scale: 0,
      min: 0,
      defaultValue: 0,
      inlineHelpText: 'So many days before it is due the job is made, and whoever does it can see it.',
    },
    technician: { type: 'user', label: 'Technician', deleteBehavior: 'set_null', inlineHelpText: 'Who gets the jobs. Leave empty for the person who maintains the machine.' },
    certificate_required: { type: 'boolean', label: 'Certificate Required', defaultValue: false, inlineHelpText: 'A job cannot be finished without one.' },
    active: { type: 'boolean', label: 'Active', defaultValue: true, inlineHelpText: 'An inactive plan makes no jobs.' },
    next_due_on: { type: 'date', label: 'Next Due On', readonly: true, inlineHelpText: 'Worked out from the last job.' },
    last_done_on: { type: 'date', label: 'Last Done On', readonly: true },
    ...lastPlaces,
  },
  validations: [
    {
      name: 'erp_days_before_of_plan',
      type: 'script',
      condition: `record.days_before != null && record.every != null && record.days_before >= record.every * (${Object.entries(DAYS_OF).map(([unit, days]) => `record.every_unit == '${unit}' ? ${days} : `).join('')}1)`,
      message: 'The job is made fewer days before than the plan has between two dates. A month counts as 28 days here, and a year as 365.',
    },
  ],
  indexes: [{ fields: ['active', 'next_due_on'] }, { fields: ['equipment', 'name'], unique: 'organization' }],
});
