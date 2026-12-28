import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { activeEquipment, JOB_CLOSED_STATES, lastPlaces, meterThen, meterUnit, partColumns, RUN } from './maintenance-fields.js';

const FROM_A_PLAN = P`has(record.plan) && record.plan != null`;
const DUE_BY_RUN = P`has(record.due_run) && record.due_run != null`;
const CANCELLED = P`has(record.status) && record.status == 'cancelled'`;

/**
 * One piece of work on a machine: planned work or a repair, so that a machine has one history. The status is written by the actions only, and
 * `closedStates` closes a done or cancelled job together with its steps and parts. What the system writes is `readonly`, or `readonlyWhen` a plan
 * made the job; so a job that somebody saves by hand has no plan. A job is never deleted: no permission set allows it.
 */
export const MaintenanceJob = ObjectSchema.create({
  name: 'erp_maintenance_job',
  label: 'Maintenance Job',
  pluralLabel: 'Maintenance Jobs',
  description: 'Planned work or a repair on a machine, with its steps, its parts and what was done.',
  icon: 'wrench',
  color: 'blue',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'job_number',
  stageField: false,
  closedStates: JOB_CLOSED_STATES,
  // A phone shows the first three after the number, but only where a list declares no columns: a card follows the columns of its list.
  highlightFields: ['job_number', 'subject', 'equipment', 'status', 'due_on', 'assigned_to', 'waiting_for'],
  searchableFields: ['job_number', 'subject', 'work_done'],
  relatedLists: [
    { list: 'erp_stock_movement', label: 'Parts Taken and Brought Back', columns: ['movement_number', 'movement_type', 'status', 'movement_date'] },
    { list: 'erp_equipment_standstill', label: 'Standstills' },
    { list: 'erp_maintenance_job', label: 'Repairs It Found' },
  ],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true, clone: false },
  fieldGroups: [
    {
      key: 'job',
      label: 'Job',
      fields: ['job_number', 'status', 'kind', 'equipment', 'subject', 'details', 'picture', 'assigned_to', 'planned_for', 'due_on', 'due_run', 'meter_then', 'overdue', 'overdue_since', 'machine_stands_still', 'waiting_for', 'supplier'],
    },
    {
      key: 'steps',
      label: 'Steps',
      relatedList: 'erp_maintenance_job_step.maintenance_job',
      tableColumns: ['line_number', 'what', 'result', 'note', 'repair'],
      // What and result are on a phone together.
      formColumns: [
        { name: 'what', width: 190 },
        { name: 'result', width: 130 },
        { name: 'note', width: 180 },
      ],
    },
    {
      key: 'parts',
      label: 'Parts',
      relatedList: 'erp_maintenance_job_part',
      tableColumns: ['item', 'quantity', 'unit', 'asked_document', 'line_number'],
      formColumns: partColumns,
    },
    { key: 'work', label: 'What Was Done', fields: ['work_done', 'hours_worked', 'done_on', 'end_reading', 'certificate_required', 'certificate', 'outside_cost', 'cancelled_on', 'cancelled_when_due', 'skipped_on', 'skipped_at', 'cancellation_reason'] },
    { key: 'origin', label: 'Origin', fields: ['plan', 'reported_by', 'reported_at', 'found_by', 'started_at'] },
  ],
  fields: {
    job_number: { type: 'autonumber', label: 'Number', autonumberFormat: 'MJ-{000000}' },
    status: {
      type: 'select',
      label: 'Status',
      readonly: true,
      defaultValue: 'open',
      options: [
        { value: 'open', label: 'Open', color: 'blue' },
        { value: 'in_progress', label: 'In Progress', color: 'yellow' },
        { value: 'done', label: 'Done', color: 'green' },
        { value: 'cancelled', label: 'Cancelled', color: 'gray' },
      ],
    },
    kind: {
      type: 'select',
      label: 'Kind',
      required: true,
      defaultValue: 'repair',
      readonlyWhen: FROM_A_PLAN,
      options: [
        { value: 'maintenance', label: 'Maintenance', color: 'blue' },
        { value: 'repair', label: 'Repair', color: 'orange' },
      ],
    },
    equipment: { ...activeEquipment, inlineHelpText: 'It cannot be changed later. Cancel a job for the wrong machine and make it again.' },
    subject: { type: 'text', label: 'What Is Wrong or to Be Done', required: true, maxLength: 500 },
    details: { type: 'textarea', label: 'Details', maxLength: 5000 },
    picture: { type: 'image', label: 'Picture' },

    // Where the job comes from. Written when it is made.
    plan: { type: 'lookup', label: 'Plan', reference: 'erp_maintenance_plan', readonly: true, deleteBehavior: 'restrict' },
    plan_job_number: { type: 'number', label: 'Number Within the Plan', scale: 0, readonly: true, hidden: true },
    reported_by: { type: 'user', label: 'Reported By', readonly: true, deleteBehavior: 'set_null' },
    reported_at: { type: 'datetime', label: 'Reported', readonly: true },
    // A repair for the steps of another job that were not OK (rule 165)
    found_by: { type: 'lookup', label: 'Found By', reference: 'erp_maintenance_job', readonly: true, deleteBehavior: 'restrict' },

    due_on: { type: 'date', label: 'Due On', readonlyWhen: FROM_A_PLAN, inlineHelpText: 'After this day the job is overdue. It stays when the work is planned for another day.' },
    due_run: { ...RUN, label: 'Due at the Run', readonly: true, visibleWhen: DUE_BY_RUN, inlineHelpText: 'When the machine has run more than this, the job is overdue.' },
    meter_then: { ...meterThen('due_run'), visibleWhen: P`has(record.due_run) && record.due_run != null && record.status in ['open', 'in_progress']`, inlineHelpText: 'What the meter shows at that run, also after it was replaced.' },
    meter_unit: meterUnit,
    overdue: { type: 'boolean', label: 'Overdue', readonly: true, defaultValue: false, inlineHelpText: 'Checked every hour.' },
    // Since when: a job that is overdue again is told again, so this is part of the key of its notice (rule 174).
    overdue_since: { type: 'datetime', label: 'Overdue Since', readonly: true, visibleWhen: P`has(record.overdue) && record.overdue == true` },
    planned_for: { type: 'date', label: 'Planned For', required: true, defaultValue: cel`today()`, inlineHelpText: 'When somebody means to do it. The calendar shows this day.' },
    assigned_to: { type: 'user', label: 'Assigned To', deleteBehavior: 'set_null' },
    waiting_for: {
      type: 'select',
      label: 'Waiting For',
      defaultValue: 'nothing',
      options: [
        { value: 'nothing', label: 'Nothing', color: 'gray' },
        { value: 'parts', label: 'Parts', color: 'orange' },
        { value: 'outside_firm', label: 'Outside Firm', color: 'purple' },
        { value: 'production', label: 'Production', color: 'blue' },
      ],
    },
    supplier: {
      type: 'lookup',
      label: 'Outside Firm',
      reference: 'erp_supplier',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      inlineHelpText: 'The supplier that does the work, if you do not do it yourselves.',
    },

    // What was done. Finish asks for these too.
    started_at: { type: 'datetime', label: 'Started', readonly: true },
    work_done: { type: 'textarea', label: 'Work Done', maxLength: 5000 },
    hours_worked: { type: 'number', label: 'Hours Worked', precision: 8, scale: 2, min: 0.01 },
    done_on: { type: 'date', label: 'Done On', readonly: true, inlineHelpText: 'The day the work was done.' },
    end_reading: {
      ...RUN,
      label: 'Reading at the End',
      readonly: true,
      visibleWhen: P`has(record.end_reading) && record.end_reading != null`,
      inlineHelpText: 'What the meter showed when the work was done.',
    },
    // The run of that reading: the plan counts on from here (rule 156).
    end_run: { ...RUN, label: 'Run at the End', readonly: true, hidden: true },
    // As the plan said when the job was made. What the plan says later changes nothing for a job that is not finished (rule 161).
    certificate_required: {
      type: 'boolean',
      label: 'Certificate Required',
      readonly: true,
      defaultValue: false,
      visibleWhen: P`has(record.certificate_required) && record.certificate_required == true`,
      inlineHelpText: 'The job cannot be finished without one.',
    },
    certificate: { type: 'file', label: 'Certificate', inlineHelpText: 'Some plans ask for one before the job can be finished.' },
    // *Enter Cost* writes it, also on a done job. ⛔ No body that a technician starts may name it: the platform then answers 404 (docs/stages/06-equipment/trials.md).
    outside_cost: {
      type: 'currency',
      label: 'Cost of Outside Work',
      readonly: true,
      min: 0,
      currencyConfig: { currencyMode: 'dynamic' },
      requiredPermissions: ['erp_see_maintenance_costs'],
      inlineHelpText: 'Without tax.',
    },

    cancelled_on: { type: 'date', label: 'Cancelled On', readonly: true, visibleWhen: CANCELLED },
    cancellation_reason: { type: 'textarea', label: 'Why It Was Cancelled', readonly: true, maxLength: 1000, visibleWhen: CANCELLED },
    // Whether it was due when it was cancelled. Then the plan counts on from it as if it had been done (rule 157), also when that is worked out again later.
    cancelled_when_due: {
      type: 'boolean',
      label: 'Cancelled When Due',
      readonly: true,
      defaultValue: false,
      visibleWhen: CANCELLED,
      inlineHelpText: 'Yes: not this time, and the plan counts on from what was skipped. No: the plan makes the job again when it is due.',
    },
    // What the plan counts on from, written by *Cancel* alone. It stays as it is, also when a reading is corrected later.
    skipped_on: { type: 'date', label: 'Skipped On', readonly: true, visibleWhen: P`has(record.skipped_on) && record.skipped_on != null`, inlineHelpText: 'The plan counts its time on from this day.' },
    skipped_at: { ...RUN, label: 'Skipped at the Run', readonly: true, visibleWhen: P`has(record.skipped_at) && record.skipped_at != null`, inlineHelpText: 'The plan counts its run on from here.' },

    // Whether its machine stands still, for the order of *My Maintenance Jobs* and for the dialogs of Start, Finish and Cancel: a list is not sorted by a field of
    // another record. Whatever begins or ends a standstill writes it on the unfinished jobs of the machine, and a new job and a reopened one take it
    // from the machine. Finish and Cancel set it to no: what was is in the standstills.
    machine_stands_still: { type: 'boolean', label: 'Machine Stands Still', readonly: true, defaultValue: false },
    // A body is not told what day it is where the company is, but a formula knows.
    today: { type: 'formula', label: 'Today', returnType: 'date', expression: F`today()`, hidden: true },
    ...lastPlaces,
  },
  indexes: [
    { fields: ['plan', 'plan_job_number'], unique: 'organization' }, // the second lock of rule 159
    { fields: ['status', 'planned_for'] },
    { fields: ['equipment', 'status'] },
    { fields: ['assigned_to', 'status'] },
    { fields: ['status', 'due_on'] }, // the check for what is overdue
    { fields: ['found_by'] },
  ],
});
