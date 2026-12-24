import { ObjectSchema } from '@objectstack/spec/data';
import { planOfOperation } from './quality-fields.js';
import { operationFields, operationValidations } from './making.js';

export const BillOfMaterialsOperation = ObjectSchema.create({
  name: 'erp_bill_of_materials_operation',
  label: 'Bill of Materials Operation',
  pluralLabel: 'Bill of Materials Operations',
  description: 'One step in making the product of a bill of materials.',
  icon: 'list-ordered',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'title',
  highlightFields: ['operation_number', 'name', 'work_center', 'minutes', 'reported'],
  enable: { files: true },
  fields: {
    bill: {
      type: 'master_detail',
      label: 'Bill of Materials',
      reference: 'erp_bill_of_materials',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Operations',
      // `autofill: false`: the grid would copy the name of the work center into that of the operation.
      inlineColumns: [
        { name: 'operation_number', width: 80 },
        { name: 'name', width: 160 },
        { name: 'work_center', width: 150, autofill: false },
        { name: 'setup_minutes', width: 90 },
        { name: 'minutes', width: 90 },
        { name: 'reported', width: 90 },
        { name: 'instructions', width: 220 },
      ],
      relatedListTitle: 'Operations',
      relatedListColumns: ['operation_number', 'name', 'work_center', 'setup_minutes', 'minutes', 'reported'],
    },
    ...operationFields,
    work_center: {
      type: 'lookup',
      label: 'Work Center',
      reference: 'erp_work_center',
      deleteBehavior: 'restrict',
      descriptionField: 'code',
      lookupFilters: [{ field: 'active', operator: 'eq', value: true }],
      relatedList: false,
    },
    inspection_plan: planOfOperation,
  },
  validations: operationValidations,
  indexes: [{ fields: ['bill', 'operation_number'] }],
});
