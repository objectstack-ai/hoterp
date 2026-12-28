import { ObjectSchema } from '@objectstack/spec/data';
import { atMostFiveDecimals, PRICE } from './quantity.js';

export const WorkCenter = ObjectSchema.create({
  name: 'erp_work_center',
  label: 'Work Center',
  pluralLabel: 'Work Centers',
  description: 'A place, a machine or a group of people where an operation is done.',
  icon: 'hammer',
  color: 'purple',
  sharingModel: 'public_read_write',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['code', 'name', 'hourly_rate', 'active'],
  searchableFields: ['code', 'name'],
  relatedLists: [
    { list: 'erp_work_order_operation', label: 'Operations', columns: ['title', 'work_order', 'ready_quantity', 'left_to_do_quantity', 'due_on'] },
  ],
  fieldGroups: [{ key: 'work_center', label: 'Work Center', fields: ['code', 'name', 'hourly_rate', 'supplier', 'active', 'note'] }],
  fields: {
    code: { type: 'text', label: 'Code', required: true, unique: 'organization', maxLength: 50 },
    name: { type: 'text', label: 'Name', required: true, maxLength: 200 },
    hourly_rate: {
      ...PRICE,
      label: 'Hourly Rate',
      requiredPermissions: ['erp_see_costs'],
      inlineHelpText: "What an hour of work here costs, in the company's own currency. A report keeps the rate of the day it is posted.",
    },
    // Rule 271: the one an outside operation here gets by default. Another one here changes no work order.
    supplier: {
      type: 'lookup',
      label: 'Supplier',
      reference: 'erp_supplier',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
      inlineHelpText: 'Who does the work, if it is done outside. An operation with a service gets this supplier on new work orders.',
    },
    note: { type: 'textarea', label: 'Note', maxLength: 2000 },
    active: { type: 'boolean', label: 'Active', defaultValue: true, inlineHelpText: 'No new work order is released with an inactive work center.' },
  },
  validations: [atMostFiveDecimals('hourly_rate', 'The hourly rate')],
});
