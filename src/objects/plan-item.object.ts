import { ObjectSchema } from '@objectstack/spec/data';
import { plannedItem, plannedQuantity, resultOfRun } from './planning-fields.js';

/** Rules 260 and 264 of docs/stages/05/design.md: what a run left of an item in a planning place, and why it could not be planned. */
export const PlanItem = ObjectSchema.create({
  name: 'erp_plan_item',
  label: 'Planned Item',
  pluralLabel: 'Planned Items',
  description: 'How an item stands in a planning place after the last plan, and why it could not be planned.',
  icon: 'package-search',
  color: 'teal',
  ...resultOfRun,
  nameField: 'item_code',
  highlightFields: ['item', 'warehouse', 'cover', 'problem'],
  fieldGroups: [{ key: 'item', label: 'Item', fields: ['item', 'item_code', 'warehouse', 'cover', 'problem'] }],
  fields: {
    ...plannedItem,
    cover: plannedQuantity('Cover', 'What is there, on order and suggested, less everything that is needed and the minimum.'),
    // Rule 264 compares this one: the cover is rounded to be shown, and two that differ can look the same then.
    cover_counted: { ...plannedQuantity('Cover, Cut Off'), hidden: true },
    problem: { type: 'textarea', label: 'What Is Wrong', readonly: true },
  },
  indexes: [{ fields: ['item', 'warehouse'], unique: 'organization' }, { fields: ['item_code'] }, { fields: ['warehouse'] }],
});
