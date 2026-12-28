import { ObjectSchema } from '@objectstack/spec/data';
import { activeEquipment, lastPlaces, meterThen, meterUnit, partColumns, RUN } from './maintenance-fields.js';
import { atMostTwoDecimals } from './quantity.js';

/** How many days an interval has at least, for rule 155: a month is taken as 28 days and a year as 365. */
const DAYS_OF = { days: 1, weeks: 7, months: 28, years: 365 };
const is = (field: string) => `has(record.${field}) && record.${field} != null`;
const BY_TIME = is('every');
const BY_RUN = is('every_run');
const when = (source: string) => ({ dialect: 'cel' as const, source });

/**
 * What is due on a machine, and when: after a time, after a run, or after whichever comes first (rule 155). The hook of the plan and the actions write *next due*
 * and *last done*, never a person (rule 156).
 */
export const MaintenancePlan = ObjectSchema.create({
  name: 'erp_maintenance_plan',
  label: 'Maintenance Plan',
  pluralLabel: 'Maintenance Plans',
  description: 'Work on a machine that comes back after a time or a run, with its steps and parts.',
  icon: 'calendar-sync',
  color: 'amber',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name', 'equipment', 'next_due_on', 'next_due_run', 'last_done_on', 'technician', 'active'],
  searchableFields: ['name'],
  relatedLists: ['erp_maintenance_job'],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true, clone: false }, // *Copy to Other Equipment* copies a plan together with its steps and parts
  fieldGroups: [
    { key: 'plan', label: 'Plan', fields: ['name', 'equipment', 'active', 'next_due_on', 'next_due_run', 'meter_then', 'last_done_on', 'technician', 'certificate_required', 'instructions'] },
    { key: 'due', label: 'When It Is Due', fields: ['every', 'every_unit', 'counted_from', 'first_due_on', 'days_before', 'every_run', 'first_due_run', 'run_before'] },
    { key: 'steps', label: 'Steps', relatedList: 'erp_maintenance_plan_step', tableColumns: ['line_number', 'what'], formColumns: [{ name: 'what', width: 320 }] },
    { key: 'parts', label: 'Parts', relatedList: 'erp_maintenance_plan_part', tableColumns: ['line_number', 'item', 'quantity', 'unit'], formColumns: partColumns },
  ],
  fields: {
    equipment: activeEquipment,
    name: { type: 'text', label: 'Name', required: true, maxLength: 200, inlineHelpText: 'What is to be done, such as Yearly Inspection. Its jobs have this name, and no other plan of the machine has it.' },
    instructions: { type: 'textarea', label: 'Instructions', maxLength: 5000, inlineHelpText: 'Copied into every job.' },
    every: { type: 'number', label: 'Every', scale: 0, min: 1, max: 999, inlineHelpText: 'Leave empty for a plan that goes by the meter alone.' },
    every_unit: {
      type: 'select',
      label: 'Unit of Time',
      requiredWhen: when(BY_TIME),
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
      inlineHelpText: 'Fixed dates stay as they are when a job is done late, as an inspection that the law asks for does. A plan by run has none.',
    },
    first_due_on: { type: 'date', label: 'First Due On', requiredWhen: when(BY_TIME) },
    days_before: {
      type: 'number',
      label: 'Make the Job Days Before',
      scale: 0,
      min: 0,
      defaultValue: 0,
      inlineHelpText: 'So many days before it is due the job is made, and whoever does it can see it.',
    },
    every_run: {
      ...RUN,
      label: 'Or Every Run Of',
      min: 0.01,
      inlineHelpText: 'So many hours, pieces or kilometres of the meter. With a time as well, the job is due when the first of the two is reached.',
    },
    first_due_run: {
      ...RUN,
      label: 'First Due at the Run',
      visibleWhen: when(BY_RUN),
      inlineHelpText: 'Leave empty for what the machine has run now and once the interval more. Without any reading yet it has to be entered.',
    },
    run_before: { ...RUN, label: 'Make the Job at Less Run', visibleWhen: when(BY_RUN), inlineHelpText: 'So much run before it is due the job is made.' },
    technician: { type: 'user', label: 'Technician', deleteBehavior: 'set_null', inlineHelpText: 'Who gets the jobs. Leave empty for the person who maintains the machine.' },
    certificate_required: { type: 'boolean', label: 'Certificate Required', defaultValue: false, inlineHelpText: 'A job cannot be finished without one.' },
    active: { type: 'boolean', label: 'Active', defaultValue: true, inlineHelpText: 'An inactive plan makes no jobs.' },
    next_due_on: { type: 'date', label: 'Next Due On', readonly: true, inlineHelpText: 'Worked out from the last job.' },
    next_due_run: { ...RUN, label: 'Next Due at the Run', readonly: true, visibleWhen: when(BY_RUN), inlineHelpText: 'Worked out from the last job.' },
    meter_then: { ...meterThen('next_due_run'), visibleWhen: when(BY_RUN), inlineHelpText: 'What the meter shows at that run, also after it was replaced.' },
    meter_unit: meterUnit,
    last_done_on: { type: 'date', label: 'Last Done On', readonly: true },
    ...lastPlaces,
  },
  validations: [
    {
      name: 'erp_plan_without_interval',
      type: 'script',
      condition: `!(${BY_TIME}) && !(${BY_RUN})`,
      message: 'Say how often: enter a time under Every, a run under Or Every Run Of, or both.',
    },
    {
      name: 'erp_date_without_time',
      type: 'script',
      condition: `!(${BY_TIME}) && (${BY_RUN}) && (${is('first_due_on')})`,
      message: 'First Due On goes with a time. Enter how often under Every, or leave First Due On empty.',
    },
    {
      name: 'erp_first_run_without_run',
      type: 'script',
      condition: `!(${BY_RUN}) && ((${is('first_due_run')}) || (${is('run_before')}))`,
      message: 'First Due at the Run and Make the Job at Less Run go with a run. Enter how much under Or Every Run Of, or leave them empty.',
    },
    {
      name: 'erp_run_on_fixed_dates',
      type: 'script',
      condition: `(${BY_RUN}) && has(record.counted_from) && record.counted_from == 'fixed_dates'`,
      message: 'A plan with fixed dates goes by time alone. Count it from when it was done, or leave the run empty.',
    },
    {
      name: 'erp_run_before_of_plan',
      type: 'script',
      condition: `(${BY_RUN}) && (${is('run_before')}) && record.run_before >= record.every_run`,
      message: 'The job is made at less run before than the plan has between two jobs.',
    },
    atMostTwoDecimals('every_run', '{{ record.every_run }}'),
    atMostTwoDecimals('first_due_run', '{{ record.first_due_run }}'),
    atMostTwoDecimals('run_before', '{{ record.run_before }}'),
    {
      name: 'erp_days_before_of_plan',
      type: 'script',
      condition: `has(record.days_before) && record.days_before != null && ${BY_TIME} && record.days_before >= record.every * (${Object.entries(DAYS_OF).map(([unit, days]) => `record.every_unit == '${unit}' ? ${days} : `).join('')}1)`,
      message: 'The job is made fewer days before than the plan has between two dates. A month counts as 28 days here, and a year as 365.',
    },
  ],
  indexes: [{ fields: ['active', 'next_due_on'] }, { fields: ['equipment', 'name'], unique: 'organization' }],
});
