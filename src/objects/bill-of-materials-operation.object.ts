import { ObjectSchema } from '@objectstack/spec/data';
import { operationFields, operationValidations } from './making.js';

export const BillOfMaterialsOperation = ObjectSchema.create({
  name: 'erp_bill_of_materials_operation',
  label: 'Bill of Materials Operation',
  pluralLabel: 'Bill of Materials Operations',
  description: 'One step in making the product of a bill of materials.',
  icon: 'list-ordered',
  color: 'teal',
  sharingModel: 'controlled_by_parent',
  // The quality manager sets the plan of an operation, and changes nothing of the bill. Who writes what is in the permission sets.
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  ownership: 'none',
  nameField: 'title',
  highlightFields: ['operation_number', 'name', 'work_center', 'minutes', 'reported', 'service'],
  enable: { files: true },
  fields: {
    bill: {
      type: 'master_detail',
      label: 'Bill of Materials',
      reference: 'erp_bill_of_materials',
      required: true,
      deleteBehavior: 'cascade',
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
  },
  validations: operationValidations,
  indexes: [{ fields: ['bill', 'operation_number'] }, { fields: ['service'] }, { fields: ['plan'] }],
});
