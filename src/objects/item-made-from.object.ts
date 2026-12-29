import { F } from '@objectstack/spec';
import { ObjectSchema } from '@objectstack/spec/data';
import { WRITTEN_BY_POSTING } from './costs.js';

/**
 * Which item was ever used by a work order that reported which other: rule 131 of docs/stages/04/design.md. The costing job adds a row when it works out such an order and never takes one away. It only says where an order
 * that used what it had made need not be looked for; the documents decide.
 */
export const ItemMadeFrom = ObjectSchema.create({
  name: 'erp_item_made_from',
  label: 'Made From',
  pluralLabel: 'Made From',
  description: 'Which items were used to make which others.',
  icon: 'git-branch',
  color: 'blue',
  managedBy: 'engine-owned',
  ...WRITTEN_BY_POSTING,
  // Nobody reads it: no permission set names it, and the API does not serve it.
  enable: { apiEnabled: false, activities: false, feeds: false },
  nameField: 'name',
  highlightFields: ['item', 'product'],
  fields: {
    name: { type: 'formula', label: 'Name', returnType: 'text', expression: F`record.item.code` },
    item: { type: 'lookup', label: 'Used Item', reference: 'erp_item', required: true, deleteBehavior: 'restrict', descriptionField: 'code', relatedList: false },
    product: { type: 'lookup', label: 'Made Item', reference: 'erp_item', required: true, deleteBehavior: 'restrict', descriptionField: 'code', relatedList: false },
    since: { type: 'date', label: 'Since', required: true },
  },
  indexes: [{ fields: ['item', 'product'], unique: 'organization' }, { fields: ['product'] }],
});
