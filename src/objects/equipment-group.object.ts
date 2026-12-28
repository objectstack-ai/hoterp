import { ObjectSchema } from '@objectstack/spec/data';

export const EquipmentGroup = ObjectSchema.create({
  name: 'erp_equipment_group',
  label: 'Equipment Group',
  pluralLabel: 'Equipment Groups',
  description: 'Groups machines for lists and reports.',
  icon: 'folder',
  color: 'orange',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['name'],
  fields: {
    name: { type: 'text', label: 'Name', required: true, unique: 'organization', maxLength: 100 },
  },
});
