import { ObjectSchema } from '@objectstack/spec/data';
import { position, whatToDo } from './maintenance-fields.js';

export const MaintenancePlanStep = ObjectSchema.create({
  name: 'erp_maintenance_plan_step',
  label: 'Plan Step',
  pluralLabel: 'Plan Steps',
  description: 'One thing to do or to check. Every job of the plan gets it.',
  icon: 'list-checks',
  sharingModel: 'controlled_by_parent',
  ownership: 'none',
  nameField: 'what',
  highlightFields: ['position', 'what'],
  fields: {
    maintenance_plan: {
      type: 'master_detail',
      label: 'Plan',
      reference: 'erp_maintenance_plan',
      required: true,
      deleteBehavior: 'cascade',
      inlineEdit: 'grid',
      inlineTitle: 'Steps',
      inlineColumns: [{ name: 'what', width: 320 }],
      relatedListTitle: 'Steps',
      relatedListColumns: ['position', 'what'],
    },
    position,
    what: whatToDo,
  },
  indexes: [{ fields: ['maintenance_plan', 'position'] }],
});
