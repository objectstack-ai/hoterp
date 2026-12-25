import { F, P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { RUN } from './maintenance-fields.js';

const HAS_METER = P`has(record.meter_unit) && record.meter_unit != null`;

/**
 * A machine, a vehicle, a tool or a measuring device. Whether it stands still is written by what begins and ends a standstill, never by a person.
 * So is what its meter shows, by its readings: rules 151 to 154 of docs/stages/06-equipment/design.md.
 */
export const Equipment = ObjectSchema.create({
  name: 'erp_equipment',
  label: 'Machine',
  pluralLabel: 'Equipment',
  description: 'A machine, a vehicle, a tool or a measuring device that has to be kept in order.',
  icon: 'cog',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  imageField: 'picture',
  // A phone shows the first three after the name.
  highlightFields: ['code', 'name', 'standing_still_since', 'warranty_until', 'place', 'meter_value', 'responsible', 'active'],
  searchableFields: ['code', 'name', 'serial_number'],
  relatedLists: [
    'erp_maintenance_job',
    'erp_maintenance_plan',
    'erp_equipment_standstill',
    'erp_meter_reading',
    { list: 'erp_stock_movement', label: 'Parts Taken and Brought Back', columns: ['movement_number', 'movement_type', 'status', 'movement_date', 'maintenance_job'] },
  ],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true },
  fieldGroups: [
    { key: 'machine', label: 'Machine', fields: ['code', 'name', 'equipment_group', 'place', 'responsible', 'active', 'standing_still_since', 'picture'] },
    { key: 'meter', label: 'Meter', fields: ['meter_unit', 'meter_value', 'meter_read_on', 'meter_run'] },
    { key: 'origin', label: 'Origin', fields: ['maker', 'model', 'serial_number', 'bought_on', 'supplier', 'warranty_until', 'note'] },
  ],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    equipment_group: { type: 'lookup', label: 'Group', reference: 'erp_equipment_group', deleteBehavior: 'restrict' },
    place: { type: 'text', label: 'Place', maxLength: 200, inlineHelpText: 'Where it stands, such as Hall 2.' },
    responsible: {
      type: 'user',
      label: 'Maintained By',
      required: true,
      deleteBehavior: 'restrict',
      inlineHelpText: 'Who gets the fault reports of this machine, and the jobs of a plan without a technician.',
    },
    picture: { type: 'image', label: 'Picture' },
    maker: { type: 'text', label: 'Maker', maxLength: 200 },
    model: { type: 'text', label: 'Model', maxLength: 200 },
    serial_number: { type: 'text', label: 'Serial Number', maxLength: 100 },
    bought_on: { type: 'date', label: 'Bought On' },
    supplier: { type: 'lookup', label: 'Supplier', reference: 'erp_supplier', deleteBehavior: 'restrict', descriptionField: 'code' },
    warranty_until: { type: 'date', label: 'Under Warranty Until', inlineHelpText: 'The last day of the warranty, which the supplier or the maker gives.' },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    active: {
      type: 'boolean',
      label: 'Active',
      defaultValue: true,
      inlineHelpText: 'An inactive machine gets no jobs and no fault reports, and its plans rest.',
    },
    // PLATFORM-GAP objectstack-ai/objectstack#45200, mended after 0.0.0-next-20261225025254: a form shows a box for the code here and not the picker of units, because no person types a quantity in
    // this unit. So the help names the codes. ⛔ A `unitConfig` of its own is refused, because the quantities below point at it.
    meter_unit: {
      type: 'text',
      label: 'Unit of the Meter',
      inlineHelpText: 'The code of the unit in which the meter counts: HUR for hours, KMT for kilometres, H87 for pieces. Leave empty for a machine without a meter. It cannot change once there is a reading or a plan by run.',
    },
    meter_value: { ...RUN, label: 'Meter Shows', readonly: true, visibleWhen: HAS_METER },
    meter_read_on: { type: 'date', label: 'Last Read On', readonly: true, visibleWhen: HAS_METER },
    meter_run: { ...RUN, label: 'Run in All', readonly: true, visibleWhen: HAS_METER, inlineHelpText: 'How much it has worked in all. The same as the meter shows until the meter is replaced.' },
    // Whether an active plan goes by the meter, for the overview: a number there cannot look for the plans of a machine.
    meter_needed: { type: 'boolean', label: 'A Plan Goes by the Meter', readonly: true, hidden: true, defaultValue: false },
    // How many places were given to its readings. Only the hook of a reading reads and writes it.
    last_reading: { type: 'number', label: 'Places Given to Readings', scale: 0, defaultValue: 0, readonly: true, hidden: true },
    // A body is not told what day it is where the company is, but a formula knows.
    today: { type: 'formula', label: 'Today', returnType: 'date', expression: F`today()`, hidden: true },
    standing_still_since: {
      type: 'datetime',
      label: 'Standing Still Since',
      readonly: true,
      visibleWhen: P`has(record.standing_still_since) && record.standing_still_since != null`,
    },
  },
  indexes: [{ fields: ['equipment_group'] }],
});
