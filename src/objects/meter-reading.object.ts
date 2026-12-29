import { F, P, cel } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { activeEquipment, meterUnit, RUN } from './maintenance-fields.js';
import { atMostTwoDecimals } from './quantity.js';

/**
 * What the meter of a machine showed on a day. It is entered and deleted, never edited (rule 154): no permission set allows an edit, and *Correct Reading* on a job
 * is the one way to change a value. The hook works out the run and gives the reading its place among those of its day.
 */
export const MeterReading = ObjectSchema.create({
  name: 'erp_meter_reading',
  label: 'Meter Reading',
  pluralLabel: 'Meter Readings',
  description: 'What the meter of a machine showed on a day, in hours, pieces or kilometres.',
  icon: 'gauge',
  color: 'purple',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['equipment', 'read_on', 'value', 'run', 'maintenance_job'],
  enable: { clone: false },
  userActions: { edit: false }, // the owner of the installation, whom no permission set stops, would see an Edit that is always refused
  fieldGroups: [{ key: 'reading', label: 'Reading', fields: ['equipment', 'read_on', 'value', 'run', 'carried_over', 'new_meter', 'maintenance_job'] }],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.equipment.code + ' · ' + record.equipment.name` },
    equipment: { ...activeEquipment, lookupFilters: [...activeEquipment.lookupFilters, { field: 'meter_unit', operator: 'ne', value: null }] },
    read_on: { type: 'date', label: 'Read On', required: true, readonlyWhen: P`true`, defaultValue: cel`today()`, inlineHelpText: 'Not later than today.' },
    value: { ...RUN, label: 'Meter Shows', required: true }, // not `readonlyWhen`, which would keep *Correct Reading* from writing it too
    run: { ...RUN, label: 'Run in All', readonly: true, inlineHelpText: 'How much the machine has worked in all. The same as the meter shows until the meter is replaced.' },
    // Below zero when a new meter began higher than the run: a used one.
    carried_over: { ...RUN, min: undefined, label: 'Carried Over', readonly: true, inlineHelpText: 'What the machine had worked before this meter began.' },
    new_meter: { type: 'boolean', label: 'New Meter', readonly: true, defaultValue: false, inlineHelpText: 'The first reading of a new meter.' },
    maintenance_job: { type: 'lookup', label: 'Job', reference: 'erp_maintenance_job', readonly: true, deleteBehavior: 'restrict', relatedList: false, inlineHelpText: 'The job that was finished with this reading.' },
    entry: { type: 'number', label: 'Place Among the Readings', scale: 0, readonly: true, hidden: true },
    // Written when it is deleted, so that it does not come back alone from the recycle bin. The new meter's says so by `new_meter`.
    of_replacement: { type: 'boolean', label: 'From Replace Meter', readonly: true, hidden: true },
    meter_unit: meterUnit,
  },
  validations: [atMostTwoDecimals('value', '{{ record.value }}')],
  indexes: [{ fields: ['equipment', 'read_on', 'entry'] }, { fields: ['equipment', 'entry'], unique: 'organization' }, { fields: ['maintenance_job'] }],
});
