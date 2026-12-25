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
  nameField: 'name',
  highlightFields: ['item', 'quantity', 'unit', 'asked_document', 'line_number'],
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
      relatedListColumns: ['item', 'quantity', 'unit', 'asked_document', 'line_number'],
    },
    ...partFields,
    // The system copied it from the plan, or from the job that found it (src/maintenance/guards.ts).
    copied: { type: 'boolean', label: 'Copied', readonly: true, hidden: true, defaultValue: false },
    // For people: the number of the movement on which it was asked for. A line has no name but its own number, and a formula reads one record away and not two. ⛔ It is
    // a text and not a link: the platform would empty a link with the rights of whoever deletes the draft, and refuse a stock clerk, who may not change a job. It is
    // written and emptied together with the link below.
    asked_document: { type: 'text', label: 'Asked For On', readonly: true, maxLength: 40 },
    // The line of the draft that *Ask for Parts* made. The platform empties it when that line or its draft is deleted, and then it can be asked for again.
    movement_line: {
      type: 'lookup',
      label: 'Line of the Movement',
      reference: 'erp_stock_movement_line',
      hidden: true,
      readonly: true,
      deleteBehavior: 'set_null',
      relatedList: false,
    },
  },
  validations: partValidations,
  indexes: [{ fields: ['maintenance_job', 'position'] }, { fields: ['movement_line'] }],
});
