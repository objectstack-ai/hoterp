import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { place, whatToDo } from './maintenance-fields.js';

export const MaintenanceJobStep = ObjectSchema.create({
  name: 'erp_maintenance_job_step',
  label: 'Job Step',
  pluralLabel: 'Job Steps',
  description: 'One thing to do or to check on a job, and how it turned out.',
  icon: 'list-checks',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'what',
  highlightFields: ['line_number', 'what', 'result', 'note'],
  fields: {
    maintenance_job: {
      type: 'master_detail',
      label: 'Job',
      reference: 'erp_maintenance_job',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Steps',
      // What and result are on a phone together.
      inlineColumns: [
        { name: 'what', width: 190 },
        { name: 'result', width: 130 },
        { name: 'note', width: 180 },
      ],
      relatedListTitle: 'Steps',
      relatedListColumns: ['line_number', 'what', 'result', 'note', 'repair'],
    },
    ...place,
    // The words of a step that came with the job stay: they say what the plan asks for, or what is to be repaired.
    what: { ...whatToDo, readonlyWhen: P`has(record.copied) && record.copied == true` },
    result: {
      type: 'select',
      label: 'Result',
      options: [
        { value: 'ok', label: 'OK', color: 'green' },
        { value: 'put_right', label: 'Put Right', color: 'blue' },
        { value: 'not_ok', label: 'Not OK', color: 'red' },
        { value: 'does_not_apply', label: 'Does Not Apply', color: 'gray' },
      ],
    },
    note: { type: 'text', label: 'Note', maxLength: 1000, inlineHelpText: 'Needed for what was put right or is not OK.' },
    // The system copied it from the plan, or from the job that found it (src/maintenance/guards.ts).
    copied: { type: 'boolean', label: 'Copied', readonly: true, hidden: true, defaultValue: false },
    // The repair that Finish made for it. A step goes into a repair once (rule 165).
    repair: {
      type: 'lookup',
      label: 'Repair',
      reference: 'erp_maintenance_job',
      readonly: true,
      deleteBehavior: 'restrict',
      relatedList: false,
      visibleWhen: P`has(record.repair) && record.repair != null`,
    },
  },
  indexes: [{ fields: ['maintenance_job', 'position'] }],
});
