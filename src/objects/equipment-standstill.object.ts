import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { equipment } from './maintenance-fields.js';

/** From when to when a machine could not be used. A machine has at most one at a time, and two never overlap (rule 169). */
export const EquipmentStandstill = ObjectSchema.create({
  name: 'erp_equipment_standstill',
  label: 'Standstill',
  pluralLabel: 'Standstills',
  description: 'A time during which a machine could not be used.',
  icon: 'circle-pause',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['equipment', 'started_at', 'ended_at', 'hours', 'cause', 'maintenance_job'],
  enable: { clone: false },
  fieldGroups: [{ key: 'standstill', label: 'Standstill', fields: ['equipment', 'cause', 'started_at', 'ended_at', 'hours', 'maintenance_job', 'note'] }],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.equipment.code + ' · ' + record.equipment.name` },
    equipment,
    started_at: { type: 'datetime', label: 'From', required: true, inlineHelpText: 'Not later than now, to the minute.' },
    ended_at: { type: 'datetime', label: 'To', inlineHelpText: 'Leave empty while it still stands still.' },
    hours: {
      type: 'number',
      label: 'Hours',
      readonly: true,
      precision: 12,
      scale: 2,
      inlineHelpText: 'The time that passed, nights and weekends included. While it goes on, up to the last hourly check.',
    },
    cause: {
      type: 'select',
      label: 'Cause',
      required: true,
      options: [
        { value: 'breakdown', label: 'Breakdown', color: 'red' },
        { value: 'maintenance', label: 'Maintenance', color: 'blue' },
        { value: 'other', label: 'Other', color: 'gray' },
      ],
    },
    maintenance_job: { type: 'lookup', label: 'Job', reference: 'erp_maintenance_job', deleteBehavior: 'restrict', relatedListTitle: 'Standstills' },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
  },
  indexes: [{ fields: ['equipment', 'started_at'] }, { fields: ['started_at'] }],
});
