import { ObjectSchema } from '@objectstack/spec/data';

export const WorkCenter = ObjectSchema.create({
  name: 'erp_work_center',
  label: 'Work Center',
  pluralLabel: 'Work Centers',
  description: 'A place, a machine or a group of people where an operation is done.',
  icon: 'hammer',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'hourly_rate', 'active'],
  searchableFields: ['code', 'name'],
  relatedLists: ['erp_work_order_operation'],
  fieldGroups: [{ key: 'work_center', label: 'Work Center', fields: ['code', 'name', 'hourly_rate', 'active', 'note'] }],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    hourly_rate: {
      type: 'number',
      label: 'Hourly Rate',
      precision: 15,
      scale: 5,
      min: 0,
      requiredPermissions: ['erp_see_costs'],
      inlineHelpText: "What an hour of work here costs, in the company's own currency. A report keeps the rate of the day it is posted.",
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    active: { type: 'boolean', label: 'Active', defaultValue: true, inlineHelpText: 'No new work order is released with an inactive work center.' },
  },
});
