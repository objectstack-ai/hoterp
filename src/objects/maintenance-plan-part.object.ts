import { ObjectSchema } from '@objectstack/spec/data';
import { partFields, partValidations } from './maintenance-fields.js';

export const MaintenancePlanPart = ObjectSchema.create({
  name: 'erp_maintenance_plan_part',
  label: 'Plan Part',
  pluralLabel: 'Plan Parts',
  description: 'A spare part or a material that a job of the plan uses. Every job of the plan gets it.',
  icon: 'package',
  color: 'amber',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'name',
  highlightFields: ['line_number', 'item', 'quantity', 'unit'],
  fields: {
    maintenance_plan: {
      type: 'master_detail',
      label: 'Plan',
      reference: 'erp_maintenance_plan',
      required: true,
      deleteBehavior: 'cascade',
    },
    ...partFields,
    // *Copy to Other Equipment* copied it from another plan (src/maintenance/written-by-hand.ts).
    copied: { type: 'boolean', label: 'Copied', readonly: true, hidden: true, defaultValue: false },
  },
  validations: partValidations,
  indexes: [{ fields: ['maintenance_plan', 'position'] }],
});
