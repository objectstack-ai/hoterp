import { P } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';

/**
 * A machine, a vehicle, a tool or a measuring device. Whether it stands still is written by what begins and ends a standstill, never by a person.
 * The meter and its readings come with part 6E-2.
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
  highlightFields: ['code', 'name', 'standing_still_since', 'warranty_until', 'place', 'responsible', 'active'],
  searchableFields: ['code', 'name', 'serial_number'],
  relatedLists: [
    'erp_maintenance_job',
    'erp_maintenance_plan',
    'erp_equipment_standstill',
    { list: 'erp_stock_movement', label: 'Parts Taken and Brought Back', columns: ['movement_number', 'movement_type', 'status', 'movement_date', 'maintenance_job'] },
  ],
  pinOverview: false, // see src/pages/lines.ts
  enable: { files: true },
  fieldGroups: [
    { key: 'machine', label: 'Machine', fields: ['code', 'name', 'equipment_group', 'place', 'responsible', 'active', 'standing_still_since', 'picture'] },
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
    standing_still_since: {
      type: 'datetime',
      label: 'Standing Still Since',
      readonly: true,
      visibleWhen: P`has(record.standing_still_since) && record.standing_still_since != null`,
    },
  },
  indexes: [{ fields: ['equipment_group'] }],
});
