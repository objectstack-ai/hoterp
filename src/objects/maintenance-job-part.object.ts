import { ObjectSchema } from '@objectstack/spec/data';
import { partColumns, partFields, partValidations } from './maintenance-fields.js';

export const MaintenanceJobPart = ObjectSchema.create({
  name: 'erp_maintenance_job_part',
  label: 'Job Part',
  pluralLabel: 'Job Parts',
  description: 'A spare part or a material that a job needs, and where it was asked for.',
  icon: 'package',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  highlightFields: ['line_number', 'item', 'quantity', 'unit', 'movement_line'],
  fields: {
    maintenance_job: {
      type: 'master_detail',
      label: 'Job',
      reference: 'erp_maintenance_job',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Parts',
      inlineColumns: partColumns,
      relatedListTitle: 'Parts',
      relatedListColumns: ['line_number', 'item', 'quantity', 'unit', 'movement_line'],
    },
    ...partFields,
    // The system copied it from the plan, or from the job that found it (src/maintenance/guards.ts).
    copied: { type: 'boolean', label: 'Copied', readonly: true, hidden: true, defaultValue: false },
    // The line of the draft that *Ask for Parts* made. The platform empties it when that line or its draft is deleted, and then it can be asked for again.
    movement_line: {
      type: 'lookup',
      label: 'Asked For On',
      reference: 'erp_stock_movement_line',
      readonly: true,
      deleteBehavior: 'set_null',
      relatedList: false,
    },
  },
  validations: partValidations,
  indexes: [{ fields: ['maintenance_job', 'position'] }, { fields: ['movement_line'] }],
});
